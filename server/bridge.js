import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec=promisify(execFile);
const live=process.env.AX_FACE_LIVE==='1';
const kinds=['tasks','workspaces','models','gateways'];
const singular={tasks:'task',workspaces:'workspace',models:'model',gateways:'gateway'};
export const validName=(s)=>typeof s==='string' && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s);
export function parseTable(raw,kind){
 const cols={tasks:['name','atespace','state','actor','age'],workspaces:['name','atespace','phase','repos','mcp'],models:['name','atespace','provider','model'],gateways:['name','atespace','rules']}[kind];
 if(!cols) throw new Error('Unknown resource');
 const lines=raw.trim().split(/\r?\n/);
 if(!/^NAME\s+ATESPACE\s/.test(lines[0])) throw new Error('Unexpected AX CLI table format');
 return lines.slice(1).filter(x=>x.trim()).map(line=>{
   const values=line.trim().split(/\s{2,}|\t+/);
   if(values.length!==cols.length) throw new Error('Unexpected AX CLI row; inspect installed version');
   return Object.fromEntries(cols.map((key,i)=>[key,values[i]]));
 });
}
export function commandFor(kind,action,name,space){
 if(!kinds.includes(kind)||!validName(space))throw new Error('Invalid resource or atespace');
 const base=['-a',space];
 if(action==='list')return [...base,'get',kind];
 if(!validName(name))throw new Error('Invalid resource name');
 if(action==='inspect')return [...base,'get',singular[kind],name];
 if(kind==='tasks'&&['resume','suspend'].includes(action))return [...base,action,'task',name];
 throw new Error('Unsupported action');
}
async function run(args){
 const {stdout}=await exec(process.env.AX_BINARY||'ax',args,{timeout:30000,maxBuffer:2*1024*1024,windowsHide:true});
 return stdout;
}
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
export async function axMiddleware(req,res,next){
 const url=new URL(req.url,'http://localhost');
 if(!url.pathname.startsWith('/api/ax/'))return next();
 // This bridge is intentionally local-only. Never expose it to a network.
 if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||! /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host||''))return reply(res,403,{error:'Local access only'});
 if(req.headers.origin && req.headers.origin!=='http://'+req.headers.host)return reply(res,403,{error:'Cross-origin request rejected'});
 if(url.pathname==='/api/ax/mode'&&req.method==='GET')return reply(res,200,{mode:live?'live':'demo'});
 if(!live)return reply(res,409,{error:'Live AX bridge is disabled'});
 const [, , ,kind,action,name]=url.pathname.split('/');
 const space=url.searchParams.get('atespace')||'default';
 if((['list','inspect'].includes(action)&&req.method!=='GET')||(['resume','suspend'].includes(action)&&(req.method!=='POST'||req.headers['x-ax-face']!=='local')))return reply(res,405,{error:'Method not allowed'});
 let args;try{args=commandFor(kind,action,name,space)}catch(e){return reply(res,400,{error:e.message})}
 try{const stdout=await run(args);return reply(res,200,action==='list'?{items:parseTable(stdout,kind)}:{output:stdout});}
 catch(e){return reply(res,502,{error:e.code==='ENOENT'?'AX CLI not installed or not on PATH':'AX command failed or output format differs. Check AX CLI and cluster context.',detail:String(e.stderr||e.message).slice(0,1200)});}
}