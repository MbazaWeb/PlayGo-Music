import {completionDecision,durationMismatch} from '../../packages/player/completion.mjs';
import {normalizeAudio,decodeToWav,audioName} from '../../packages/player/formats.mjs';
import {durableFile,contentKey,checkpoint,restoreCheckpoint,storageInfo,protectStorage,formatBytes} from '../../packages/player/vault.mjs';
import {AudioEngine,BANDS,PRESETS,settings,sleepDeadline,responseCurve,presetGains,matchPreset,savePreset,renamePreset,deletePreset,resetGains,cleanPresetName,measureFile,normalisationGainDb} from '../../packages/player/audio-engine.mjs';
import {readMetadata,groupTracks,recentTrack,parseLrc,lyricIndex} from '../../packages/player/metadata.mjs';
import {openLibrary,readLibrary,getTrack,saveVerifiedTrack,patchTrack,saveCollections,removeTrack,toggleFavorite,addPlaylist,togglePlaylistTrack,movePlaylistTrack,forgetTrack} from '../../packages/player/library.mjs';
import {Queue,formatTime} from '../../packages/player/queue.mjs';
import {sortTracks} from '../../packages/player/sort.mjs';
import {filterTracks,recentlyAdded,mostPlayed,normalisePrefs,shuffled} from '../../packages/player/library-view.mjs';
import {cleanMetadata,artworkProblem,toggleSelection} from '../../packages/player/track-edit.mjs';
import {rankLocal,pushRecent,normaliseRecent,normaliseTerm} from '../../packages/player/search.mjs';
import {audioCandidates,MAX_SCAN_FILE_BYTES} from '../../packages/player/scanner.mjs';
import {recordClip} from '../../packages/audio-recognition/browser.mjs';
import {unifiedLookup} from '../../packages/audio-recognition/local.mjs';
import {config} from './config.mjs';
import {musicCloud} from './music-cloud.mjs';
const libraryPrefs=normalisePrefs((()=>{try{return JSON.parse(localStorage.getItem('playgo-library-v2')||'null')}catch{return null}})());
function saveLibraryPrefs(){try{localStorage.setItem('playgo-library-v2',JSON.stringify(libraryPrefs))}catch{notice('Library view is session only.')}}
let rememberTimer=null,selectMode=false,selected=new Set(),menuItem=null,editItem=null,editArt=undefined,editPreviewUrl=null;
const ICON={play:'<svg class="icon fill" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5z"/></svg>',add:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',more:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>',playlist:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h11M4 12h11M4 18h7M18 15v6M15 18h6"/></svg>',minus:'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>'};const $=id=>document.getElementById(id),localAudio=$('audio'),q=new Queue();let audio=localAudio;const remoteAudio=document.createElement('audio');remoteAudio.preload='metadata';document.body.append(remoteAudio);let local=[],objectURL=null,sourceEpoch=0,session=null,active=null,recognitionBusy=false,searchEpoch=0,searchTimer;
let savedIds=new Set(),lastSavedAt=0,restoring=false,resumePending=null,vaultError='',lastResumeKey='',db=null,collections={favorites:[],playlists:[],recent:[]},collectionItem=null,libraryBusy=true,collectionBusy=false;
let expectedDuration=0,completedEpoch=-1,metadataEpoch=-1,recovering=false,recoveryEpoch=-1,playRequested=false,preparedEpoch=-1,stallTimer=null,remoteRetry=false,repairedAudio=null;
let currentLoudGain=1,loudnessCache=new Map(),loudnessToken=0;
const routes=['home','search','library','playlists','echo','queue','settings'];
let noticeTimer=null;function notice(s){const el=$('notice');el.textContent=s;el.classList.add('visible');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>el.classList.remove('visible'),4500)}
function navigate(){$('search-catalogue-heading').hidden=!config.apiBase;const route=location.hash.slice(1);const id=routes.includes(route)?route:'home';for(const p of routes)$(p).hidden=p!==id;document.querySelectorAll('[data-nav]').forEach(a=>{a.classList.toggle('active',a.dataset.nav===id);if(a.dataset.nav===id)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});$('desktop-search-form').hidden=id==='search';document.querySelector('.top-actions a[href="#search"]').hidden=id==='search';window.scrollTo(0,0);if(id==='settings')refreshStorage();if(id==='queue')renderQueue();if(id==='playlists')renderPlaylistPage();if(id==='search')search();}
window.addEventListener('hashchange',navigate);
function rows(root,items,onPlay,onQueue){root.replaceChildren();if(!items.length){const d=document.createElement('div');d.className='empty';d.textContent='No music here yet.';root.append(d);return}for(const item of items){const d=document.createElement('div');d.className='track'+(active?.id===item.id?' active':'');const cover=document.createElement('div');cover.className='cover';paintCover(cover,item);const desc=document.createElement('div');desc.className='description';const title=document.createElement('strong');title.textContent=item.title;const sub=document.createElement('small');sub.textContent=[item.artist,item.album,item.duration?formatTime(item.duration):null].filter(Boolean).join(' · ');desc.append(title,sub);if(item.file){const state=document.createElement('small');state.className=savedIds.has(item.id)?'storage-saved':'storage-warning';state.textContent=savedIds.has(item.id)?'Saved on device':'Session only — not saved';desc.append(state)}const play=document.createElement('button');play.innerHTML=ICON.play;play.setAttribute('aria-label','Play '+item.title);play.onclick=()=>onPlay(item);d.append(cover,desc,play);if(onQueue){const add=document.createElement('button');add.innerHTML=ICON.add;add.setAttribute('aria-label','Add '+item.title+' to queue');add.onclick=()=>onQueue(item);if(item.file)add.classList.add('row-secondary');d.append(add)}if(item.file){const opts=document.createElement('button');opts.innerHTML=ICON.more;opts.setAttribute('aria-label','Options for '+item.title);opts.onclick=()=>openOptions(item);d.append(opts);const pl=document.createElement('button');pl.innerHTML=ICON.playlist;pl.setAttribute('aria-label','Add '+item.title+' to playlist');pl.title='Add to playlist';pl.classList.add('row-secondary');pl.onclick=()=>openOptions(item);d.append(pl)}decorateLibraryRow(d,item,root);root.append(d)}}
function enqueue(item){const wasEmpty=!q.current;q.append(item);if(wasEmpty&&!active)notice('Added to queue. Press Play to start.');else notice('Added to queue.');renderQueue();syncControls();saveResume(true)}
function start(items,item){q.set(items,items.indexOf(item));loadCurrent();}
function renderLocal(){renderDesktopMusic();rows($('home-local'),[...local].sort((a,b)=>(b.addedAt||0)-(a.addedAt||0)).slice(0,6),i=>start(local,i),enqueue);renderGrouped();rows($('recent-local'),byIds(collections.recent||[]),i=>start(byIds(collections.recent||[]),i),enqueue);renderSearchLocal();renderCollections();renderVault()}
function emptyNote(text){const d=document.createElement('p');d.className='empty';d.textContent=text;return d}
function homeTile(root,title,sub,item,onOpen){const b=document.createElement('button');b.className='home-tile';const art=document.createElement('div');art.className='cover';paintCover(art,item);const t=document.createElement('strong');t.textContent=title;const s=document.createElement('small');s.textContent=sub;b.append(art,t,s);b.onclick=onOpen;root.append(b)}
function renderHomeCollections(){renderDesktopMusic();const pl=$('home-playlists');pl.replaceChildren();if(!collections.playlists.length)pl.append(emptyNote('Create a playlist to see it here.'));for(const p of collections.playlists){const items=byIds(p.trackIds);homeTile(pl,p.name,items.length+(items.length===1?' song':' songs'),items[0],()=>{selectedPlaylistId=p.id;location.hash='playlists';renderPlaylistPage()})}
for(const [id,field,label] of [['home-artists','artist','artists'],['home-albums','album','albums']]){const root=$(id);root.replaceChildren();const groups=groupTracks(local,field);if(!groups.length){root.append(emptyNote('Add music to your library to see '+label+' here.'));continue}for(const [name,items] of groups.slice(0,24))homeTile(root,name,items.length+(items.length===1?' song':' songs'),items[0],()=>{libraryPrefs.view=field;saveLibraryPrefs();location.hash='library';renderGrouped()})}}
function queueButton(label,text,onClick,disabled=false){const b=document.createElement('button');b.className='secondary queue-action';b.type='button';b.setAttribute('aria-label',label);b.textContent=text;b.disabled=disabled;b.onclick=onClick;return b}
function changeQueue(fn){if(!fn())return;renderQueue();syncControls();saveResume(true)}
function renderQueue(){renderUpNext();const root=$('queue-list');root.replaceChildren();const n=q.items.length;
  $('home-queue-count').textContent=n;
  $('home-queue-count').hidden=!n;
  $('queue-count').textContent=n?n+(n===1?' track':' tracks')+' in queue':'';if(!n){root.append(emptyNote('Your queue is empty. Add tracks from your library.'));return}q.items.forEach((item,i)=>{const row=document.createElement('div');row.className='track'+(i===q.index?' active':'');const play=document.createElement('button');play.className='queue-play';play.type='button';play.setAttribute('aria-label','Play '+item.title);const title=document.createElement('strong');title.textContent=item.title;const sub=document.createElement('small');sub.textContent=[item.artist,item.duration?formatTime(item.duration):null].filter(Boolean).join(' · ');play.append(title,sub);play.onclick=()=>{if(q.select(i))loadCurrent()};const actions=document.createElement('div');actions.className='queue-actions';actions.append(queueButton('Move '+item.title+' up','Up',()=>changeQueue(()=>q.move(i,i-1)),i===0),queueButton('Move '+item.title+' down','Down',()=>changeQueue(()=>q.move(i,i+1)),i===n-1),queueButton('Remove '+item.title+' from queue','Remove',()=>changeQueue(()=>q.remove(i)!==null),i===q.index));row.append(play,actions);root.append(row)})}
function syncControls(){const has=!!q.current||!!active;$('play').disabled=!has;$('previous').disabled=!has;$('next').disabled=!has;$('echo-file').disabled=recognitionBusy||!active?.file;$('echo-mic').disabled=recognitionBusy||(!local.length&&!config.recognitionEndpoint)||!navigator.mediaDevices?.getUserMedia;$('clear-queue').disabled=!q.items.length;syncFull()}
function stopSource(){sourceEpoch++;recovering=false;metadataEpoch=-1;clearTimeout(stallTimer);playRequested=false;audio.pause();audio.removeAttribute('src');audio.load();if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}session=null}
async function getSession(item){if(!config.apiBase)throw Error('Online streaming is not connected');const r=await fetch(config.apiBase+'/playback/sessions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({trackId:item.id,device:'web'}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Track unavailable');const data=(await r.json()).data;if(!data||typeof data.sessionId!=='string'||typeof data.mediaUrl!=='string')throw Error('Invalid playback response');const u=new URL(data.mediaUrl,location.href);if(u.protocol!=='https:'&&!(u.origin===location.origin&&location.hostname==='localhost'))throw Error('Insecure media URL');return {...data,mediaUrl:u.href}}
async function loadCurrent({autoplay=true,position=0,retry=false}={}){const item=q.current;if(!item)return;if(!retry)remoteRetry=false;stopSource();playbackNotice('Preparing audio…');const epoch=sourceEpoch;resumePending=null;active=item;expectedDuration=Number.isFinite(item.duration)?item.duration:0;audio=item.file?localAudio:remoteAudio;audio.volume=Number($('volume').value);audio.playbackRate=audioPrefs.speed;audio.muted=mutedPreference;$('track-title').textContent=item.title;$('track-artist').textContent=item.artist;notice('Loading '+item.title+'…');renderLocal();renderQueue();syncControls();try{if(item.file){const normalized=repairedAudio?.original===item.file?repairedAudio.blob:await readableAudio(item);if(epoch!==sourceEpoch)return;objectURL=URL.createObjectURL(normalized);preparedEpoch=epoch;if(position>0)resumePending={epoch,position};audio.src=objectURL;refreshLoudness(item);}else{const s=await getSession(item);if(epoch!==sourceEpoch)return;session=s;resumePending=position>0?{epoch,position}:null;audio.src=s.mediaUrl;notice('Online preview: stream qualification is not connected.');}
 if(epoch!==sourceEpoch)return;if(!autoplay){metadata();playbackNotice('');notice('Ready to resume. Press Play.');return}saveResume(true);await requestPlayback(epoch);
 }catch(e){if(epoch===sourceEpoch){if(item.file&&e.name!=='NotAllowedError'&&e.name!=='StoredAudioUnavailable')await recoverAudio(epoch,e);else playbackFailed(e)}}if(epoch===sourceEpoch)metadata();}
