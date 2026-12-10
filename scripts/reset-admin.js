import {loadEnvironment,readConfig} from '../server/config.js';
import {createStore} from '../server/db.js';
import {hashPassword,DEFAULT_USER,DEFAULT_PASSWORD} from '../server/accounts.js';
async function main(){
 if(process.argv[2]!=='--confirm')throw Error('Stop AX Face first. Run npm run reset-admin -- --confirm to reset the existing single operator to admin / admin. Existing sessions will be revoked; data will be preserved.');
 loadEnvironment();const config=readConfig();
 if(!config.bootstrapAllowed)throw Error('Default credentials may only be reset for private local bootstrap.');
 const db=createStore(config.databaseUrl);
 try{
  await db.migrate();const account=await db.account();const hash=await hashPassword(DEFAULT_PASSWORD);
  if(!account)await db.initializeAccount(config.username,hash,true);
  const existing=await db.account();
  if(!await db.rotateAccount(existing.credential_version,DEFAULT_USER,hash,true))throw Error('Account changed concurrently; retry after stopping the server.');
  console.log('Administrator reset to admin / admin. Start AX Face privately and change the credentials immediately. Database records preserved; previous sessions revoked.');
 }finally{await db.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
