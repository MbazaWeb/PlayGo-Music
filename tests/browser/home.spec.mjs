import {test,expect} from '@playwright/test';
function wav(name,hz=440){const rate=8000,n=rate*2,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*9000),44+2*i);return {name,mimeType:'audio/wav',buffer:b}}
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();});
test.afterEach(()=>expect(errors).toEqual([]));
test('homepage shows playlists, artists and albums from local data only',async({page})=>{
 await expect(page.locator('#home-artists .empty')).toHaveCount(1);
 await page.locator('#files').setInputFiles([wav('Tone one.wav'),wav('Tone two.wav',660)]);
 await expect(page.locator('#library-local .track')).toHaveCount(2);
 await page.locator('[data-nav=home]').click();
 await expect(page.locator('#home-artists .home-tile')).toHaveCount(1);
 await expect(page.locator('#home-albums .home-tile')).toHaveCount(1);
 await expect(page.locator('#home-playlists .empty')).toHaveCount(1);
 await page.locator('#home-albums .home-tile').first().click();
 await expect(page.locator('#library')).toBeVisible();
 await expect(page.locator('#library-group')).toHaveValue('album');
});
test('homepage leaves recently added in the library',async({page})=>{
 await page.locator('#files').setInputFiles([wav('First import.wav'),wav('Second import.wav',660)]);
 await expect(page.locator('#library-local .track')).toHaveCount(2);
 await page.locator('[data-nav=home]').click();
 await expect(page.locator('#home').getByRole('heading',{name:'Recently added'})).toHaveCount(0);
 await page.reload();
 await expect(page.locator('#library-add')).toBeEnabled();
 await expect(page.locator('#home').getByRole('heading',{name:'Recently added'})).toHaveCount(0);
});
test('no horizontal overflow on narrow phones with collections',async({page})=>{
 await page.setViewportSize({width:320,height:640});
 await page.locator('#files').setInputFiles([wav('Narrow test track with a very long descriptive title for overflow.wav')]);
 await expect(page.locator('#library-local .track')).toHaveCount(1);
 await page.locator('[data-nav=home]').click();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:test.info().outputPath('home-320.png'),fullPage:false});
});
test('desktop homepage screenshot with local collections',async({page})=>{
 test.skip(test.info().project.name!=='desktop-chromium','desktop layout only');
 await page.setViewportSize({width:1366,height:820});
 await page.locator('#files').setInputFiles([wav('Desk tone.wav'),wav('Desk tone two.wav',660)]);
 await expect(page.locator('#library-local .track')).toHaveCount(2);
 await page.locator('[data-nav=home]').click();
 await page.screenshot({path:test.info().outputPath('home-1366.png')});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('home playback shortcuts reuse the library, favourites and queue',async({page})=>{
  const shuffle=page.locator('#home-shuffle');
  const favourites=page.getByRole('link',{name:'Favourites',exact:true});
  await expect(shuffle).toBeDisabled();
  await expect(favourites).toBeVisible();
  await page.locator('#files').setInputFiles([wav('Glass tone.wav')]);
  await expect(page.locator('#library')).toBeVisible();
  await page.locator('[data-nav=home]').click();
  await expect(shuffle).toBeEnabled();
  await shuffle.click();
  await expect(page.locator('#track-title')).toHaveText('Glass tone');
  await expect(page.locator('#home-queue-count')).toHaveText('1');

  await page.locator('#expand-player').click();
  await page.locator('#np-favorite').click();
  await page.locator('#np-close').click();
  await expect(favourites).toBeEnabled();
  await expect(page.locator('#dock-favourite')).toHaveAttribute('aria-pressed','true');
  await favourites.click();
  await expect(page.locator('#favourite-songs .track strong')).toHaveText('Glass tone');
  await page.locator('[data-nav=home]').click();
  await page.locator('.home-shortcuts a[href="#queue"]').click();
  await expect(page.locator('#queue-count')).toHaveText('1 track in queue');
});

test('keyboard search shortcut opens search with the query focused',async({page})=>{
  await page.keyboard.press('Control+k');
  await expect(page.locator('#search')).toBeVisible();
  await expect(page.locator('#query')).toBeFocused();
});