function metadata(){if(!('mediaSession' in navigator)||!active)return;try{navigator.mediaSession.metadata=new MediaMetadata({title:active.title,artist:active.artist,album:active.album||''});}catch{}}
function advance(automatic=false){if(q.next({automatic})){loadCurrent();return}audio.pause();saveResume(true);notice('End of queue.');}
function previous(){if(audio.currentTime>3){audio.currentTime=0;return}if(q.previous())loadCurrent()}
function playbackState(playing){if(playing)playbackNotice('');$('play').classList.toggle('is-playing',playing);$('play').setAttribute('aria-label',playing?'Pause':'Play');syncFull()}
function playbackNotice(message){$('np-playback-status').textContent=message;}
function retryStream(message){
  if(!remoteRetry&&playRequested&&q.current===active){
    remoteRetry=true;
    return loadCurrent({position:audio.currentTime,retry:true});
  }
  playbackFailed(Error(message));
}
function playbackFailed(e){playbackNotice(e?.name==='NotAllowedError'?'Tap Play again to allow audio.':e?.message||'Unable to play audio.');playRequested=false;clearTimeout(stallTimer);audio.pause();playbackState(false);notice(e?.name==='NotAllowedError'?'Tap Play again to allow audio.':e?.message||'Unable to play audio.')}
function watchProgress(epoch){clearTimeout(stallTimer);const start=audio.currentTime;stallTimer=setTimeout(()=>{if(epoch!==sourceEpoch||!playRequested||audio.paused||audio.ended)return;if(audio.currentTime>start+.05)return;if(document.hidden)return;if(active?.file)recoverAudio(epoch,Error('Playback stalled'));else retryStream('Stream stalled. Tap Play to retry.')},8000)}
async function requestPlayback(epoch){if(epoch!==sourceEpoch)return;playRequested=true;const target=audio,source=target.getAttribute('src');try{const resume=target===localAudio&&engine.context?engine.activate():Promise.resolve();const playing=target.play();await Promise.all([resume,playing]);if(epoch===sourceEpoch)watchProgress(epoch)}catch(e){if(epoch!==sourceEpoch||target.getAttribute('src')!==source||recovering)return;if(e.name==='NotAllowedError'){playbackFailed(e);return}if(active?.file)await recoverAudio(epoch,e);else retryStream('Could not resume this stream. Tap Play to retry.')}}
async function readableAudio(item){let failure;for(const candidate of [item]){try{return await normalizeAudio(await durableFile(candidate.file),item.key?.split('|')[0]||item.title)}catch(e){failure=e}}if(db&&savedIds.has(item.id)){try{const fresh=await getTrack(db,item.id);const blob=await normalizeAudio(await durableFile(fresh?.file),item.key?.split('|')[0]||item.title);item.file=blob;return blob}catch(e){failure=e}}const e=Error('Stored audio is unreadable. Re-select the original song to repair this library entry without losing playlists.');e.name='StoredAudioUnavailable';e.cause=failure;throw e}
async function recoverAudio(epoch,error){if(epoch!==sourceEpoch||!active?.file)return;if(recovering)return;if(recoveryEpoch===epoch){playbackFailed(Error('Audio ended early or could not be decoded. Original file retained. Tap Play to retry.'));return}recoveryEpoch=epoch;recovering=true;const item=active,position=resumePending?.position??audio.currentTime,shouldPlay=playRequested;clearTimeout(stallTimer);playRequested=false;audio.pause();playbackState(false);notice('Repairing audio compatibility…');try{const normalized=await readableAudio(item);const original=item.file;const wav=await decodeToWav(normalized);if(epoch!==sourceEpoch)return;repairedAudio={original,blob:wav};const old=objectURL;metadataEpoch=-1;objectURL=URL.createObjectURL(wav);resumePending=position>0?{epoch,position}:null;audio.src=objectURL;if(old)URL.revokeObjectURL(old);preparedEpoch=epoch;recovering=false;audio.load();if(shouldPlay){notice('Compatible audio ready. Tap Play if needed.');await requestPlayback(epoch)}else{notice('Compatible audio ready. Tap Play.');playbackNotice('Compatible audio ready. Press Play.')}}catch(e){if(epoch===sourceEpoch){recovering=false;playbackFailed(e.name==='StoredAudioUnavailable'?e:Error('Audio decoding failed. Original library entry retained. '+(e.message||'')))}}}
function toggle(){if(recovering)return;if(!active||!audio.getAttribute('src')||audio.error){if(q.current)loadCurrent();return}if(audio.paused){requestPlayback(sourceEpoch)}else{playRequested=false;audio.pause()}}
$('play').onclick=toggle;$('next').onclick=()=>advance();$('previous').onclick=previous;$('shuffle').onclick=()=>{$('shuffle').setAttribute('aria-pressed',String(q.toggleShuffle()));syncFull();saveResume(true)};$('repeat').onclick=()=>{const r=q.cycleRepeat();$('repeat').setAttribute('aria-pressed',String(r!=='off'));$('repeat').setAttribute('aria-label','Repeat '+r);$('repeat').classList.toggle('repeat-one',r==='one');notice('Repeat '+r);syncFull();saveResume(true)};
$('clear-queue').onclick=()=>{stopSource();q.clear();active=null;resumePending=null;playbackNotice('');clearResume();$('track-title').textContent='Nothing playing';$('track-artist').textContent='Select a track';renderQueue();renderLocal();syncControls();notice('Queue cleared.')};
function onAudio(event,fn){for(const el of [localAudio,remoteAudio])el.addEventListener(event,e=>{if(el===audio)fn(e)})}
onAudio('loadedmetadata',()=>{if(!audio.getAttribute('src')||!Number.isFinite(audio.duration)||audio.duration<=0)return;metadataEpoch=sourceEpoch;if(active?.file){if(durationMismatch(expectedDuration,audio.duration)){notice('Audio duration is shorter than expected. Checking compatibility…');return}active.duration=audio.duration;if(db&&savedIds.has(active.id))patchTrack(db,active.id,{duration:audio.duration}).catch(()=>{vaultError='Could not save track duration';renderVault()})}if(resumePending?.epoch===sourceEpoch){audio.currentTime=Math.min(resumePending.position,Math.max(0,audio.duration-.1));resumePending=null;saveResume(true)}});
onAudio('ended',()=>{const epoch=sourceEpoch;if(completedEpoch===epoch||recovering)return;const decision=completionDecision({ended:audio.ended,currentTime:audio.currentTime,duration:audio.duration,expectedDuration,ready:metadataEpoch===epoch,requested:playRequested,error:!!audio.error});if(decision==='ignore')return;if(decision==='recover'){if(active?.file)recoverAudio(epoch,Error('Track ended before its expected duration'));else retryStream('Stream ended prematurely. Tap Play to retry.');return}completedEpoch=epoch;playRequested=false;clearTimeout(stallTimer);playbackState(false);advance(true)});
onAudio('play',()=>{if(playRequested)watchProgress(sourceEpoch)});onAudio('pause',()=>{clearTimeout(stallTimer);playbackState(false)});
onAudio('waiting',()=>notice('Buffering…'));onAudio('playing',()=>{playbackState(true);watchProgress(sourceEpoch);recordLocalPlay();notice(active?.file?'Playing local music':'Playing online preview');if(active?.file&&collections.recent?.[0]!==active.id&&!collectionBusy)commitCollections({...collections,recent:recentTrack(collections.recent||[],active.id)});});onAudio('error',()=>{if(!audio.getAttribute('src')||recovering)return;if(active?.file&&preparedEpoch===sourceEpoch){if(recoveryEpoch!==sourceEpoch)recoverAudio(sourceEpoch,audio.error);else playbackFailed(Error('Audio remains incompatible. Original file retained.'))}else if(active&&!active.file)retryStream('Stream could not be delivered. Tap Play to retry.')});
function progress(){saveResume();document.body.classList.toggle('audio-playing',!audio.paused&&!audio.ended);const dur=Number.isFinite(audio.duration)?audio.duration:0;$('duration').textContent=formatTime(dur);$('elapsed').textContent=formatTime(audio.currentTime);$('seek').max=String(dur);$('seek').value=String(audio.currentTime||0);$('seek').disabled=!dur;$('mini-fill').style.width=dur?(audio.currentTime/dur*100)+'%':'0%';syncFull()}
for(const e of ['timeupdate','seeking','seeked','durationchange','loadedmetadata','emptied'])onAudio(e,progress);for(const e of ['pause','seeked','playing'])onAudio(e,()=>saveResume(true));
$('seek').oninput=()=>{if(Number.isFinite(audio.duration))audio.currentTime=Number($('seek').value)};
$('volume').oninput=()=>{audio.volume=Number($('volume').value);audio.muted=false;mutedPreference=false};$('mute').onclick=()=>{audio.muted=!audio.muted;mutedPreference=audio.muted;$('mute').setAttribute('aria-label',audio.muted?'Unmute':'Mute');$('mute').classList.toggle('is-muted',audio.muted)};

async function importFiles(files,{onProgress,showLibrary=true,quiet=false}={}){
  if(libraryBusy)return;
  libraryBusy=true;
  setLibraryBusy();
  const result={added:0,duplicates:0,unsaved:0,failed:0,tracks:[]};
  let addedAt=local.reduce((max,track)=>Math.max(max,track.addedAt||0),0);
  const hashes=new Map(local.filter(t=>t.hash).map(t=>[t.hash,t]));
  const legacyKeys=new Map(local.filter(t=>!t.hash).map(t=>[t.key,t]));
  try{
    for(const [index,file] of files.entries()){
      onProgress?.(index+1,files.length);
      if(!file.type.startsWith('audio/')&&!audioName(file.name))continue;
      try{
        if(file.size>MAX_SCAN_FILE_BYTES)throw Error('Audio exceeds the 250 MB limit');
        const key=file.name+'|'+file.size+'|'+file.lastModified;
        const blob=await normalizeAudio(await durableFile(file),file.name);
        const hash=await contentKey(blob);
        let existing=hashes.get(hash);
        const legacy=legacyKeys.get(key);
        if(!existing&&legacy){
          try{if(await contentKey(legacy.file)===hash)existing=legacy;}catch{existing=legacy;}
        }
        if(existing){
          result.duplicates++;
          const repair={...existing,file:blob,hash};
          if(db&&!await audioBytesMatch(existing,hash)){
            try{await saveVerifiedTrack(db,repair);savedIds.add(existing.id)}catch{result.unsaved++}
          }
          Object.assign(existing,repair);
          hashes.set(hash,existing);
          legacyKeys.delete(key);
          result.tracks.push(existing);
          continue;
        }
        addedAt=Math.max(Date.now(),addedAt+1);
        const item={id:crypto.randomUUID(),key,hash,addedAt,file:blob,...await readMetadata(file)};
        local.push(item);
        hashes.set(hash,item);
        result.added++;
        result.tracks.push(item);
        try{
          if(!db)throw Error('Local storage unavailable');
          await saveVerifiedTrack(db,item);
          savedIds.add(item.id);
        }catch{result.unsaved++}
      }catch{result.failed++}
    }
    vaultError=result.unsaved?'Some audio files could not be saved. Keep the original files and retry.':result.failed?'Some files could not be imported.':'';
    renderLocal();
    if(!quiet)notice(importSummary(result));
    if(result.added&&showLibrary)location.hash='library';
    refreshStorage();
    return result;
  }finally{
    libraryBusy=false;
    setLibraryBusy();
  }
}

