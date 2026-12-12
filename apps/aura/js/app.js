import { DB } from './db.js';
import {
  readID3, parseFilename, getDuration, decodeToBuffer, analyzeBuffer,
  computeFingerprint, matchFingerprint, AI_THRESHOLD,
} from './audio.js';

const AUDIO_RE = /\.(mp3|m4a|aac|flac|wav|ogg|oga|opus|webm)$/i;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (s) => (isFinite(s) && s >= 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '--:--');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
const tick = () => new Promise((r) => setTimeout(r, 0));
const hueOf = (s) => [...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
const isAI = (t) => !!t?.ai && t.ai.score >= AI_THRESHOLD;
const panel = (v) => $(`[data-panel="${v}"]`);
const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

const audio = new Audio();
audio.preload = 'auto';

const state = {
  tracks: new Map(),
  sigs: new Set(),
  playlists: [],
  queue: [],
  pos: -1,
  flow: false,
  flowHistory: [],
  repeat: 'off',
  playing: null,
  view: 'home',
  filter: { library: 'all', search: 'all' },
  searchQ: '',
  searchIds: [],
  urls: new Map(),
  echoHtml: '',
  pendingFile: null,
  pendingTrack: null,
  cancel: false,
  busy: false,
};

// ---------- boot ----------

async function init() {
  bindGlobal();
  bindAudio();
  bindMediaKeys();
  const [tracks, playlists] = await Promise.all([DB.getAll('tracks'), DB.getAll('playlists')]);
  tracks.forEach((t) => {
    state.tracks.set(t.id, t);
    state.sigs.add(t.sig);
  });
  state.playlists = playlists.sort((a, b) => a.createdAt - b.createdAt);
  showView('home');
  renderPlayer();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

init().catch((err) => toast(`Storage failed: ${err.message}`));

function bindGlobal() {
  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('input', onInput);
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !/INPUT|TEXTAREA/.test(e.target.tagName)) {
      e.preventDefault();
      togglePlay();
    }
  });
  $('#fileInput').addEventListener('change', (e) => {
    const items = [...e.target.files].map((f) => ({ file: f, rel: f.name }));
    e.target.value = '';
    importBatch(items, 'upload');
  });
  $('#dirInput').addEventListener('change', (e) => {
    const items = [...e.target.files]
      .filter((f) => AUDIO_RE.test(f.name))
      .map((f) => ({ file: f, rel: f.webkitRelativePath || f.name }));
    e.target.value = '';
    importBatch(items, 'scan');
  });
  $('#echoFile').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) echoCheckFile(f);
  });
  document.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
  });
  document.addEventListener('drop', (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    const items = [...e.dataTransfer.files].filter((f) => AUDIO_RE.test(f.name)).map((f) => ({ file: f, rel: f.name }));
    importBatch(items, 'upload');
  });
}

function bindAudio() {
  audio.addEventListener('timeupdate', paintTime);
  audio.addEventListener('loadedmetadata', () => {
    const t = state.tracks.get(state.playing);
    if (t && !t.duration && isFinite(audio.duration)) {
      t.duration = audio.duration;
      DB.put('tracks', t);
    }
    paintTime();
  });
  audio.addEventListener('play', renderPlayer);
  audio.addEventListener('pause', renderPlayer);
  audio.addEventListener('ended', () => {
    if (state.repeat === 'one') {
      audio.currentTime = 0;
      audio.play().catch(() => {});
    } else {
      next();
    }
  });
  audio.addEventListener('error', () => {
    if (state.playing) toast('This file could not be played');
  });
}

function bindMediaKeys() {
  if (!('mediaSession' in navigator)) return;
  const h = (action, fn) => {
    try {
      navigator.mediaSession.setActionHandler(action, fn);
    } catch {
      /* action not supported */
    }
  };
  h('play', () => audio.play());
  h('pause', () => audio.pause());
  h('nexttrack', () => next());
  h('previoustrack', () => prev());
}

// ---------- events ----------

