import test from 'node:test';
import assert from 'node:assert/strict';
import {apiRequestAllowed,credentialsMatch,sessionCookie,readToken} from './auth.js';
test('credential comparison and secure cookie attributes',()=>{
 assert.equal(credentialsMatch('a','a'),true);assert.equal(credentialsMatch('a','b'),false);
 const token='a'.repeat(64);
 const cookie=sessionCookie(token,true);
 assert.match(cookie,/^__Host-ax_face_session=/);assert.match(cookie,/; Secure/);assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Lax/);
 assert.equal(readToken(cookie,true),token);assert.equal(readToken('ax_face_session='+token,true),null);
 assert.equal(readToken('__Host-ax_face_session='+token+'; __Host-ax_face_session='+token,true),null);
});
test('only same-origin mutations accepted, cross-site API fetch rejected',()=>{
 const origin='https://workspace-8080.app.github.dev';
 assert.equal(apiRequestAllowed({method:'POST',headers:{origin,'x-ax-face':'local','sec-fetch-site':'same-origin'}},origin),true);
 assert.equal(apiRequestAllowed({method:'POST',headers:{'x-ax-face':'local'}},origin),false);
 assert.equal(apiRequestAllowed({method:'GET',headers:{'sec-fetch-site':'cross-site'}},origin),false);
 assert.equal(apiRequestAllowed({method:'POST',headers:{origin:'https://other.example','x-ax-face':'local'}},origin),false);
});

test('derived Codespaces origin still rejects unrelated and sibling origins',async()=>{
 const {readConfig}=await import('./config.js');
 const c=readConfig({AX_FACE_USER:'ci',AX_FACE_PASSWORD:'x'.repeat(32),AX_FACE_ATESPACES:'ci',DATABASE_URL:'postgresql://ci@localhost/ci',CODESPACES:'true',CODESPACE_NAME:'current',GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:'app.github.dev',AX_FACE_ORIGIN:'http://localhost:8080'});
 const req=origin=>({method:'POST',headers:{origin,'x-ax-face':'local','sec-fetch-site':'same-origin'}});
 assert.equal(apiRequestAllowed(req('https://current-8080.app.github.dev'),c.origin),true);
 assert.equal(apiRequestAllowed(req('https://other-8080.app.github.dev'),c.origin),false);
 assert.equal(apiRequestAllowed(req('http://localhost:8080'),c.origin),false);
 assert.match(sessionCookie('a'.repeat(64),c.origin.startsWith('https://')),/; Secure/);
});

test('null or missing Origin requires same-origin metadata and exact client origin',()=>{
 const origin='https://workspace-8080.app.github.dev';
 const headers={'x-ax-face':'local','x-ax-face-origin':origin,'sec-fetch-site':'same-origin'};
 const check=h=>apiRequestAllowed({method:'POST',headers:h},origin);
 assert.equal(check({...headers,origin:'null'}),true);
 assert.equal(check(headers),true);
 assert.equal(check({...headers,origin:'null','sec-fetch-site':'cross-site'}),false);
 assert.equal(check({...headers,origin:'null','sec-fetch-site':'same-site'}),false);
 assert.equal(check({...headers,origin:'null','sec-fetch-site':undefined}),false);
 assert.equal(check({...headers,origin:'null','x-ax-face-origin':undefined}),false);
 assert.equal(check({...headers,origin:'null','x-ax-face-origin':'https://attacker.example'}),false);
 assert.equal(check({...headers,origin:'https://attacker.example'}),false);
});
