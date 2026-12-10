import {test,expect} from '@playwright/test';
test('real DB and unavailable AX never show fabricated inventory',async({page})=>{
 await page.goto('/');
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
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 await page.getByRole('button',{name:'Toggle navigation'}).click();
 await page.getByRole('button',{name:'Activity',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Activity',exact:true})).toBeVisible();
 await expect(page.getByText('No recorded operations.',{exact:true})).toBeVisible();
});
test('API requires auth and scopes; unavailable runtime returns 503',async({request})=>{
 // Node fetch does not inherit Playwright's configured HTTP credentials.
 const endpoint='http://127.0.0.1:8080/api/ax/configuration';
 const unauth=await fetch(endpoint,{redirect:'manual'});
 expect(unauth.status).toBe(401);
 expect(unauth.headers.get('www-authenticate')).toContain('Basic');
 const invalid=await fetch(endpoint,{headers:{Authorization:'Basic '+Buffer.from('invalid:invalid').toString('base64')}});
 expect(invalid.status).toBe(401);
 const c=await request.get('/api/ax/configuration');expect(c.ok()).toBeTruthy();
 const space=(await c.json()).atespace;
 expect((await request.get('/api/ax/inventory?atespace='+space)).status()).toBe(503);
 expect((await request.get('/api/ax/inventory?atespace=not-authorized')).status()).toBe(403);
 expect((await request.post('/api/ax/tasks/resume/anything?atespace='+space)).status()).toBe(403);
 const readOnly=await request.post('/api/ax/tasks/resume/anything?atespace='+space,{headers:{Origin:'http://127.0.0.1:8080','X-AX-Face':'local'}});
 expect(readOnly.status()).toBe(403);expect((await readOnly.json()).error).toBe('Live mutation disabled');
 expect((await request.get('/')).headers()['content-security-policy']).toContain("frame-ancestors 'none'");
});

test('operator-created draft persists after browser reload',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'New task'}).click();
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
