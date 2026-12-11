import {test,expect} from '@playwright/test';
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));});
test.afterEach(()=>expect(errors).toEqual([]));

test('manifest is linked, valid and its icons load',async({page,request})=>{
  await page.goto('/apps/web/');
  await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href','./manifest.webmanifest');
  const res=await request.get('/apps/web/manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const m=await res.json();
  expect(m.name).toBe('PlayGo Music');
  expect(m.display).toBe('standalone');
  expect(m.start_url).toBe('./');
  expect(m.icons.some(i=>i.sizes==='192x192')).toBe(true);
  expect(m.icons.some(i=>i.sizes==='512x512'&&i.purpose==='maskable')).toBe(true);
  for(const icon of m.icons){const r=await request.get('/apps/web/'+icon.src.replace('./',''));expect(r.ok(),icon.src).toBe(true);}
});

test('service worker controls the page and the shell works offline',async({page,context})=>{
  await page.goto('/apps/web/');
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(()=>page.evaluate(()=>navigator.serviceWorker.controller!==null)).toBe(true);
  await expect(page.locator('#library-add')).toBeEnabled();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#home')).toBeVisible();
  await expect(page.locator('#offline-banner')).toBeVisible();
  await expect(page.locator('#offline-banner')).toContainText('You are offline');
  await context.setOffline(false);
  await expect(page.locator('#notice')).toHaveText('Back online.');
});
