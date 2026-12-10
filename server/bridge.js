import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
const exec=promisify(execFile);
const kinds=['tasks','workspaces','models','gateways'];
const singular={tasks:'task',workspaces:'workspace',models:'model',gateways:'gateway'};
export const validName=s=>typeof s==='string'&&/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s);
export function parseTable(raw,kind){
 const cols={tasks:['name','atespace','state','actor','age'],workspaces:['name','atespace','phase','repos','mcp'],models:['name','atespace','provider','model'],gateways:['name','atespace','rules']}[kind];
 if(!cols)throw Error('Unknown resource');
 const lines=raw.trim().split(/\r?\n/);
 if(!/^NAME\s+ATESPACE\s/.test(lines[0]))throw Error('Unexpected AX CLI table format');
 return lines.slice(1).filter(x=>x.trim()).map(line=>{
  const values=line.trim().split(/\s{2,}|\t+/);
  if(values.length!==cols.length)throw Error('Unexpected AX CLI row');
  return Object.fromEntries(cols.map((key,i)=>[key,values[i]]));
 });
}
export function commandFor(kind,action,name,space){
 if(!kinds.includes(kind)||!validName(space))throw Error('Invalid resource or atespace');
 const base=['-a',space];
 if(action==='list')return [...base,'get',kind];
 if(!validName(name))throw Error('Invalid resource name');
 if(action==='inspect')return [...base,'get',singular[kind],name];
 if(kind==='tasks'&&['resume','suspend'].includes(action))return [...base,action,'task',name];
 throw Error('Unsupported action');
}
let active=0;
async function run(args,timeout=30000){
 if(active>=8)throw Error('AX bridge busy');
 active++;
 try{return (await exec(process.env.AX_BINARY||'ax',args,{timeout,maxBuffer:2*1024*1024,windowsHide:true})).stdout}finally{active--}
}
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
async function body(req){
 let chunks=[],n=0;
 for await(const chunk of req){n+=chunk.length;if(n>65536){const e=Error('Request exceeds 64 KiB');e.status=413;throw e}chunks.push(chunk)}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{const e=Error('Invalid JSON');e.status=400;throw e}
}
export function validateDraft(v,space){
 return !!v&&validName(v.name)&&validName(v.workspace)&&typeof v.goal==='string'&&v.goal.trim().length>0&&v.goal.length<=16000&&typeof v.image==='string'&&v.image.trim().length>0&&v.image.length<=512&&typeof v.command==='string'&&v.command.trim().length>0&&v.command.length<=4096&&validName(space);
}
export function manifestFor(v,space){return {apiVersion:'ax.io/v1alpha1',kind:'Task',metadata:{name:v.name,atespace:space},spec:{profile:{image:v.image.trim()},commands:[v.command.trim()],goal:{text:v.goal},workspace:{name:v.workspace}}}}
export function createBridge({db,actor,spaces,writable}){
 return async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const path=url.pathname.slice('/api/ax/'.length);
  const space=url.searchParams.get('atespace');
  try{
   if(path==='configuration'&&req.method==='GET'){
    const pref=await db.preference(actor);
    return reply(res,200,{actor,spaces,writable,theme:pref?.theme||'light',atespace:spaces.includes(pref?.atespace)?pref.atespace:spaces[0]});
   }
   if(path==='preferences'&&req.method==='POST'){
    const v=await body(req);
    if(!v||!['light','dark'].includes(v.theme)||!spaces.includes(v.atespace))return reply(res,400,{error:'Invalid preferences'});
    await db.savePreference(actor,v.theme,v.atespace);return reply(res,200,{saved:true});
   }
   if(!spaces.includes(space))return reply(res,403,{error:'Atespace outside configured scope'});
   if(path==='audit'&&req.method==='GET')return reply(res,200,{items:await db.events(space)});
   if(path==='drafts'&&req.method==='GET')return reply(res,200,{items:await db.drafts(actor,space)});
   if(path==='drafts'&&req.method==='POST'){
    const v=await body(req);
    if(!validateDraft(v,space))return reply(res,400,{error:'Invalid task draft'});
    const manifest=manifestFor(v,space);
    await db.saveDraft(actor,space,v.name,manifest,randomUUID());
    return reply(res,201,{manifest});
   }
   if(path==='inventory'&&req.method==='GET'){
    await db.ready();
    let inventory;
    try{
     const lists=await Promise.all(kinds.map(async k=>parseTable(await run(commandFor(k,'list',null,space)),k)));
     if(lists.some(rows=>rows.some(row=>row.atespace!==space)))throw Error('Unexpected resource scope');
     inventory=Object.fromEntries(kinds.map((k,i)=>[k,lists[i]]));
    }catch{return reply(res,503,{error:'AX runtime unavailable or CLI response incompatible. No inventory returned.'})}
    const observedAt=await db.saveInventory(space,inventory);
    return reply(res,200,{inventory,observedAt});
   }
   const [kind,action,name,...rest]=path.split('/');
   if(rest.length||!['inspect','resume','suspend'].includes(action))return reply(res,404,{error:'Unknown route'});
   let args;try{args=commandFor(kind,action,name,space)}catch{return reply(res,400,{error:'Invalid resource or action'})}
   if(action==='inspect'&&req.method==='GET'){
    await db.ready();
    try{return reply(res,200,{output:await run(args)})}catch{return reply(res,503,{error:'AX resource unavailable'})}
   }
   if(action==='inspect'||req.method!=='POST')return reply(res,405,{error:'Method not allowed'});
   if(!writable)return reply(res,403,{error:'Live mutation disabled'});
   const id=randomUUID();
   // Commit intent before making any external change. A failed outcome write leaves a visible requested event.
   await db.audit(id,actor,space,action,name,'requested');
   let output;try{output=await run(args,120000)}catch{
    await db.audit(id,actor,space,action,name,'unknown');
    return reply(res,502,{error:'AX command not confirmed; inspect current task state before retrying',operationId:id});
   }
   try{await db.audit(id,actor,space,action,name,'accepted')}catch{return reply(res,503,{error:'AX accepted command but audit outcome could not be stored; reconcile before retrying',operationId:id})}
   return reply(res,200,{output,operationId:id});
  }catch(e){return reply(res,e.status||503,{error:e.status?e.message:'Persistent storage unavailable; operation not confirmed. Check PostgreSQL and reconcile before retrying.'})}
 };
}
