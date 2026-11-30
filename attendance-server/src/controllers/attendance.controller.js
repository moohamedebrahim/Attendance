const Attendance = require('../models/Attendance');
const AttendancePhoto = require('../models/AttendancePhoto');
const Leave = require('../models/Leave');
const Overtime = require('../models/Overtime');
const Permission = require('../models/Permission');
const RemoteWork = require('../models/RemoteWork');
const Holiday = require('../models/Holiday');
const PhotoConsent = require('../models/PhotoConsent');
const { dateKey, weekday, monthKey, isValidMonth, hhmmToMinutes, zonedDate } = require('../utils/time');
const { evaluateCheckIn, workedMinutes, buildMonth } = require('../utils/attendanceRules');
const { leaveDateSet } = require('../utils/leaves');
const { parsePhoto } = require('../utils/photo');
const { extraPointsMap, extraOf } = require('../utils/points');
const { networkAllows } = require('../utils/network');
const { finishOvertime } = require('../utils/overtime');

// POST /api/attendance/check-in   { photo? }  (the photo is optional: "data:image/jpeg;base64,...")
// When the owner turned on "require photo", a check-in without a photo is refused.
// On a day of approved remote work the company-network rule does not apply.
async function checkIn(req, res, next) {
  try {
    const now = new Date();

    // Nobody checks in before he accepted the photo notice ("I know and I agree")
    if (req.user.role !== 'owner' && !(await PhotoConsent.exists({ user: req.user._id }))) {
      return res.status(403).json({ error: 'Accept the photo notice before you check in', code: 'consent_required' });
    }

    const remoteToday = await RemoteWork.exists({ user: req.user._id, date: dateKey(now), status: 'approved' });
    if (!remoteToday && !(await networkAllows(req))) {
      return res.status(403).json({ error: 'You must be on the company network to check in' });
    }

    // A check-in always needs a photo
    if (!req.body || !req.body.photo) {
      return res.status(400).json({ error: 'A photo is required to check in' });
    }
    const photo = parsePhoto(req.body.photo);
    if (!photo) return res.status(400).json({ error: 'The photo is not valid' });

    if (req.user.weeklyOff.includes(weekday(now))) {
      return res.status(400).json({ error: 'Today is your weekly day off' });
    }

    if (await Holiday.exists({ date: dateKey(now) })) {
      return res.status(400).json({ error: 'Today is a company holiday' });
    }

    const onLeave = await Leave.exists({
      user: req.user._id,
      status: 'approved',
      startDate: { $lte: dateKey(now) },
      endDate: { $gte: dateKey(now) },
    });
    if (onLeave) return res.status(400).json({ error: 'You are on an approved leave today' });

    // An approved permission that starts at or before the shift start excuses lateness until it ends
    const permissions = await Permission.find({ user: req.user._id, date: dateKey(now), status: 'approved' });
    const covering = permissions
      .filter((p) => hhmmToMinutes(p.from) <= hhmmToMinutes(req.user.shiftStart))
      .map((p) => p.to)
      .sort()
      .pop();

    const { lateMinutes, earlyMinutes, status } = evaluateCheckIn(req.user.shiftStart, now, covering || null);
    try {
      const record = await Attendance.create({
        user: req.user._id,
        date: dateKey(now),
        checkIn: now,
        status,
        lateMinutes,
        earlyMinutes,
      });
      if (photo) {
        await AttendancePhoto.create({ attendance: record._id, user: req.user._id, data: photo });
      }
      res.status(201).json({ attendance: record, hasPhoto: Boolean(photo) });
    } catch (err) {
      if (err.code === 11000) {
        return res.status(409).json({ error: 'You already checked in today' });
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

async function checkOut(req, res, next) {
  try {
    const now = new Date();
    const record = await Attendance.findOne({ user: req.user._id, date: dateKey(now) });
    if (!record) return res.status(400).json({ error: 'You have not checked in today' });
    if (record.checkOut) return res.status(409).json({ error: 'You already checked out today' });

    // On a remote work day the report of the day comes before the check-out
    const remote = await RemoteWork.findOne({ user: req.user._id, date: dateKey(now), status: 'approved' });
    if (remote && !remote.report) {
      return res.status(400).json({ error: 'Write your daily report before checking out' });
    }

    record.checkOut = now;
    record.workedMinutes = workedMinutes(record.checkIn, now);
    await record.save();

    // Checking out ends a running overtime: it is paid until now, but never past the time he promised
    let overtime = null;
    const running = await Overtime.findOne({ user: req.user._id, date: dateKey(now), status: 'active' });
    if (running) {
      const untilAt = zonedDate(running.date, running.until);
      const done = await finishOvertime(running, 'ended', now < untilAt ? now : untilAt);
      if (done) overtime = { minutes: done.minutes, amount: done.amount };
    }

    res.json({ attendance: record, overtime });
  } catch (err) {
    next(err);
  }
}

async function today(req, res, next) {
  try {
    const record = await Attendance.findOne({ user: req.user._id, date: dateKey() });
    res.json({ attendance: record });
  } catch (err) {
    next(err);
  }
}

// GET /api/attendance/month?month=2026-10  -> my days, deductions and bonuses
async function month(req, res, next) {
  try {
    const m = req.query.month === undefined ? monthKey() : req.query.month;
    if (!isValidMonth(m)) return res.status(400).json({ error: 'month must look like 2026-10' });

    const records = await Attendance.find({
      user: req.user._id,
      date: { $gte: `${m}-01`, $lte: `${m}-31` },
    }).sort({ date: 1 });

    const leaves = await Leave.find({
      user: req.user._id,
      status: 'approved',
      startDate: { $lte: `${m}-31` },
      endDate: { $gte: `${m}-01` },
    });

    const holidays = await Holiday.find({ date: { $gte: `${m}-01`, $lte: `${m}-31` } });

    const extra = await extraPointsMap([req.user._id], m);
    const result = buildMonth({
      userId: req.user._id,
      month: m,
      extraPoints: extraOf(extra, req.user._id),
      records,
      leaveDates: leaveDateSet(leaves),
      holidayDates: new Set(holidays.map((h) => h.date)),
      weeklyOff: req.user.weeklyOff,
      createdKey: req.user.createdAt ? dateKey(req.user.createdAt) : '0000-00-00',
      todayKey: dateKey(),
    });
    res.json({ month: m, ...result });
  } catch (err) {
    next(err);
  }
}

module.exports = { checkIn, checkOut, today, month };