async function onClick(e) {
  if (e.target.id === 'modal') return closeModal();
  const view = e.target.closest('[data-view]');
  if (view) return showView(view.dataset.view);
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const { act, id } = el.dataset;
  switch (act) {
    case 'play': return startQueue(ctxIds(el.closest('[data-ctx]')?.dataset.ctx || 'library'), id);
    case 'play-one': return startQueue([id], id);
    case 'pl-play': return startQueue(plIds(id), null);
    case 'flow-pl': return startQueue(plIds(id), null, true);
    case 'flow-start': return startFlow(state.playing);
    case 'toggle': return togglePlay();
    case 'next': return next();
    case 'prev': return prev();
    case 'shuffle': return shuffleUpcoming();
    case 'repeat': return cycleRepeat();
    case 'flow': return toggleFlow();
    case 'fav': return toggleFav(id || state.playing);
    case 'addpl': return openPicker(id || state.playing);
    case 'pl-add': return addToPlaylist(el.dataset.pl, el.dataset.id);
    case 'pl-open': showView('playlists'); return openPlaylist(id);
    case 'pl-delete': return deletePlaylist(id);
    case 'pl-remove': return removeFromPl(el.dataset.pl, id);
    case 'del': return deleteTrack(id);
    case 'filter': state.filter[el.dataset.group] = el.dataset.f; return renderView(state.view);
    case 'import': return $('#fileInput').click();
    case 'scan': return scanStorage();
    case 'analyze': return analyzeLibrary();
    case 'echo-listen': return echoListen();
    case 'echo-file': return $('#echoFile').click();
    case 'echo-add': return echoAdd();
    case 'cancel': state.cancel = true; return;
    case 'open-now': return openNow();
    case 'close-now': return closeNow();
    case 'close-modal': return closeModal();
  }
}

async function onSubmit(e) {
  e.preventDefault();
  const f = e.target;
  const name = new FormData(f).get('name');
  if (f.id === 'plForm') {
    const pl = await createPlaylist(name);
    toast(`Created “${pl.name}”`);
    renderPlaylists();
    openPlaylist(pl.id);
  }
  if (f.id === 'modalPl') {
    const pl = await createPlaylist(name);
    await addToPlaylist(pl.id, state.pendingTrack);
  }
}

function onInput(e) {
  const t = e.target;
  if (t.id === 'searchInput') {
    state.searchQ = t.value;
    return paintSearch();
  }
  if (t.dataset.np === 'seek' && audio.duration) audio.currentTime = (t.value / 1000) * audio.duration;
}

// ---------- navigation & rendering ----------

