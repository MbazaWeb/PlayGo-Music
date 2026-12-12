import { api, describe, showState } from '../js/api.js';

const $ = (id) => document.getElementById(id);
const body = $('studioBody');
const setEnabled = (on) => { body.setAttribute('aria-disabled', String(!on)); body.style.opacity = on ? '1' : '0.5'; };
setEnabled(false);

$('useToken').addEventListener('click', async () => {
  api.setToken($('token').value.trim());
  // Probe with a request that needs a signed-in creator. Anonymous or invalid tokens get 401.
  const probe = await api.post('/studio/artists', {});
  if (!probe.ok && probe.status === 401) {
    api.setToken(null);
    setEnabled(false);
    return showState($('authState'), { kind: 'denied', text: 'That token was not accepted.' });
  }
  setEnabled(true);
  showState($('authState'), { kind: 'ok', text: 'Signed in.' });
});

const form = (id, stateId, run) => $(id).addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!api.hasToken()) return showState($(stateId), describe({ ok: false, status: 401, error: { message: '' } }));
  showState($(stateId), { kind: 'loading', text: 'Working…' });
  const result = await run(Object.fromEntries(new FormData(e.target)));
  if (result.ok) {
    showState($(stateId), { kind: 'ok', text: result.message });
    e.target.reset();
  } else {
    showState($(stateId), describe(result));
  }
});

form('artistForm', 'artistState', async (f) => {
  const r = await api.post('/studio/artists', { slug: f.slug, name: f.name, country: f.country || undefined });
  return r.ok ? { ok: true, message: `Artist created (ID ${r.data.id}). An admin must approve it before anything is published.` } : r;
});

form('releaseForm', 'releaseState', async (f) => {
  const r = await api.post(`/studio/artists/${encodeURIComponent(f.artistId)}/releases`, { title: f.title, type: f.type });
  return r.ok ? { ok: true, message: `Release created (ID ${r.data.id}).` } : r;
});

form('trackForm', 'trackState', async (f) => {
  const t = await api.post(`/studio/releases/${encodeURIComponent(f.releaseId)}/tracks`, { title: f.title, position: Number(f.position) });
  if (!t.ok) return t;
  const d = await api.post(`/studio/tracks/${t.data.id}/rights`, { tool: f.tool || 'none' });
  if (!d.ok) return d;
  return { ok: true, message: `Track added (ID ${t.data.id}) with rights declaration ${d.data.id}.` };
});

form('submitForm', 'submitState', async (f) => {
  const r = await api.post(`/studio/releases/${encodeURIComponent(f.releaseId)}/submit`, {});
  return r.ok ? { ok: true, message: 'Submitted for review.' } : r;
});
