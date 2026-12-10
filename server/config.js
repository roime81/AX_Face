import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {validName} from './bridge.js';

export function loadEnvironment(file=resolve('.env')){
 if(existsSync(file))process.loadEnvFile(file);
}
export function readConfig(env=process.env){
 const username=env.AX_FACE_USER||'admin';
 const password=env.AX_FACE_PASSWORD||'admin';
 const spaces=[...new Set((env.AX_FACE_ATESPACES||'').split(',').map(s=>s.trim()).filter(Boolean))];
 const host=env.AX_FACE_HOST||'127.0.0.1';
 const port=Number(env.PORT||8080);
 const errors=[];
 if(!/^[a-zA-Z0-9][a-zA-Z0-9_.@-]{0,127}$/.test(username))errors.push('AX_FACE_USER: enter a valid operator name');
 if(password!=='admin'&&(password.length<12||password.length>1024))errors.push('AX_FACE_PASSWORD: initial password must contain at least 12 characters');
 if(!spaces.length||!spaces.every(validName))errors.push('AX_FACE_ATESPACES: enter real lowercase AX atespaces separated by commas');
 if(!env.DATABASE_URL)errors.push('DATABASE_URL: PostgreSQL connection URL is required');
 else{try{const u=new URL(env.DATABASE_URL);if(!['postgres:','postgresql:'].includes(u.protocol))throw Error()}catch{errors.push('DATABASE_URL: expected a valid PostgreSQL URL')}}
 if(!Number.isInteger(port)||port<1||port>65535)errors.push('PORT: enter an integer from 1 to 65535');
 let forwarded='';
 if(env.CODESPACES==='true'){
  const name=env.CODESPACE_NAME||'',domain=env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN||'';
  if(/^[a-z0-9][a-z0-9-]*$/.test(name)&&/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/.test(domain))forwarded='https://'+name+'-'+port+'.'+domain;
  else if(!env.AX_FACE_ORIGIN)errors.push('Codespaces forwarding variables missing; set AX_FACE_ORIGIN explicitly');
 }
 // The current Codespace's trusted environment is authoritative. A stale .env or
 // exported localhost URL from a previous install must not override forwarding.
 // Explicit custom origins remain possible outside Codespaces, or by deliberate opt-in.
 if(env.AX_FACE_ORIGIN_MODE&&!['auto','explicit'].includes(env.AX_FACE_ORIGIN_MODE))errors.push('AX_FACE_ORIGIN_MODE: expected auto or explicit');
 if(env.AX_FACE_ORIGIN_MODE==='explicit'&&!env.AX_FACE_ORIGIN)errors.push('Explicit origin mode requires AX_FACE_ORIGIN');
 const origin=(env.AX_FACE_ORIGIN_MODE==='explicit'?env.AX_FACE_ORIGIN:forwarded||env.AX_FACE_ORIGIN)||'http://127.0.0.1:'+port;
 const ignoredOrigin=!!(forwarded&&env.AX_FACE_ORIGIN&&env.AX_FACE_ORIGIN!==origin);
 try{const u=new URL(origin);if(u.origin!==origin||!['http:','https:'].includes(u.protocol))throw Error()}catch{errors.push('AX_FACE_ORIGIN: enter an exact HTTP(S) origin without a trailing slash')}
 if(!['127.0.0.1','::1','localhost'].includes(host)&&(!env.AX_FACE_ORIGIN||!origin.startsWith('https://')))errors.push('Network mode: explicit HTTPS AX_FACE_ORIGIN and a trusted TLS proxy are required');
 if(env.AX_FACE_WRITE&&!['0','1'].includes(env.AX_FACE_WRITE))errors.push('AX_FACE_WRITE: expected 0 or 1');
 if(env.AX_FACE_DB_MODE&&!['compose','external'].includes(env.AX_FACE_DB_MODE))errors.push('AX_FACE_DB_MODE: expected compose or external');
 if(errors.length)throw Error('AX Face configuration required:\n- '+errors.join('\n- ')+'\nRun bash install.sh (first setup) or bash configure.sh, then bash start.sh.');
 const localOrigin=['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname);
 const bootstrapAllowed=env.AX_FACE_ALLOW_BOOTSTRAP==='1'||(['127.0.0.1','::1','localhost'].includes(host)&&(localOrigin||origin===forwarded));
 return {username,password,spaces,host,port,origin,forwarded,ignoredOrigin,bootstrapAllowed,writable:env.AX_FACE_WRITE==='1',databaseUrl:env.DATABASE_URL,dbMode:env.AX_FACE_DB_MODE||'external'};
}
