import {test,expect} from '@playwright/test';
function wav(name,hz=440){const rate=8000,n=rate*2,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(2*Math.PI*hz*i/rate)*9000),44+2*i);return {name,mimeType:'audio/wav',buffer:b}}
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==','base64');
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/apps/web/');await expect(page.locator('#library-add')).toBeEnabled();await page.evaluate(()=>{localStorage.removeItem('playgo-library-v2');location.hash='library'});await page.reload();await expect(page.locator('#library-add')).toBeEnabled();await page.evaluate(()=>{location.hash='library'});});
test.afterEach(()=>expect(errors).toEqual([]));
const row=(page,title)=>page.locator('#library-local .track',{has:page.locator('strong',{hasText:new RegExp('^'+title+'$')})});

test('right-click opens the song menu and Edit details opens the editor',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Menu tone.wav')]);
  await expect(page.locator('#library-local .track')).toHaveCount(1);
  await row(page,'Menu tone').click({button:'right'});
  await expect(page.locator('#track-menu')).toBeVisible();
  await page.getByRole('menuitem',{name:'Edit details'}).click();
  await expect(page.locator('#edit-dialog')).toBeVisible();
  await expect(page.locator('#edit-title')).toHaveValue('Menu tone');
  await page.locator('#edit-cancel').click();
});

test('long press on touch opens the menu',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Press tone.wav')]);
  await expect(page.locator('#library-local .track')).toHaveCount(1);
  await row(page,'Press tone').evaluate(el=>{const r=el.getBoundingClientRect();const opts={pointerType:'touch',clientX:r.left+20,clientY:r.top+20,bubbles:true};el.dispatchEvent(new PointerEvent('pointerdown',opts))});
  await expect(page.locator('#track-menu')).toBeVisible({timeout:2000});
  await page.keyboard.press('Escape');
  await expect(page.locator('#track-menu')).toBeHidden();
});

test('edited details and artwork persist across a reload',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Edit tone.wav')]);
  await expect(page.locator('#library-local .track')).toHaveCount(1);
  await row(page,'Edit tone').locator('button[aria-label="Options for Edit tone"]').click();
  await page.locator('#collection-edit').click();
  await page.locator('#edit-title').fill('Renamed tone');
  await page.locator('#edit-artist').fill('Test Artist');
  await page.locator('#edit-year').fill('2019');
  await page.locator('#edit-art-file').setInputFiles({name:'cover.png',mimeType:'image/png',buffer:PNG});
  await expect(page.locator('#edit-art-preview img')).toHaveCount(1);
  await page.locator('#edit-save').click();
  await expect(page.locator('#edit-dialog')).toBeHidden();
  await expect(row(page,'Renamed tone')).toHaveCount(1);
  await expect(row(page,'Renamed tone').locator('.cover img')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#library-add')).toBeEnabled();
  await page.evaluate(()=>{location.hash='library'});
  await expect(row(page,'Renamed tone')).toHaveCount(1);
  await expect(row(page,'Renamed tone').locator('.cover img')).toHaveCount(1);
});

test('edit rejects an empty title, a bad year and a non-image artwork file',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Bad tone.wav')]);
  await expect(page.locator('#library-local .track')).toHaveCount(1);
  await row(page,'Bad tone').locator('button[aria-label="Options for Bad tone"]').click();
  await page.locator('#collection-edit').click();
  await page.locator('#edit-title').fill('   ');
  await page.locator('#edit-save').click();
  await expect(page.locator('#edit-error')).toContainText('Title cannot be empty');
  await page.locator('#edit-title').fill('Bad tone');
  await page.locator('#edit-year').fill('19');
  await page.locator('#edit-save').click();
  await expect(page.locator('#edit-error')).toContainText('four digits');
  await page.locator('#edit-year').fill('');
  await page.locator('#edit-art-file').setInputFiles(wav('not-art.wav'));
  await expect(page.locator('#edit-error')).toContainText('image');
  await page.locator('#edit-cancel').click();
});

test('multi-select queues the chosen songs and bulk remove deletes them',async({page})=>{
  await page.locator('#files').setInputFiles([wav('Sel tone A.wav'),wav('Sel tone B.wav',660),wav('Sel tone C.wav',330)]);
  await expect(page.locator('#library-local .track')).toHaveCount(3);
  await page.locator('#library-select').click();
  await expect(page.locator('#selection-bar')).toBeVisible();
  await expect(page.locator('#selection-count')).toHaveText('0 songs selected');
  await page.getByRole('checkbox',{name:'Select Sel tone A'}).check();
  await page.getByRole('checkbox',{name:'Select Sel tone B'}).check();
  await expect(page.locator('#selection-count')).toHaveText('2 songs selected');
  await page.locator('#selection-queue').click();
  await expect(page.locator('#queue-count')).toContainText('2 tracks in queue');
  await page.locator('#selection-clear').click();
  await expect(page.locator('#selection-bar')).toBeHidden();
  await page.locator('#library-select').click();
  await page.getByRole('checkbox',{name:'Select Sel tone C'}).check();
  page.once('dialog',d=>d.accept());
  await page.locator('#selection-remove').click();
  await expect(page.locator('#library-local .track')).toHaveCount(2);
});
