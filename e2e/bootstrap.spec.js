import {test,expect} from '@playwright/test';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
test('fresh database defaults to admin and enforces replacement credentials',async({page})=>{
 test.skip(!process.env.CI,'Only run isolated bootstrap test in disposable CI database');
 const schema='bootstrap_'+randomUUID().replaceAll('-','');
 const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
 const url=new URL(process.env.DATABASE_URL);url.searchParams.set('options','-c search_path='+schema);
 const origin='http://127.0.0.1:8081';
 const headers={Origin:origin,'X-AX-Face':'local'};
 let child;
 try{
  await pool.query('CREATE SCHEMA '+schema);
  child=spawn(process.execPath,['server/http.js'],{env:{...process.env,DATABASE_URL:url.toString(),PORT:'8081',AX_FACE_HOST:'127.0.0.1',AX_FACE_ORIGIN:origin,AX_FACE_ORIGIN_MODE:'explicit',AX_FACE_USER:'',AX_FACE_PASSWORD:'',AX_FACE_ATESPACES:'ci-space',AX_BINARY:'/nonexistent/ax'},stdio:'ignore'});
  await expect.poll(async()=>{try{return (await fetch(origin+'/healthz')).status}catch{return 0}},{timeout:15000}).toBe(200);
  await page.goto(origin);
  await page.getByLabel('Username',{exact:true}).fill('admin');
  await page.getByLabel('Password',{exact:true}).fill('admin');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Change administrator credentials'})).toBeVisible();
  const denied=await page.request.get(origin+'/api/ax/configuration');
  expect(denied.status()).toBe(403);expect((await denied.json()).code).toBe('PASSWORD_CHANGE_REQUIRED');
  await page.reload();
  await expect(page.getByRole('heading',{name:'Change administrator credentials'})).toBeVisible();
  await page.getByLabel('New username',{exact:true}).fill('private-ci-admin');
  await page.getByLabel('Current password',{exact:true}).fill('admin');
  await page.getByLabel('New password',{exact:true}).fill('ci-strong-bootstrap-password');
  await page.getByLabel('Confirm new password',{exact:true}).fill('ci-strong-bootstrap-password');
  await page.getByRole('button',{name:'Save credentials'}).click();
  await expect(page.getByRole('heading',{name:'Sign in to AX Face'})).toBeVisible();
  const old=await page.request.post(origin+'/api/auth/login',{headers,data:{username:'admin',password:'admin'}});expect(old.status()).toBe(401);
  await page.getByLabel('Username',{exact:true}).fill('private-ci-admin');
  await page.getByLabel('Password',{exact:true}).fill('ci-strong-bootstrap-password');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Mission control',exact:true})).toBeVisible();
  const account=(await pool.query('SELECT username,password_hash,must_change FROM '+schema+'.ax_face_account')).rows[0];
  expect(account.username).toBe('private-ci-admin');expect(account.password_hash).toMatch(/^scrypt\$/);expect(account.must_change).toBe(false);
 }finally{
  if(child&&child.exitCode===null&&child.signalCode===null){await new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM')})}
  await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await pool.end();
 }
});
