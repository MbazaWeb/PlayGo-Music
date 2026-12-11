import {test,expect} from '@playwright/test';
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();});
test.afterEach(()=>expect(errors).toEqual([]));

test('a file the browser cannot decode never shows as playing',async({page})=>{
  await page.locator('#files').setInputFiles([{name:'Broken tone.mp3',mimeType:'audio/mpeg',buffer:Buffer.from('not really audio data at all')}]);
  await expect(page.locator('#library-local .track')).toHaveCount(1);
  await page.locator('#library-local').getByRole('button',{name:'Play Broken tone',exact:true}).click();
  await expect(page.locator('#notice')).toContainText(/Unable to play this track|Press Play|Audio decoding failed/);
  await expect(page.locator('#play')).toHaveAttribute('aria-label','Play');
  await expect(page.locator('#play')).not.toHaveClass(/is-playing/);
  expect(await page.locator('#audio').evaluate(a=>a.paused)).toBe(true);
});

test('local blob URL carries an audio MIME type',async({page})=>{
  await page.evaluate(()=>{const real=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{(window.__blobTypes??=[]).push(b.type);return real(b)}});
  await page.locator('#files').setInputFiles([{name:'Mime tone.m4a',mimeType:'',buffer:Buffer.from('ftypM4A short')}]);
  await page.locator('#library-local').getByRole('button',{name:'Play Mime tone',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.__blobTypes??[])).toContain('audio/mp4');
});
