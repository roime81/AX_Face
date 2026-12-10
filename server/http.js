import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createHash,timingSafeEqual} from 'node:crypto';
import {axMiddleware,trustedRequest} from './bridge.js';
const host=process.env.AX_FACE_HOST||'127.0.0.1';
const port=Number(process.env.PORT||8080);
const live=process.env.AX_FACE_LIVE==='1';
const password=process.env.AX_FACE_PASSWORD||'';
const username=process.env.AX_FACE_USER||'operator';
const loopback=['127.0.0.1','::1','localhost'].includes(host);
const origin=process.env.AX_FACE_ORIGIN||'http://localhost:'+port;
if((live||!loopback)&&password.length<24)throw Error('Live or network mode requires AX_FACE_PASSWORD of at least 24 characters');
if(!loopback&&(!process.env.AX_FACE_ORIGIN||!origin.startsWith('https://')))throw Error('Network mode requires explicit HTTPS public origin and a trusted TLS reverse proxy');
if(new URL(origin).origin!==origin)throw Error('AX_FACE_ORIGIN must be an exact origin');
const root=resolve('dist');
await stat(resolve(root,'index.html'));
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
 if(password&&!timingSafeEqual(hash(req.headers.authorization||''),expected)){res.setHeader('WWW-Authenticate','Basic realm="AX Face", charset="UTF-8"');return send(res,401,'Authentication required')}
 if(req.headers.origin&&req.headers.origin!==origin)return send(res,403,'Cross-origin request rejected');
 if(req.headers['sec-fetch-site']==='cross-site')return send(res,403,'Cross-site request rejected');
 if(u.pathname.startsWith('/api/ax/')){
  if(req.method==='POST'&&(req.headers.origin!==origin||req.headers['x-ax-face']!=='local'))return send(res,403,JSON.stringify({error:'Origin and request header required'}),'application/json');
  req[trustedRequest]=true;return await axMiddleware(req,res,()=>send(res,404,'Not found'));
 }
 if(!['GET','HEAD'].includes(req.method))return send(res,405,'Method not allowed');
 const file=resolve(root,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
 if(!file.startsWith(root+sep)||!Object.hasOwn(mime,extname(file)))return send(res,404,'Not found');
 let body;try{body=await readFile(file)}catch{return send(res,404,'Not found')}
 if(u.pathname.startsWith('/assets/'))res.setHeader('Cache-Control','public, max-age=31536000, immutable');
 return send(res,200,req.method==='HEAD'?undefined:body,mime[extname(file)]);
 }catch{if(!res.headersSent)return send(res,500,'Request failed');res.end()}
});
server.requestTimeout=35000;server.headersTimeout=10000;server.maxHeadersCount=50;
server.listen(port,host,()=>console.info('AX Face listening on '+host+':'+port+' ('+(live?'live':'demo')+')'));
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),10000).unref()});
