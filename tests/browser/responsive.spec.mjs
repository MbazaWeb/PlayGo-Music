import {test,expect} from '@playwright/test';
function wav(name,hz=440){const rate=8000,n=rate*2,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*9000),44+2*i);return {name,mimeType:'audio/wav',buffer:b}}
for(const width of [320,375,390,430,768,1024,1366,1920]){
  test(`no horizontal overflow and reachable transport at ${width}px`,async({page})=>{
    test.skip(test.info().project.name!=='desktop-chromium','one project is enough for the width sweep');
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.setViewportSize({width,height:800});
    await page.goto('/apps/web/');
    await page.locator('#files').setInputFiles([wav('Width tone A.wav'),wav('Width tone B.wav',660)]);
    await expect(page.locator('#library-local .track')).toHaveCount(2);
    await page.locator('[data-nav=home]').click();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    const box=await page.locator('#play').boundingBox();
    expect(box).not.toBeNull();
    expect(box.width).toBeGreaterThanOrEqual(32);
    expect(errors).toEqual([]);
    await page.screenshot({path:test.info().outputPath(`home-${width}.png`)});
  });
}
