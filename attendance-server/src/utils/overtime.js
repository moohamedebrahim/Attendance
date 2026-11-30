const rules = require('../config/rules');
const Attendance = require('../models/Attendance');
const Adjustment = require('../models/Adjustment');
const AuditLog = require('../models/AuditLog');
const Overtime = require('../models/Overtime');
const User = require('../models/User');
const { zonedDate, hhmmToMinutes } = require('./time');
const { workedMinutes } = require('./attendanceRules');

const pad = (n) => String(n).padStart(2, '0');
const toHHMM = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

// The last moment we know he was there: his last confirmation, or the end of his shift
function lastSignal(o) {
  return o.lastConfirmedAt && o.lastConfirmedAt > o.startAt ? o.lastConfirmedAt : o.startAt;
}

// Raw minutes -> paid minutes: rounded down to 15, nothing under the minimum, never over the daily maximum
function payMinutes(raw) {
  const rounded = Math.floor(raw / 15) * 15;
  if (rounded < rules.overtimeMinMinutes) return 0;
  return Math.min(rounded, rules.overtimeMaxHours * 60);
}

// hourly pay = base salary / 30 days / hours of his shift
function amountFor(user, minutes) {
  const shiftMinutes = hhmmToMinutes(user.shiftEnd) - hhmmToMinutes(user.shiftStart);
  const base = Number(user.baseSalary || 0) || 0;
  if (minutes <= 0 || shiftMinutes <= 0 || base <= 0) return 0;
  const hourly = base / 30 / (shiftMinutes / 60);
  return Math.round((minutes / 60) * hourly * (rules.overtimeRatePercent / 100));
}

function durationText(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} دقيقة`;
  if (m === 0) return `${h} ساعة`;
  return `${h} ساعة و${m} دقيقة`;
}

async function writeLog(action, text) {
  try {
    await AuditLog.create({ actorName: 'System', action, text });
  } catch (err) {
    console.error('Could not write the overtime log entry:', err.message);
  }
}

// Closes the attendance day of that person at that moment (only when it is still open)
async function closeAttendance(userId, date, at) {
  const rec = await Attendance.findOne({ user: userId, date, checkOut: null });
  if (!rec) return;
  const out = at > rec.checkIn ? at : rec.checkIn;
  await Attendance.updateOne(
    { _id: rec._id, checkOut: null },
    { $set: { checkOut: out, workedMinutes: workedMinutes(rec.checkIn, out), autoCheckout: true } }
  );
}

// Ends an overtime that is still active, works out what it is worth and records it as an approved bonus.
// Returns the finished overtime, or null when someone else finished it first.
async function finishOvertime(overtime, status, payableUntil) {
  const raw = Math.max(0, Math.floor((payableUntil - overtime.startAt) / 60000));
  const minutes = payMinutes(raw);
  const user = await User.findById(overtime.user);
  const amount = user ? amountFor(user, minutes) : 0;

  const done = await Overtime.findOneAndUpdate(
    { _id: overtime._id, status: 'active' },
    { status, endedAt: new Date(), payableUntil, minutes, amount },
    { new: true }
  );
  if (!done) return null;

  if (amount >= 1) {
    const owner = await User.findOne({ role: 'owner' });
    if (owner) {
      const adjustment = await Adjustment.create({
        user: done.user,
        month: done.date.slice(0, 7),
        type: 'bonus',
        amount,
        reason: `أوفرتايم ${durationText(minutes)} (${done.date})`,
        // Paid overtime of an hour or more also earns one green point that day
        point: minutes >= rules.overtimeGreenMinutes ? 'green' : null,
        createdBy: owner._id,
        status: 'approved',
        decidedBy: owner._id,
        decidedAt: new Date(),
        decisionNote: 'Automatic overtime',
      });
      done.adjustment = adjustment._id;
      await done.save();
    }
  }
  return done;
}

// Looks at every running overtime: the time he promised is over, or he stopped confirming
async function runWatch() {
  try {
    const now = Date.now();
    const active = await Overtime.find({ status: 'active' });
    for (const o of active) {
      const signal = lastSignal(o);
      const timeoutAt = new Date(signal.getTime() + rules.overtimeTimeoutMinutes * 60000);
      const untilAt = zonedDate(o.date, o.until);
      const reachedUntil = untilAt <= timeoutAt;
      const endAt = reachedUntil ? untilAt : timeoutAt;
      if (now < endAt.getTime()) continue;

      const payable = reachedUntil ? untilAt : signal;
      const done = await finishOvertime(o, reachedUntil ? 'ended' : 'timeout', payable);
      if (!done) continue;
      await closeAttendance(o.user, o.date, payable);

      const person = await User.findById(o.user).select('name');
      const name = person ? person.name : '';
      await writeLog(
        reachedUntil ? 'overtime.end' : 'overtime.timeout',
        reachedUntil
          ? `Overtime of ${name} on ${o.date} ended at ${o.until}: ${done.minutes} minutes`
          : `Overtime of ${name} on ${o.date} was cancelled: no confirmation. Paid ${done.minutes} minutes`
      );
    }
  } catch (err) {
    console.error('Overtime check failed:', err.message);
  }
}

function startOvertimeWatch() {
  setTimeout(runWatch, 15 * 1000).unref();
  setInterval(runWatch, 60 * 1000).unref();
}

module.exports = { lastSignal, finishOvertime, toHHMM, startOvertimeWatch, runWatch };