async function audioBytesMatch(track,hash){
  if(!savedIds.has(track.id))return false;
  try{return await contentKey((await getTrack(db,track.id))?.file)===hash}catch{return false}
}

const cloud=musicCloud(config);
const pendingCloud=new Map();
const syncedCloud=new Set();
let cloudBusy=false;

function cloudStatus(message){
  $('cloud-status').textContent=message;
  $('cloud-sign-in').hidden=!cloud||cloud.signedIn;
  $('cloud-actions').hidden=!cloud?.signedIn;
  $('cloud-sync').disabled=cloudBusy;
  $('cloud-sign-out').disabled=cloudBusy;
}

function queueCloudUploads(tracks){
  if(!cloud?.signedIn)return;
  for(const track of tracks){
    if(!syncedCloud.has(track.hash))pendingCloud.set(track.hash,track);
  }
  syncCloud();
}

async function syncCloud({download=false}={}){
  if(!cloud?.signedIn||cloudBusy)return;
  cloudBusy=true;
  cloudStatus('Syncing private music…');
  let failed=0;
  let added=0;
  try{
    if(download){
      const known=new Set(local.map(track=>track.hash));
      for await(const item of cloud.tracks()){
        syncedCloud.add(item.name);
        if(known.has(item.name))continue;
        try{
          const file=await cloud.download(item);
          if(await contentKey(file)!==item.name)throw Error('Downloaded audio did not pass verification.');
          const result=await importFiles([file],{showLibrary:false,quiet:true});
          if(!result||result.failed||result.unsaved)failed++;
          added+=result?.added||0;
        }catch{failed++}
      }
    }
    for(const [hash,track] of pendingCloud){
      try{
        if(!syncedCloud.has(hash))await cloud.upload(track);
        syncedCloud.add(hash);
        pendingCloud.delete(hash);
      }catch{failed++}
    }
    cloudStatus(failed?failed+' songs could not sync. Choose Sync music to retry.':added?added+' songs restored from your private library.':'Private library synced.');
  }catch(error){
    cloudStatus(error.message);
  }finally{
    cloudBusy=false;
    $('cloud-sync').disabled=false;
    $('cloud-sign-out').disabled=false;
  }
}

$('cloud-sign-in').onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget;
  const submit=form.querySelector('button');
  submit.disabled=true;
  try{
    await cloud.signIn($('cloud-email').value,$('cloud-password').value);
    await syncCloud({download:true});
  }catch{
    cloudStatus('Could not sign in to cloud music. Check your account and password.');
  }finally{
    $('cloud-password').value='';
    submit.disabled=false;
  }
};
$('cloud-sync').onclick=()=>syncCloud({download:true});
$('cloud-sign-out').onclick=()=>{
  cloud.signOut();
  pendingCloud.clear();
  syncedCloud.clear();
  cloudStatus('Signed out. Songs saved on this device are still available.');
};
window.addEventListener('online',()=>{if(pendingCloud.size)syncCloud()});
cloudStatus(cloud?'Sign in to sync music across your devices.':'Cloud music is unavailable on this deployment.');

function importSummary(result){
  return result.added+' added, '+result.duplicates+' duplicates, '+result.unsaved+' session only, '+result.failed+' failed.';
}

$('files').onchange=async()=>{
  const files=Array.from($('files').files);
  $('files').value='';
  const result=await importFiles(files);
  if(result)queueCloudUploads(result.tracks);
};
$('library-add').onclick=()=>{
  $('add-folder').hidden=!('webkitdirectory' in $('folder-input'));
  $('add-dialog').showModal();
};
$('add-files').onclick=()=>{$('add-dialog').close();$('files').click()};
$('add-folder').onclick=()=>{$('add-dialog').close();$('folder-input').click()};
$('add-cancel').onclick=()=>$('add-dialog').close();
$('scan-cancel').onclick=()=>$('scan-dialog').close();
$('scan-dialog').addEventListener('cancel',event=>{
  if($('scan-cancel').hidden)event.preventDefault();
});
$('folder-input').onchange=async()=>{
  const files=Array.from($('folder-input').files);
  $('folder-input').value='';
  if(libraryBusy||!files.length)return;

  const radar=$('scan-radar');
  $('scan-heading').textContent='Scanning for music';
  $('scan-status').textContent='Checking the selected folder and its subfolders.';
  $('scan-cancel').hidden=true;
  radar.hidden=false;
  $('scan-dialog').showModal();

  try{
    // Let the dialog paint before enumerating and hashing audio.
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const radarVisible=new Promise(resolve=>setTimeout(resolve,900));
    const candidates=audioCandidates(files).map(candidate=>candidate.file);
    const [result]=await Promise.all([importFiles(candidates,{onProgress:(index,total)=>{
      $('scan-status').textContent='Checking song '+index+' of '+total+'…';
    }}),radarVisible]);
    const heading=candidates.length?'Scan complete':'No music found';
    $('scan-heading').textContent=heading;
    $('scan-status').textContent=result?importSummary(result):'Another import is in progress.';
    if(result)queueCloudUploads(result.tracks);
  }catch{
    $('scan-heading').textContent='Scan interrupted';
    $('scan-status').textContent='Choose the folder again to retry.';
  }finally{
    radar.hidden=true;
    $('scan-cancel').hidden=false;
    if($('scan-dialog').open)$('scan-cancel').focus();
  }
};

let deferredInstall=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;$('install-app').hidden=false});
window.addEventListener('appinstalled',()=>{deferredInstall=null;$('install-app').hidden=true;notice('PlayGo installed.')});
$('install-app').onclick=async()=>{if(!deferredInstall)return;const prompt=deferredInstall;deferredInstall=null;$('install-app').hidden=true;prompt.prompt();const choice=await prompt.userChoice.catch(()=>({outcome:'dismissed'}));if(choice.outcome!=='accepted')notice('Install cancelled. You can install from the browser menu later.')};

