import {readdirSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const source=resolve(root,'supabase/schema-source'),dest=resolve(root,'supabase/migrations');
mkdirSync(dest,{recursive:true});
const files=readdirSync(source).filter(x=>/^\d+.*\.sql$/.test(x)).sort();
if(!files.length)throw Error('No SQL sources');
const sql='-- Generated from ordered schema-source files. Review and commit before deployment.\n'+files.map(x=>'\n-- SOURCE '+x+'\n'+readFileSync(resolve(source,x),'utf8')).join('\n');
const existing=readdirSync(dest).filter(x=>x.endsWith('.sql'));
if(existing.length){if(existing.length===1&&readFileSync(resolve(dest,existing[0]),'utf8')===sql){console.log('Initial migration already generated');process.exit(0)}throw Error('Existing migrations differ. Never overwrite migration history; use a new reviewed migration.')}
const cmd=process.platform==='win32'?'supabase.exe':'supabase';
const run=spawnSync(cmd,['migration','new','playgo_initial_schema'],{cwd:root,stdio:'inherit'});
if(run.error||run.status!==0)throw Error('Install Supabase CLI and add it to PATH; migration was not generated.');
const created=readdirSync(dest).filter(x=>x.endsWith('_playgo_initial_schema.sql'));
if(created.length!==1)throw Error('Unexpected migration output');
writeFileSync(resolve(dest,created[0]),sql);
console.log('Generated '+created[0]+'; run local db reset and tests before committing.');
