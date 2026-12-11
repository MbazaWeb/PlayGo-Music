import {test,expect} from '@playwright/test';
function wav(name,hz=440){const rate=16000,n=rate*24,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*9000),44+2*i);return {name,mimeType:'audio/wav',buffer:b}}
async function openStudio(page){if(await page.locator('#audio-tools').isVisible()){await page.locator('#audio-tools').click()}else{const route=await page.evaluate(()=>location.hash);await page.evaluate(()=>{location.hash='settings'});await expect(page.locator('#settings')).toBeVisible();await page.locator('#settings-audio').click();await page.evaluate(r=>{location.hash=r||'home'},route)}await expect(page.locator('#audio-dialog')).toBeVisible()}
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();});
test.afterEach(()=>expect(errors).toEqual([]));
async function importTracks(page){await page.locator('#files').setInputFiles([wav('Test tone A.wav'),wav('Test tone B.wav',660)]);await expect(page.locator('#library-local .track')).toHaveCount(2);await expect(page.locator('#library-add')).toBeEnabled()}
async function play(page){await importTracks(page);await page.locator('#library-local').getByRole('button',{name:'Play Test tone A',exact:true}).click();await expect.poll(()=>page.locator('#audio').evaluate(a=>a.currentTime)).toBeGreaterThan(.1)}
test('guest home and disconnected services',async({page})=>{await expect(page.locator('#home')).toBeVisible();await expect(page.locator('#catalog-state')).toHaveText('Not connected');await page.locator('[data-nav=echo]').click();await expect(page.locator('#echo-mic')).toBeDisabled()});
test('actual playback, pause, seek and navigation',async({page})=>{await play(page);await page.locator('#play').click();await expect.poll(()=>page.locator('#audio').evaluate(a=>a.paused)).toBe(true);if(await page.locator('#seek').isVisible()){await page.locator('#seek').fill('8');}else{await page.locator('#expand-player').click();await page.locator('#np-seek').fill('8');await page.locator('#np-close').click();}await expect.poll(()=>page.locator('#audio').evaluate(a=>a.currentTime)).toBeCloseTo(8,0);await page.locator('#play').click();await page.locator('[data-nav=search]').click();await expect.poll(()=>page.locator('#audio').evaluate(a=>a.currentTime)).toBeGreaterThan(8.1);await page.locator('#next').click();await expect(page.locator('#track-title')).toHaveText('Test tone B');await expect.poll(()=>page.locator('#audio').evaluate(a=>a.paused)).toBe(false)});
test('audio processing, real spectrum, speed and preferences',async({page})=>{await play(page);await openStudio(page);await page.locator('#audio-enable').click();await expect(page.locator('#audio-status')).toContainText('connected');await expect(page.locator('#eq-bands input')).toHaveCount(10);await page.locator('#eq-preset').selectOption('Bass');await expect(page.locator('#eq-bands input').first()).toHaveValue('5');await expect.poll(()=>page.locator('#audio-spectrum').evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0))).toBe(true);await page.locator('#audio-speed').fill('1.5');await expect.poll(()=>page.locator('#audio').evaluate(a=>a.playbackRate)).toBe(1.5);await page.locator('#sleep-minutes').selectOption('5');await expect(page.locator('#sleep-status')).toContainText('Pauses in');await page.locator('#sleep-minutes').selectOption('0');await page.locator('#audio-close').click();await page.reload();await expect(page.locator('#library-add')).toBeEnabled();await openStudio(page);await expect(page.locator('#audio-speed')).toHaveValue('1.5')});
test('favourite, playlist and local library persistence',async({page})=>{await play(page);await page.locator('#expand-player').click();await page.locator('#np-favorite').click();await expect(page.locator('#np-favorite')).toHaveAttribute('aria-pressed','true');await page.locator('#np-close').click();await page.locator('#new-playlist').click();await page.locator('#playlist-name').fill('Test playlist');await page.locator('#playlist-form button[type=submit]').click();await expect(page.locator('#playlists-list')).toContainText('Test playlist');await page.locator('#library-local').getByRole('button',{name:'Options for Test tone A'}).click();await page.locator('#collection-choices').getByRole('button',{name:'Add to Test playlist',exact:true}).click();await expect(page.locator('#collection-choices')).toContainText('Remove from Test playlist');await page.locator('#collection-close').click();await page.reload();await expect(page.locator('#library-local .track')).toHaveCount(2);await expect(page.locator('#favorites-list')).toContainText('Test tone A');await expect(page.locator('#playlists-list')).toContainText('Test tone A')});
test('lyrics and responsive player',async({page})=>{await play(page);await page.locator('#expand-player').click();await expect(page.locator('#now-dialog')).toBeVisible();await page.locator('#lyrics-file').setInputFiles({name:'fixture.lrc',mimeType:'text/plain',buffer:Buffer.from('[00:00.00]First line\\n[00:05.00]Second line'.replaceAll('\\n','\n'))});await expect(page.locator('#lyrics-status')).toHaveText('Synchronized lyrics');await page.locator('#np-seek').fill('6');await expect(page.locator('#lyrics-text .current-lyric')).toHaveText('Second line');await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)});

test('live lyrics follow the media clock when seeking and leave untimed text unhighlighted',async({page})=>{
  await play(page);
  await page.locator('#expand-player').click();
  await page.locator('#np-play').click();
  const input=page.locator('#lyrics-file');
  const active=page.locator('#lyrics-text .current-lyric');
  await input.setInputFiles({name:'timed.lrc',mimeType:'text/plain',buffer:Buffer.from('[offset:+250]\n[00:04.250]First\n[00:05.250]\n[00:06.250]Last')});
  await expect(page.locator('#lyrics-status')).toHaveText('Synchronized lyrics');
  const seek=async time=>page.locator('#audio').evaluate((audio,position)=>{audio.currentTime=position},time);
  await seek(3.99);
  await expect(active).toHaveCount(0);
  await seek(4);
  await expect(active).toHaveText('First');
  await seek(5);
  await expect(active).toHaveCount(0);
  await seek(6);
  await expect(active).toHaveText('Last');
  await seek(4);
  await expect(active).toHaveText('First');
  await input.setInputFiles({name:'untimed.txt',mimeType:'text/plain',buffer:Buffer.from('Untimed words')});
  await expect(page.locator('#lyrics-text')).toHaveText('Untimed words');
  await expect(active).toHaveCount(0);
});
