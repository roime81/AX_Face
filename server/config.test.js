import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEnv} from 'node:util';
import {readConfig} from './config.js';
import {planSetup,appendConfig} from '../scripts/setup.js';
const base={AX_FACE_USER:'ci-operator',AX_FACE_PASSWORD:'x'.repeat(32),AX_FACE_ATESPACES:'test-space',DATABASE_URL:'postgresql://ci@127.0.0.1/ci'};
test('missing settings produce actionable diagnostics',()=>assert.throws(()=>readConfig({}),/bash install\.sh/));
test('Codespaces selects exact forwarded HTTPS origin and loopback listener',()=>{
 const c=readConfig({...base,CODESPACES:'true',CODESPACE_NAME:'ci-workspace',GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:'app.github.dev'});
 assert.equal(c.origin,'https://ci-workspace-8080.app.github.dev');assert.equal(c.host,'127.0.0.1');assert.equal(c.writable,false);
 assert.equal(readConfig({...base,AX_FACE_ORIGIN:'https://private.example',AX_FACE_HOST:'0.0.0.0'}).origin,'https://private.example');
 assert.throws(()=>readConfig({...base,AX_FACE_HOST:'0.0.0.0'}),/Network mode/);
});
test('first install creates bootstrap credentials and a random persistent database password',()=>{
 const a=planSetup({}, {}, {username:'ci-user',spaces:'ci-space'});
 assert.equal(a.effective.AX_FACE_DB_MODE,'compose');
 assert.equal(a.updates.AX_FACE_PASSWORD,'admin');assert.match(a.updates.POSTGRES_PASSWORD,/^[a-f0-9]{64}$/);
 assert.notEqual(a.updates.POSTGRES_PASSWORD,a.updates.AX_FACE_PASSWORD);
 assert.equal(new URL(a.updates.DATABASE_URL).password,a.updates.POSTGRES_PASSWORD);
 const parsed=parseEnv(appendConfig('',a.updates));
 assert.equal(parsed.DATABASE_URL,a.updates.DATABASE_URL);
 const again=planSetup(parsed,{},{});
 assert.deepEqual(again.updates,{});
});
test('partial existing .env preserves its database password and uses explicit atespace',()=>{
 const previous="POSTGRES_USER=axface\nPOSTGRES_DB=axface\nPOSTGRES_PASSWORD=keep-existing\nAX_FACE_USER=\n";
 const p=planSetup(parseEnv(previous),{},{username:'operator',spaces:'real-space'});
 const after=parseEnv(appendConfig(previous,p.updates));
 assert.equal(after.POSTGRES_PASSWORD,'keep-existing');assert.equal(after.AX_FACE_USER,'operator');assert.equal(after.AX_FACE_ATESPACES,'real-space');
});
test('external secret store is not copied into generated file; mismatched DB is rejected',()=>{
 const p=planSetup({},base,{});
 assert.equal(p.effective.AX_FACE_DB_MODE,'external');assert.equal(p.updates.DATABASE_URL,undefined);assert.equal(p.updates.AX_FACE_PASSWORD,undefined);
 assert.throws(()=>planSetup({...base,AX_FACE_DB_MODE:'compose'},{},{}),/does not match/);
});

test('current Codespaces origin overrides stale localhost and previous Codespace URLs',()=>{
 const cs={...base,CODESPACES:'true',CODESPACE_NAME:'current-workspace',GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:'app.github.dev'};
 for(const AX_FACE_ORIGIN of ['http://127.0.0.1:8080','http://localhost:8080','https://old-workspace-8080.app.github.dev']){
  const c=readConfig({...cs,AX_FACE_ORIGIN});assert.equal(c.origin,'https://current-workspace-8080.app.github.dev');assert.equal(c.ignoredOrigin,true);
 }
 const explicit=readConfig({...cs,AX_FACE_ORIGIN:'https://private.example',AX_FACE_ORIGIN_MODE:'explicit'});assert.equal(explicit.origin,'https://private.example');
});

test('admin bootstrap is limited to loopback or current private Codespace setup unless explicitly opted in',()=>{
 const {AX_FACE_USER,AX_FACE_PASSWORD,...rest}=base;
 const local=readConfig(rest);assert.equal(local.username,'admin');assert.equal(local.password,'admin');assert.equal(local.bootstrapAllowed,true);
 assert.equal(readConfig({...rest,AX_FACE_ORIGIN:'https://private.example',AX_FACE_HOST:'0.0.0.0'}).bootstrapAllowed,false);
 assert.equal(readConfig({...rest,AX_FACE_ORIGIN:'http://other.example'}).bootstrapAllowed,false);
});
