import {test,expect} from '@playwright/test';
function wav(name,hz=440){const rate=8000,n=rate*3,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*9000),44+2*i);return {name,mimeType:'audio/wav',buffer:b}}
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();await page.evaluate(()=>{localStorage.removeItem('playgo-library-v2');location.hash='library'});await page.reload();await expect(page.locator('#library-add')).toBeEnabled();});
test.afterEach(()=>expect(errors).toEqual([]));

test('the dock shows progress as a line and keeps only the essentials on phones',async({page},info)=>{
  test.skip(!info.project.name.startsWith('mobile'),'phone layout only');
  await expect(page.locator('.mini-progress')).toBeVisible();
  await expect(page.locator('.player .progress')).toBeHidden();
  await expect(page.locator('#previous')).toBeHidden();
  await expect(page.locator('.player .extras')).toBeHidden();
  await expect(page.locator('#next')).toBeVisible();
});

test('desktop keeps the full bar and no progress line',async({page},info)=>{
  test.skip(info.project.name.startsWith('mobile'),'desktop layout only');
  await expect(page.locator('.mini-progress')).toBeHidden();
  await expect(page.locator('#seek')).toBeVisible();
  await expect(page.locator('#previous')).toBeVisible();
});

test('the progress line fills as a track plays',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Mini tone.wav')]);
  await expect(page.locator('#library-local .track')).toHaveCount(1);
  await page.locator('#library-local').getByRole('button',{name:'Play Mini tone',exact:true}).click();
  await expect.poll(()=>page.locator('#audio').evaluate(a=>a.currentTime)).toBeGreaterThan(0.3);
  await expect.poll(async()=>parseFloat(await page.locator('#mini-fill').evaluate(el=>el.style.width))).toBeGreaterThan(0);
});

test('swiping up on the dock opens Now Playing on phones',async({page},info)=>{
  test.skip(!info.project.name.startsWith('mobile'),'phone gesture only');
  await page.locator('footer.player').evaluate(dock=>{
    const down=new PointerEvent('pointerdown',{clientY:600,pointerType:'touch',bubbles:true});
    const up=new PointerEvent('pointerup',{clientY:500,pointerType:'touch',bubbles:true});
    const el=dock.querySelector('#track-title');
    el.dispatchEvent(down);el.dispatchEvent(up);
  });
  await expect(page.locator('#now-dialog')).toBeVisible();
  await page.locator('#np-close').click();
});
