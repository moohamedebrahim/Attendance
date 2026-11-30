const { weekdayOfKey } = require('./time');

// "2026-10-31" is valid, "2026-02-30" and "hello" are not
function isValidDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// All days from start to end, both included
function datesBetween(start, end) {
  const out = [];
  const [y, m, d] = start.split('-').map(Number);
  const cursor = new Date(Date.UTC(y, m - 1, d));
  const last = new Date(`${end}T00:00:00Z`);
  while (cursor <= last) {
    out.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

// Only the days the employee would normally work
function workingDaysBetween(start, end, weeklyOff) {
  return datesBetween(start, end).filter((date) => !weeklyOff.includes(weekdayOfKey(date)));
}

// Turns approved leaves into one set of dates ("YYYY-MM-DD") for quick lookup
function leaveDateSet(leaves) {
  const set = new Set();
  for (const leave of leaves) {
    for (const date of datesBetween(leave.startDate, leave.endDate)) set.add(date);
  }
  return set;
}

module.exports = { isValidDateKey, datesBetween, workingDaysBetween, leaveDateSet };