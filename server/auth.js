import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {hashPassword,verifyPassword,validUsername,validPassword} from './accounts.js';
export const SESSION_SECONDS=8*60*60;
const digest=s=>createHash('sha256').update(s).digest();
export function credentialsMatch(actual,expected){
 return typeof actual==='string'&&actual.length<=1024&&timingSafeEqual(digest(actual),digest(expected));
}
export function sessionCookieName(secure){return secure?'__Host-ax_face_session':'ax_face_session'}
export function sessionCookie(token,secure,age=SESSION_SECONDS){
 return sessionCookieName(secure)+'='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(secure?'; Secure':'');
}
export function readToken(header,secure){
 const name=sessionCookieName(secure);
 const matches=(header||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));
 if(matches.length!==1)return null;
 const token=matches[0].slice(name.length+1);
 return /^[a-f0-9]{64}$/.test(token)?token:null;
}
export function createAuth({db,origin}){
 const secure=origin.startsWith('https://');
 const hash=token=>createHash('sha256').update('ax-face-session-v2:').update(token).digest('hex');
 let failures=0,windowEnd=0;
 function limited(){if(Date.now()>=windowEnd){failures=0;windowEnd=Date.now()+60000}return failures>=10}
 return {
  secure,
  async session(req){
   const token=readToken(req.headers.cookie,secure);if(!token)return null;
   const row=await db.session(hash(token));if(!row)return null;
   const account=await db.account();
   return account&&row.actor===account.actor&&row.credential_version===account.credential_version?{...row,username:account.username,mustChange:account.must_change}:null;
  },
  async login(req,body){
   if(limited())return {status:429,error:'Too many sign-in attempts. Try again in a minute.'};
   const account=await db.account();
   if(!account)throw Error('Account not initialized');
   const userOk=credentialsMatch(body?.username,account.username),passOk=await verifyPassword(body?.password,account.password_hash);
   if(!userOk||!passOk){failures++;return {status:401,error:'Invalid username or password.'}}
   const previous=readToken(req.headers.cookie,secure);
   if(previous)await db.revokeSession(hash(previous));
   const token=randomBytes(32).toString('hex');
   await db.createSession(hash(token),account.actor,SESSION_SECONDS,account.credential_version);
   return {status:200,actor:account.actor,username:account.username,mustChange:account.must_change,cookie:sessionCookie(token,secure)};
  },
  async change(session,body){
   if(limited())return {status:429,error:'Too many attempts. Try again in a minute.'};
   if(!validUsername(body?.username)||!validPassword(body?.newPassword))return {status:400,error:'Choose a valid username and a new password of at least 12 characters.'};
   const account=await db.account();
   if(!account||account.credential_version!==session.credential_version)return {status:401,error:'Sign in again.'};
   if(!await verifyPassword(body?.currentPassword,account.password_hash)){failures++;return {status:401,error:'Current password is incorrect.'}}
   if(body.newPassword===body.currentPassword&&account.must_change)return {status:400,error:'Choose a different password.'};
   const changed=await db.rotateAccount(account.credential_version,body.username,await hashPassword(body.newPassword));
   if(!changed)return {status:409,error:'Account changed elsewhere. Sign in again.'};
   return {status:200,cookie:sessionCookie('',secure,0)};
  },
  async logout(req){const token=readToken(req.headers.cookie,secure);if(token)await db.revokeSession(hash(token));return sessionCookie('',secure,0)}
 };
}
// A separate host-only nonce proves that the browser could read a same-origin
// response. It is not a login token and never grants access to a session.
const challengeName='__Host-ax_face_origin';
export function readOriginChallenge(header){
 const entries=(header||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(challengeName+'='));
 if(entries.length!==1)return null;
 const token=entries[0].slice(challengeName.length+1);
 return /^[a-f0-9]{64}$/.test(token)?token:null;
}
export function originChallengeEligible(req,origin){
 const h=req.headers,site=h['sec-fetch-site'];
 return origin.startsWith('https://')&&h['x-ax-face']==='local'&&h['x-ax-face-origin']===origin&&(site===undefined||site==='same-origin');
}
export function issueOriginChallenge(req){
 const token=readOriginChallenge(req.headers.cookie)||randomBytes(32).toString('hex');
 return {token,cookie:challengeName+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=3600'};
}
export function hasOriginChallenge(req,origin){
 if(!originChallengeEligible(req,origin))return false;
 const token=readOriginChallenge(req.headers.cookie),proof=req.headers['x-ax-face-origin-proof'];
 return !!token&&typeof proof==='string'&&/^[a-f0-9]{64}$/.test(proof)&&credentialsMatch(proof,token);
}
export function apiRequestRejection(req,origin,{codespacesProxy=false}={}){
 const h=req.headers,site=h['sec-fetch-site'],received=h.origin;
 // Fetch Metadata is browser-controlled; do not allow cross-site or sibling-site API fetches.
 if(site==='cross-site'||site==='same-site')return 'cross-site';
 if(h['x-ax-face-origin']&&h['x-ax-face-origin']!==origin)return 'client-origin-mismatch';
 // The trusted Codespaces reverse proxy may rewrite the standard Origin.
 // Only the current configured Codespace, exact client-origin header, and
 // matching host-only nonce permit this exception. No CORS is enabled.
 if(codespacesProxy&&hasOriginChallenge(req,origin))return null;
 if(received&&received!=='null'&&received!==origin)return 'origin-mismatch';
 if(req.method==='POST'){
  if(h['x-ax-face']!=='local')return 'missing-request-header';
  if(received===origin)return null;
  // Privacy policies/proxies may omit Origin or serialize it as null. Only accept
  // a browser-confirmed same-origin request with the exact configured page origin
  // in a non-safelisted header. No CORS preflights or cross-origin credentials.
  if((!received||received==='null')&&site==='same-origin'&&h['x-ax-face-origin']===origin)return null;
  return 'missing-origin';
 }
 if(received==='null'&&!(site==='same-origin'&&h['x-ax-face-origin']===origin))return 'missing-origin';
 return null;
}
export function apiRequestAllowed(req,origin){return apiRequestRejection(req,origin)===null}
export async function loginBody(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return null;
 if(Number(req.headers['content-length']||0)>8192)return null;
 let size=0;const chunks=[];
 for await(const chunk of req){size+=chunk.length;if(size>8192)return null;chunks.push(chunk)}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return null}
}
