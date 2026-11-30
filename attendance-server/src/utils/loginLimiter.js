// Slows down password guessing. It lives in memory, which is fine for one server process.
// Two kinds of keys are used by the login:
//  - "address|email": a few failures block that person from that address
//  - "email|email": a higher limit that stops guessing even when the address keeps changing
const MAX_FAILURES = 5;
const MAX_FAILURES_PER_EMAIL = 15;
const WINDOW_MS = 15 * 60 * 1000;

const failures = new Map(); // key -> { count, firstAt }

function active(key, now) {
  const entry = failures.get(key);
  if (entry && now - entry.firstAt > WINDOW_MS) {
    failures.delete(key); // the window is over, start fresh
    return null;
  }
  return entry || null;
}

// Minutes left if this key is blocked, or 0
function blockedMinutes(key, max = MAX_FAILURES, now = Date.now()) {
  const entry = active(key, now);
  if (!entry || entry.count < max) return 0;
  return Math.max(1, Math.ceil((WINDOW_MS - (now - entry.firstAt)) / 60000));
}

function recordFailure(key, now = Date.now()) {
  const entry = active(key, now);
  if (entry) entry.count += 1;
  else failures.set(key, { count: 1, firstAt: now });
}

// How many failures this key has in the current window
function failureCount(key, now = Date.now()) {
  const entry = active(key, now);
  return entry ? entry.count : 0;
}

function reset(key) {
  failures.delete(key);
}

// Keeps the map from growing forever
setInterval(() => {
  const now = Date.now();
  for (const key of failures.keys()) active(key, now);
}, WINDOW_MS).unref();

module.exports = { blockedMinutes, recordFailure, failureCount, reset, MAX_FAILURES, MAX_FAILURES_PER_EMAIL };