function showView(v) {
  state.view = v;
  $$('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  $$('[data-panel]').forEach((s) => (s.hidden = s.dataset.panel !== v));
  renderView(v);
  $('.content').scrollTop = 0;
}

function renderView(v = state.view) {
  const map = { home: renderHome, search: renderSearch, library: renderLibrary, playlists: renderPlaylists, echo: renderEcho };
  map[v]?.();
  renderSidebarStats();
}

function renderAll() {
  renderView();
  renderPlayer();
}

function renderSidebarStats() {
  const t = state.playing ? state.tracks.get(state.playing) : null;
  const ai = t ? (isAI(t) ? 'AI' : t.ai ? 'clean' : '—') : '—';
  $('#sideStats').innerHTML = `
    <p class="eyebrow">Active track stats</p>
    <div class="stat-row"><span title="Plays">▶ ${t?.plays || 0}</span><span title="Favourite">♥ ${t?.favourite ? 1 : 0}</span><span title="AI triage">✦ ${ai}</span></div>
    <p class="fine">${t ? esc(t.title) : 'Nothing playing'}</p>`;
}

function renderHome() {
  const all = [...state.tracks.values()];
  const recent = all.sort((a, b) => b.addedAt - a.addedAt);
  const favs = recent.filter((t) => t.favourite);
  const ai = recent.filter(isAI);
  panel('home').innerHTML = `
    <header class="hero glass">
      <div>
        <p class="eyebrow">${greeting()}</p>
        <h1>Your sound, <span class="grad">in flow</span></h1>
        <p class="muted">${all.length} tracks · ${favs.length} favourites · ${ai.length} AI-flagged</p>
      </div>
      <div class="head-actions">
        <button class="btn primary" data-act="flow-start">∞ Start Flow</button>
        <button class="btn ghost" data-act="scan">◎ Scan storage</button>
      </div>
    </header>
    ${shelf('Recently added', recent, 'recent', 'Nothing yet. Add music or scan a folder in Library.')}
    ${shelf('Favourites', favs, 'favs', 'No favourites yet. Tap ♥ on any track.')}
    ${shelf('AI-flagged', ai, 'ai', 'Run “Analyse” in Echo to flag AI-made tracks.')}
    <section class="glass section"><div class="section-head"><h2>Playlists</h2></div>${plCards(true)}</section>`;
}

function shelf(title, list, ctx, empty) {
  return `<section class="glass section">
    <div class="section-head"><h2>${title}</h2><span class="muted">${list.length}</span></div>
    ${list.length
      ? `<div class="shelf" data-ctx="${ctx}">${list.slice(0, 14).map((t) => `
          <button class="card" data-act="play" data-id="${t.id}">${artSvg(t)}<b>${esc(t.title)}</b><small>${esc(t.artist)}</small></button>`).join('')}</div>`
      : `<p class="empty">${empty}</p>`}
  </section>`;
}

function plCards(withFavs) {
  const favs = withFavs
    ? `<button class="pl-card" data-act="pl-open" data-id="favs"><span class="pl-art fav">♥</span><b>Favourites</b><small>${favIds().length} tracks</small></button>`
    : '';
  const lists = state.playlists
    .map((p) => `<button class="pl-card" data-act="pl-open" data-id="${p.id}"><span class="pl-art" style="--h:${hueOf(p.id)}">♪</span><b>${esc(p.name)}</b><small>${plIds(p.id).length} tracks</small></button>`)
    .join('');
  const body = favs + lists;
  return body ? `<div class="pl-grid">${body}</div>` : '<p class="empty">No playlists yet. Create one in Playlists.</p>';
}

function chips(group, items) {
  const cur = state.filter[group];
  return items
    .map(([f, label]) => `<button class="chip${cur === f ? ' on' : ''}" data-act="filter" data-group="${group}" data-f="${f}">${label}</button>`)
    .join('');
}

const CHIP_ITEMS = [['all', 'All'], ['favs', 'Favourites'], ['ai', 'AI-flagged']];

function renderSearch() {
  panel('search').innerHTML = `
    <header class="page-head"><div><h1>Search</h1><p class="muted">Titles, artists, albums and file names</p></div></header>
    <div class="glass searchbox"><input id="searchInput" type="search" placeholder="Search your library…" value="${esc(state.searchQ)}" autocomplete="off" /></div>
    <div class="chips">${chips('search', CHIP_ITEMS)}</div>
    <div id="searchResults"></div>`;
  paintSearch();
}

function paintSearch() {
  const q = state.searchQ.trim().toLowerCase();
  const f = state.filter.search;
  const list = [...state.tracks.values()]
    .filter((t) => {
      if (f === 'favs' && !t.favourite) return false;
      if (f === 'ai' && !isAI(t)) return false;
      if (!q) return true;
      return [t.title, t.artist, t.album, t.name, t.meta].join(' ').toLowerCase().includes(q);
    })
    .sort((a, b) => a.title.localeCompare(b.title));
  state.searchIds = list.map((t) => t.id);
  const box = $('#searchResults');
  if (!box) return;
  box.innerHTML = list.length
    ? `<div class="tracklist" data-ctx="search">${list.slice(0, 300).map((t) => trackRow(t)).join('')}</div>`
    : '<p class="empty glass">No matches. Try another word, or import music first.</p>';
}

function libraryList() {
  const f = state.filter.library;
  return [...state.tracks.values()]
    .filter((t) => f === 'all' || (f === 'favs' && t.favourite) || (f === 'ai' && isAI(t)))
    .sort((a, b) => a.title.localeCompare(b.title));
}

function renderLibrary() {
  const list = libraryList();
  panel('library').innerHTML = `
    <header class="page-head">
      <div><h1>Library</h1><p class="muted">${state.tracks.size} tracks stored on this device</p></div>
      <div class="head-actions">
        <button class="btn ghost" data-act="import">+ Add music</button>
        <button class="btn primary" data-act="scan">◎ Scan storage</button>
        <button class="btn ghost" data-act="analyze">✦ Analyse</button>
      </div>
    </header>
    <div class="dropzone glass">Drop audio files anywhere on this page, or use “Add music”.</div>
    <div class="chips">${chips('library', CHIP_ITEMS)}</div>
    <div class="tracklist" data-ctx="library">${list.length ? list.map((t) => trackRow(t)).join('') : '<p class="empty">Nothing here yet. Add music or scan a folder.</p>'}</div>`;
}

function renderPlaylists() {
  panel('playlists').innerHTML = `
    <header class="page-head"><div><h1>Playlists</h1><p class="muted">Build sets by hand, or let Flow carry them.</p></div></header>
    <form class="glass inline-form" id="plForm"><input name="name" placeholder="New playlist name" maxlength="60" required /><button class="btn primary">Create</button></form>
    ${plCards(true)}
    <div id="plDetail"></div>`;
}

function openPlaylist(id) {
  const isFav = id === 'favs';
  const pl = isFav ? { id: 'favs', name: 'Favourites' } : state.playlists.find((p) => p.id === id);
  const el = $('#plDetail');
  if (!pl || !el) return;
  const ids = plIds(id);
  el.innerHTML = `<section class="glass section" data-ctx="pl:${pl.id}">
    <div class="section-head">
      <div><h2>${esc(pl.name)}</h2><p class="muted">${ids.length} tracks</p></div>
      <div class="head-actions">
        <button class="btn primary" data-act="pl-play" data-id="${pl.id}">▶ Play</button>
        <button class="btn ghost" data-act="flow-pl" data-id="${pl.id}">∞ Flow</button>
        ${isFav ? '' : `<button class="btn danger" data-act="pl-delete" data-id="${pl.id}">Delete</button>`}
      </div>
    </div>
    <div class="tracklist">${ids.length
      ? ids.map((i) => trackRow(state.tracks.get(i), isFav ? null : pl.id)).join('')
      : '<p class="empty">Empty. Use + on any track to add it here.</p>'}</div>
  </section>`;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderEcho() {
  const ai = [...state.tracks.values()].filter(isAI);
  panel('echo').innerHTML = `
    <header class="page-head"><div><h1>Echo</h1><p class="muted">Recognise tracks from your library · triage AI-made music</p></div></header>
    <section class="glass echo-hero">
      <div class="radar sm" id="echoRadar" aria-hidden="true">
        <span class="ring r1"></span><span class="ring r2"></span><span class="ring r3"></span>
        <span class="sweep"></span><span class="core"></span>
        <span class="blip b1"></span><span class="blip b2"></span><span class="blip b3"></span>
      </div>
      <div class="echo-copy">
        <p class="eyebrow" id="echoState">Idle</p>
        <p class="muted" id="echoMsg">Listen to a sample to identify it, or check a file for AI traits.</p>
        <div class="head-actions">
          <button class="btn primary" data-act="echo-listen">● Listen (8 s)</button>
          <button class="btn ghost" data-act="echo-file">Check a file</button>
          <button class="btn ghost" data-act="analyze">Analyse library</button>
        </div>
      </div>
    </section>
    <section class="glass section"><div class="section-head"><h2>Result</h2></div><div id="echoResult">${state.echoHtml || '<p class="muted">No result yet.</p>'}</div></section>
    <section class="glass section">
      <div class="section-head"><h2>AI-flagged</h2><span class="muted">${ai.length}</span></div>
      <div class="tracklist" data-ctx="ai">${ai.length ? ai.map((t) => trackRow(t)).join('') : '<p class="empty">None flagged yet. Run “Analyse library”.</p>'}</div>
    </section>`;
}

function setEcho(title, msg, busy) {
  const s = $('#echoState');
  const m = $('#echoMsg');
  const r = $('#echoRadar');
  if (s) s.textContent = title;
  if (m) m.textContent = msg;
  if (r) r.classList.toggle('busy', !!busy);
}

function aiBlock(ai) {
  const pct = Math.round((ai.score || 0) * 100);
  return `<div class="ai-block">
    <div class="ai-top"><b>${esc(ai.label)}</b><span class="muted">${pct}% heuristic score</span></div>
    <div class="meter"><span style="width:${pct}%"></span></div>
    <ul class="signals">${(ai.signals || []).map((s) => `<li>${esc(s)}</li>`).join('') || '<li>No signals fired</li>'}</ul>
    <p class="fine">Heuristic triage only. It checks metadata keywords and audio texture, so it can be wrong in both directions and does not prove how a track was made.</p>
  </div>`;
}

const matchCard = (t) => `<div class="match">${artSvg(t)}
  <div class="meta"><b>${esc(t.title)}</b><small>${esc(t.artist)}</small></div>
  <button class="btn primary" data-act="play-one" data-id="${t.id}">▶ Play</button>
  <button class="icon${t.favourite ? ' on' : ''}" data-act="fav" data-id="${t.id}" aria-label="Favourite">♥</button></div>`;

function trackRow(t, plId) {
  if (!t) return '';
  return `<div class="track${state.playing === t.id ? ' is-playing' : ''}" data-id="${t.id}">
    <button class="row-play" data-act="play" data-id="${t.id}" aria-label="Play ${esc(t.title)}">${artSvg(t)}</button>
    <div class="meta"><b>${esc(t.title)}</b><small>${esc(t.artist)}${t.album ? ` · ${esc(t.album)}` : ''}</small></div>
    ${isAI(t) ? '<span class="badge ai">AI</span>' : ''}
    <span class="dur">${fmt(t.duration)}</span>
    <button class="icon${t.favourite ? ' on' : ''}" data-act="fav" data-id="${t.id}" aria-label="Favourite">♥</button>
    <button class="icon" data-act="addpl" data-id="${t.id}" aria-label="Add to playlist">+</button>
    ${plId
      ? `<button class="icon" data-act="pl-remove" data-pl="${plId}" data-id="${t.id}" aria-label="Remove from playlist">−</button>`
      : `<button class="icon" data-act="del" data-id="${t.id}" aria-label="Delete from library">✕</button>`}
  </div>`;
}

function artSvg(t, big = false) {
  const id = t?.id || 'idle';
  return `<div class="cover${big ? ' big' : ''}" data-art="${id}" style="--h:${hueOf(id)}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" class="disc"/><circle cx="50" cy="50" r="31" class="groove"/><circle cx="50" cy="50" r="17" class="label"/><circle cx="50" cy="50" r="3" class="hole"/></svg></div>`;
}

// ---------- id helpers ----------

const favIds = () => [...state.tracks.values()].filter((t) => t.favourite).map((t) => t.id);
const plIds = (id) => {
  const ids = id === 'favs' ? favIds() : state.playlists.find((p) => p.id === id)?.trackIds || [];
  return ids.filter((i) => state.tracks.has(i));
};
function ctxIds(ctx) {
  if (ctx === 'library') return libraryList().map((t) => t.id);
  if (ctx === 'search') return state.searchIds;
  if (ctx === 'recent') return [...state.tracks.values()].sort((a, b) => b.addedAt - a.addedAt).map((t) => t.id);
  if (ctx === 'favs') return favIds();
  if (ctx === 'ai') return [...state.tracks.values()].filter(isAI).map((t) => t.id);
  if (ctx.startsWith('pl:')) return plIds(ctx.slice(3));
  return [];
}

// ---------- toast & modal ----------

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 2600);
}

