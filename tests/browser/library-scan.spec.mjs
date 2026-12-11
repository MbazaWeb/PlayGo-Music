import {test,expect} from '@playwright/test';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
function wav(name,hz=440){const rate=8000,n=rate*30,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*9000),44+2*i);return {name,mimeType:'audio/wav',buffer:b}}
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();});
test.afterEach(()=>expect(errors).toEqual([]));

test('install button appears only when the browser offers the install prompt',async({page})=>{
  await expect(page.locator('#install-app')).toBeHidden();
  await page.evaluate(()=>{const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=()=>{window.__prompted=(window.__prompted||0)+1;return Promise.resolve()};e.userChoice=Promise.resolve({outcome:'accepted'});window.dispatchEvent(e)});
  await expect(page.locator('#install-app')).toBeVisible();
  await page.locator('#install-app').click();
  expect(await page.evaluate(()=>window.__prompted)).toBe(1);
  await expect(page.locator('#install-app')).toBeHidden();
});

test('add music opens the choice dialog from the library',async({page})=>{
  await page.evaluate(()=>{location.hash='library'});
  await page.locator('#library-add').click();
  await expect(page.locator('#add-dialog')).toBeVisible();
  await expect(page.locator('#add-files')).toBeVisible();
  await expect(page.locator('#add-folder')).toBeVisible();
  await page.locator('#add-cancel').click();
  await expect(page.locator('#add-dialog')).toBeHidden();
});

test('folder scan adds nested songs automatically and skips duplicate bytes',async({page})=>{
  const dir=mkdtempSync(join(tmpdir(),'playgo-scan-'));
  const album=join(dir,'Album');mkdirSync(album);
  writeFileSync(join(album,'Zeta.wav'),wav('Zeta.wav').buffer);
  writeFileSync(join(album,'Alpha.wav'),wav('Alpha.wav',660).buffer);
  const subfolder=join(album,'Copy');mkdirSync(subfolder);
  writeFileSync(join(subfolder,'Renamed.wav'),wav('Zeta.wav').buffer);
  writeFileSync(join(album,'notes.txt'),'not audio');
  await page.locator('#folder-input').setInputFiles(album);
  await expect(page.locator('#scan-dialog')).toBeVisible();
  await expect(page.locator('#scan-heading')).toHaveText('Scan complete');
  await expect(page.locator('#scan-status')).toContainText('2 added, 1 duplicates');
  await page.locator('#scan-cancel').click();
  await expect(page.locator('#library-local .track')).toHaveCount(2);
  const titles=await page.locator('#library-local .track strong').allTextContents();
  expect(titles[0]).toBe('Alpha');
  expect(['Renamed','Zeta']).toContain(titles[1]);
  await page.locator('#folder-input').setInputFiles(album);
  await expect(page.locator('#scan-status')).toContainText('0 added, 3 duplicates');
  await page.locator('#scan-cancel').click();
  await expect(page.locator('#library-local .track')).toHaveCount(2);
});

test('library sorts songs by song title and the queue follows the same order',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Charlie.wav'),wav('Alpha.wav',660),wav('Bravo.wav',880)]);
  await expect(page.locator('#library-local .track')).toHaveCount(3);
  await page.locator('#library-sort').selectOption('title');
  await expect.poll(()=>page.locator('#library-local .track strong').allTextContents()).toEqual(['Alpha','Bravo','Charlie']);
  await page.locator('#library-sort').selectOption('year');
  await expect.poll(()=>page.locator('#library-local .track strong').allTextContents()).toEqual(['Alpha','Bravo','Charlie']);
  await page.getByRole('button',{name:'Play Bravo',exact:true}).click();
  await expect(page.locator('#queue-count')).toHaveText('3 tracks in queue');
  await page.evaluate(()=>{location.hash='queue'});
  await expect(page.locator('#queue-list .queue-play').first()).toHaveAttribute('aria-label','Play Alpha');
});
