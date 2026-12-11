import {test,expect} from '@playwright/test';
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();await page.evaluate(()=>{location.hash='home'});});
test.afterEach(()=>expect(errors).toEqual([]));

test('Now Playing shows one panel at a time and tabs switch between them',async({page})=>{
  await page.locator('#expand-player').click();
  await expect(page.locator('#now-dialog')).toBeVisible();
  await expect(page.locator('#np-panel-lyrics')).toBeVisible();
  await expect(page.locator('#np-panel-upnext')).toBeHidden();
  await expect(page.locator('#np-panel-insights')).toBeHidden();
  await page.locator('#np-tab-insights').click();
  await expect(page.locator('#np-tab-insights')).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#np-panel-insights')).toBeVisible();
  await expect(page.locator('#np-panel-lyrics')).toBeHidden();
  await expect(page.locator('#insight-plays')).toBeVisible();
  await page.locator('#np-tab-insights').press('ArrowLeft');
  await expect(page.locator('#np-tab-upnext')).toBeFocused();
  await expect(page.locator('#np-panel-upnext')).toBeVisible();
});

test('Now Playing actions and tabs meet the 44px touch target',async({page})=>{
  await page.locator('#expand-player').click();
  await expect(page.locator('#now-dialog')).toBeVisible();
  const sizes=await page.evaluate(()=>[...document.querySelectorAll('#now-dialog .np-actions button, #now-dialog .np-tab')].filter(b=>b.offsetParent).map(b=>b.getBoundingClientRect().height));
  expect(sizes.length).toBeGreaterThan(3);
  for(const h of sizes)expect(h).toBeGreaterThanOrEqual(43.5);
});

test('on phones Now Playing fills the screen',async({page},info)=>{
  test.skip(!info.project.name.startsWith('mobile'),'phone layout only');
  await page.locator('#expand-player').click();
  await expect(page.locator('#now-dialog')).toBeVisible();
  const box=await page.locator('#now-dialog').boundingBox();
  const vp=page.viewportSize();
  expect(box.width).toBeGreaterThanOrEqual(vp.width-1);
  expect(box.height).toBeGreaterThanOrEqual(vp.height-1);
});