function openModal(html, pending = null) {
  state.pendingTrack = pending;
  $('#modalBody').innerHTML = html;
  $('#modal').hidden = false;
}
function closeModal() {
  $('#modal').hidden = true;
}

function openPicker(trackId) {
  if (!trackId) return toast('Pick a track first');
  openModal(
    `<h2>Add to playlist</h2>
     <div class="modal-list">${state.playlists
       .map((p) => `<button class="btn ghost wide" data-act="pl-add" data-pl="${p.id}" data-id="${trackId}">${esc(p.name)} <small>${p.trackIds.length}</small></button>`)
       .join('') || '<p class="muted">No playlists yet.</p>'}</div>
     <form id="modalPl" class="inline-form"><input name="name" placeholder="New playlist" required maxlength="60" /><button class="btn primary">Create &amp; add</button></form>`,
    trackId
  );
}

// ---------- playlists & favourites ----------

async function createPlaylist(name) {
  const pl = { id: uid(), name: String(name || '').trim() || 'Untitled', trackIds: [], createdAt: Date.now() };
  state.playlists.push(pl);
  await DB.put('playlists', pl);
  return pl;
}

async function addToPlaylist(plId, trackId) {
  const pl = state.playlists.find((p) => p.id === plId);
  if (!pl || !trackId) return;
  if (pl.trackIds.includes(trackId)) return toast(`Already in “${pl.name}”`);
  pl.trackIds.push(trackId);
  await DB.put('playlists', pl);
  toast(`Added to “${pl.name}”`);
  closeModal();
  renderView();
}

