import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createHash,timingSafeEqual} from 'node:crypto';
import {createBridge} from './bridge.js';
import {loadEnvironment,readConfig} from './config.js';
import {createStore} from './db.js';
let config;
try{loadEnvironment();config=readConfig()}catch(e){console.error(e.message);process.exit(1)}
const {host,port,password,username,spaces,origin}=config;
const root=resolve('dist');
await stat(resolve(root,'index.html'));
const db=createStore(config.databaseUrl);
try{await db.migrate()}catch{console.error('PostgreSQL initialization failed. Run bash start.sh or npm run doctor; verify DATABASE_URL and existing database credentials.');await db.close();process.exit(1)}
const bridge=createBridge({db,actor:username,spaces,writable:config.writable});
const hash=s=>createHash('sha256').update(s).digest();
const expected=hash('Basic '+Buffer.from(username+':'+password).toString('base64'));
const mime={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2'};
const security={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",'Cache-Control':'no-store'};
function send(res,code,body,type='text/plain; charset=utf-8'){res.writeHead(code,{'Content-Type':type});res.end(body)}
const server=http.createServer(async(req,res)=>{
 for(const [k,v] of Object.entries(security))res.setHeader(k,v);
 try{
 const u=new URL(req.url,origin);
 if(u.pathname==='/healthz'&&req.method==='GET')return send(res,200,'ok');
 if(!timingSafeEqual(hash(req.headers.authorization||''),expected)){res.setHeader('WWW-Authenticate','Basic realm="AX Face", charset="UTF-8"');return send(res,401,'Authentication required')}
 if(u.pathname==='/readyz'&&req.method==='GET'){try{await db.ready();return send(res,200,'ok')}catch{return send(res,503,'Database unavailable')}}
 if(req.headers.origin&&req.headers.origin!==origin)return send(res,403,'Cross-origin request rejected');
 if(req.headers['sec-fetch-site']==='cross-site')return send(res,403,'Cross-site request rejected');
 if(u.pathname.startsWith('/api/ax/')){
  if(!['GET','POST'].includes(req.method))return send(res,405,JSON.stringify({error:'Method not allowed'}),'application/json');
  if(req.method==='POST'&&(req.headers.origin!==origin||req.headers['x-ax-face']!=='local'))return send(res,403,JSON.stringify({error:'Origin and request header required'}),'application/json');
  return await bridge(req,res);
 }
 if(!['GET','HEAD'].includes(req.method))return send(res,405,'Method not allowed');
 const file=resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
 if(!file.startsWith(root+sep)||!Object.hasOwn(mime,extname(file)))return send(res,404,'Not found');
 let body;try{body=await readFile(file)}catch{return send(res,404,'Not found')}
 if(u.pathname.startsWith('/assets/'))res.setHeader('Cache-Control','public, max-age=31536000, immutable');
 return send(res,200,req.method==='HEAD'?undefined:body,mime[extname(file)]);
 }catch{if(!res.headersSent)return send(res,500,'Request failed');res.end()}
});
server.requestTimeout=135000;server.headersTimeout=10000;server.maxHeadersCount=50;
server.listen(port,host,()=>console.info('AX Face listening on http://'+host+':'+port+' (live only). Browser origin: '+origin));
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{server.close(async()=>{await db.close();process.exit(0)});setTimeout(()=>process.exit(1),10000).unref()});
