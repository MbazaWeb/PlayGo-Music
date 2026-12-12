// Thin client for the PlayGo API v1 (backend/). Holds the access token in memory only.
// Every call returns { ok, status, data, error } so pages can show loading, empty, error and denied states.
const DEFAULT_BASE = 'http://localhost:8787/api/v1';
const base = document.querySelector('meta[name="playgo-api"]')?.content || DEFAULT_BASE;
let token = null;

export const api = {
  setToken(t) { token = t || null; },
  hasToken() { return Boolean(token); },
  async call(method, path, body) {
    let res;
    try {
      res = await fetch(base + path, {
        method,
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      return { ok: false, status: 0, error: { code: 'network', message: 'Cannot reach the PlayGo API. Check the API address and that the server is running.' } };
    }
    let json = {};
    try { json = await res.json(); } catch { /* non-JSON body */ }
    if (res.ok) return { ok: true, status: res.status, data: json.data };
    return { ok: false, status: res.status, error: json.error || { code: 'http_' + res.status, message: 'Request failed.' } };
  },
  get(path) { return this.call('GET', path); },
  post(path, body = {}) { return this.call('POST', path, body); },
};

/** Maps an API result to a user-facing state message. */
export function describe(result) {
  if (result.ok) return null;
  const s = result.status;
  if (s === 401) return { kind: 'denied', text: 'Sign in with an access token first.' };
  if (s === 403) return { kind: 'denied', text: 'Your account is not allowed to do this.' };
  if (s === 422) return { kind: 'error', text: result.error.message };
  if (s === 501) return { kind: 'error', text: 'Not available yet: ' + result.error.message };
  if (s === 400 && result.error.fieldErrors) {
    return { kind: 'error', text: Object.entries(result.error.fieldErrors).map(([k, v]) => `${k} ${v}`).join('; ') };
  }
  return { kind: 'error', text: result.error.message || 'Something went wrong.' };
}

/** Renders a status line into an element with the matching state class. */
export function showState(el, message) {
  if (!el) return;
  if (!message) { el.hidden = true; el.textContent = ''; return; }
  el.hidden = false;
  el.className = 'state state-' + message.kind;
  el.textContent = message.text;
}