async function deletePlaylist(id) {
  const pl = state.playlists.find((p) => p.id === id);
  if (!pl || !confirm(`Delete playlist “${pl.name}”? Tracks stay in your library.`)) return;
  state.playlists = state.playlists.filter((p) => p.id !== id);
  await DB.del('playlists', id);
  renderPlaylists();
}

async function removeFromPl(plId, trackId) {
  const pl = state.playlists.find((p) => p.id === plId);
  if (!pl) return;
  pl.trackIds = pl.trackIds.filter((x) => x !== trackId);
  await DB.put('playlists', pl);
  renderPlaylists();
  openPlaylist(plId);
}

async function toggleFav(id) {
  const t = state.tracks.get(id);
  if (!t) return;
  t.favourite = !t.favourite;
  await DB.put('tracks', t);
  renderAll();
}

async function deleteTrack(id) {
  const t = state.tracks.get(id);
  if (!t || !confirm(`Remove “${t.title}” from the library?`)) return;
  if (state.playing === id) {
    audio.pause();
    audio.removeAttribute('src');
    state.playing = null;
  }
  state.tracks.delete(id);
  state.sigs.delete(t.sig);
  const url = state.urls.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    state.urls.delete(id);
  }
  const cur = state.queue[state.pos];
  state.queue = state.queue.filter((x) => x !== id);
  state.pos = state.queue.indexOf(cur);
  for (const p of state.playlists) {
    const before = p.trackIds.length;
    p.trackIds = p.trackIds.filter((x) => x !== id);
    if (p.trackIds.length !== before) await DB.put('playlists', p);
  }
  await Promise.all([DB.del('tracks', id), DB.del('blobs', id), DB.del('fps', id)]);
  toast('Removed from library');
  renderAll();
}

