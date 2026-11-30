const Overtime = require('../models/Overtime');
const Attendance = require('../models/Attendance');
const User = require('../models/User');
const Department = require('../models/Department');
const rules = require('../config/rules');
const v = require('../utils/validate');
const { dateKey, minutesOfDay, hhmmToMinutes } = require('../utils/time');
const { getFeatures } = require('../utils/features');
const { audit, nameOf } = require('../utils/audit');
const { lastSignal, finishOvertime, toHHMM } = require('../utils/overtime');

const isId = (x) => typeof x === 'string' && /^[a-f\d]{24}$/i.test(x);

// What the screens need to know about one overtime
function view(o, now) {
  const signal = lastSignal(o);
  const active = o.status === 'active';
  return {
    id: o._id,
    date: o.date,
    until: o.until,
    status: o.status,
    needsConfirm: active && now - signal >= rules.overtimePingMinutes * 60000,
    deadline: active ? new Date(signal.getTime() + rules.overtimeTimeoutMinutes * 60000) : null,
    lastConfirmedAt: o.lastConfirmedAt,
    minutes: o.minutes,
    amount: o.amount,
  };
}

// GET /api/overtime/mine -> today's overtime, whether I can ask for one now, and a warning I did not read yet
async function mine(req, res, next) {
  try {
    const now = new Date();
    const today = dateKey(now);
    const features = await getFeatures();
    const out = { enabled: features.overtime, shiftEnd: req.user.shiftEnd, canRequest: false, minUntil: null, maxUntil: null, overtime: null, warning: null };
    if (req.user.role !== 'employee') return res.json(out);

    const o = await Overtime.findOne({ user: req.user._id, date: today });
    if (o) out.overtime = view(o, now);

    const w = await Overtime.findOne({ user: req.user._id, status: 'timeout', warningSeenAt: null }).sort({ createdAt: -1 });
    if (w) out.warning = { id: w._id, date: w.date };

    const startMin = hhmmToMinutes(req.user.shiftStart);
    const endMin = hhmmToMinutes(req.user.shiftEnd);
    const minUntil = endMin + rules.overtimeMinMinutes;
    const maxUntil = Math.min(endMin + rules.overtimeMaxHours * 60, 1439);
    if (features.overtime && !o && endMin > startMin && minUntil <= maxUntil) {
      const record = await Attendance.findOne({ user: req.user._id, date: today });
      out.canRequest = Boolean(record && !record.checkOut && minutesOfDay(now) < endMin);
      out.minUntil = toHHMM(minUntil);
      out.maxUntil = toHHMM(maxUntil);
    }
    res.json(out);
  } catch (err) {
    next(err);
  }
}

// POST /api/overtime   { until: "19:00" }
// Only before the shift ends, on a day he already checked in, and once a day.
async function request(req, res, next) {
  try {
    if (req.user.role !== 'employee') return res.status(403).json({ error: 'You do not have permission to do this' });
    if (!(await getFeatures()).overtime) return res.status(400).json({ error: 'Overtime is not turned on' });

    const until = req.body && req.body.until;
    const timeError = v.checkTime(until, 'until');
    if (timeError) return res.status(400).json({ error: timeError });

    const now = new Date();
    const today = dateKey(now);
    const startMin = hhmmToMinutes(req.user.shiftStart);
    const endMin = hhmmToMinutes(req.user.shiftEnd);
    if (endMin <= startMin) return res.status(400).json({ error: 'Overtime is not available for your shift' });

    const record = await Attendance.findOne({ user: req.user._id, date: today });
    if (!record) return res.status(400).json({ error: 'You have not checked in today' });
    if (record.checkOut) return res.status(409).json({ error: 'You already checked out today' });
    if (minutesOfDay(now) >= endMin) return res.status(400).json({ error: 'Ask for overtime before your shift ends' });

    const extra = hhmmToMinutes(until) - endMin;
    if (extra < rules.overtimeMinMinutes) return res.status(400).json({ error: 'Overtime is shorter than the minimum' });
    if (extra > rules.overtimeMaxHours * 60) return res.status(400).json({ error: 'Overtime is longer than the daily maximum' });

    const { zonedDate } = require('../utils/time');
    try {
      const o = await Overtime.create({ user: req.user._id, date: today, until, startAt: zonedDate(today, req.user.shiftEnd) });
      await audit(req, 'overtime.request', `Asked for overtime until ${until}`);
      res.status(201).json({ overtime: view(o, now) });
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'You already asked for overtime today' });
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

// POST /api/overtime/confirm -> "yes, I am still working"
async function confirm(req, res, next) {
  try {
    const now = new Date();
    const o = await Overtime.findOneAndUpdate(
      { user: req.user._id, date: dateKey(now), status: 'active' },
      { lastConfirmedAt: now },
      { new: true }
    );
    if (!o) return res.status(404).json({ error: 'No active overtime' });
    res.json({ overtime: view(o, now) });
  } catch (err) {
    next(err);
  }
}

// POST /api/overtime/warning-seen -> he read the warning of a cancelled overtime
async function warningSeen(req, res, next) {
  try {
    await Overtime.updateMany({ user: req.user._id, status: 'timeout', warningSeenAt: null }, { warningSeenAt: new Date() });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

// The people this person may manage: the owner sees everyone, a manager only his own team
async function allowedPeople(req, res) {
  if (req.user.role === 'owner') {
    const all = await User.find({ role: 'employee', isActive: true }).select('_id');
    return all.map((u) => u._id);
  }
  const department = await Department.findOne({ manager: req.user._id });
  if (!department) {
    res.status(403).json({ error: 'You do not have permission to do this' });
    return null;
  }
  const people = await User.find({ department: department._id, isActive: true }).select('_id');
  return people.filter((u) => String(u._id) !== String(req.user._id)).map((u) => u._id);
}

// GET /api/overtime/team -> today's overtime of the people I manage
async function team(req, res, next) {
  try {
    const ids = await allowedPeople(req, res);
    if (!ids) return;
    const now = new Date();
    const items = await Overtime.find({ date: dateKey(now), user: { $in: ids } }).sort({ createdAt: 1 }).populate('user', 'name');
    res.json({
      items: items.map((o) => ({ ...view(o, now), name: o.user ? o.user.name : '' })),
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/overtime/:id/cancel -> management stops a running overtime. He is paid only what he confirmed.
async function cancel(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid overtime id' });
    const ids = await allowedPeople(req, res);
    if (!ids) return;

    const o = await Overtime.findById(req.params.id);
    if (!o) return res.status(404).json({ error: 'Overtime not found' });
    if (!ids.some((id) => String(id) === String(o.user))) {
      return res.status(403).json({ error: 'You can only do this for people in your own department' });
    }
    if (o.status !== 'active') return res.status(409).json({ error: 'Only a running overtime can be cancelled' });

    const done = await finishOvertime(o, 'cancelled', lastSignal(o));
    if (!done) return res.status(409).json({ error: 'Only a running overtime can be cancelled' });
    done.cancelledBy = req.user._id;
    await done.save();
    await audit(req, 'overtime.cancel', `Cancelled the overtime of ${await nameOf(o.user)} (${o.date})`);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { mine, request, confirm, warningSeen, team, cancel };