const Attendance = require('../models/Attendance');
const AuditLog = require('../models/AuditLog');
const Overtime = require('../models/Overtime');
const { dateKey, zonedDate } = require('./time');
const { workedMinutes } = require('./attendanceRules');
const { getFeatures } = require('./features');
const { isClosed } = require('./monthLock');

const GRACE_MINUTES = 60; // how long after the end of the shift we wait before closing the day
const EVERY_MS = 5 * 60 * 1000; // how often we look

let running = false;

async function writeLog(user, date) {
  try {
    await AuditLog.create({
      actorName: 'System',
      action: 'attendance.auto-checkout',
      text: `Automatic check-out for ${user.name} on ${date} at ${user.shiftEnd}`,
    });
  } catch (err) {
    console.error('Could not write the auto check-out entry:', err.message);
  }
}

// Closes every open day whose shift ended more than GRACE_MINUTES ago (and every open day of earlier dates).
// The check-out is put at the exact end of the shift, never at the moment we looked.
// A day with a running overtime is left alone: the overtime check closes it.
async function runOnce() {
  if (running) return 0;
  running = true;
  try {
    if (!(await getFeatures()).autoCheckout) return 0;

    const today = dateKey();
    const now = Date.now();
    const open = await Attendance.find({ checkOut: null, date: { $lte: today } }).populate('user', 'name shiftEnd');
    const overtimeDays = new Set((await Overtime.find({ status: 'active' }).select('user date')).map((o) => `${o.user}|${o.date}`));

    const monthClosed = new Map();
    let closed = 0;
    for (const record of open) {
      const user = record.user;
      if (!user || !user.shiftEnd) continue;
      if (overtimeDays.has(`${user._id}|${record.date}`)) continue;

      // A closed month is never touched
      const month = record.date.slice(0, 7);
      if (!monthClosed.has(month)) monthClosed.set(month, await isClosed(month));
      if (monthClosed.get(month)) continue;

      const shiftEnd = zonedDate(record.date, user.shiftEnd);
      if (record.date === today && now < shiftEnd.getTime() + GRACE_MINUTES * 60 * 1000) continue;

      // If he came after the shift already ended, the day counts as zero minutes
      const checkOut = shiftEnd > record.checkIn ? shiftEnd : record.checkIn;
      const result = await Attendance.updateOne(
        { _id: record._id, checkOut: null }, // never overwrite a real check-out
        { $set: { checkOut, workedMinutes: workedMinutes(record.checkIn, checkOut), autoCheckout: true } }
      );
      if (result.modifiedCount === 1) {
        closed += 1;
        await writeLog(user, record.date);
      }
    }
    return closed;
  } catch (err) {
    console.error('Auto check-out failed:', err.message);
    return 0;
  } finally {
    running = false;
  }
}

function startAutoCheckout() {
  setTimeout(runOnce, 10 * 1000).unref(); // once, shortly after the server starts (catches up after a stop)
  setInterval(runOnce, EVERY_MS).unref();
}

module.exports = { startAutoCheckout, runOnce };