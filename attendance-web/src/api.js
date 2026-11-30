import { localizeError } from './lib/errors.js';
import { notify, describe, isQuiet } from './lib/notify.js';

const KEY = 'attendance_token';
const tokenStore = {
  get() { try { return localStorage.getItem(KEY); } catch { return null; } },
  set(token) { try { localStorage.setItem(KEY, token); } catch { /* ignore */ } },
  clear() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } },
};

// A change (not a read) tells the person on screen what happened. opts.silent = true turns that off for one call.
function speaks(method, path, opts) {
  return method !== 'GET' && !(opts && opts.silent) && !isQuiet(path);
}

// Every error a screen shows goes through here, so it is already in the language of the screen.
// err.status and err.data (the raw answer, like { code: 'otp_wrong' }) are there for screens that need them.
async function request(method, path, body, opts) {
  const headers = { 'Content-Type': 'application/json' };
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    const message = localizeError('Cannot reach the server. Is it running?');
    if (speaks(method, path, opts)) notify({ type: 'error', text: message });
    throw new Error(message);
  }
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const err = new Error(localizeError(data.error || 'Something went wrong'));
    err.status = res.status;
    err.data = data;
    if (res.status !== 401 && speaks(method, path, opts)) notify({ type: 'error', text: err.message });
    throw err;
  }
  if (speaks(method, path, opts)) notify({ type: 'ok', ...describe(method, path, body) });
  return data;
}

export const api = {
  hasToken: () => Boolean(tokenStore.get()),
  logout: () => tokenStore.clear(),
  async login(email, password) {
    const d = await request('POST', '/auth/login', { email, password });
    tokenStore.set(d.token);
    return d.user;
  },
  // The owner locked out by wrong passwords: a code is emailed to him and typed on the sign-in page
  otpSend: (email) => request('POST', '/auth/otp/send', { email }),
  async otpVerify(email, code) {
    const d = await request('POST', '/auth/otp/verify', { email, code });
    tokenStore.set(d.token);
    return d.user;
  },
  me: () => request('GET', '/auth/me').then((d) => d.user),
  get: (p) => request('GET', p),
  post: (p, b, o) => request('POST', p, b, o),
  patch: (p, b, o) => request('PATCH', p, b, o),
  del: (p, o) => request('DELETE', p, undefined, o),
};