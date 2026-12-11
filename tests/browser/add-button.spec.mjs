import {test,expect} from '@playwright/test';
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();});
test.afterEach(()=>expect(errors).toEqual([]));

test('add music button appears only in the library',async({page})=>{
  await expect(page.locator('#library-add')).toHaveCount(1);
  await expect(page.locator('#library-add')).toHaveText('Add music');
  for(const route of ['home','search','playlists','queue','echo']){
    await page.evaluate(r=>{location.hash=r},route);
    await expect(page.locator('#'+route)).toBeVisible();
    await expect(page.getByRole('button',{name:'Add music'})).toBeHidden();
    await expect(page.getByRole('button',{name:'Import music'})).toHaveCount(0);
  }
  await page.evaluate(()=>{location.hash='library'});
  await expect(page.getByRole('button',{name:'Add music'})).toBeVisible();
});
