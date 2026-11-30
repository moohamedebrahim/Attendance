// The sign-in code of the owner: 6 digits, valid 10 minutes, one use only.
// It lives in memory (fine for one server process): a restart cancels the codes that were sent.
const crypto = require('crypto');

const CODE_LENGTH = 6;
const TTL_MS = 10 * 60 * 1000; // the code lives 10 minutes
const MAX_WRONG = 5; // wrong tries on one code, then the code is cancelled
const RESEND_GAP_MS = 60 * 1000; // a new code at most once a minute
const MAX_SENDS = 3; // and 3 codes in 10 minutes
const SENDS_WINDOW_MS = 10 * 60 * 1000;
const MAX_WRONG_TOTAL = 10; // wrong tries on all the codes of one email in one hour, then it is locked
const TOTAL_WINDOW_MS = 60 * 60 * 1000;

const codes = new Map(); // email -> { hash, expiresAt, wrong }
const sends = new Map(); // email -> [times a code was sent]
const totals = new Map(); // email -> { count, firstAt }

const hash = (code) => crypto.createHash('sha256').update(String(code)).digest('hex');

function pending(email, now = Date.now()) {
  const entry = codes.get(email);
  if (!entry) return false;
  if (entry.expiresAt <= now) { codes.delete(email); return false; }
  return true;
}

// { ok: true, code } or { ok: false, wait: seconds to wait }
function issue(email, now = Date.now()) {
  const list = (sends.get(email) || []).filter((t) => now - t < SENDS_WINDOW_MS);
  if (list.length > 0 && now - list[list.length - 1] < RESEND_GAP_MS) {
    return { ok: false, wait: Math.ceil((RESEND_GAP_MS - (now - list[list.length - 1])) / 1000) };
  }
  if (list.length >= MAX_SENDS) {
    return { ok: false, wait: Math.ceil((SENDS_WINDOW_MS - (now - list[0])) / 1000) };
  }
  const code = String(crypto.randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
  codes.set(email, { hash: hash(code), expiresAt: now + TTL_MS, wrong: 0 });
  list.push(now);
  sends.set(email, list);
  return { ok: true, code };
}

function cancel(email) {
  codes.delete(email);
}

// 'ok' | 'wrong' | 'expired' | 'locked'
function check(email, code, now = Date.now()) {
  const total = totals.get(email);
  if (total && now - total.firstAt < TOTAL_WINDOW_MS && total.count >= MAX_WRONG_TOTAL) return 'locked';

  const entry = codes.get(email);
  if (!entry) return 'expired';
  if (entry.expiresAt <= now) { codes.delete(email); return 'expired'; }

  if (crypto.timingSafeEqual(Buffer.from(hash(code)), Buffer.from(entry.hash))) {
    codes.delete(email);
    totals.delete(email);
    return 'ok';
  }

  entry.wrong += 1;
  if (total && now - total.firstAt < TOTAL_WINDOW_MS) total.count += 1;
  else totals.set(email, { count: 1, firstAt: now });
  if (entry.wrong >= MAX_WRONG) { codes.delete(email); return 'locked'; }
  return 'wrong';
}

// Keeps the maps from growing forever
setInterval(() => {
  const now = Date.now();
  for (const email of codes.keys()) pending(email, now);
  for (const [email, list] of sends) {
    const fresh = list.filter((t) => now - t < SENDS_WINDOW_MS);
    if (fresh.length) sends.set(email, fresh); else sends.delete(email);
  }
  for (const [email, t] of totals) if (now - t.firstAt >= TOTAL_WINDOW_MS) totals.delete(email);
}, 5 * 60 * 1000).unref();

module.exports = { issue, check, cancel, pending };