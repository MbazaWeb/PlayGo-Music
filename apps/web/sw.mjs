// Offline app shell for PlayGo Music. Only the app's own files are cached; media and catalogue
// requests are never cached, and local music already lives in IndexedDB on this device.
const CACHE='playgo-shell-v18';
const SHELL=[
  './','./index.html','./styles.css','./aurora.css','./glass.css','./music-cloud.mjs','./app.mjs','./config.mjs','./manifest.webmanifest',
  './icons/icon-192.png','./icons/icon-512.png',
  '../../packages/player/audio-engine.mjs','../../packages/player/library.mjs','../../packages/player/metadata.mjs',
  '../../packages/player/queue.mjs','../../packages/player/vault.mjs','../../packages/player/sort.mjs','../../packages/player/scanner.mjs','../../packages/player/formats.mjs','../../packages/player/completion.mjs','../../packages/player/playback.mjs','../../packages/player/library-view.mjs','../../packages/player/track-edit.mjs','../../packages/player/search.mjs',
  '../../packages/audio-recognition/browser.mjs','../../packages/audio-recognition/fingerprint.mjs','../../packages/audio-recognition/local.mjs'
];
const shellUrls=new Set(SHELL.map(path=>new URL(path,self.location).href));

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)));
});

self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('playgo-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});

// Network first so a connected user always gets the latest shell; the cached copy is used only when offline.
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||!shellUrls.has(new URL(request.url).href)&&request.mode!=='navigate')return;
  event.respondWith((async()=>{
    try{
      const response=await fetch(request);
      if(response.ok&&shellUrls.has(new URL(request.url).href)){const cache=await caches.open(CACHE);cache.put(request,response.clone())}
      return response;
    }catch{
      const cached=await caches.match(request,{ignoreSearch:true});
      if(cached)return cached;
      if(request.mode==='navigate')return (await caches.match(new URL('./index.html',self.location).href))||Response.error();
      return Response.error();
    }
  })());
});
