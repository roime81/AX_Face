import {randomBytes} from 'node:crypto';
import {existsSync,lstatSync,readFileSync,writeFileSync,renameSync,chmodSync,unlinkSync} from 'node:fs';
import {resolve} from 'node:path';
import {parseEnv} from 'node:util';
import {createInterface} from 'node:readline/promises';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {readConfig,loadEnvironment} from '../server/config.js';

const secret=()=>randomBytes(32).toString('hex');
export function planSetup(fileValues={},environment={},answers={},generate=secret){
 const effective={...fileValues,...environment};
 // External environment overrides are respected, never copied into the secret file.
 const updates={};
 const put=(key,value)=>{if(!effective[key]){updates[key]=String(value);effective[key]=String(value)}};
 put('AX_FACE_USER',answers.username||'');
 put('AX_FACE_ATESPACES',answers.spaces||'');
 put('AX_FACE_PASSWORD',generate());
 put('AX_FACE_WRITE','0');
 const mode=effective.AX_FACE_DB_MODE||(effective.DATABASE_URL?'external':'compose');
 put('AX_FACE_DB_MODE',mode);
 if(mode==='compose'){
  put('POSTGRES_DB','axface');put('POSTGRES_USER','axface');put('POSTGRES_PORT','5432');put('POSTGRES_PASSWORD',generate());
  const p=Number(effective.POSTGRES_PORT);
  if(!Number.isInteger(p)||p<1||p>65535)throw Error('POSTGRES_PORT must be a valid TCP port');
  // Compose interpolates dollar signs; reject ambiguity rather than silently changing existing credentials.
  if([effective.POSTGRES_DB,effective.POSTGRES_USER,effective.POSTGRES_PASSWORD].some(v=>/[\r\n]/.test(v)))throw Error('PostgreSQL Compose credentials must not contain line breaks');
  if(effective.POSTGRES_PASSWORD.includes('$'))throw Error('Compose password contains a dollar sign; use an explicitly configured external DATABASE_URL or a Compose-safe password without rotating an existing database inadvertently');
  const url='postgresql://'+encodeURIComponent(effective.POSTGRES_USER)+':'+encodeURIComponent(effective.POSTGRES_PASSWORD)+'@127.0.0.1:'+p+'/'+encodeURIComponent(effective.POSTGRES_DB);
  if(effective.DATABASE_URL&&effective.DATABASE_URL!==url)throw Error('DATABASE_URL does not match Compose configuration; preserve existing credentials and set AX_FACE_DB_MODE=external if managing PostgreSQL separately');
  put('DATABASE_URL',url);
 }else if(mode==='external'&&!effective.DATABASE_URL)throw Error('Set DATABASE_URL for external PostgreSQL before running configure.sh');
 readConfig(effective);
 return {updates,effective};
}
export function appendConfig(previous,updates){
 // New values are generated or validated; do not reserialize existing manually managed values.
 const lines=Object.entries(updates).map(([k,v])=>{
  if(!/^[A-Z_][A-Z0-9_]*$/.test(k)||typeof v!=='string'||/[\r\n\x00]/.test(v)||v.includes("'"))throw Error('Cannot safely persist '+k+'; set it in .env manually');
  return k+"='"+v+"'";
 });
 return lines.length?previous.replace(/\s*$/,'')+(previous.trim()?'\n\n':'')+'# AX Face installation configuration\n'+lines.join('\n')+'\n':previous;
}
function privateFile(path,previous,updates){
 const content=appendConfig(previous,updates);
 if(content===previous){if(existsSync(path))chmodSync(path,0o600);return}
 const temporary=path+'.'+randomBytes(8).toString('hex')+'.tmp';
 try{writeFileSync(temporary,content,{mode:0o600,flag:'wx'});renameSync(temporary,path);chmodSync(path,0o600)}
 finally{if(existsSync(temporary))unlinkSync(temporary)}
}
function command(exe,args,{quiet=false,timeout=120000}={}){
 return spawnSync(exe,args,{stdio:quiet?'ignore':'inherit',timeout,env:process.env});
}
async function configure(){
 const file=resolve('.env');
 if(existsSync(file)&&!lstatSync(file).isFile())throw Error('.env must be a regular file, not a symlink');
 const previous=existsSync(file)?readFileSync(file,'utf8'):'';
 const existing=parseEnv(previous);
 const current={...existing,...process.env};
 const answers={};
 if(!current.AX_FACE_USER||!current.AX_FACE_ATESPACES){
  if(!process.stdin.isTTY)throw Error('Interactive setup requires a terminal. Set AX_FACE_USER and AX_FACE_ATESPACES in .env or the environment for unattended setup.');
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try{
   if(!current.AX_FACE_USER){
    const suggested=process.env.GITHUB_USER||process.env.USER||'';
    answers.username=(await rl.question('AX Face operator name'+(suggested?' ['+suggested+']':'')+': ')).trim()||suggested;
   }
   if(!current.AX_FACE_ATESPACES)answers.spaces=(await rl.question('Authorized AX atespaces (comma-separated; enter default only if that is your real atespace): ')).trim();
  }finally{rl.close()}
 }
 const {updates,effective}=planSetup(existing,process.env,answers);
 privateFile(file,previous,updates);
 const config=readConfig(effective);
 console.log('Configuration saved to .env (owner-only permissions). Existing non-empty values retained.');
 console.log('Operator: '+config.username+' | Atespaces: '+config.spaces.join(', ')+' | '+(config.writable?'Write enabled':'Read-only AX'));
 if(config.ignoredOrigin)console.warn('Ignoring stale AX_FACE_ORIGIN; current Codespaces HTTPS URL takes precedence.');
 console.log('Browser URL: '+config.origin);
 console.log('Find the generated login password privately in .env (AX_FACE_PASSWORD); never share or commit this file. Environment-managed credentials remain in your secret store.');
}
async function prepare({startDatabase=false}={}){
 loadEnvironment();
 const cfg=readConfig();
 if(startDatabase&&cfg.dbMode==='compose'){
  console.log('Starting PostgreSQL with the existing persistent volume...');
  const r=command('docker',['compose','up','-d','--wait','--wait-timeout','90','postgres']);
  if(r.status!==0)throw Error('PostgreSQL Compose startup failed. Check Docker, docker compose ps, and existing database credentials. Do not delete the volume.');
 }
 const {createStore}=await import('../server/db.js');
 const db=createStore(cfg.databaseUrl);
 try{await db.ready();console.log('PostgreSQL connection verified.')}catch{throw Error('PostgreSQL connection failed. Check DATABASE_URL, database readiness and existing credentials; no fallback storage is used.')}finally{await db.close()}
 const cli=process.env.AX_BINARY||'ax';
 const failed=[];
 for(const space of cfg.spaces){
  const r=command(cli,['-a',space,'get','tasks'],{quiet:true,timeout:20000});
  if(r.status!==0)failed.push(space);
 }
 if(failed.length)console.warn('AX runtime unavailable for: '+failed.join(', ')+'. The console will report unavailable; install/configure the real AX CLI and cluster before executing tasks.');
 else console.log('AX task inventory command succeeded for every configured atespace.');
 if(cfg.forwarded){
  console.log('Codespaces: keep forwarded port '+cfg.port+' PRIVATE. Open the HTTPS address shown below via the Ports tab.');
  console.log('To set private visibility after forwarding: gh codespace ports visibility '+cfg.port+':private -c '+process.env.CODESPACE_NAME);
 }
 if(cfg.ignoredOrigin)console.warn('Ignoring stale AX_FACE_ORIGIN; current Codespaces HTTPS URL takes precedence.');
 console.log('Browser URL: '+cfg.origin);
}
async function main(){
 const action=process.argv[2];
 if(action==='configure')await configure();
 else if(action==='prepare')await prepare({startDatabase:true});
 else if(action==='doctor')await prepare();
 else throw Error('Usage: node scripts/setup.js configure|prepare|doctor');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(e=>{console.error(e.message);process.exitCode=1});
