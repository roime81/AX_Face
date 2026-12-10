import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(scrypt);
export const DEFAULT_USER='admin',DEFAULT_PASSWORD='admin';
export const validUsername=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.@-]{0,127}$/.test(v);
export const validPassword=v=>typeof v==='string'&&v.length>=12&&v.length<=1024&&v.toLowerCase()!=='admin';
export async function hashPassword(password){
 const salt=randomBytes(16).toString('hex');
 const hash=await derive(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return 'scrypt$'+salt+'$'+hash.toString('hex');
}
export async function verifyPassword(password,encoded){
 if(typeof password!=='string'||password.length>1024||!/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(encoded||''))return false;
 const [,salt,hash]=encoded.split('$');
 const candidate=await derive(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 return timingSafeEqual(candidate,Buffer.from(hash,'hex'));
}
export async function initializeAccount(db,config){
 const existing=await db.account();
 if(existing)return existing;
 const username=config.username||DEFAULT_USER,password=config.password||DEFAULT_PASSWORD;
 const mustChange=password===DEFAULT_PASSWORD||password.length<12;
 if(mustChange&&!config.bootstrapAllowed)throw Error('Default admin bootstrap is restricted to local/private setup. Set a strong initial AX_FACE_PASSWORD before network deployment.');
 return await db.initializeAccount(username,await hashPassword(password),mustChange);
}
