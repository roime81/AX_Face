import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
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
export function createAuth({db,username,password,origin}){
 const secure=origin.startsWith('https://');
 // Binding the database digest to the configured credential invalidates existing sessions on password rotation.
 const key=digest(JSON.stringify([username,password]));
 const hash=token=>createHmac('sha256',key).update(token).digest('hex');
 let failures=0,windowEnd=0;
 function limited(){if(Date.now()>=windowEnd){failures=0;windowEnd=Date.now()+60000}return failures>=10}
 return {
  secure,
  async session(req){const token=readToken(req.headers.cookie,secure);if(!token)return null;const row=await db.session(hash(token));return row?.actor===username?row:null},
  async login(req,body){
   if(limited())return {status:429,error:'Too many sign-in attempts. Try again in a minute.'};
   const userOk=credentialsMatch(body?.username,username),passOk=credentialsMatch(body?.password,password);
   if(!userOk||!passOk){failures++;return {status:401,error:'Invalid username or password.'}}
   const previous=readToken(req.headers.cookie,secure);
   if(previous)await db.revokeSession(hash(previous));
   const token=randomBytes(32).toString('hex');
   await db.createSession(hash(token),username,SESSION_SECONDS);
   return {status:200,actor:username,cookie:sessionCookie(token,secure)};
  },
  async logout(req){const token=readToken(req.headers.cookie,secure);if(token)await db.revokeSession(hash(token));return sessionCookie('',secure,0)}
 };
}
export function apiRequestAllowed(req,origin){
 if(req.headers['sec-fetch-site']==='cross-site')return false;
 if(req.headers.origin&&req.headers.origin!==origin)return false;
 if(req.method==='POST')return req.headers.origin===origin&&req.headers['x-ax-face']==='local';
 return true;
}
export async function loginBody(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return null;
 if(Number(req.headers['content-length']||0)>8192)return null;
 let size=0;const chunks=[];
 for await(const chunk of req){size+=chunk.length;if(size>8192)return null;chunks.push(chunk)}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return null}
}
