import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from './db.js';
test('DATABASE_URL is mandatory',()=>assert.throws(()=>createStore('')));
test('real PostgreSQL persists settings, drafts, inventory and audit across connection restart',{skip:!process.env.DATABASE_URL},async()=>{
 const actor=randomUUID(),space='ci-'+randomUUID().slice(0,8),id=randomUUID();
 let db=createStore(process.env.DATABASE_URL);
 try{
  await db.migrate();await db.savePreference(actor,'dark',space);
  await db.saveInventory(space,{tasks:[],workspaces:[],models:[],gateways:[]});
  await db.saveDraft(actor,space,'test-only',{kind:'Task'},id);
  await db.audit(id,actor,space,'resume','test-only','requested');
  await db.close();db=createStore(process.env.DATABASE_URL);
  assert.deepEqual(await db.preference(actor),{theme:'dark',atespace:space});
  assert.deepEqual((await db.inventory(space)).inventory,{tasks:[],workspaces:[],models:[],gateways:[]});
  assert.equal((await db.drafts(actor,space))[0].name,'test-only');
  const events=await db.events(space);assert.equal(events.length,2);assert.equal(events[0].outcome,'requested');
  assert.deepEqual(await db.drafts('other-user',space),[]);
 }finally{await db.close()}
});

test('session survives database reconnect, expiry and revocation',{skip:!process.env.DATABASE_URL},async()=>{
 const hash=randomUUID(),expired=randomUUID();let db=createStore(process.env.DATABASE_URL);
 try{await db.migrate();await db.createSession(hash,'ci-operator',3600);await db.createSession(expired,'ci-operator',-1);await db.close();db=createStore(process.env.DATABASE_URL);
 assert.equal((await db.session(hash)).actor,'ci-operator');assert.equal(await db.session(expired),null);
 await db.revokeSession(hash);assert.equal(await db.session(hash),null);
 }finally{await db.close()}
});
