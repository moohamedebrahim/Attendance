const Adjustment = require('../models/Adjustment');

// The colored points the owner added by hand in one month (approved ones only):
// a Map of userId -> { green, red, black }
async function extraPointsMap(userIds, month) {
  const rows = await Adjustment.find({
    user: { $in: userIds },
    month,
    status: 'approved',
    point: { $in: ['green', 'red', 'black'] },
  }).select('user point');

  const map = new Map();
  for (const r of rows) {
    const key = String(r.user);
    const entry = map.get(key) || { green: 0, red: 0, black: 0 };
    entry[r.point] += 1;
    map.set(key, entry);
  }
  return map;
}

const extraOf = (map, id) => map.get(String(id)) || {};

module.exports = { extraPointsMap, extraOf };