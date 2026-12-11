import {test,expect} from '@playwright/test';
function wav(name,hz=440){const rate=8000,n=rate*30,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*9000),44+2*i);return {name,mimeType:'audio/wav',buffer:b}}
async function openStudio(page){if(await page.locator('#audio-tools').isVisible()){await page.locator('#audio-tools').click()}else{const route=await page.evaluate(()=>location.hash);await page.evaluate(()=>{location.hash='settings'});await expect(page.locator('#settings')).toBeVisible();await page.locator('#settings-audio').click();await page.evaluate(r=>{location.hash=r||'home'},route)}await expect(page.locator('#audio-dialog')).toBeVisible()}
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();});
test.afterEach(()=>expect(errors).toEqual([]));

test('processing preferences persist and speed keeps pitch',async({page})=>{
  expect(await page.locator('#audio').evaluate(a=>a.preservesPitch)).toBe(true);
  await openStudio(page);
  await page.locator('#mono').check();
  await page.locator('#normalise').check();
  await page.locator('#compressor').fill('50');
  await expect(page.locator('#compressor-value')).toHaveText('50%');
  await page.reload();
  await expect(page.locator('#library-add')).toBeEnabled();
  await openStudio(page);
  await expect(page.locator('#mono')).toBeChecked();
  await expect(page.locator('#normalise')).toBeChecked();
  await expect(page.locator('#compressor')).toHaveValue('50');
  await expect(page.locator('#compressor-value')).toHaveText('50%');
});

test('loudness is measured for a local track when normalisation is on',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Loud tone.wav')]);
  await expect(page.locator('#library-local .track')).toHaveCount(1);
  await page.locator('#library-local').getByRole('button',{name:'Play Loud tone',exact:true}).click();
  await expect.poll(()=>page.locator('#audio').evaluate(a=>a.currentTime)).toBeGreaterThan(.1);
  await openStudio(page);
  await page.locator('#normalise').check();
  await expect(page.locator('#loudness-status')).toContainText(/Measured -?\d+\.\d dB RMS, adjusted [+-]\d+\.\d dB/);
});

test('stereo matrix folds to mono in an offline render',async({page})=>{
  const out=await page.evaluate(async()=>{
    const {forceStereo,connectStereoMatrix}=await import('/packages/player/audio-engine.mjs');
    const render=async mono=>{
      const ctx=new OfflineAudioContext(2,512,44100);
      const buf=ctx.createBuffer(2,512,44100);buf.getChannelData(0).fill(1);buf.getChannelData(1).fill(0);
      const src=ctx.createBufferSource();src.buffer=buf;
      const input=forceStereo(ctx);src.connect(input);
      connectStereoMatrix(ctx,input,ctx.destination,mono);
      src.start();
      const rendered=await ctx.startRendering();
      return [rendered.getChannelData(0)[256],rendered.getChannelData(1)[256]];
    };
    return {stereo:await render(false),mono:await render(true)};
  });
  expect(out.stereo[0]).toBeCloseTo(1,2);expect(out.stereo[1]).toBeCloseTo(0,2);
  expect(out.mono[0]).toBeCloseTo(.5,2);expect(out.mono[1]).toBeCloseTo(.5,2);
});
