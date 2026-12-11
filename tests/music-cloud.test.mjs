import assert from 'node:assert/strict';
import {test} from 'node:test';
import {musicCloud} from '../apps/web/music-cloud.mjs';

test('cloud sync uses the signed-in account and immutable content keys', async t => {
  const id='1d7bfafd-227d-4625-8b70-cd8e72eb8250';
  const hash='a'.repeat(64);
  const origin='https://example.supabase.co';
  const requests=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const path=new URL(url).pathname;
    requests.push({path,options});
    if(path==='/auth/v1/token'){
      return Response.json({user:{id},access_token:'access',refresh_token:'refresh',expires_in:3600});
    }
    if(path.includes('/object/list/'))return Response.json([{name:hash},{name:'invalid'}]);
    if(path.includes('/authenticated/'))return new Response('audio',{headers:{'Content-Type':'audio/mpeg'}});
    return Response.json({code:'Duplicate'},{status:409});
  });

  assert.equal(musicCloud({}),null);
  const cloud=musicCloud({supabaseUrl:origin,supabasePublishableKey:'publishable'});
  await assert.rejects(cloud.upload({hash,file:new Blob(['audio'])}),/Sign in/);
  await cloud.signIn('listener@example.com','password');
  await cloud.upload({hash,title:'Song',file:new Blob(['audio'],{type:'audio/mpeg'})});
  const [track]=await Array.fromAsync(cloud.tracks());
  const downloaded=await cloud.download(track);

  assert.equal(requests[1].path,'/storage/v1/object/playgo-private-music/'+id+'/'+hash);
  assert.equal(requests[1].options.headers['x-upsert'],'false');
  assert.equal(requests[2].options.headers.Authorization,'Bearer access');
  assert.equal(JSON.parse(requests[2].options.body).prefix,id+'/');
  assert.equal(requests[3].path,'/storage/v1/object/authenticated/playgo-private-music/'+id+'/'+hash);
  assert.equal(await downloaded.text(),'audio');
  cloud.signOut();
  await assert.rejects(cloud.download(track),/Sign in/);
});
