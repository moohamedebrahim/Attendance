const DayDecision = require('../models/DayDecision');

// The decisions are kept in memory too, so the month calculation (which is not async) can read them.
// Every write goes through put(), so the memory always matches the database.
const cache = new Map();
let loading = null;

const keyOf = (user, date) => `${String(user)}|${date}`;

function load() {
  if (!loading) {
    loading = DayDecision.find()
      .lean()
      .then((list) => {
        cache.clear();
        for (const d of list) cache.set(keyOf(d.user, d.date), d);
      })
      .catch((err) => {
        loading = null;
        throw err;
      });
  }
  return loading;
}

// Express middleware: the first request waits until the decisions are loaded
async function ready(req, res, next) {
  try {
    await load();
    next();
  } catch (err) {
    next(err);
  }
}

// The final amount decided for that day, or null while the day still waits for a decision
function decidedAmount(user, date) {
  const d = cache.get(keyOf(user, date));
  return d && d.decision && typeof d.decision.amount === 'number' ? d.decision.amount : null;
}

function get(user, date) {
  return cache.get(keyOf(user, date)) || null;
}

function put(doc) {
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  cache.set(keyOf(plain.user, plain.date), plain);
}

// Forget every decision of one person (used when his data is deleted)
function drop(user) {
  const prefix = `${String(user)}|`;
  for (const key of [...cache.keys()]) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

module.exports = { load, ready, decidedAmount, get, put, drop };