import test from 'node:test';
import assert from 'node:assert/strict';
import {hashPassword,verifyPassword,validPassword} from './accounts.js';
test('salted password hashing and strong replacement policy',async()=>{
 const a=await hashPassword('admin'),b=await hashPassword('admin');
 assert.notEqual(a,b);assert.equal(await verifyPassword('admin',a),true);assert.equal(await verifyPassword('wrong',a),false);
 assert.equal(validPassword('admin'),false);assert.equal(validPassword('new-long-credential'),true);
});
