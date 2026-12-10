import {test,expect} from '@playwright/test';
test('dashboard, filtering, inspection, confirmation and theme',async({page})=>{
 await page.goto('/');await expect(page.getByText('Sandbox preview')).toBeVisible();
 await expect(page.getByRole('heading',{name:'Your agents. Your control.'})).toBeVisible();
 await page.getByRole('textbox',{name:'Search resources'}).fill('research-synthesis');
 await expect(page.getByRole('button',{name:'research-synthesis default'})).toBeVisible();
 await expect(page.getByRole('button',{name:'code-review default'})).toHaveCount(0);
 await page.getByRole('button',{name:'Inspect research-synthesis'}).click();
 await page.getByRole('button',{name:'Suspend',exact:true}).click();
 await page.getByRole('button',{name:'Confirm',exact:true}).click();
 await expect(page.getByRole('region',{name:'Resource inspector'}).getByText('Suspended',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Close inspector'}).click();
 await page.getByRole('button',{name:'Switch to dark mode'}).click();
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
 await page.reload();await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
});
test('mobile navigation',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 await page.getByRole('button',{name:'Toggle navigation'}).click();
 await page.getByRole('button',{name:'Workspaces',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Workspaces',exact:true})).toBeVisible();
});
test('API exposes demo mode and rejects live requests',async({request})=>{
 const r=await request.get('/api/ax/mode');expect(await r.json()).toEqual({mode:'demo',writable:true});
 expect((await request.get('/api/ax/tasks/list')).status()).toBe(409);
 expect((await request.post('/api/ax/tasks/resume/demo')).status()).toBe(403);
 expect((await request.get('/')).headers()['content-security-policy']).toContain("frame-ancestors 'none'");
});
