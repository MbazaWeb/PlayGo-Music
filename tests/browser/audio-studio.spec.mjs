import {test,expect} from '@playwright/test';
function wav(name,hz=440){const rate=8000,n=rate*30,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*9000),44+2*i);return {name,mimeType:'audio/wav',buffer:b}}
async function openStudio(page){if(await page.locator('#audio-tools').isVisible()){await page.locator('#audio-tools').click()}else{const route=await page.evaluate(()=>location.hash);await page.evaluate(()=>{location.hash='settings'});await expect(page.locator('#settings')).toBeVisible();await page.locator('#settings-audio').click();await page.evaluate(r=>{location.hash=r||'home'},route)}await expect(page.locator('#audio-dialog')).toBeVisible()}
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();});
test.afterEach(()=>expect(errors).toEqual([]));
async function playAndEnable(page){await page.locator('#files').setInputFiles([wav('Studio tone.wav')]);await expect(page.locator('#library-local .track')).toHaveCount(1);await page.locator('#library-local').getByRole('button',{name:'Play Studio tone',exact:true}).click();await expect.poll(()=>page.locator('#audio').evaluate(a=>a.currentTime)).toBeGreaterThan(.1);await openStudio(page);await page.locator('#audio-enable').click();await expect(page.locator('#audio-status')).toContainText('connected');}
test('save, rename and delete custom presets',async({page})=>{
  await playAndEnable(page);
  await page.locator('#eq-preset').selectOption('Vocal');
  await page.locator('#preset-save').click();
  await page.locator('#preset-name').fill('My Mix');
  await page.locator('#preset-form').getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.locator('#eq-preset')).toHaveValue('My Mix');
  await expect(page.locator('#preset-form')).toBeHidden();
  await page.reload();await openStudio(page);
  await expect(page.locator('#eq-preset option',{hasText:'My Mix'})).toHaveCount(1);
  await page.locator('#eq-preset').selectOption('My Mix');
  await page.locator('#preset-rename').click();
  await page.locator('#preset-name').fill('Late Night');
  await page.locator('#preset-form').getByRole('button',{name:'Rename',exact:true}).click();
  await expect(page.locator('#eq-preset')).toHaveValue('Late Night');
  await page.locator('#preset-delete').click();
  await expect(page.locator('#preset-delete')).toHaveText('Confirm delete');
  await page.locator('#preset-delete').click();
  await expect(page.locator('#eq-preset option',{hasText:'Late Night'})).toHaveCount(0);
});
test('built-in preset names are refused with a clear message',async({page})=>{
  await playAndEnable(page);
  await page.locator('#preset-save').click();
  await page.locator('#preset-name').fill('Rock');
  await page.locator('#preset-form').getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.locator('#preset-error')).toContainText('not a built-in');
});
test('preamp, bass, treble and balance persist, and reset clears the bands',async({page})=>{
  await playAndEnable(page);
  await page.locator('#eq-preset').selectOption('Bass');
  await page.locator('#preamp').fill('-6');
  await page.locator('#bass').fill('4');
  await page.locator('#treble').fill('-3');
  await page.locator('#balance').fill('-0.5');
  await expect(page.locator('#balance-value')).toHaveText('Left 50%');
  await expect(page.locator('#preamp-value')).toHaveText('-6 dB');
  await page.reload();await openStudio(page);
  await expect(page.locator('#preamp')).toHaveValue('-6');
  await expect(page.locator('#balance')).toHaveValue('-0.5');
  await expect(page.locator('#bass-value')).toHaveText('4 dB');
  await page.locator('#eq-reset').click();
  await expect(page.locator('#eq-preset')).toHaveValue('Flat');
  await expect(page.locator('#eq-bands input').first()).toHaveValue('0');
});
test('response curve is drawn from the filter response and changes with the preset',async({page})=>{
  await playAndEnable(page);
  const sig=()=>page.locator('#eq-curve').evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let sum=0,n=0;for(let i=0;i<d.length;i+=4){if(d[i+1]>200&&d[i]<120&&d[i+3]>0){sum+=Math.floor((i/4)/c.width);n++}}return n?Math.round(sum/n):-1});
  await page.locator('#eq-preset').selectOption('Flat');
  const flat=await sig();
  await page.locator('#eq-preset').selectOption('Bass');
  await expect.poll(sig).not.toBe(flat);
  expect(await sig()).toBeGreaterThan(0);
});