function normalizeTracks(data){if(!Array.isArray(data))return [];return data.filter(t=>t&&typeof t.track_id==='string'&&typeof t.title==='string').map(t=>({id:t.track_id,title:t.title,artist:typeof t.artist_name==='string'?t.artist_name:'Artist'}))}
async function online(query){const url=config.apiBase+'/search?q='+encodeURIComponent(query);const r=await fetch(url,{signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('Catalogue unavailable');return normalizeTracks((await r.json()).data)}
async function search(){const term=normaliseTerm($('query').value);const epoch=++searchEpoch;$('search-online').replaceChildren();renderLocal();if(!term){$('search-status').textContent='';return}if(!config.apiBase){$('search-status').textContent='Online catalogue not connected.';return}$('search-status').textContent='Searching…';try{const items=await online($('query').value.trim());if(epoch!==searchEpoch)return;$('search-status').textContent='';rows($('search-online'),items,i=>start(items,i),enqueue)}catch(e){if(epoch===searchEpoch)$('search-status').textContent=e.message}}
function loadRecent(){try{return normaliseRecent(JSON.parse(localStorage.getItem('playgo-search-recent-v1')||'[]'))}catch{return []}}
function saveRecent(list){try{localStorage.setItem('playgo-search-recent-v1',JSON.stringify(list))}catch{}}
function rememberSearch(){saveRecent(pushRecent(loadRecent(),$('query').value));renderSearchRecent()}
function clearQuery(){$('query').value='';clearTimeout(searchTimer);clearTimeout(rememberTimer);searchEpoch++;$('search-online').replaceChildren();$('search-status').textContent='';renderLocal();$('query').focus()}
function openLibraryFor(view,text){libraryPrefs.view=view;saveLibraryPrefs();$('library-search').value=text;location.hash='library';renderGrouped()}
function renderChips(root,items,view,label){root.replaceChildren();root.hidden=!items.length;for(const g of items){const b=document.createElement('button');b.type='button';b.className='chip';b.setAttribute('aria-label',label.slice(0,-1)+' '+g.name+', '+g.count+(g.count===1?' song':' songs'));b.textContent=g.name+' · '+g.count;b.onclick=()=>openLibraryFor(view,g.name);root.append(b)}}
function renderSearchTop(r){const root=$('search-top');root.replaceChildren();root.hidden=!r.top;if(!r.top)return;const b=document.createElement('button');b.type='button';b.className='search-top-card';b.setAttribute('aria-label','Play top result '+r.top.title);const cover=document.createElement('div');cover.className='cover';paintCover(cover,r.top);const label=document.createElement('small');label.textContent='Top result';const title=document.createElement('strong');title.textContent=r.top.title;const sub=document.createElement('small');sub.textContent=[r.top.artist,r.top.album].filter(Boolean).join(' · ')||'Song';b.append(cover,label,title,sub);b.onclick=()=>start(r.songs,r.top);root.append(b)}
function renderSearchRecent(){const term=normaliseTerm($('query').value);const list=loadRecent();const root=$('search-recent-list');root.replaceChildren();$('search-recent').hidden=!!term||!list.length;for(const t of list){const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=t;b.onclick=()=>{$('query').value=t;renderLocal();rememberSearch();search()};root.append(b)}}
function renderSearchLocal(){const r=rankLocal(local,$('query').value);const hasTerm=!!r.term;$('query-clear').hidden=!$('query').value;const songs=$('search-local');songs.replaceChildren();if(r.songs.length)rows(songs,r.songs,i=>start(r.songs,i),enqueue);const none=hasTerm&&!r.songs.length&&!r.artists.length&&!r.albums.length;const empty=$('search-local-empty');empty.hidden=!none;empty.textContent='Nothing on this device matches “'+r.term+'”.';$('search-local-heading').hidden=!hasTerm;renderChips($('search-artists'),r.artists,'artist','Artists');renderChips($('search-albums'),r.albums,'album','Albums');renderSearchTop(r);renderSearchRecent();$('search-hint').hidden=hasTerm||loadRecent().length>0}
$('query').oninput=()=>{clearTimeout(rememberTimer);rememberTimer=setTimeout(rememberSearch,1200);renderLocal();searchEpoch++;clearTimeout(searchTimer);searchTimer=setTimeout(search,250)};
$('query').onkeydown=e=>{if(e.key==='Escape'&&$('query').value)clearQuery();if(e.key==='Enter'){e.preventDefault();clearTimeout(searchTimer);rememberSearch();search()}};
$('query-clear').onclick=clearQuery;
$('search-recent-clear').onclick=()=>{saveRecent([]);renderSearchRecent()};

let echoMatch=null,echoHistory=[];try{const value=JSON.parse(localStorage.getItem('playgo-echo-history-v1')||'[]');if(Array.isArray(value))echoHistory=value.filter(x=>typeof x?.title==='string'&&typeof x?.source==='string').slice(0,50)}catch{}
function renderEchoHistory(){const root=$('echo-history');root.replaceChildren();for(const h of echoHistory){const p=document.createElement('p');p.textContent=h.title+' · '+h.source;root.append(p)}if(!echoHistory.length)root.textContent='No recognition history yet.'}
function showEchoMatch(m){echoMatch=m;$('echo-reopen').hidden=!m;if(!m)return;const t=m.track,localMatch=m.source==='Local device library',playable=localMatch&&local.some(x=>x.id===t.id);$('echo-result-heading').textContent=m.status==='matched'?'Music identified':'Possible match';$('echo-title').textContent=t.title;$('echo-artist').textContent=t.artist||t.artist_name||'Unknown artist';paintCover($('echo-artwork'),localMatch?t:null);$('echo-source').textContent='Source: '+m.source+' · '+m.method;$('echo-provenance').textContent='AI provenance: unverified';$('echo-play').disabled=!playable;$('echo-playlist').hidden=!playable;$('echo-save').hidden=true;$('echo-rights').textContent=playable?(m.status==='candidate'?'Listen to confirm this possible match.':'Full local song available.'):'Online playback and offline download require a connected, authorized catalogue.';echoHistory.unshift({title:t.title,source:m.source});echoHistory=echoHistory.slice(0,50);try{localStorage.setItem('playgo-echo-history-v1',JSON.stringify(echoHistory))}catch{}renderEchoHistory();if(!$('echo-result').open)$('echo-result').showModal()}
$('echo-result-close').onclick=()=>$('echo-result').close();
$('echo-reopen').onclick=()=>{if(echoMatch&&!$('echo-result').open)$('echo-result').showModal()};
$('echo-playlist').onclick=()=>{const t=local.find(x=>x.id===echoMatch?.track?.id);if(echoMatch?.source==='Local device library'&&t){$('echo-result').close();openOptions(t)}};
$('echo-result').addEventListener('click',e=>{if(e.target!==$('echo-result'))return;const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()});
async function echo(fn,exact=false){if(recognitionBusy)return;recognitionBusy=true;if($('echo-result').open)$('echo-result').close();$('echo-reopen').hidden=true;echoMatch=null;$('echo-mic').classList.add('listening');syncControls();try{const blob=await fn();$('echo-status').textContent='Searching available music sources…';const r=await unifiedLookup(blob,[...local],{endpoint:config.recognitionEndpoint,exact,onProgress:(n,total)=>{$('echo-status').textContent='Checking device music '+n+' of '+total+'…'}});showEchoMatch(r.match);$('echo-status').textContent=(r.match?(r.match.status==='matched'?'Music identified.':'Possible match — verify by listening.'): 'No reliable match found.')+(r.onlineAvailable?'':' Online catalogue unavailable.')+(r.failures?' '+r.failures+' local tracks could not be analyzed.':'')}catch(e){$('echo-status').textContent=e.name==='NotAllowedError'?'Microphone permission denied.':e.message||'Recognition failed'}finally{recognitionBusy=false;$('echo-mic').classList.remove('listening');syncControls()}}
$('echo-file').onclick=()=>{const file=active?.file;if(file)echo(async()=>file,true)};
$('echo-mic').onclick=()=>echo(async()=>{audio.pause();$('echo-status').textContent='Listening for 12 seconds after microphone permission…';return recordClip(12)});
$('echo-play').onclick=()=>{const t=local.find(x=>x.id===echoMatch?.track?.id);if(echoMatch?.source==='Local device library'&&t){$('echo-result').close();start(local,t)}};
$('echo-status').textContent=config.recognitionEndpoint?'Ready to identify music.':'Import music to enable device recognition. Online catalogue not connected.';
renderEchoHistory();

if(config.apiBase){$('catalog-state').textContent='Online preview';$('catalog-info').textContent='Search the connected catalogue. Verified stream accounting is not enabled in this prototype.'}
if('mediaSession' in navigator){for(const [action,handler] of Object.entries({play:()=>{if(audio.paused)toggle()},pause:()=>audio.pause(),previoustrack:previous,nexttrack:()=>advance(),seekto:e=>{if(Number.isFinite(e.seekTime)&&Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,Math.max(0,e.seekTime))}})){try{navigator.mediaSession.setActionHandler(action,handler)}catch{}}}
window.addEventListener('pagehide',e=>{if(!e.persisted&&objectURL)URL.revokeObjectURL(objectURL)});
function setLibraryBusy(){for(const id of ['library-add','new-playlist'])$(id).disabled=libraryBusy;}
function syncFull(){if(!$('np-play'))return;const has=!!q.current||!!active;for(const id of ['np-play','np-prev','np-next','np-shuffle','np-repeat'])$(id).disabled=!has;$('np-title').textContent=active?.title??'Nothing playing';$('np-artist').textContent=active?.artist??'Select a track';$('np-play').classList.toggle('is-playing',$('play').classList.contains('is-playing'));$('np-play').setAttribute('aria-label',$('play').getAttribute('aria-label'));$('np-shuffle').setAttribute('aria-pressed',String(q.shuffle));$('np-repeat').setAttribute('aria-pressed',String(q.repeat!=='off'));$('np-repeat').setAttribute('aria-label','Repeat '+q.repeat);$('np-repeat').classList.toggle('repeat-one',q.repeat==='one');for(const key of ['elapsed','duration'])$('np-'+key).textContent=$(key).textContent;$('np-seek').max=$('seek').max;$('np-seek').value=$('seek').value;$('np-seek').disabled=$('seek').disabled;const fav=!!active?.file&&collections.favorites.includes(active.id);$('np-favorite').disabled=!active?.file||collectionBusy;$('np-favorite').classList.toggle('is-on',fav);$('np-favorite').setAttribute('aria-pressed',String(fav));$('np-favorite').setAttribute('aria-label',fav?'Remove from favourites':'Add to favourites');const dockFavourite=$('dock-favourite');
  dockFavourite.disabled=$('np-favorite').disabled;
  dockFavourite.setAttribute('aria-pressed',String(fav));
  dockFavourite.setAttribute('aria-label',$('np-favorite').getAttribute('aria-label'));
  $('np-playlist').disabled=!active?.file;$('np-echo').disabled=!active?.file;syncArtworkLyrics();renderInsights();}
function byIds(ids){return ids.map(id=>local.find(t=>t.id===id)).filter(Boolean)}
function renderCollections(){const favs=byIds(collections.favorites);
  $('home-shuffle').disabled=!local.length;
  $('home-play-favourites').disabled=!favs.length;rows($('favorites-list'),favs,i=>start(favs,i),enqueue);const root=$('playlists-list');root.replaceChildren();if(!collections.playlists.length){const p=document.createElement('p');p.className='muted';p.textContent='Create a playlist, then add songs using their track options.';root.append(p)}for(const p of collections.playlists){const wrap=document.createElement('div');wrap.className='playlist-card';const h=document.createElement('h3');h.textContent=p.name;const items=byIds(p.trackIds);const del=document.createElement('button');del.textContent='Delete playlist';del.className='secondary';del.onclick=()=>{if(confirm('Delete this playlist? Music files will remain.'))commitCollections({...collections,playlists:collections.playlists.filter(x=>x.id!==p.id)})};const list=document.createElement('div');list.className='tracks';rows(list,items,i=>start(items,i),enqueue);wrap.append(h,del,list);root.append(wrap)}renderPlaylistPage();renderHomeCollections();syncFull()}
async function commitCollections(next){if(collectionBusy)return false;collectionBusy=true;syncFull();try{if(db)await saveCollections(db,next);collections=next;renderCollections();renderVault();rows($('recent-local'),byIds(collections.recent||[]),i=>start(byIds(collections.recent||[]),i),enqueue);if(collectionItem&&$('collection-dialog').open)renderOptions();if(!db)notice('Collection updated for this session only.');return true}catch{notice('Unable to save collection. Please retry.');return false}finally{collectionBusy=false;syncFull()}}
function openOptions(item){collectionItem=item;renderOptions();$('collection-dialog').showModal()}
function renderOptions(){const item=collectionItem;if(!item)return;$('collection-track').textContent=item.title;const root=$('collection-choices');root.replaceChildren();const button=(label,fn)=>{const b=document.createElement('button');b.className='secondary';b.textContent=label;b.onclick=fn;root.append(b)};button('Add to queue',()=>{enqueue(item);$('collection-dialog').close()});button(collections.favorites.includes(item.id)?'Remove from favourites':'Add to favourites',()=>commitCollections(toggleFavorite(collections,item.id)));for(const p of collections.playlists)button((p.trackIds.includes(item.id)?'Remove from ':'Add to ')+p.name,()=>commitCollections(togglePlaylistTrack(collections,p.id,item.id)))}
$('collection-edit').onclick=()=>{const item=collectionItem;$('collection-dialog').close();if(item)openEdit(item)};
$('collection-remove').onclick=async()=>{const item=collectionItem;if(item&&await removeFromLibrary([item]))$('collection-dialog').close()};
$('collection-close').onclick=()=>$('collection-dialog').close();
let selectedPlaylistId=null,createForTrack=null,renameId=null;
function beginPlaylist(track=null,rename=null){createForTrack=track;renameId=rename?.id||null;$('playlist-heading').textContent=rename?'Rename playlist':'New playlist';$('playlist-name').value=rename?.name||'';$('playlist-dialog').showModal()}
$('new-playlist').onclick=()=>beginPlaylist();
$('playlist-create').onclick=()=>beginPlaylist();
$('collection-new').onclick=()=>{const track=collectionItem;$('collection-dialog').close();beginPlaylist(track)};
$('playlist-cancel').onclick=()=>$('playlist-dialog').close();
$('playlist-form').onsubmit=async e=>{e.preventDefault();const name=$('playlist-name').value.trim();if(!name||name.length>80){notice('Enter a playlist name of 1–80 characters.');return}try{const id=renameId||crypto.randomUUID();let next=renameId?{...collections,playlists:collections.playlists.map(p=>p.id===id?{...p,name}:p)}:addPlaylist(collections,id,name);if(createForTrack&&local.some(t=>t.id===createForTrack.id))next=togglePlaylistTrack(next,id,createForTrack.id);if(await commitCollections(next)){selectedPlaylistId=id;renderPlaylistPage();$('playlist-dialog').close();notice('Playlist saved.');}}catch(e){notice(e.message)}};
function renderPlaylistPage(){const root=$('playlist-grid');root.replaceChildren();if(!collections.playlists.length){const p=document.createElement('p');p.className='empty';p.textContent='No playlists yet. Create your first playlist.';root.append(p)}for(const p of collections.playlists){const b=document.createElement('button');b.className='playlist-tile';b.setAttribute('aria-pressed',String(selectedPlaylistId===p.id));const art=document.createElement('div');art.className='cover';paintCover(art,byIds(p.trackIds)[0]);const title=document.createElement('strong');title.textContent=p.name;const sub=document.createElement('small');sub.textContent=byIds(p.trackIds).length+' songs';b.append(art,title,sub);b.onclick=()=>{selectedPlaylistId=p.id;renderPlaylistPage()};root.append(b)}const p=collections.playlists.find(x=>x.id===selectedPlaylistId);$('playlist-detail').hidden=!p;if(!p)return;$('playlist-detail-title').textContent=p.name;const items=byIds(p.trackIds);$('playlist-play-all').disabled=!items.length;const list=$('playlist-detail-tracks');rows(list,items,i=>start(items,i),enqueue);Array.from(list.querySelectorAll('.track')).forEach((row,i)=>{const b=document.createElement('button');b.innerHTML=ICON.minus;b.title='Remove from playlist';b.setAttribute('aria-label','Remove '+items[i].title+' from playlist');b.onclick=()=>{const current=collections.playlists.find(x=>x.id===p.id);if(current?.trackIds.includes(items[i].id))commitCollections(togglePlaylistTrack(collections,p.id,items[i].id))};const up=document.createElement('button');up.className='secondary playlist-action';up.type='button';up.textContent='Up';up.setAttribute('aria-label','Move '+items[i].title+' up in playlist');up.disabled=i===0;up.onclick=()=>commitCollections(movePlaylistTrack(collections,p.id,i,i-1));const down=document.createElement('button');down.className='secondary playlist-action';down.type='button';down.textContent='Down';down.setAttribute('aria-label','Move '+items[i].title+' down in playlist');down.disabled=i===items.length-1;down.onclick=()=>commitCollections(movePlaylistTrack(collections,p.id,i,i+1));row.append(up,down,b)})}
$('playlist-play-all').onclick=()=>{const items=byIds(collections.playlists.find(p=>p.id===selectedPlaylistId)?.trackIds||[]);if(items.length)start(items,items[0])};
$('playlist-rename').onclick=()=>{const p=collections.playlists.find(p=>p.id===selectedPlaylistId);if(p)beginPlaylist(null,p)};
$('playlist-delete').onclick=async()=>{const p=collections.playlists.find(p=>p.id===selectedPlaylistId);if(p&&confirm('Delete this playlist? Your music files will remain.')){if(await commitCollections({...collections,playlists:collections.playlists.filter(x=>x.id!==p.id)})){selectedPlaylistId=null;renderPlaylistPage()}}};
function renderPicker(){const p=collections.playlists.find(p=>p.id===selectedPlaylistId);const root=$('picker-tracks');root.replaceChildren();if(!p)return;const term=$('picker-search').value.toLowerCase();for(const t of local.filter(t=>(t.title+' '+t.artist).toLowerCase().includes(term))){const label=document.createElement('label');label.className='picker-row';const box=document.createElement('input');box.type='checkbox';box.checked=p.trackIds.includes(t.id);box.onchange=async()=>{box.disabled=true;const current=collections.playlists.find(x=>x.id===p.id);if(current&&current.trackIds.includes(t.id)!==box.checked)await commitCollections(togglePlaylistTrack(collections,p.id,t.id));renderPicker()};const name=document.createElement('span');name.textContent=t.title+' — '+t.artist;label.append(box,name);root.append(label)}if(!root.children.length)root.textContent='No matching local songs.'}
$('playlist-add-songs').onclick=()=>{$('picker-search').value='';renderPicker();$('playlist-picker').showModal()};
$('picker-search').oninput=renderPicker;$('picker-close').onclick=()=>$('playlist-picker').close();
$('np-playlist').onclick=()=>{if(active?.file){$('now-dialog').close();openOptions(active)}};
$('expand-player').onclick=()=>{syncFull();$('now-dialog').showModal();requestAnimationFrame(centerLyrics)};
$('np-close').onclick=()=>$('now-dialog').close();
// Now Playing shows one panel at a time (Lyrics, Up next or Insights); arrow keys move between tabs.
const npTabs=[...document.querySelectorAll('.np-tab')];
function showNpPanel(name,focus=false){for(const t of npTabs){const on=t.dataset.panel===name;t.setAttribute('aria-selected',String(on));t.tabIndex=on?0:-1;if(on&&focus)t.focus()}for(const p of document.querySelectorAll('.np-panel'))p.hidden=p.dataset.panel!==name;if(name==='lyrics')requestAnimationFrame(centerLyrics)}
npTabs.forEach((t,i)=>{t.onclick=()=>showNpPanel(t.dataset.panel);t.onkeydown=e=>{const step={ArrowRight:1,ArrowLeft:-1}[e.key];if(!step)return;e.preventDefault();const next=npTabs[(i+step+npTabs.length)%npTabs.length];showNpPanel(next.dataset.panel,true)}});
showNpPanel('lyrics');
for(const [full,mini] of Object.entries({'np-play':'play','np-prev':'previous','np-next':'next','np-shuffle':'shuffle','np-repeat':'repeat'}))$(full).onclick=()=>$(mini).click();
$('np-seek').oninput=()=>{if(Number.isFinite(audio.duration))audio.currentTime=Number($('np-seek').value)};
$('np-favorite').onclick=()=>{if(active?.file)commitCollections(toggleFavorite(collections,active.id))};
$('dock-favourite').onclick=()=>$('np-favorite').click();

$('home-shuffle').onclick=()=>{
  const tracks=shuffled(local);
  if(tracks.length)start(tracks,tracks[0]);
};
$('home-play-favourites').onclick=()=>{
  const tracks=byIds(collections.favorites);
  if(tracks.length)start(tracks,tracks[0]);
};

document.addEventListener('keydown',event=>{
  if(!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey||event.key.toLowerCase()!=='k'
    ||document.querySelector('dialog[open]'))return;
  event.preventDefault();
  if(location.hash!=='#search'){
    location.hash='search';
    navigate();
  }
  $('query').focus();
});
$('np-queue').onclick=()=>{$('now-dialog').close();location.hash='queue'};
$('np-echo').onclick=()=>{$('now-dialog').close();location.hash='echo'};
async function restoreLibrary(){setLibraryBusy();restoring=true;try{db=await openLibrary();const restored=await readLibrary(db);local=restored.tracks.filter(t=>t.file instanceof Blob&&t.file.size>0);savedIds=new Set(local.map(t=>t.id));collections=restored.collections;notice(local.length?local.length+' local tracks restored.':'Device library ready.');let state=null;try{state=restoreCheckpoint(JSON.parse(localStorage.getItem('playgo-resume-v1')||'null'),local)}catch{}if(state&&uiPrefs.resume){q.set(state.items,state.index);q.shuffle=state.shuffle;q.repeat=state.repeat;$('shuffle').setAttribute('aria-pressed',String(q.shuffle));$('repeat').setAttribute('aria-pressed',String(q.repeat!=='off'));$('repeat').setAttribute('aria-label','Repeat '+q.repeat);$('repeat').classList.toggle('repeat-one',q.repeat==='one');await loadCurrent({autoplay:false,position:state.position});}}catch{db=null;vaultError='Device storage unavailable. Imported files may only last for this session.';notice(vaultError)}finally{restoring=false;libraryBusy=false;setLibraryBusy();renderLocal();syncControls();refreshStorage();syncOffline()}}
function clearResume(){try{localStorage.removeItem('playgo-resume-v1')}catch{}renderVault()}
function saveResume(force=false){if(restoring||resumePending||!active?.file||!savedIds.has(active.id)||!audio.getAttribute('src'))return;if(!force&&Date.now()-lastSavedAt<1500)return;lastSavedAt=Date.now();const state=checkpoint(q,active,audio.ended?0:audio.currentTime);if(state){state.queue=state.queue.filter(id=>savedIds.has(id));try{localStorage.setItem('playgo-resume-v1',JSON.stringify(state))}catch{vaultError='Resume checkpoint could not be stored.'}}renderVault()}
function renderVault(){updateHomeVisibility();const item=active?.file?active:local.find(t=>t.id===collections.recent?.[0])||local[0];$('resume-title').textContent=item?.title||'Nothing to resume yet';$('resume-sub').textContent=item?[item.artist,active?.id===item.id?'Position '+formatTime(resumePending?.position??audio.currentTime):null].filter(Boolean).join(' · '):'Import a song from your device.';$('resume-play').disabled=!item;$('resume-play').textContent=active?.id===item?.id&&!audio.paused?'Ⅱ Pause':'▶ Resume';if(lastResumeKey!==item?.id){lastResumeKey=item?.id;paintCover($('resume-cover'),item)}$('vault-summary').textContent=savedIds.size+' saved track(s)'+(local.length>savedIds.size?' · '+(local.length-savedIds.size)+' session only':'')+(vaultError?' · '+vaultError:'');$('vault-summary').className=vaultError?'storage-warning':'storage-saved';const favs=byIds(collections.favorites);if(homeFavKey!==favs.map(t=>t.id).join('|')+'|'+(active?.id||'')){homeFavKey=favs.map(t=>t.id).join('|')+'|'+(active?.id||'');rows($('home-favorites'),favs.slice(0,4),i=>start(favs,i),enqueue)}updateHomeVisibility()}
async function refreshStorage(){const info=await storageInfo();$('vault-usage').textContent=info.persistent?'Protected storage':'Browser-managed storage';$('vault-audio-size').textContent=formatBytes(local.filter(t=>savedIds.has(t.id)).reduce((sum,t)=>sum+t.file.size,0))+' in '+savedIds.size+' saved tracks';$('storage-detail').textContent=(info.persistent?'Protection granted. ':'Protection not granted. Keep originals. ')+(info.quota!==null?'Browser quota estimate: '+formatBytes(info.quota)+'.':'');$('vault-retry').disabled=local.every(t=>savedIds.has(t.id));$('settings-offline').textContent=navigator.onLine?'Online · local music available offline after app is cached':'Offline · local music only';$('vault-protect').disabled=info.persistent;$('vault-protect').textContent=info.persistent?'Storage protected':'Protect local storage'}
$('vault-protect').onclick=async()=>{const ok=await protectStorage();notice(ok?'Persistent storage granted.':'Browser did not grant persistent storage. Keep original audio files.');await refreshStorage()};
$('resume-play').onclick=()=>{if(active?.file)toggle();else{const item=local.find(t=>t.id===collections.recent?.[0])||local[0];if(item)start(local,item)}};
window.addEventListener('pagehide',()=>saveResume(true));document.addEventListener('visibilitychange',()=>{if(document.hidden)saveResume(true)});

let coverUrls=new Map(),lastArtworkId=null,lastLyricsTrack=null,lastLyricsText=null,lyricLines=[],lastLyricIndex=-2,followLyrics=true;
function paintCover(el,item){el.replaceChildren();if(item?.artwork instanceof Blob){let u=coverUrls.get(item.id);if(!u){u=URL.createObjectURL(item.artwork);coverUrls.set(item.id,u)}const img=document.createElement('img');img.src=u;img.alt='';img.loading='lazy';img.onerror=()=>{el.replaceChildren(document.createTextNode('♫'))};el.append(img)}else el.textContent='♫'}
function decorateLibraryRow(d,item,root){if(!root.closest('#library')||!item.file)return;d.oncontextmenu=e=>{e.preventDefault();openMenu(item,e.clientX,e.clientY)};
// Touch has no right-click: a press held for half a second opens the same menu, and the click that follows is ignored.
let pressTimer=null;d.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'||selectMode)return;clearTimeout(pressTimer);pressTimer=setTimeout(()=>{pressTimer=null;d.dataset.pressed='1';openMenu(item,e.clientX,e.clientY)},500)});for(const t of ['pointerup','pointerleave','pointercancel','pointermove'])d.addEventListener(t,()=>clearTimeout(pressTimer));d.addEventListener('click',e=>{if(d.dataset.pressed){delete d.dataset.pressed;e.stopPropagation();e.preventDefault()}},true);
if(!selectMode)return;const on=selected.has(item.id);d.classList.add('selectable');d.classList.toggle('selected',on);d.querySelectorAll('button').forEach(b=>{b.hidden=true});const box=document.createElement('input');box.type='checkbox';box.className='select-box';box.checked=on;box.setAttribute('aria-label','Select '+item.title);box.onclick=e=>e.stopPropagation();box.onchange=()=>toggleRow(item.id);d.prepend(box);d.onclick=()=>toggleRow(item.id)}
function toggleRow(id){selected=toggleSelection(selected,id);renderGrouped()}
function updateSelectionBar(){const n=selected.size;$('selection-bar').hidden=!selectMode;$('selection-count').textContent=n+(n===1?' song selected':' songs selected');for(const id of ['selection-play','selection-queue','selection-favourite','selection-remove'])$(id).disabled=n===0;$('library-select').setAttribute('aria-pressed',String(selectMode));$('library-select').title=selectMode?'Cancel selection':'Select';$('library-select').setAttribute('aria-label',$('library-select').title)}
function chosenTracks(){return local.filter(t=>selected.has(t.id))}
function exitSelection(){selectMode=false;selected=new Set();renderGrouped()}
$('library-select').onclick=()=>{selectMode=!selectMode;selected=new Set();renderGrouped()};
$('selection-clear').onclick=exitSelection;
$('selection-play').onclick=()=>{const list=chosenTracks();if(list.length){start(list,list[0]);exitSelection()}};
$('selection-queue').onclick=()=>{const list=chosenTracks();if(!list.length)return;const wasEmpty=!q.current;list.forEach(t=>q.append(t));renderQueue();syncControls();saveResume(true);notice(list.length+(list.length===1?' song':' songs')+' added to queue.'+(wasEmpty&&!active?' Press Play to start.':''))};
$('selection-favourite').onclick=()=>{let next=collections;for(const t of chosenTracks())if(!next.favorites.includes(t.id))next=toggleFavorite(next,t.id);commitCollections(next)};
$('selection-remove').onclick=async()=>{if(await removeFromLibrary(chosenTracks()))exitSelection()};

function closeMenu(){const m=$('track-menu');m.hidden=true;m.replaceChildren();menuItem=null}
function openMenu(item,x,y){menuItem=item;const m=$('track-menu');m.replaceChildren();const add=(label,fn)=>{const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.textContent=label;b.onclick=()=>{closeMenu();fn()};m.append(b)};add('Play',()=>start(local,item));add('Add to queue',()=>enqueue(item));add('Add to playlist or favourites',()=>openOptions(item));add('Edit details',()=>openEdit(item));add('Remove from library',()=>removeFromLibrary([item]));m.hidden=false;const r=m.getBoundingClientRect();m.style.left=Math.max(8,Math.min(x,innerWidth-r.width-8))+'px';m.style.top=Math.max(8,Math.min(y,innerHeight-r.height-8))+'px';m.querySelector('button')?.focus()}
document.addEventListener('pointerdown',e=>{const m=$('track-menu');if(!m.hidden&&!m.contains(e.target))closeMenu()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu()});
window.addEventListener('scroll',closeMenu,{passive:true});
window.addEventListener('resize',closeMenu);

function setEditArtPreview(blob){if(editPreviewUrl){URL.revokeObjectURL(editPreviewUrl);editPreviewUrl=null}const el=$('edit-art-preview');el.replaceChildren();if(blob instanceof Blob){editPreviewUrl=URL.createObjectURL(blob);const img=document.createElement('img');img.src=editPreviewUrl;img.alt='';el.append(img)}else el.textContent='♫'}
function openEdit(item){editItem=item;editArt=undefined;for(const k of ['title','artist','album','genre','year'])$('edit-'+k).value=item[k]??'';$('edit-error').textContent='';setEditArtPreview(item.artwork);$('edit-dialog').showModal();$('edit-title').focus()}
function currentEditArt(){return editArt!==undefined?editArt:editItem?.artwork}
$('edit-art-choose').onclick=()=>$('edit-art-file').click();
$('edit-art-file').onchange=()=>{const file=$('edit-art-file').files[0];$('edit-art-file').value='';if(!file)return;const problem=artworkProblem(file);if(problem){$('edit-error').textContent=problem;return}editArt=file;setEditArtPreview(file)};
$('edit-art-remove').onclick=()=>{editArt=null;setEditArtPreview(null);$('edit-error').textContent=''};
$('edit-cancel').onclick=()=>$('edit-dialog').close();
$('edit-dialog').addEventListener('close',()=>{if(editPreviewUrl){URL.revokeObjectURL(editPreviewUrl);editPreviewUrl=null}editItem=null;editArt=undefined});
$('edit-form').onsubmit=async e=>{e.preventDefault();const item=editItem;if(!item)return;const result=cleanMetadata({title:$('edit-title').value,artist:$('edit-artist').value,album:$('edit-album').value,genre:$('edit-genre').value,year:$('edit-year').value});if(!result.ok){$('edit-error').textContent=result.error;return}const art=editArt;await saveTrackEdits(item,result.patch,art);$('edit-dialog').close()};
async function saveTrackEdits(item,patch,art){Object.assign(item,patch);const changedArt=art!==undefined;if(changedArt){item.artwork=art;const u=coverUrls.get(item.id);if(u){URL.revokeObjectURL(u);coverUrls.delete(item.id)}}if(active?.id===item.id){$('track-title').textContent=item.title;$('track-artist').textContent=item.artist;metadata()}renderLocal();renderQueue();syncFull();try{if(db&&savedIds.has(item.id))await patchTrack(db,item.id,changedArt?{...patch,artwork:art}:patch);notice('Details saved.')}catch{notice('Details saved for this session only. Saving to the device failed.')}}

async function removeFromLibrary(items,{confirmed=false}={}){const list=items.filter(t=>t.file);if(!list.length||libraryBusy||collectionBusy)return false;if(!confirmed&&!confirm(list.length===1?'Remove this copy from PlayGo? Your original device file is not deleted.':'Remove '+list.length+' copies from PlayGo? Your original device files are not deleted.'))return false;collectionBusy=true;libraryBusy=true;setLibraryBusy();try{let next=collections;for(const t of list)next=forgetTrack(next,t.id);if(db)for(const t of list)await removeTrack(db,t.id,next);const ids=new Set(list.map(t=>t.id));collections=next;local=local.filter(t=>!ids.has(t.id));for(const id of ids){savedIds.delete(id);const art=coverUrls.get(id);if(art){URL.revokeObjectURL(art);coverUrls.delete(id)}}selected=new Set([...selected].filter(id=>!ids.has(id)));refreshStorage();if(q.items.some(t=>ids.has(t.id))||ids.has(active?.id))$('clear-queue').click();renderLocal();notice(list.length===1?'Removed from PlayGo library.':'Removed '+list.length+' songs from PlayGo library.');return true}catch{notice('Unable to remove local copy.');return false}finally{collectionBusy=false;libraryBusy=false;setLibraryBusy();syncFull()}}
function syncLibraryTabs(){$('library-group').value=libraryPrefs.view;$('library-sort').value=libraryPrefs.sort;document.querySelectorAll('.library-tabs [role=tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.view===libraryPrefs.view)));const grid=libraryPrefs.layout==='grid';$('library-layout').title=grid?'List view':'Grid view';$('library-layout').setAttribute('aria-label',$('library-layout').title);$('library-layout').setAttribute('aria-pressed',String(grid));$('library-local').classList.toggle('grid-view',grid)}
function visibleLibrary(){const matches=filterTracks(local,$('library-search').value);const field=libraryPrefs.view;if(field==='all')return sortTracks(matches,libraryPrefs.sort);if(field==='recent')return recentlyAdded(matches);if(field==='most')return mostPlayed(matches,t=>trackInsight(t).plays);return groupTracks(matches,field).flatMap(([,items])=>items)}
function renderGrouped(){syncLibraryTabs();updateSelectionBar();const field=libraryPrefs.view;const root=$('library-local');const matches=filterTracks(local,$('library-search').value);if(field==='all'||field==='recent'||field==='most'){const list=visibleLibrary();rows(root,list,i=>start(list,i),enqueue);return}root.replaceChildren();for(const [name,items] of groupTracks(matches,field)){const h=document.createElement('h3');h.textContent=name+' · '+items.length;const list=document.createElement('div');list.className='tracks';rows(list,items,i=>start(items,i),enqueue);root.append(h,list)}if(!matches.length)rows(root,[],()=>{})}
$('library-group').onchange=()=>{libraryPrefs.view=$('library-group').value;saveLibraryPrefs();renderGrouped()};
$('library-sort').onchange=()=>{libraryPrefs.sort=$('library-sort').value;saveLibraryPrefs();renderGrouped()};
document.querySelectorAll('.library-tabs [role=tab]').forEach(b=>b.onclick=()=>{libraryPrefs.view=b.dataset.view;saveLibraryPrefs();renderGrouped()});
$('library-search').oninput=()=>renderGrouped();
$('library-play-all').onclick=()=>{const list=visibleLibrary();if(list.length)start(list,list[0])};
$('library-shuffle').onclick=()=>{const list=shuffled(visibleLibrary());if(list.length)start(list,list[0])};
$('library-layout').onclick=()=>{libraryPrefs.layout=libraryPrefs.layout==='grid'?'list':'grid';saveLibraryPrefs();syncLibraryTabs()};

function syncArtworkLyrics(){
  const id=active?.id??'';
  if(lastArtworkId!==id){
    lastArtworkId=id;
    paintCover($('np-art'),active);
    const artwork=coverUrls.get(id);
    const dialog=$('now-dialog');
    if(artwork)dialog.style.setProperty('--playing-artwork','url("'+artwork+'")');
    else dialog.style.removeProperty('--playing-artwork');
    paintCover($('expand-player').querySelector('.cover'),active);
  }

  const raw=active?.lyrics||'';
  if(lastLyricsTrack!==id||lastLyricsText!==raw){
    lastLyricsTrack=id;
    lastLyricsText=raw;
    lyricLines=parseLrc(raw);
    lastLyricIndex=-1;
    const root=$('lyrics-text');
    root.replaceChildren();
    root.scrollTop=0;
    $('lyrics-status').textContent=lyricLines.length?'Synchronized lyrics':raw.trim()?'Untimed lyrics. Import a timed LRC file for live sync.':'No lyrics available';
    for(const line of lyricLines.length?lyricLines:raw.split(/\r?\n/).map(text=>({text}))){
      const text=line.text.replace(/\*\*/g,'').trim();
      if(!text&&line.time===undefined)continue;
      const row=document.createElement('p');
      row.textContent=text;
      row.hidden=!text;
      if(text&&line.time!==undefined){
        row.tabIndex=0;
        row.setAttribute('role','button');
        row.setAttribute('aria-label','Seek to '+formatTime(line.time)+': '+text);
        row.onclick=()=>{
          if(Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,line.time);
        };
        row.onkeydown=event=>{
          if(event.key==='Enter'||event.key===' '){
            event.preventDefault();
            row.click();
          }
        };
      }
      root.append(row);
    }
  }

  $('lyrics-add').disabled=!active?.file;
  updateLyricHighlight();
}

function updateLyricHighlight(){
  if(!lyricLines.length)return;
  const index=lyricIndex(lyricLines,audio.currentTime);
  if(index===lastLyricIndex)return;
  const rows=$('lyrics-text').children;
  rows[lastLyricIndex]?.classList.remove('current-lyric');
  rows[lastLyricIndex]?.removeAttribute('aria-current');
  const first=Math.max(0,Math.min(lastLyricIndex,index));
  const last=Math.max(lastLyricIndex,index);
  for(let i=first;i<=last;i++)rows[i]?.classList.toggle('past-lyric',i<index);
  lastLyricIndex=index;
  const current=rows[index];
  if(current&&!current.hidden){
    current.classList.add('current-lyric');
    current.setAttribute('aria-current','true');
    centerLyrics();
  }
}
function centerLyrics(){if(!followLyrics||!$('now-dialog').open||lastLyricIndex<0)return;const root=$('lyrics-text'),line=root.children[lastLyricIndex];if(!line||line.hidden||!root.clientHeight)return;const top=root.scrollTop+line.getBoundingClientRect().top-root.getBoundingClientRect().top-(root.clientHeight-line.offsetHeight)/2;root.scrollTo({top:Math.max(0,top),behavior:'instant'});}
for(const event of ['wheel','touchstart'])$('lyrics-text').addEventListener(event,()=>{followLyrics=false;$('lyrics-follow').setAttribute('aria-pressed','false')},{passive:true});
$('lyrics-follow').onclick=()=>{followLyrics=!followLyrics;$('lyrics-follow').setAttribute('aria-pressed',String(followLyrics));if(followLyrics)centerLyrics()};
$('lyrics-expand').onclick=()=>{const expanded=$('now-dialog').classList.toggle('lyrics-focus');$('lyrics-expand').setAttribute('aria-pressed',String(expanded));requestAnimationFrame(centerLyrics)};
$('now-dialog').addEventListener('close',()=>{$('now-dialog').classList.remove('lyrics-focus');$('lyrics-expand').setAttribute('aria-pressed','false')});
$('lyrics-add').onclick=()=>$('lyrics-file').click();
$('lyrics-file').onchange=async()=>{const file=$('lyrics-file').files[0],track=active;$('lyrics-file').value='';if(!file||!track?.file)return;if(file.size>100000){notice('Lyrics file exceeds 100 KB.');return}try{const value=await file.text();if(!local.some(t=>t.id===track.id))return;track.lyrics=value;if(db&&savedIds.has(track.id))await patchTrack(db,track.id,{lyrics:value});syncArtworkLyrics()}catch{notice('Lyrics could not be saved.')}};
window.addEventListener('pagehide',e=>{if(!e.persisted)for(const u of coverUrls.values())URL.revokeObjectURL(u)});
const engine=new AudioEngine(localAudio);let audioPrefs=settings(),mutedPreference=false,deadline=null,frame=null;
try{audioPrefs=settings(JSON.parse(localStorage.getItem('playgo-audio-v1')||'{}'))}catch{}
function persistAudio(){try{localStorage.setItem('playgo-audio-v1',JSON.stringify(audioPrefs))}catch{}engine.apply(audioPrefs,currentLoudGain);drawCurve();audio.playbackRate=audioPrefs.speed;document.body.classList.toggle('motion-enabled',audioPrefs.animate);$('speed-value').textContent=audioPrefs.speed+'×';$('art-motion').checked=audioPrefs.animate;$('pref-motion').checked=audioPrefs.animate;$('pref-speed').value=String(audioPrefs.speed);}
let pendingDelete=false,presetMode=null,pendingDeleteTimer=null;
function renderPresets(selected=$('eq-preset').value){const sel=$('eq-preset');const current=selected&&(Object.hasOwn(PRESETS,selected)||Object.hasOwn(audioPrefs.custom,selected))?selected:matchPreset(audioPrefs.gains,audioPrefs.custom);sel.replaceChildren();for(const name of Object.keys(PRESETS))sel.append(new Option(name,name));for(const name of Object.keys(audioPrefs.custom))sel.append(new Option(name,name));const other=new Option('Custom','Custom');other.disabled=true;sel.append(other);sel.value=current;const isCustom=Object.hasOwn(audioPrefs.custom,current);$('preset-rename').disabled=!isCustom;$('preset-delete').disabled=!isCustom;$('preset-delete').textContent=pendingDelete?'Confirm delete':'Delete';}
function openPresetForm(mode){presetMode=mode;$('preset-form').hidden=false;$('preset-name').value=mode==='rename'?$('eq-preset').value:'';$('preset-name-label').textContent=mode==='rename'?'New name':'Preset name';$('preset-confirm').textContent=mode==='rename'?'Rename':'Save';$('preset-error').textContent='';$('preset-name').focus()}
function closePresetForm(){presetMode=null;$('preset-form').hidden=true;$('preset-error').textContent=''}
function cancelPendingDelete(){pendingDelete=false;clearTimeout(pendingDeleteTimer);renderPresets()}
$('eq-preset').onchange=()=>{const name=$('eq-preset').value,gains=presetGains(name,audioPrefs.custom);if(gains){pendingDelete=false;clearTimeout(pendingDeleteTimer);closePresetForm();audioPrefs.gains=gains;renderEq(name);persistAudio()}};
$('preset-save').onclick=()=>openPresetForm('save');
$('preset-rename').onclick=()=>openPresetForm('rename');
$('preset-cancel').onclick=closePresetForm;
$('preset-form').onsubmit=e=>{e.preventDefault();try{const typed=$('preset-name').value;const name=cleanPresetName(typed);if(presetMode==='rename')audioPrefs.custom=renamePreset(audioPrefs.custom,$('eq-preset').value,typed);else audioPrefs.custom=savePreset(audioPrefs.custom,typed,audioPrefs.gains);closePresetForm();pendingDelete=false;persistAudio();renderPresets(name);notice(presetMode==='rename'?'Preset renamed.':'Preset saved.')}catch(err){$('preset-error').textContent=err.message}};
$('preset-delete').onclick=()=>{const name=$('eq-preset').value;if(!Object.hasOwn(audioPrefs.custom,name))return;if(!pendingDelete){pendingDelete=true;renderPresets();clearTimeout(pendingDeleteTimer);pendingDeleteTimer=setTimeout(cancelPendingDelete,4000);return}pendingDelete=false;clearTimeout(pendingDeleteTimer);audioPrefs.custom=deletePreset(audioPrefs.custom,name);persistAudio();renderPresets();notice('Preset deleted.')};
$('eq-reset').onclick=()=>{audioPrefs.gains=resetGains();cancelPendingDelete();closePresetForm();renderEq('Flat');persistAudio();notice('Equalizer bands reset to flat.')};
function balanceLabel(b){return Math.abs(b)<.025?'Centre':(b<0?'Left ':'Right ')+Math.round(Math.abs(b)*100)+'%'}
function syncTone(){for(const k of ['preamp','bass','treble','balance'])$(k).value=audioPrefs[k];$('preamp-value').textContent=audioPrefs.preamp+' dB';$('bass-value').textContent=audioPrefs.bass+' dB';$('treble-value').textContent=audioPrefs.treble+' dB';$('balance-value').textContent=balanceLabel(audioPrefs.balance)}
for(const k of ['preamp','bass','treble','balance'])$(k).oninput=()=>{audioPrefs[k]=Number($(k).value);syncTone();persistAudio()};
function drawCurve(){const c=$('eq-curve');if(!c)return;const g=c.getContext('2d');if(!g)return;const w=c.width,h=c.height,pad=8;g.clearRect(0,0,w,h);g.strokeStyle='#2c3744';g.lineWidth=1;for(const db of [-12,0,12]){const y=h/2-db/12*(h/2-pad);g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke()}const curve=responseCurve(audioPrefs);if(!curve)return;g.strokeStyle='#26d9a0';g.lineWidth=2.5;g.beginPath();curve.freqs.forEach((f,i)=>{const x=Math.log(f/20)/Math.log(1000)*w,y=h/2-Math.max(-12,Math.min(12,curve.db[i]))/12*(h/2-pad);if(i===0)g.moveTo(x,y);else g.lineTo(x,y)});g.stroke()}
function syncProcessing(){$('mono').checked=audioPrefs.mono;$('normalise').checked=audioPrefs.normalise;$('compressor').value=String(Math.round(audioPrefs.compressor*100));$('compressor-value').textContent=audioPrefs.compressor?Math.round(audioPrefs.compressor*100)+'%':'Off'}
$('mono').onchange=()=>{audioPrefs.mono=$('mono').checked;persistAudio()};
$('normalise').onchange=()=>{audioPrefs.normalise=$('normalise').checked;refreshLoudness(active?.file?active:null)};
$('compressor').oninput=()=>{audioPrefs.compressor=Number($('compressor').value)/100;syncProcessing();persistAudio()};
async function refreshLoudness(item){const token=++loudnessToken;if(!item?.file||!audioPrefs.normalise){currentLoudGain=1;$('loudness-status').textContent=audioPrefs.normalise?'Play a local track to measure its loudness.':'';persistAudio();return}let level=loudnessCache.get(item.id);if(level===undefined){$('loudness-status').textContent='Measuring loudness…';try{level=await measureFile(item.file)}catch{level=null}loudnessCache.set(item.id,level)}if(token!==loudnessToken)return;const db=level?normalisationGainDb(level):0;currentLoudGain=10**(db/20);$('loudness-status').textContent=level?'Measured '+level.rmsDb.toFixed(1)+' dB RMS, adjusted '+(db>=0?'+':'')+db.toFixed(1)+' dB'+(engine.context?'':' (enable audio processing to apply)'):'Loudness could not be measured for this file.';persistAudio()}
function renderEq(selected){renderPresets(selected);const root=$('eq-bands');root.replaceChildren();BANDS.forEach((frequency,i)=>{const label=document.createElement('label');label.className='eq-band';const name=document.createElement('span');name.textContent=frequency>=1000?frequency/1000+'k':frequency;const control=document.createElement('input');control.type='range';control.min='-12';control.max='12';control.step='1';control.value=audioPrefs.gains[i];control.setAttribute('aria-label',frequency+' Hz gain');const output=document.createElement('output');output.textContent=control.value+' dB';control.oninput=()=>{audioPrefs.gains[i]=Number(control.value);output.textContent=control.value+' dB';$('eq-preset').value='Custom';persistAudio()};label.append(name,control,output);root.append(label)});}
function syncAudioTools(){const local=!!active?.file;$('audio-enable').disabled=!local;$('audio-enable').textContent=engine.context&&audioPrefs.enabled?'Disable equalizer':'Enable audio processing';$('audio-status').textContent=!local?'Select local music to enable processing. Online audio uses native playback.':engine.context?'Local audio processing is connected.':'Enable processing to use the equalizer and live visualizer.';}
function openAudioTools(){if($('now-dialog').open)$('now-dialog').close();syncAudioTools();$('audio-dialog').showModal();drawLoop();}
$('audio-tools').onclick=openAudioTools;$('np-tools').onclick=openAudioTools;$('audio-close').onclick=()=>$('audio-dialog').close();
$('audio-enable').onclick=async()=>{if(!active?.file)return;try{if(engine.context&&audioPrefs.enabled){audioPrefs.enabled=false}else{await engine.activate();audioPrefs.enabled=true}persistAudio();syncAudioTools()}catch(e){$('audio-status').textContent=e.message;}};

$('visual-mode').value=audioPrefs.mode;$('visual-mode').onchange=()=>{audioPrefs.mode=$('visual-mode').value;persistAudio();drawLoop()};
$('audio-speed').value=String(audioPrefs.speed);$('audio-speed').oninput=()=>{audioPrefs.speed=Number($('audio-speed').value);persistAudio()};
$('art-motion').onchange=()=>{audioPrefs.animate=$('art-motion').checked;persistAudio()};
$('sleep-minutes').onchange=()=>{deadline=sleepDeadline(Number($('sleep-minutes').value));checkSleep()};
function checkSleep(){if(deadline===null){$('sleep-status').textContent='Timer off';return}const remaining=deadline-Date.now();if(remaining<=0){deadline=null;audio.pause();$('sleep-minutes').value='0';$('sleep-status').textContent='Timer finished — playback paused';return}$('sleep-status').textContent='Pauses in '+formatTime(Math.ceil(remaining/1000));}
setInterval(checkSleep,1000);document.addEventListener('visibilitychange',checkSleep);
function drawLoop(){if(frame!==null)return;const tick=()=>{frame=null;if(!$('audio-dialog').open)return;const canvas=$('audio-spectrum');if(active?.file&&engine.context&&!audio.paused&&audioPrefs.mode!=='off')engine.draw(canvas,audioPrefs.mode);else canvas.getContext('2d')?.clearRect(0,0,canvas.width,canvas.height);frame=requestAnimationFrame(tick)};frame=requestAnimationFrame(tick)}
$('audio-dialog').addEventListener('close',()=>{if(frame!==null)cancelAnimationFrame(frame);frame=null});
document.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey||e.repeat||e.target.closest?.('input,textarea,select,button,a,[contenteditable],dialog')||document.querySelector('dialog[open]'))return;if(e.code==='Space'){e.preventDefault();toggle()}else if(e.key==='ArrowRight'&&Number.isFinite(audio.duration)){e.preventDefault();audio.currentTime=Math.min(audio.duration,audio.currentTime+5)}else if(e.key==='ArrowLeft'&&Number.isFinite(audio.duration)){e.preventDefault();audio.currentTime=Math.max(0,audio.currentTime-5)}});
// Engagement is device-local. No synthetic public counts or royalty events.
let insightStore=Object.create(null),countedEpoch=-1,insightKey='',waveFrame=null;
try{const raw=JSON.parse(localStorage.getItem('playgo-insights-v1')||'{}');for(const [id,v] of Object.entries(raw))if(v&&typeof v==='object')insightStore[id]={plays:Number.isSafeInteger(v.plays)&&v.plays>=0?v.plays:0,shares:Number.isSafeInteger(v.shares)&&v.shares>=0?v.shares:0}}catch{}
function insightId(t){return t?.hash||t?.id}
function trackInsight(t){const key=insightId(t);return key?(insightStore[key]??={plays:0,shares:0}):{plays:0,shares:0}}
function saveInsights(){renderDesktopMusic();try{localStorage.setItem('playgo-insights-v1',JSON.stringify(insightStore))}catch{notice('Track statistics could not be saved.')}renderInsights()}
function recordLocalPlay(){if(!active?.file||countedEpoch===sourceEpoch)return;countedEpoch=sourceEpoch;trackInsight(active).plays++;saveInsights()}
function renderInsights(){const localTrack=!!active?.file;const stats=localTrack?trackInsight(active):null;const liked=localTrack&&collections.favorites.includes(active.id);const key=JSON.stringify([active?.id,stats?.plays,stats?.shares,liked]);if(insightKey===key)return;insightKey=key;$('insight-scope').textContent=localTrack?'On this device':'Online totals unavailable';$('insight-plays').textContent=stats?stats.plays:'—';$('insight-streams').textContent='—';$('insight-likes').textContent=localTrack?(liked?'1':'0'):'—';$('insight-shares').textContent=stats?stats.shares:'—';$('np-like-shortcut').textContent=liked?'♥':'♡';$('np-like-shortcut').classList.toggle('liked',liked);$('np-like-shortcut').disabled=!localTrack;$('np-like-shortcut').setAttribute('aria-pressed',String(!!liked));$('np-share').disabled=!localTrack||!navigator.share}
$('np-like-shortcut').onclick=()=>$('np-favorite').click();
$('np-share').onclick=async()=>{const track=active;if(!track?.file||!navigator.share)return;try{await navigator.share({title:track.title,text:track.title+' — '+track.artist});trackInsight(track).shares++;saveInsights();notice('Track information shared.')}catch(e){if(e.name!=='AbortError')notice('Sharing is unavailable.')}};
function renderUpNext(){const root=$('np-upnext-list');root.replaceChildren();const upcoming=q.items.slice(Math.max(0,q.index+1),Math.max(0,q.index+1)+2);if(!upcoming.length){root.textContent='No upcoming tracks';return}for(const [offset,item] of upcoming.entries()){const b=document.createElement('button');b.className='upnext-row';const art=document.createElement('div');art.className='cover';paintCover(art,item);const label=document.createElement('span');const title=document.createElement('strong');title.textContent=item.title;const sub=document.createElement('small');sub.textContent=item.artist;b.append(art,label);label.append(title,sub);b.onclick=()=>{if(q.select(q.index+1+offset))loadCurrent()};root.append(b)}}
$('np-queue-open').onclick=()=>$('np-queue').click();
function drawNowWave(){waveFrame=null;const canvas=$('np-wave');if(!$('now-dialog').open)return;updateLyricHighlight();const available=!!active?.file&&!!engine.context&&!audio.paused&&audioPrefs.mode!=='off';canvas.hidden=!available;if(available)engine.draw(canvas,'wave');waveFrame=requestAnimationFrame(drawNowWave)}
$('expand-player').addEventListener('click',()=>{if(waveFrame===null)waveFrame=requestAnimationFrame(drawNowWave)});
// Mini player: swiping up on the dock on phones opens Now Playing, the same as tapping the track.
(()=>{const dock=document.querySelector('footer.player');let startY=null;const narrow=()=>matchMedia('(max-width:740px)').matches;dock.addEventListener('pointerdown',e=>{startY=e.target.closest('.controls,.extras,input')?null:e.clientY});dock.addEventListener('pointerup',e=>{if(startY!==null&&narrow()&&startY-e.clientY>40)$('expand-player').click();startY=null});dock.addEventListener('pointercancel',()=>{startY=null})})();
$('now-dialog').addEventListener('close',()=>{if(waveFrame!==null)cancelAnimationFrame(waveFrame);waveFrame=null});
let desktopMusicKey='';
function renderDesktopMusic(){const recent=byIds(collections.recent||[]).slice(0,8);const ranked=local.filter(t=>trackInsight(t).plays>0).sort((a,b)=>trackInsight(b).plays-trackInsight(a).plays).slice(0,6);const focus=active?.file?active:recent[0]||local[0];const key=JSON.stringify([recent.map(t=>t.id),ranked.map(t=>[t.id,trackInsight(t).plays]),focus?.id,collections.favorites]);if(key===desktopMusicKey)return;desktopMusicKey=key;rows($('desktop-recent-list'),recent,t=>start(recent,t),enqueue);rows($('desktop-popular'),ranked,t=>start(ranked,t),enqueue);if(!ranked.length)$('desktop-popular').textContent='Your most played songs will appear here.';paintCover($('desktop-focus-art'),focus);$('desktop-focus-title').textContent=focus?.artist||'Your music';$('desktop-focus-sub').textContent=focus?.title||'Choose a track to listen'}
$('desktop-search-form').onsubmit=e=>{e.preventDefault();$('query').value=$('desktop-search-input').value;location.hash='search';search()};
let homeFavKey=null;let uiPrefs={resume:true,compact:true};try{const p=JSON.parse(localStorage.getItem('playgo-ui-v2')||'{}');uiPrefs={resume:p.resume!==false,compact:p.compact!==false}}catch{}
function updateHomeVisibility(){const empty=!local.length&&!active;$('home-onboarding').hidden=!empty;document.querySelector('#home .home-feature').hidden=empty;for(const [id,show] of [['recent-local',!!collections.recent?.length],['home-favorites',!!collections.favorites.length],['home-playlists',!!collections.playlists.length],['home-local',!!local.length],['home-artists',!!local.length],['home-albums',!!local.length]]){const el=$(id);el.hidden=!show;el.previousElementSibling.hidden=!show}const online=!!config.apiBase;for(const id of ['catalog-info','home-catalog'])$(id).hidden=!online;$('catalog-state').parentElement.hidden=!online}
function saveUiPrefs(){try{localStorage.setItem('playgo-ui-v2',JSON.stringify(uiPrefs))}catch{notice('Preferences are session only.')}document.body.classList.toggle('compact-tracks',uiPrefs.compact)}
$('pref-resume').checked=uiPrefs.resume;$('pref-compact').checked=uiPrefs.compact;saveUiPrefs();
$('pref-resume').onchange=()=>{uiPrefs.resume=$('pref-resume').checked;saveUiPrefs()};
$('pref-compact').onchange=()=>{uiPrefs.compact=$('pref-compact').checked;saveUiPrefs()};
$('pref-motion').onchange=()=>{audioPrefs.animate=$('pref-motion').checked;persistAudio()};
$('pref-speed').onchange=()=>{$('audio-speed').value=$('pref-speed').value;$('audio-speed').dispatchEvent(new Event('input'))};
$('settings-audio').onclick=openAudioTools;
$('home-import').onclick=()=>$('library-add').click();
$('vault-retry').onclick=async()=>{if(libraryBusy)return;libraryBusy=true;setLibraryBusy();let count=0;try{if(!db)db=await openLibrary();for(const t of local.filter(t=>!savedIds.has(t.id))){try{await saveVerifiedTrack(db,t);savedIds.add(t.id);count++}catch{}}vaultError=local.some(t=>!savedIds.has(t.id))?'Some files remain session only. Keep originals.':'';renderLocal();await refreshStorage();notice(count+' songs saved. '+(vaultError||''))}catch{notice('Storage is unavailable. Keep original files.')}finally{libraryBusy=false;setLibraryBusy()}};
const systemTheme=matchMedia('(prefers-color-scheme: dark)');
let themePreference='dark';try{const saved=localStorage.getItem('playgo-theme-v1');if(['dark','dim','light','system'].includes(saved))themePreference=saved}catch{}
function applyTheme(){const theme=themePreference==='system'?(systemTheme.matches?'dark':'dim'):themePreference;document.documentElement.dataset.theme=theme;document.querySelector('meta[name="theme-color"]').content=theme==='dark'?'#15131e':theme==='dim'?'#282534':'#d9d5e3';$('pref-theme').value=themePreference}
$('pref-theme').onchange=()=>{themePreference=$('pref-theme').value;try{localStorage.setItem('playgo-theme-v1',themePreference)}catch{notice('Theme preference is session only.')}applyTheme()};systemTheme.addEventListener?.('change',()=>{if(themePreference==='system')applyTheme()});applyTheme();
localAudio.preservesPitch=true;remoteAudio.preservesPitch=true;renderEq();syncTone();syncProcessing();persistAudio();renderLocal();renderQueue();syncControls();navigate();progress();restoreLibrary();
// Offline: the shell and local library keep working; catalogue requests are the only thing that fails.
function syncOffline(){$('offline-banner').hidden=navigator.onLine;$('settings-offline').textContent=navigator.onLine?'Online · local music available offline after app is cached':'Offline · local music only'}
window.addEventListener('offline',syncOffline);
window.addEventListener('online',()=>{syncOffline();notice('Back online.')});
syncOffline();
if('serviceWorker' in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.mjs',{scope:'./'}).catch(()=>{});
