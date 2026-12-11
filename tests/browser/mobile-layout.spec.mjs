import {test,expect} from '@playwright/test';
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewportSize({width:375,height:812});await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();});
test.afterEach(()=>expect(errors).toEqual([]));

test('phone layout: no horizontal overflow and touch targets on every main page',async({page})=>{
  for(const route of ['home','library','search','playlists','queue','echo']){
    await page.evaluate(r=>{location.hash=r},route);
    await expect(page.locator('#'+route)).toBeVisible();
    const problems=await page.evaluate(()=>{
      const vw=document.documentElement.clientWidth;
      const scope=document.querySelector('section.page:not([hidden])');
      const shown=el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&!el.closest('[hidden]')};
      const overflow=[...scope.querySelectorAll('*')].filter(shown).filter(el=>!el.closest('.library-tabs')).filter(el=>el.getBoundingClientRect().right>vw+1).map(el=>el.tagName+'#'+el.id);
      const tabStrip=document.querySelector('.library-tabs');const tabsFit=!tabStrip||!scope.contains(tabStrip)||tabStrip.getBoundingClientRect().right<=vw+1;
      const small=[...scope.querySelectorAll('button,a,select')].filter(shown).filter(el=>el.getBoundingClientRect().height<44&&el.textContent.trim()).map(el=>(el.id||el.textContent.trim().slice(0,20)));
      return {overflow,small,scrollWide:document.documentElement.scrollWidth>vw,tabsFit};
    });
    expect(problems.overflow,route).toEqual([]);
    expect(problems.scrollWide,route).toBe(false);
    expect(problems.tabsFit,route).toBe(true);
    expect(problems.small,route).toEqual([]);
  }
});

test('phone form fields are 16px so iPhone does not zoom on focus',async({page})=>{
  await page.evaluate(()=>{location.hash='library'});
  for(const id of ['library-group','library-sort']){
    const size=await page.locator('#'+id).evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
    expect(size,id).toBeGreaterThanOrEqual(16);
  }
  await page.evaluate(()=>{location.hash='search'});
  expect(await page.locator('#query').evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
});
