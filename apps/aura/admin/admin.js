import { api, describe, showState } from '../js/api.js';

const $ = (id) => document.getElementById(id);
const setEnabled = (on) => ['adminBody', 'artistAdmin', 'rightsAdmin'].forEach((id) => {
  $(id).setAttribute('aria-disabled', String(!on));
  $(id).style.opacity = on ? '1' : '0.5';
});
setEnabled(false);

async function loadQueue() {
  showState($('queueState'), { kind: 'loading', text: 'Loading…' });
  const r = await api.get(`/admin/releases?status=${encodeURIComponent($('status').value)}`);
  const tbody = $('queue');
  tbody.replaceChildren();
  if (!r.ok) return showState($('queueState'), describe(r));
  showState($('queueState'), r.data.length ? null : { kind: 'empty', text: 'Nothing in this state.' });
  for (const rel of r.data) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td></td><td></td><td></td><td></td><td class="actions"></td>`;
    const [t, a, ty, st, act] = tr.children;
    t.textContent = rel.title; a.textContent = rel.artist; ty.textContent = rel.type; st.textContent = rel.status;
    const btn = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = fn; act.append(b); };
    btn('Approve', () => act_(`/admin/releases/${rel.id}/review`, { decision: 'approved' }));
    btn('Reject', () => act_(`/admin/releases/${rel.id}/review`, { decision: 'rejected', reason: 'Rejected in review' }));
    btn('Publish', () => act_(`/admin/releases/${rel.id}/publish`, {}));
    tbody.append(tr);
  }
}

async function act_(path, body) {
  const r = await api.post(path, body);
  showState($('queueState'), r.ok ? { kind: 'ok', text: 'Done.' } : describe(r));
  if (r.ok) loadQueue();
}

$('useToken').addEventListener('click', async () => {
  api.setToken($('token').value.trim());
  const probe = await api.get('/admin/releases?status=submitted');
  if (!probe.ok && probe.status === 401) {
    api.setToken(null);
    return showState($('authState'), { kind: 'denied', text: 'That token was not accepted.' });
  }
  if (!probe.ok && probe.status === 403) {
    api.setToken(null);
    return showState($('authState'), { kind: 'denied', text: 'This account is not an admin.' });
  }
  setEnabled(true);
  showState($('authState'), { kind: 'ok', text: 'Signed in as admin.' });
  loadQueue();
});

$('refresh').addEventListener('click', loadQueue);
$('status').addEventListener('change', loadQueue);

const simple = (formId, stateId, build) => $(formId).addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!api.hasToken()) return showState($(stateId), { kind: 'denied', text: 'Sign in first.' });
  const f = Object.fromEntries(new FormData(e.target));
  const { path, body } = build(f);
  const r = await api.post(path, body);
  showState($(stateId), r.ok ? { kind: 'ok', text: 'Done.' } : describe(r));
});

simple('artistForm', 'artistState', (f) => ({ path: `/admin/artists/${encodeURIComponent(f.artistId)}/status`, body: { status: f.status } }));
simple('rightsForm', 'rightsState', (f) => ({ path: `/admin/rights/${encodeURIComponent(f.declarationId)}/verify`, body: { status: f.status } }));