// ---------- import & scanning (radar) ----------

function showRadar(title, sub) {
  state.cancel = false;
  const el = $('#radar');
  $('#radarTitle').textContent = title;
  $('#radarSub').textContent = sub;
  $('#radarBar').style.width = '0%';
  el.hidden = false;
  return {
    progress(p, text) {
      $('#radarBar').style.width = `${Math.round(p * 100)}%`;
      if (text) $('#radarSub').textContent = text;
    },
    text(t) {
      $('#radarSub').textContent = t;
    },
    close() {
      el.hidden = true;
    },
  };
}

async function scanStorage() {
  if (window.showDirectoryPicker) {
    let dir;
    try {
      dir = await window.showDirectoryPicker({ mode: 'read' });
    } catch {
      return;
    }
    const radar = showRadar(`Scanning “${dir.name}”`, 'Searching folders for audio…');
    const items = [];
    await walk(dir, '', items, (n) => radar.text(`Found ${n} audio file(s) so far…`));
    radar.close();
    if (state.cancel) return toast('Scan cancelled');
    if (!items.length) return toast('No audio files found in that folder');
    return importBatch(items, 'scan');
  }
  // Fallback for phones and browsers without the folder API
  $('#dirInput').click();
}

async function walk(dir, prefix, out, onFound) {
  for await (const entry of dir.values()) {
    if (state.cancel) return;
    if (entry.kind === 'directory') {
      if (!entry.name.startsWith('.')) await walk(entry, `${prefix}${entry.name}/`, out, onFound);
    } else if (AUDIO_RE.test(entry.name)) {
      out.push({ file: await entry.getFile(), rel: prefix + entry.name });
      onFound(out.length);
    }
  }
}

async function importBatch(items, source) {
  if (!items.length) return;
  const radar = showRadar('Importing', `${items.length} file(s)`);
  let added = 0;
  let skipped = 0;
  for (let i = 0; i < items.length; i++) {
    if (state.cancel) break;
    const { file, rel } = items[i];
    const sig = `${file.name}|${file.size}`;
    if (state.sigs.has(sig)) skipped++;
    else {
      await importFile(file, rel, source, sig);
      added++;
    }
    radar.progress((i + 1) / items.length, `${added} added · ${skipped} duplicate(s) · ${i + 1}/${items.length}`);
    await tick();
  }
  radar.close();
  toast(`Added ${added}${skipped ? ` · ${skipped} already in library` : ''}`);
  renderAll();
}

async function importFile(file, rel, source, sig) {
  const id = uid();
  const tags = /\.mp3$/i.test(file.name) ? await readID3(file) : {};
  const guess = parseFilename(file.name);
  const duration = await getDuration(file).catch(() => 0);
  const t = {
    id, sig, name: file.name, path: rel || file.name,
    title: tags.TIT2 || guess.title,
    artist: tags.TPE1 || guess.artist || 'Unknown artist',
    album: tags.TALB || '',
    meta: tags.COMM || '',
    duration, size: file.size, addedAt: Date.now(), source,
    favourite: false, plays: 0, analyzed: false, ai: null, features: null,
  };
  await DB.put('blobs', file, id);
  await DB.put('tracks', t);
  state.tracks.set(id, t);
  state.sigs.add(sig);
  return t;
}

async function analyzeOne(t) {
  try {
    const blob = await DB.get('blobs', t.id);
    const buf = await decodeToBuffer(blob);
    const { ai, features, fp } = analyzeBuffer(buf, { text: [t.name, t.album, t.meta].join(' ') });
    Object.assign(t, { ai, features, analyzed: true });
    await DB.put('fps', { id: t.id, hashes: fp.hashes, times: fp.times });
  } catch {
    Object.assign(t, { ai: { score: 0, label: 'Unreadable', signals: ['The browser could not decode this file'] }, analyzed: true });
  }
  await DB.put('tracks', t);
}

async function analyzeLibrary() {
  if (state.busy) return;
  const list = [...state.tracks.values()].filter((t) => !t.analyzed);
  if (!list.length) return toast('Everything is already analysed');
  state.busy = true;
  const radar = showRadar('Analysing audio', 'Decoding samples…');
  let flagged = 0;
  for (let i = 0; i < list.length; i++) {
    if (state.cancel) break;
    radar.progress(i / list.length, `${list[i].title} · ${i + 1}/${list.length}`);
    await analyzeOne(list[i]);
    if (isAI(list[i])) flagged++;
    await tick();
  }
  radar.close();
  state.busy = false;
  toast(`Analysed ${list.length} · AI-flagged ${flagged}`);
  renderAll();
}

