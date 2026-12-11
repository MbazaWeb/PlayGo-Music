import {test,expect} from '@playwright/test';
function wav(name,hz=440){const rate=8000,n=rate*2,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*9000),44+2*i);return {name,mimeType:'audio/wav',buffer:b}}
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();await page.evaluate(()=>{localStorage.removeItem('playgo-search-recent-v1');localStorage.removeItem('playgo-library-v2');location.hash='library'});await page.reload();await expect(page.locator('#library-add')).toBeEnabled();
  await page.locator('#files').setInputFiles([wav('Search tone A.wav'),wav('Search tone B.wav',660)]);await expect(page.locator('#library-local .track')).toHaveCount(2);
  // give both tracks a shared artist so an artist chip can be tested
  for(const name of ['Search tone A','Search tone B']){await page.locator('#library-local').getByRole('button',{name:'Options for '+name,exact:true}).click();await page.locator('#collection-edit').click();await page.locator('#edit-artist').fill('Chip Band');await page.locator('#edit-save').click();await expect(page.locator('#edit-dialog')).toBeHidden();}
  await page.evaluate(()=>{location.hash='search'});});
test.afterEach(()=>expect(errors).toEqual([]));

test('typing shows a top result and matching songs at once',async({page})=>{
  await page.locator('#query').fill('search tone a');
  await expect(page.locator('#search-top')).toBeVisible();
  await expect(page.locator('#search-top strong')).toHaveText('Search tone A');
  await expect(page.locator('#search-local .track')).toHaveCount(1);
});

test('artist chips open the library filtered to that artist',async({page})=>{
  await page.locator('#query').fill('chip band');
  await expect(page.locator('#search-artists .chip',{hasText:'Chip Band'})).toContainText('2');
  await page.locator('#search-artists .chip',{hasText:'Chip Band'}).click();
  await expect(page.locator('#library')).toBeVisible();
  await expect(page.locator('#library-group')).toHaveValue('artist');
  await expect(page.locator('#library-search')).toHaveValue('Chip Band');
});

test('recent searches are remembered and can be run again',async({page})=>{
  await page.locator('#query').fill('search tone');
  await page.locator('#query').press('Enter');
  await page.locator('#query').press('Escape');
  await expect(page.locator('#query')).toHaveValue('');
  await expect(page.locator('#search-recent')).toBeVisible();
  await page.locator('#search-recent-list .chip',{hasText:'search tone'}).click();
  await expect(page.locator('#query')).toHaveValue('search tone');
  await expect(page.locator('#search-local .track')).toHaveCount(2);
});

test('clear button and Escape empty the search box',async({page})=>{
  await page.locator('#query').fill('tone');
  await expect(page.locator('#query-clear')).toBeVisible();
  await page.locator('#query-clear').click();
  await expect(page.locator('#query')).toHaveValue('');
  await expect(page.locator('#query-clear')).toBeHidden();
  await page.locator('#query').fill('tone');
  await page.locator('#query').press('Escape');
  await expect(page.locator('#query')).toHaveValue('');
});

test('an unmatched search says so on the page',async({page})=>{
  await page.locator('#query').fill('zzqq');
  await expect(page.locator('#search-local-empty')).toContainText('Nothing on this device matches');
  await expect(page.locator('#search-top')).toBeHidden();
});
