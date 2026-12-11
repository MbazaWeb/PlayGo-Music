import {test,expect} from '@playwright/test';
function wav(name,hz=440){const rate=8000,n=rate*30,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*9000),44+2*i);return {name,mimeType:'audio/wav',buffer:b}}
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();});
test.afterEach(()=>expect(errors).toEqual([]));

test('queue page reorders, removes and protects the playing track',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Queue tone A.wav'),wav('Queue tone B.wav',660)]);
  await expect(page.locator('#library-local .track')).toHaveCount(2);
  await page.locator('#library-local').getByRole('button',{name:'Play Queue tone A',exact:true}).click();
  await expect.poll(()=>page.locator('#audio').evaluate(a=>a.currentTime)).toBeGreaterThan(.1);
  await page.evaluate(()=>{location.hash='queue'});
  await expect(page.locator('#queue-count')).toHaveText('2 tracks in queue');
  await expect(page.locator('#queue-list .track.active .queue-play')).toHaveAttribute('aria-label','Play Queue tone A');
  await expect(page.getByRole('button',{name:'Remove Queue tone A from queue'})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Move Queue tone A up'})).toBeDisabled();
  await page.getByRole('button',{name:'Move Queue tone B up'}).click();
  await expect(page.locator('#queue-list .queue-play').first()).toHaveAttribute('aria-label','Play Queue tone B');
  await expect(page.locator('#queue-list .track.active .queue-play')).toHaveAttribute('aria-label','Play Queue tone A');
  await page.getByRole('button',{name:'Remove Queue tone B from queue'}).click();
  await expect(page.locator('#queue-count')).toHaveText('1 track in queue');
  await expect(page.locator('#queue-list .track.active .queue-play')).toHaveAttribute('aria-label','Play Queue tone A');
  await expect.poll(()=>page.locator('#audio').evaluate(a=>a.paused)).toBe(false);
});