// ---------- Echo ----------

async function echoListen() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    return toast('Listening needs HTTPS (or localhost) and a microphone');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return toast('Microphone permission was denied');
  }
  setEcho('Listening', 'Hold the phone near the speaker… 8 seconds', true);
  const chunks = [];
  const rec = new MediaRecorder(stream);
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((r) => (rec.onstop = r));
  rec.start();
  await new Promise((r) => setTimeout(r, 8000));
  rec.stop();
  await stopped;
  stream.getTracks().forEach((t) => t.stop());

  setEcho('Matching', 'Fingerprinting your sample…', true);
  try {
    const buf = await decodeToBuffer(new Blob(chunks, { type: rec.mimeType }));
    const hit = matchFingerprint(computeFingerprint(buf), await DB.getAll('fps'));
    const t = hit && state.tracks.get(hit.id);
    state.echoHtml = t
      ? `<div class="result"><p class="eyebrow">Match</p>${matchCard(t)}<p class="muted">Matched on ${hit.votes} aligned fingerprint hits.</p></div>`
      : `<div class="result"><p class="eyebrow">No match</p><p class="muted">Nothing in your library matched. Echo recognises tracks that have been analysed, so run “Analyse” first or add the song.</p></div>`;
  } catch {
    state.echoHtml = '<div class="result"><p class="muted">Could not read the sample. Try again somewhere quieter.</p></div>';
  }
  renderEcho();
  setEcho('Idle', 'Listen again or check a file.', false);
}

async function echoCheckFile(file) {
  setEcho('Analysing', `Checking ${file.name}…`, true);
  try {
    const buf = await decodeToBuffer(file);
    const { ai, fp } = analyzeBuffer(buf, { text: file.name });
    const hit = matchFingerprint(fp, await DB.getAll('fps'));
    const t = hit && state.tracks.get(hit.id);
    state.pendingFile = file;
    state.echoHtml = `<div class="result">
      <p class="eyebrow">File check · ${esc(file.name)}</p>
      ${t ? `<p>Already in your library:</p>${matchCard(t)}` : '<p class="muted">Not in your library.</p>'}
      ${aiBlock(ai)}
      ${t ? '' : '<div class="head-actions"><button class="btn primary" data-act="echo-add">Add to library</button></div>'}
    </div>`;
  } catch {
    state.echoHtml = '<div class="result"><p class="muted">Could not decode that file.</p></div>';
  }
  renderEcho();
  setEcho('Idle', 'Listen again or check a file.', false);
}

async function echoAdd() {
  const f = state.pendingFile;
  if (!f) return;
  const sig = `${f.name}|${f.size}`;
  if (state.sigs.has(sig)) return toast('Already in library');
  await importBatch([{ file: f, rel: f.name }], 'echo');
  state.echoHtml = '';
  renderEcho();
}

// ---------- playback ----------

async function playAt(pos) {
  if (pos < 0 || pos >= state.queue.length) return;
  const t = state.tracks.get(state.queue[pos]);
  if (!t) return;
  let url = state.urls.get(t.id);
  if (!url) {
    const blob = await DB.get('blobs', t.id);
    if (!blob) return toast('Audio file is missing');
    url = URL.createObjectURL(blob);
    state.urls.set(t.id, url);
  }
  state.pos = pos;
  state.playing = t.id;
  audio.src = url;
  state.flowHistory = [...state.flowHistory.slice(-29), t.id];
  t.plays = (t.plays || 0) + 1;
  DB.put('tracks', t);
  if (state.flow) fillFlow();
  try {
    await audio.play();
  } catch {
    toast('Press play to start');
  }
  mediaSession(t);
  renderPlayer();
}

async function startQueue(ids, startId, flow = false) {
  if (!ids.length) return toast('Nothing to play here yet');
  state.flow = flow;
  state.queue = [...ids];
  const idx = startId ? state.queue.indexOf(startId) : 0;
  await playAt(idx < 0 ? 0 : idx);
}

async function startFlow(seedId) {
  if (!state.tracks.size) return toast('Add some music first');
  const seed = state.tracks.get(seedId) || randomTrack();
  state.flow = true;
  state.queue = [seed.id];
  state.pos = -1;
  fillFlow();
  await playAt(0);
}

function randomTrack() {
  const arr = [...state.tracks.values()];
  return arr[Math.floor(Math.random() * arr.length)];
}

function fillFlow() {
  let guard = 0;
  while (state.queue.length - Math.max(state.pos, 0) < 6 && guard++ < 6) {
    const seed = state.tracks.get(state.queue[state.queue.length - 1]);
    const pick = flowPick(seed);
    if (!pick) break;
    state.queue.push(pick.id);
  }
}

