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
