import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,existsSync,readFileSync,readdirSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildWeb} from '../scripts/build-web.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const out=buildWeb(join(mkdtempSync(join(tmpdir(),'playgo-build-')),'dist'));

function jsFiles(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?jsFiles(join(dir,e.name)):e.name.endsWith('.mjs')?[join(dir,e.name)]:[])}

test('built output contains the app, packages, service worker and icons',()=>{
  for(const f of ['apps/web/index.html','apps/web/app.mjs','apps/web/sw.mjs','apps/web/manifest.webmanifest','apps/web/icons/icon-192.png','packages/player/queue.mjs','packages/audio-recognition/browser.mjs'])
    assert.ok(existsSync(join(out,f)),f);
});

test('built output contains the Aura app with its Studio and Admin pages',()=>{
  for(const f of ['apps/aura/index.html','apps/aura/sw.js','apps/aura/manifest.webmanifest','apps/aura/js/api.js','apps/aura/studio/index.html','apps/aura/studio/studio.js','apps/aura/admin/index.html','apps/aura/admin/admin.js','apps/aura/css/studio-admin.css'])
    assert.ok(existsSync(join(out,f)),f);
});

test('built output leaves out stray folders and test output',()=>{
  assert.equal(existsSync(join(out,'apps/web/local-music')),false);
  assert.equal(existsSync(join(out,'tests')),false);
  assert.equal(existsSync(join(out,'node_modules')),false);
});

test('every relative import in the built JavaScript resolves',()=>{
  const files=[...jsFiles(join(out,'apps/web')),...jsFiles(join(out,'packages'))];
  assert.ok(files.length>=10);
  for(const file of files){
    const source=readFileSync(file,'utf8');
    for(const [, spec] of source.matchAll(/(?:import|export)[^'"]*from\s+'(\.[^']+)'/g))
      assert.ok(existsSync(resolve(dirname(file),spec)),`${file} imports missing ${spec}`);
  }
});

test('every precached URL in the service worker exists in the build',()=>{
  const sw=readFileSync(join(out,'apps/web/sw.mjs'),'utf8');
  const shell=sw.match(/const SHELL=\[([\s\S]*?)\];/)[1];
  const entries=[...shell.matchAll(/'([^']+)'/g)].map(m=>m[1]).filter(p=>p!=='./');
  assert.ok(entries.length>10);
  for(const entry of entries)assert.ok(existsSync(resolve(out,'apps/web',entry)),`missing ${entry}`);
});

test('every module the app imports is precached for offline use',()=>{
  const sw=readFileSync(join(out,'apps/web/sw.mjs'),'utf8');
  const shell=new Set([...sw.match(/const SHELL=\[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m=>resolve(out,'apps/web',m[1])));
  const app=readFileSync(join(out,'apps/web/app.mjs'),'utf8');
  const deps=[...app.matchAll(/from\s+'(\.[^']+)'/g)].map(m=>resolve(out,'apps/web',m[1]));
  assert.ok(deps.length>=5);
  for(const dep of deps)assert.ok(shell.has(dep),`not precached for offline: ${dep}`);
  for(const dep of deps)for(const [, spec] of readFileSync(dep,'utf8').matchAll(/from\s+'(\.[^']+)'/g))
    assert.ok(shell.has(resolve(dirname(dep),spec)),`not precached for offline: ${spec} (imported by ${dep})`);
});

test('vercel config builds the repo root into dist and redirects to the app',()=>{
  const cfg=JSON.parse(readFileSync(join(root,'vercel.json'),'utf8'));
  assert.equal(cfg.outputDirectory,'dist');
  assert.equal(cfg.buildCommand,'npm run build');
  assert.deepEqual(cfg.redirects[0],{source:'/',destination:'/apps/web/',permanent:false});
  assert.ok(cfg.headers.some(h=>h.source==='/apps/web/sw.mjs'&&h.headers.some(x=>x.value==='no-cache')));
});

test('Studio and Admin pages import only files that ship in the build',()=>{
  for(const page of ['apps/aura/studio/studio.js','apps/aura/admin/admin.js']){
    const source=readFileSync(join(out,page),'utf8');
    for(const [, spec] of source.matchAll(/from\s+'(\.[^']+)'/g))
      assert.ok(existsSync(resolve(dirname(join(out,page)),spec)),`${page} imports missing ${spec}`);
  }
});
