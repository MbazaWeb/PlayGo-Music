// Builds the static web app into dist/ so it can be deployed from the repository root (Vercel).
// The app imports ../../packages/..., so the output keeps the same folder layout as the repo.
import {cpSync,rmSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const notDeployed=/[\\/](local-music|test-results|playwright-report)([\\/]|$)|[\\/]\.DS_Store$/;

export function buildWeb(out=resolve(root,'dist')){
  rmSync(out,{recursive:true,force:true});
  for(const app of ['web','aura'])cpSync(resolve(root,'apps',app),resolve(out,'apps',app),{recursive:true,filter:src=>!notDeployed.test(src)});
  for(const pkg of ['player','audio-recognition'])cpSync(resolve(root,'packages',pkg),resolve(out,'packages',pkg),{recursive:true});
  return out;
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  console.log('Built static web app into '+buildWeb());
}
