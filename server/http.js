import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createAuth,apiRequestRejection,loginBody,originChallengeEligible,issueOriginChallenge} from './auth.js';
import {createBridge} from './bridge.js';
import {loadEnvironment,readConfig} from './config.js';
import {createStore} from './db.js';
import {initializeAccount} from './accounts.js';
let config;
try{loadEnvironment();config=readConfig()}catch(e){console.error(e.message);process.exit(1)}
const {host,port,password,username,spaces,origin}=config;
if(config.ignoredOrigin)console.warn('Ignoring stale AX_FACE_ORIGIN in Codespaces auto mode. Browser origin: '+origin);
const root=resolve('dist');
await stat(resolve(root,'index.html'));
const db=createStore(config.databaseUrl);
try{await db.migrate()}catch{console.error('PostgreSQL initialization failed. Run bash start.sh or npm run doctor; verify DATABASE_URL and existing database credentials.');await db.close();process.exit(1)}
let account;
try{account=await initializeAccount(db,config)}catch(e){console.error(e.message);await db.close();process.exit(1)}
if(account.must_change&&!config.bootstrapAllowed){console.error('Complete the initial password change from private local access before exposing AX Face.');await db.close();process.exit(1)}
if(account.must_change)console.warn('Initial administrator must change credentials before accessing AX resources. Keep this port private.');
const bridge=createBridge({db,actor:account.actor,spaces,writable:config.writable});
const auth=createAuth({db,origin});
const codespacesProxy=!!config.forwarded&&config.forwarded===origin;
const mime={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2'};
const security={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",'Cache-Control':'no-store'};
function send(res,code,body,type='text/plain; charset=utf-8'){res.writeHead(code,{'Content-Type':type});res.end(body)}
function uhoh(res,req){return req.url.startsWith('/api/')?json(res,503,{error:'Service unavailable. Check PostgreSQL and try again.'}):send(res,503,'Service unavailable')}
function json(res,code,value){return send(res,code,JSON.stringify(value),'application/json; charset=utf-8')}
const server=http.createServer(async(req,res)=>{
 for(const [k,v] of Object.entries(security))res.setHeader(k,v);
 try{
 const u=new URL(req.url,origin);
 if(u.pathname==='/healthz'&&req.method==='GET')return send(res,200,'ok');
 // The HTML shell and compiled assets are public: a top-level navigation from GitHub must work.
 // All private data and mutations remain behind a database-backed session.
 if(u.pathname.startsWith('/api/')||u.pathname==='/readyz'){
  if(!['GET','POST'].includes(req.method))return json(res,405,{error:'Method not allowed'});
  if(u.pathname==='/api/auth/origin-challenge'&&req.method==='GET'){
   if(!codespacesProxy||!originChallengeEligible(req,origin))return json(res,403,{error:'Origin challenge not allowed'});
   const proof=issueOriginChallenge(req);
   res.setHeader('Set-Cookie',proof.cookie);
   return json(res,200,{token:proof.token});
  }
  const rejected=apiRequestRejection(req,origin,{codespacesProxy});
  if(rejected){
   // Report only sanitized Origin metadata; never log cookies, credentials or proofs.
   const raw=req.headers.origin;let receivedOrigin=raw==='null'?'null':'(missing)';
   if(raw&&raw!=='null'){try{const parsed=new URL(raw);receivedOrigin=['http:','https:'].includes(parsed.protocol)?parsed.origin:'(invalid)'}catch{receivedOrigin='(invalid)'}}
   const proxyChallenge=codespacesProxy&&['origin-mismatch','missing-origin'].includes(rejected)&&originChallengeEligible(req,origin);
   if(u.pathname==='/api/auth/login')console.warn('AX Face login rejected: '+rejected+'; received: '+receivedOrigin+'; expected: '+origin+'; proxy challenge: '+proxyChallenge);
   return json(res,403,{error:'Request origin rejected. Open the configured AX Face browser URL.',expectedOrigin:origin,receivedOrigin,reason:rejected,proxyChallenge});
  }
  if(u.pathname==='/api/auth/login'&&req.method==='POST'){
   const body=await loginBody(req);
   if(!body||typeof body.username!=='string'||typeof body.password!=='string')return json(res,400,{error:'Enter a valid username and password.'});
   const result=await auth.login(req,body);
   if(result.cookie)res.setHeader('Set-Cookie',result.cookie);
   return json(res,result.status,result.status===200?{actor:result.actor,username:result.username,mustChange:result.mustChange}:{error:result.error});
  }
  if(u.pathname==='/api/auth/logout'&&req.method==='POST'){
   res.setHeader('Set-Cookie',await auth.logout(req));return json(res,200,{signedOut:true});
  }
  const session=await auth.session(req);
  if(!session)return json(res,401,{error:'Sign in required'});
  if(u.pathname==='/api/auth/session'&&req.method==='GET')return json(res,200,{actor:session.actor,username:session.username,mustChange:session.mustChange,expiresAt:session.expires_at});
  if(u.pathname==='/api/auth/change-credentials'&&req.method==='POST'){
   const body=await loginBody(req);
   if(!body)return json(res,400,{error:'Invalid credential request'});
   const result=await auth.change(session,body);
   if(result.cookie)res.setHeader('Set-Cookie',result.cookie);
   return json(res,result.status,result.status===200?{changed:true}:{error:result.error});
  }
  if(session.mustChange)return json(res,403,{error:'Change the initial password before accessing AX resources.',code:'PASSWORD_CHANGE_REQUIRED'});
  if(u.pathname==='/readyz'&&req.method==='GET'){await db.ready();return send(res,200,'ok')}
  if(u.pathname.startsWith('/api/ax/'))return await bridge(req,res);
  return json(res,404,{error:'Not found'});
 }
 if(!['GET','HEAD'].includes(req.method))return send(res,405,'Method not allowed');
 const file=resolve(root,'.'+decodeURIComponent(['/','/login'].includes(u.pathname)?'/index.html':u.pathname));
 if(!file.startsWith(root+sep)||!Object.hasOwn(mime,extname(file)))return send(res,404,'Not found');
 let body;try{body=await readFile(file)}catch{return send(res,404,'Not found')}
 if(u.pathname.startsWith('/assets/'))res.setHeader('Cache-Control','public, max-age=31536000, immutable');
 return send(res,200,req.method==='HEAD'?undefined:body,mime[extname(file)]);
 }catch{if(!res.headersSent)return uhoh(res,req);res.end()}
});
server.requestTimeout=135000;server.headersTimeout=10000;server.maxHeadersCount=50;
server.listen(port,host,()=>console.info('AX Face listening on http://'+host+':'+port+' (live only). Browser origin: '+origin));
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{server.close(async()=>{await db.close();process.exit(0)});setTimeout(()=>process.exit(1),10000).unref()});
