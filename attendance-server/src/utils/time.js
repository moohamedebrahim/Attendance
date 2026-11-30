const { timezone } = require('../config/env');

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function parts(date) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short',
    hourCycle: 'h23',
  });
  const o = {};
  for (const p of fmt.formatToParts(date)) o[p.type] = p.value;
  return o;
}

// "2026-10-15" in the company time zone (not the server's)
function dateKey(date = new Date()) {
  const p = parts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

// Minutes since midnight in the company time zone
function minutesOfDay(date = new Date()) {
  const p = parts(date);
  return Number(p.hour) * 60 + Number(p.minute);
}

// 0 = Sunday ... 6 = Saturday
function weekday(date = new Date()) {
  return WEEKDAYS[parts(date).weekday];
}

// "09:30" -> 570
function hhmmToMinutes(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

// "2026-10" for a given moment, in the company time zone
function monthKey(date = new Date()) {
  return dateKey(date).slice(0, 7);
}

// Every day of a month as "YYYY-MM-DD" strings: "2026-02" -> ["2026-02-01", ... "2026-02-28"]
function datesOfMonth(month) {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

// Day of the week for a "YYYY-MM-DD" string. 0 = Sunday ... 6 = Saturday
function weekdayOfKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

// "2026-10-15" + "09:30" (company time zone) -> the real moment as a Date
function zonedDate(key, hhmm) {
  const [y, m, d] = key.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const wanted = Date.UTC(y, m - 1, d, h, mi);
  const offsetAt = (t) => {
    const p = parts(new Date(t));
    return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute)) - t;
  };
  let t = wanted - offsetAt(wanted);
  t = wanted - offsetAt(t); // second pass handles days where the clock changes
  return new Date(t);
}

// Accepts "2026-10" and nothing else
function isValidMonth(value) {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

module.exports = {
  dateKey, minutesOfDay, weekday, hhmmToMinutes,
  monthKey, datesOfMonth, weekdayOfKey, isValidMonth, zonedDate,
};