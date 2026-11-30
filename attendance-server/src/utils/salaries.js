const User = require('../models/User');

// The base salaries are kept in memory too, so the month calculation (which is not async) can read them.
// The User model calls put() after every save or update, so the memory always matches the database.
const cache = new Map();
let loading = null;

function load() {
  if (!loading) {
    loading = User.find()
      .select('baseSalary')
      .lean()
      .then((list) => {
        cache.clear();
        for (const u of list) cache.set(String(u._id), Number(u.baseSalary) || 0);
      })
      .catch((err) => {
        loading = null;
        throw err;
      });
  }
  return loading;
}

// Express middleware: the first request waits until the salaries are loaded
async function ready(req, res, next) {
  try {
    await load();
    next();
  } catch (err) {
    next(err);
  }
}

const baseOf = (userId) => cache.get(String(userId)) || 0;
const put = (userId, base) => cache.set(String(userId), Number(base) || 0);

module.exports = { load, ready, baseOf, put };