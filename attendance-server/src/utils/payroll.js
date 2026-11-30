const rules = require('../config/rules');

// One day of pay: the monthly salary divided by 30 (the same way overtime is calculated)
const dayPay = (base) => (base > 0 ? Math.round(base / 30) : 0);

// The most a very late day or an absent day can cost: the flat amount in rules.js,
// but never more than one day of that person's pay (when his salary is known).
function fullHeavy(status, base) {
  const flat = status === 'very_late' ? rules.veryLateDeduction : rules.absentDeduction;
  const day = dayPay(base);
  return day > 0 ? Math.min(flat, day) : flat;
}

// What the person gets: never below zero. "unpaid" is the part of the deductions the salary could not cover.
function netOf({ base, bonuses, deductions, installments }) {
  const raw = base + bonuses - deductions - installments;
  // No salary set yet (0): nothing is carried as a debt, because there is no salary to take it from
  return { net: Math.max(0, raw), unpaid: base > 0 ? Math.max(0, -raw) : 0 };
}

// The salary of one month for someone who started (or stopped) in the middle of it:
// salary / 30 x the calendar days he was on the payroll, never more than the full salary.
// startKey / endKey are "YYYY-MM-DD" (endKey null = still working). A whole month gives the full salary.
function prorate(base, month, startKey, endKey) {
  const [y, m] = month.split('-').map(Number);
  const last = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
  const first = `${month}-01`;
  const from = startKey && startKey > first ? startKey : first;
  const to = endKey && endKey < last ? endKey : last;
  if (from === first && to === last) return { base, days: null };
  const days = Math.max(0, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1);
  return { base: Math.min(base, Math.round((base / 30) * days)), days };
}

module.exports = { dayPay, fullHeavy, netOf, prorate };