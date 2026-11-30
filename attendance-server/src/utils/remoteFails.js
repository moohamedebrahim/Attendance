const RemoteWork = require('../models/RemoteWork');
const rules = require('../config/rules');

// A remote work day counts as an ABSENCE when:
//  - the manager (or the owner) rejected the proof of the work, or
//  - no proof was sent until the time allowed for it ended (REPORT_LATE_DAYS after the day).
// The month calculation is not async, so the approved remote days are kept in memory.
// Every change goes through put(), so the memory always matches the database.
const REPORT_LATE_DAYS = 2; // a forgotten report can still be sent for this many days back
const PROOF_FROM = '2026-11-08'; // the rule starts here, older remote days are never turned into absences

const cache = new Map();
let loading = null;

const keyOf = (user, date) => `${String(user)}|${date}`;

function load() {
  if (!loading) {
    loading = RemoteWork.find({ status: 'approved' })
      .select('user date status report reviewStatus')
      .lean()
      .then((list) => {
        cache.clear();
        for (const r of list) cache.set(keyOf(r.user, r.date), { hasReport: Boolean(r.report), review: r.reviewStatus || 'pending' });
      })
      .catch((err) => {
        loading = null;
        throw err;
      });
  }
  return loading;
}

// Express middleware: the first request waits until the remote days are loaded
async function ready(req, res, next) {
  try {
    await load();
    next();
  } catch (err) {
    next(err);
  }
}

// Keeps the memory in step with one remote work document (call it after every save)
function put(doc) {
  const r = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  if (r.status === 'approved') cache.set(keyOf(r.user, r.date), { hasReport: Boolean(r.report), review: r.reviewStatus || 'pending' });
  else cache.delete(keyOf(r.user, r.date));
}

// "2026-11-03" + 5 days -> "2026-11-08"
function shiftKey(key, days) {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Is this remote work day an absence now? Returns false for a day that is not approved remote work.
function failed(user, date, todayKey) {
  if (date < PROOF_FROM || date < rules.decisionsFrom) return false;
  const r = cache.get(keyOf(user, date));
  if (!r) return false;
  if (r.review === 'rejected') return true;
  return !r.hasReport && date < shiftKey(todayKey, -REPORT_LATE_DAYS);
}

module.exports = { load, ready, put, failed, shiftKey, REPORT_LATE_DAYS };