import {test,expect} from '@playwright/test';
function wav(name,hz=440){const rate=8000,n=rate*2,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*9000),44+2*i);return {name,mimeType:'audio/wav',buffer:b}}
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();await page.evaluate(()=>localStorage.removeItem('playgo-library-v2'));await page.reload();await expect(page.locator('#library-add')).toBeEnabled();await page.evaluate(()=>{location.hash='library'});});
test.afterEach(()=>expect(errors).toEqual([]));
const rows=page=>page.locator('#library-local .track strong').allTextContents();

test('category tabs switch the library and mark the active tab',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Lib tone A.wav'),wav('Lib tone B.wav',660)]);
  await expect(page.locator('#library-local .track')).toHaveCount(2);
  await page.locator('.library-tabs [data-view=recent]').click();
  await expect(page.locator('.library-tabs [data-view=recent]')).toHaveAttribute('aria-selected','true');
  await expect(page.locator('.library-tabs [data-view=all]')).toHaveAttribute('aria-selected','false');
  await expect.poll(()=>rows(page)).toEqual(['Lib tone B','Lib tone A']);
  await page.locator('.library-tabs [data-view=most]').click();
  await expect(page.locator('#library-local .empty')).toHaveCount(1);
});

test('instant search narrows the list as you type',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Lib tone A.wav'),wav('Lib tone B.wav',660)]);
  await expect(page.locator('#library-local .track')).toHaveCount(2);
  await page.locator('#library-search').fill('tone b');
  await expect.poll(()=>rows(page)).toEqual(['Lib tone B']);
  await page.locator('#library-search').fill('');
  await expect(page.locator('#library-local .track')).toHaveCount(2);
});

test('play all starts the first visible track and shuffle keeps every track',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Lib tone A.wav'),wav('Lib tone B.wav',660)]);
  await expect(page.locator('#library-local .track')).toHaveCount(2);
  await page.locator('#library-play-all').click();
  await expect.poll(()=>page.locator('#audio').evaluate(a=>a.currentTime)).toBeGreaterThan(0);
  await page.locator('#library-shuffle').click();
  await expect(page.locator('#queue-count')).toContainText('2 tracks in queue');
});

test('grid layout and sort survive a reload',async({page})=>{
  await page.locator('#library-layout').click();
  await expect(page.locator('#library-local')).toHaveClass(/grid-view/);
  await page.locator('#library-sort').selectOption('year');
  await page.reload();
  await expect(page.locator('#library-add')).toBeEnabled();
  await expect(page.locator('#library-local')).toHaveClass(/grid-view/);
  await expect(page.locator('#library-sort')).toHaveValue('year');
  await expect(page.locator('#library-layout')).toHaveAttribute('aria-pressed','true');
});
