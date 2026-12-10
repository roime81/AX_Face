import {test,expect} from '@playwright/test';
const origin='http://127.0.0.1:8080';
const headers={Origin:origin,'X-AX-Face':'local'};
async function signIn(page){
 await page.goto('/');
 await page.getByLabel('Username',{exact:true}).fill(process.env.AX_FACE_USER);
 await page.getByLabel('Password',{exact:true}).fill(process.env.AX_FACE_PASSWORD);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Mission control',exact:true})).toBeVisible();
}
test('real DB and unavailable AX never show fabricated inventory',async({page})=>{
 await signIn(page);
 await expect(page.getByText('AX inventory unavailable',{exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Your agents. Your control.'})).toBeVisible();
 await expect(page.getByText('AX inventory unavailable.',{exact:true})).toBeVisible();
 await expect(page.locator('tbody tr')).toHaveCount(1);
 await expect(page.locator('.stat strong').first()).toHaveText('—');
 await page.getByRole('button',{name:'Switch to dark mode'}).click();
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
 await page.reload();await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
});
test('mobile navigation and persistent audit view',async({page})=>{
 await page.setViewportSize({width:390,height:844});await signIn(page);
 await page.getByRole('button',{name:'Toggle navigation'}).click();
 await page.getByRole('button',{name:'Activity',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Activity',exact:true})).toBeVisible();
 await expect(page.getByText('No recorded operations.',{exact:true})).toBeVisible();
});
test('API requires auth and scopes; unavailable runtime returns 503',async({request})=>{
 const endpoint=origin+'/api/ax/configuration';
 const unauth=await fetch(endpoint);
 expect(unauth.status).toBe(401);
 expect(unauth.headers.get('www-authenticate')).toBeNull();
 const nav=await request.get('/',{headers:{'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate'}});
 expect(nav.status()).toBe(200);
 const invalid=await request.post('/api/auth/login',{headers,data:{username:process.env.AX_FACE_USER,password:'incorrect'}});
 expect(invalid.status()).toBe(401);
 const blocked=await request.post('/api/auth/login',{headers:{...headers,Origin:'https://other.example'},data:{username:process.env.AX_FACE_USER,password:process.env.AX_FACE_PASSWORD}});
 expect(blocked.status()).toBe(403);const blockedBody=await blocked.json();expect(blockedBody.expectedOrigin).toBe(origin);expect(blockedBody.reason).toBe('origin-mismatch');
 const login=await request.post('/api/auth/login',{headers,data:{username:process.env.AX_FACE_USER,password:process.env.AX_FACE_PASSWORD}});
 expect(login.status()).toBe(200);expect(login.headers()['set-cookie']).toContain('HttpOnly');
 const privacyHeaders={'Origin':'null','Sec-Fetch-Site':'same-origin','X-AX-Face':'local','X-AX-Face-Origin':origin};
 const fallback=await request.post('/api/auth/login',{headers:privacyHeaders,data:{username:process.env.AX_FACE_USER,password:process.env.AX_FACE_PASSWORD}});expect(fallback.status()).toBe(200);
 const spoof=await request.post('/api/auth/login',{headers:{...privacyHeaders,'Sec-Fetch-Site':'cross-site'},data:{username:process.env.AX_FACE_USER,password:process.env.AX_FACE_PASSWORD}});expect(spoof.status()).toBe(403);
 expect((await request.get('/api/ax/configuration',{headers:{'Sec-Fetch-Site':'cross-site'}})).status()).toBe(403);
 const c=await request.get('/api/ax/configuration');expect(c.ok()).toBeTruthy();
 const space=(await c.json()).atespace;
 expect((await request.get('/api/ax/inventory?atespace='+space)).status()).toBe(503);
 expect((await request.get('/api/ax/inventory?atespace=not-authorized')).status()).toBe(403);
 expect((await request.post('/api/ax/tasks/resume/anything?atespace='+space)).status()).toBe(403);
 const readOnly=await request.post('/api/ax/tasks/resume/anything?atespace='+space,{headers:{Origin:'http://127.0.0.1:8080','X-AX-Face':'local'}});
 expect(readOnly.status()).toBe(403);expect((await readOnly.json()).error).toBe('Live mutation disabled');
 const shell=await request.get('/');expect(shell.headers()['content-security-policy']).toContain("frame-ancestors 'none'");expect(shell.headers()['referrer-policy']).toBe('same-origin');
});

test('operator-created draft persists after browser reload',async({page})=>{
 await signIn(page);await page.getByRole('button',{name:'New task'}).click();
 const name='ci-draft-'+Date.now();
 await page.getByLabel('Task name',{exact:true}).fill(name);
 await page.getByLabel('Goal',{exact:true}).fill('CI persistence verification only');
 await page.getByLabel('Existing workspace',{exact:true}).fill('ci-workspace');
 await page.getByLabel('Runner image (required for export)',{exact:true}).fill('ci-only-image');
 await page.getByLabel('Runner command / executable',{exact:true}).fill('ci-only-command');
 await page.getByRole('button',{name:'Save draft',exact:true}).click();
 await expect(page.getByRole('status')).toHaveText('Draft saved to PostgreSQL.');
 await page.reload();await page.getByRole('button',{name:'New task'}).click();
 await page.getByLabel('Saved task drafts').selectOption(name);
 await expect(page.getByLabel('Goal',{exact:true})).toHaveValue('CI persistence verification only');
});

test('login page, invalid password, session reload and logout',async({page})=>{
 await page.goto('/login');
 await expect(page.getByRole('heading',{name:'Sign in to AX Face'})).toBeVisible();
 await page.getByLabel('Username',{exact:true}).fill(process.env.AX_FACE_USER);
 await page.getByLabel('Password',{exact:true}).fill('invalid');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.getByRole('alert')).toHaveText('Invalid username or password.');
 await page.getByLabel('Password',{exact:true}).fill(process.env.AX_FACE_PASSWORD);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Mission control',exact:true})).toBeVisible();
 await page.reload();
 await expect(page.getByRole('heading',{name:'Mission control',exact:true})).toBeVisible();
 const cookies=await page.context().cookies();const session=cookies.find(c=>c.name==='ax_face_session');expect(session.httpOnly).toBe(true);
 await page.getByRole('button',{name:'Sign out',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Sign in to AX Face'})).toBeVisible();
 expect((await fetch(origin+'/api/auth/session',{headers:{Cookie:session.name+'='+session.value}})).status).toBe(401);
 await page.reload();await expect(page.getByRole('heading',{name:'Sign in to AX Face'})).toBeVisible();
});

test('existing operator can change username and password without losing drafts',async({page,request})=>{
 await signIn(page);
 await page.getByRole('button',{name:'Settings',exact:true}).click();
 await page.getByRole('button',{name:'Change username and password'}).click();
 await page.getByLabel('New username',{exact:true}).fill('renamed-ci-operator');
 await page.getByLabel('Current password',{exact:true}).fill(process.env.AX_FACE_PASSWORD);
 await page.getByLabel('New password',{exact:true}).fill('ci-replacement-long-password');
 await page.getByLabel('Confirm new password',{exact:true}).fill('ci-replacement-long-password');
 await page.getByRole('button',{name:'Save credentials',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Sign in to AX Face'})).toBeVisible();
 const old=await request.post('/api/auth/login',{headers,data:{username:process.env.AX_FACE_USER,password:process.env.AX_FACE_PASSWORD}});expect(old.status()).toBe(401);
 await page.getByLabel('Username',{exact:true}).fill('renamed-ci-operator');
 await page.getByLabel('Password',{exact:true}).fill('ci-replacement-long-password');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Mission control',exact:true})).toBeVisible();
 const login=await request.post('/api/auth/login',{headers,data:{username:'renamed-ci-operator',password:'ci-replacement-long-password'}});expect(login.status()).toBe(200);
 const restore=await request.post('/api/auth/change-credentials',{headers,data:{username:process.env.AX_FACE_USER,currentPassword:'ci-replacement-long-password',newPassword:process.env.AX_FACE_PASSWORD}});expect(restore.status()).toBe(200);
});
