const rules = require('../config/rules');
const { minutesOfDay, hhmmToMinutes, datesOfMonth, weekdayOfKey } = require('./time');
const decisions = require('./decisions');
const remoteFails = require('./remoteFails');

// How late (or early) is the employee, and which status does that give?
// excusedUntil ("HH:MM", optional): an approved permission covers the start of the shift until then,
// so lateness is counted from that time instead. Being early is still measured against the real shift start.
function evaluateCheckIn(shiftStart, now = new Date(), excusedUntil = null) {
  const minutes = minutesOfDay(now);
  const start = hhmmToMinutes(shiftStart);
  const countFrom = excusedUntil ? Math.max(start, hhmmToMinutes(excusedUntil)) : start;
  const lateMinutes = Math.max(0, minutes - countFrom);
  const earlyMinutes = Math.max(0, start - minutes);
  let status = 'on_time';
  if (lateMinutes > rules.absentAfterMinutes) status = 'very_late';
  else if (lateMinutes > rules.graceMinutes) status = 'late';
  return { lateMinutes, earlyMinutes, status };
}

function workedMinutes(checkIn, checkOut) {
  return Math.max(0, Math.round((checkOut - checkIn) / 60000));
}

// Builds one employee's month: a row per day, plus the totals.
//   records      attendance records of that employee inside the month
//   weeklyOff    e.g. [5, 6]
//   createdKey   the day the account was created ("YYYY-MM-DD"); earlier days are ignored
//   todayKey     today ("YYYY-MM-DD"); future days are not shown, today is never "absent"
//   leaveDates   a Set of days covered by an approved leave (no absence, no deduction)
//   holidayDates a Set of company holidays (no absence, no deduction)
//   extraPoints  points added by hand or by overtime this month: { green, red, black } (approved ones only)
//
// Points: a day with an early arrival (earlyBonusMinutes or more) is a green point (and pays the early bonus);
// a late day that cost money is red; a very late or absent day is black.
// Greens cancel the others: greensPerBlack greens cancel one black, then greensPerRed greens cancel one red.
// A cancelled point also cancels the deduction of its day. Points start from zero every month.
// userId: whose month it is. From rules.decisionsFrom on, a very late day and an absent day have no deduction and no
// point until the owner decides (row.pending = true, totals.pending counts them); the decided amount is used afterwards.
// A remote work day whose proof was rejected, or never sent in time, is an absence (row.remoteFailed = true) whatever
// the check-in said, and waits for the owner's decision like any other absence.
// totals.onTime = days on time (including the grace minutes and early days; a forgiven late day is NOT counted).
// totals.workDays = days with a result (on time + late + very late + absent), used for "on time X of Y".
function buildMonth({ userId = null, month, records, weeklyOff, createdKey, todayKey, leaveDates = new Set(), holidayDates = new Set(), extraPoints = {} }) {
  const byDate = new Map(records.map((r) => [r.date, r]));
  const days = [];
  const totals = {
    deductions: 0, bonuses: 0, net: 0,
    onTime: 0, late: 0, veryLate: 0, absent: 0, forgiven: 0, workDays: 0, pending: 0,
  };
  let lateSeen = 0;

  // The deduction of a very late / absent day. Returns { deduction, pending }.
  function heavyDay(date, full, cancelled) {
    if (date < rules.decisionsFrom || !userId) return { deduction: cancelled ? 0 : full, pending: false };
    const amount = decisions.decidedAmount(userId, date);
    if (amount === null) return { deduction: 0, pending: true };
    return { deduction: cancelled ? 0 : Math.min(amount, full), pending: false };
  }

  for (const date of datesOfMonth(month)) {
    if (date > todayKey) break;
    const rec = byDate.get(date);
    let row;

    if (userId && remoteFails.failed(userId, date, todayKey)) {
      totals.absent++;
      const h = heavyDay(date, rules.absentDeduction, false);
      row = { date, status: 'absent', deduction: h.deduction, bonus: 0, forgiven: false, point: h.deduction > 0 ? 'black' : null, remoteFailed: true };
      if (h.pending) { row.pending = true; totals.pending++; }
    } else if (rec) {
      row = {
        id: rec._id,
        date,
        status: rec.status,
        lateMinutes: rec.lateMinutes || 0,
        checkIn: rec.checkIn,
        checkOut: rec.checkOut,
        workedMinutes: rec.workedMinutes || 0,
        deduction: 0,
        bonus: 0,
        forgiven: false,
        corrected: Boolean(rec.correctedBy),
        cancelled: Boolean(rec.deductionCancelled), // the owner accepted an objection to this day's deduction
        point: null,
      };
      if (rec.status === 'on_time') {
        totals.onTime++;
        if ((rec.earlyMinutes || 0) >= rules.earlyBonusMinutes) {
          row.bonus = rules.earlyBonus;
          row.point = 'green';
        }
      } else if (rec.status === 'late') {
        totals.late++;
        lateSeen++;
        if (lateSeen <= rules.forgivenessPerMonth) {
          row.forgiven = true;
          totals.forgiven++;
        } else {
          row.deduction = rec.deductionCancelled ? 0 : rules.lateDeduction;
          if (row.deduction > 0) row.point = 'red';
        }
      } else if (rec.status === 'very_late') {
        totals.veryLate++;
        const h = heavyDay(date, rules.veryLateDeduction, rec.deductionCancelled);
        row.deduction = h.deduction;
        if (h.pending) { row.pending = true; totals.pending++; }
        if (row.deduction > 0) row.point = 'black';
      }
    } else if (date <= createdKey) {
      continue; // before the account existed
    } else if (weeklyOff.includes(weekdayOfKey(date))) {
      row = { date, status: 'off', deduction: 0, bonus: 0, forgiven: false, point: null };
    } else if (holidayDates.has(date)) {
      row = { date, status: 'holiday', deduction: 0, bonus: 0, forgiven: false, point: null };
    } else if (leaveDates.has(date)) {
      row = { date, status: 'leave', deduction: 0, bonus: 0, forgiven: false, point: null };
    } else if (date === todayKey) {
      row = { date, status: 'pending', deduction: 0, bonus: 0, forgiven: false, point: null };
    } else {
      totals.absent++;
      const h = heavyDay(date, rules.absentDeduction, false);
      row = { date, status: 'absent', deduction: h.deduction, bonus: 0, forgiven: false, point: h.deduction > 0 ? 'black' : null };
      if (h.pending) { row.pending = true; totals.pending++; }
    }

    days.push(row);
  }

  // ---- points ----
  const earnedGreens = days.filter((d) => d.point === 'green').length + (extraPoints.green || 0);
  const blackRows = days.filter((d) => d.point === 'black' && d.deduction > 0);
  const redRows = days.filter((d) => d.point === 'red' && d.deduction > 0);

  let g = earnedGreens;
  const cancelBlack = Math.min(blackRows.length, Math.floor(g / rules.greensPerBlack));
  g -= cancelBlack * rules.greensPerBlack;
  const cancelRed = Math.min(redRows.length, Math.floor(g / rules.greensPerRed));
  g -= cancelRed * rules.greensPerRed;

  // the oldest points are cancelled first
  blackRows.slice(0, cancelBlack).concat(redRows.slice(0, cancelRed)).forEach((d) => {
    d.deduction = 0;
    d.pointsCancelled = true;
  });

  totals.points = {
    green: g,
    red: redRows.length - cancelRed + (extraPoints.red || 0),
    black: blackRows.length - cancelBlack + (extraPoints.black || 0),
    earnedGreen: earnedGreens,
    cancelled: cancelBlack + cancelRed,
  };

  for (const d of days) {
    totals.deductions += d.deduction;
    totals.bonuses += d.bonus;
  }
  totals.workDays = totals.onTime + totals.late + totals.veryLate + totals.absent;
  totals.net = totals.bonuses - totals.deductions;
  return { days, totals };
}

module.exports = { evaluateCheckIn, workedMinutes, buildMonth };