/** Flow: pick the next track by closeness of loudness and brightness, with some randomness and artist preference. */
function flowPick(seed) {
  const recent = new Set([...state.flowHistory.slice(-15), ...state.queue.slice(-20)]);
  const all = [...state.tracks.values()];
  let pool = all.filter((t) => !recent.has(t.id));
  if (!pool.length) pool = all.filter((t) => t.id !== seed?.id);
  if (!pool.length) return null;
  const scored = pool
    .map((t) => {
      let d = Math.random() * 0.3;
      if (seed?.features && t.features) {
        d += Math.abs(t.features.centroid - seed.features.centroid) / 3000 + Math.abs(t.features.rms - seed.features.rms) * 3;
      } else {
        d += 0.6;
      }
      if (seed && t.artist === seed.artist) d -= 0.15;
      if (t.favourite) d -= 0.1;
      return { t, d };
    })
    .sort((a, b) => a.d - b.d);
  return scored[Math.floor(Math.random() * Math.min(4, scored.length))].t;
}

function toggleFlow() {
  if (state.flow) {
    state.flow = false;
    toast('Flow off');
  } else if (!state.playing) {
    return startFlow(null);
  } else {
    state.flow = true;
    fillFlow();
    toast('Flow on · endless, similar tracks');
  }
  renderPlayer();
}

async function next() {
  if (state.flow) fillFlow();
  if (state.pos + 1 < state.queue.length) return playAt(state.pos + 1);
  if (state.repeat === 'all' && state.queue.length) return playAt(0);
  audio.pause();
}

function prev() {
  if (audio.currentTime > 3 || state.pos <= 0) {
    audio.currentTime = 0;
    return;
  }
  playAt(state.pos - 1);
}

function togglePlay() {
  if (!state.playing && !audio.src) {
    if (!state.tracks.size) return toast('Add some music first');
    return startQueue(ctxIds('library'), null);
  }
  if (audio.paused) audio.play().catch(() => {});
  else audio.pause();
}

function shuffleUpcoming() {
  const head = state.queue.slice(0, state.pos + 1);
  const rest = state.queue.slice(state.pos + 1);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  state.queue = head.concat(rest);
  toast('Upcoming tracks shuffled');
}

function cycleRepeat() {
  state.repeat = { off: 'all', all: 'one', one: 'off' }[state.repeat];
  toast(`Repeat ${state.repeat}`);
  renderPlayer();
}

function mediaSession(t) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title,
      artist: t.artist,
      album: t.album || 'Aura Sound Glass',
      artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
    });
  } catch {
    /* MediaMetadata unsupported */
  }
}

function renderPlayer() {
  const t = state.playing ? state.tracks.get(state.playing) : null;
  const all = (k) => $$(`[data-np="${k}"]`);
  all('title').forEach((el) => (el.textContent = t ? t.title : 'Nothing playing'));
  all('artist').forEach((el) => (el.textContent = t ? t.artist : 'Pick a track or start Flow'));
  all('art').forEach((el) => {
    const id = t ? t.id : 'idle';
    if (el.dataset.art !== id) {
      el.innerHTML = artSvg(t || { id }, !!el.closest('.now-full'));
      el.dataset.art = id;
    }
  });
  all('ai').forEach((el) => (el.hidden = !isAI(t)));
  all('fav').forEach((el) => el.classList.toggle('on', !!t?.favourite));
  all('flow').forEach((el) => el.classList.toggle('on', state.flow));
  all('repeat').forEach((el) => {
    el.classList.toggle('on', state.repeat !== 'off');
    el.textContent = state.repeat === 'one' ? '↻1' : '↻';
  });
  all('play').forEach((el) => (el.textContent = audio.paused ? '▶' : '❚❚'));
  $('#nowFull').classList.toggle('is-playing', !audio.paused);
  $$('.track').forEach((r) => r.classList.toggle('is-playing', r.dataset.id === state.playing));
  paintTime();
  renderSidebarStats();
}

function paintTime() {
  const d = audio.duration || 0;
  const c = audio.currentTime || 0;
  $$('[data-np="cur"]').forEach((el) => (el.textContent = fmt(c)));
  $$('[data-np="dur"]').forEach((el) => (el.textContent = fmt(d)));
  $$('[data-np="seek"]').forEach((el) => {
    if (document.activeElement !== el) el.value = d ? Math.round((c / d) * 1000) : 0;
  });
}

function openNow() {
  if (!state.playing) return;
  $('#nowFull').classList.add('open');
}
function closeNow() {
  $('#nowFull').classList.remove('open');
}
