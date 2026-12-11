import {test,expect} from '@playwright/test';
function wav(name,hz=440){const rate=8000,n=rate*30,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*9000),44+2*i);return {name,mimeType:'audio/wav',buffer:b}}
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();});
test.afterEach(()=>expect(errors).toEqual([]));

test('playlist tracks can be moved up and down',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Order tone A.wav'),wav('Order tone B.wav',660)]);
  await expect(page.locator('#library-local .track')).toHaveCount(2);
  await expect(page.locator('#library-add')).toBeEnabled();
  await page.locator('#new-playlist').click();
  await page.locator('#playlist-name').fill('Ordered mix');
  await page.locator('#playlist-form').getByRole('button',{name:'Create'}).click();
  for(const name of ['Order tone A','Order tone B']){
    await page.locator('#library-local').getByRole('button',{name:'Options for '+name,exact:true}).click();
    await page.locator('#collection-choices').getByRole('button',{name:'Add to Ordered mix'}).click();
    await expect(page.locator('#collection-choices').getByRole('button',{name:'Remove from Ordered mix',exact:true})).toBeVisible();
    await page.locator('#collection-close').click();
  }
  await page.evaluate(()=>{location.hash='playlists'});
  await page.locator('#playlist-grid .playlist-tile').first().click();
  await expect(page.locator('#playlist-grid')).toBeHidden();
  await expect(page.getByRole('button',{name:'Move Order tone A up in playlist'})).toHaveCount(0);
  await page.locator('#playlist-organise').click();
  const titles=()=>page.locator('#playlist-detail-tracks .track strong').allTextContents();
  await expect.poll(titles).toEqual(['Order tone A','Order tone B']);
  await expect(page.getByRole('button',{name:'Move Order tone A up in playlist'})).toBeDisabled();
  await page.getByRole('button',{name:'Move Order tone B up in playlist'}).click();
  await expect.poll(titles).toEqual(['Order tone B','Order tone A']);
  await page.getByRole('button',{name:'Move Order tone B down in playlist'}).click();
  await expect.poll(titles).toEqual(['Order tone A','Order tone B']);
});
