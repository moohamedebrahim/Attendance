const User = require('../models/User');
const Attendance = require('../models/Attendance');
const MonthClose = require('../models/MonthClose');
const DeductionCancel = require('../models/DeductionCancel');
const { dateKey, monthKey, isValidMonth } = require('../utils/time');
const { audit, nameOf } = require('../utils/audit');
const { buildTeamMonth } = require('./dashboard.controller');

const isId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);

// GET /api/deductions?month=2026-10  (owner) -> the deductions of the month, newest first.
// The ones that still count have no "cancelled" flag; the cancelled ones stay in the list with their reason.
async function list(req, res, next) {
  try {
    const month = req.query.month === undefined ? monthKey() : req.query.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'Month must look like 2026-10' });

    const members = await User.find({ role: 'employee', isActive: true });
    const built = await buildTeamMonth(members, month, dateKey());

    const items = [];
    for (const b of built) {
      for (const d of b.days) {
        if (d.id && d.deduction > 0) {
          items.push({
            id: String(d.id),
            userId: b.user._id,
            name: b.user.name,
            date: d.date,
            status: d.status,
            lateMinutes: d.lateMinutes || 0,
            amount: d.deduction,
            cancelled: false,
          });
        }
      }
    }

    // The cancelled ones: with the reason when it was written, or "legacy" ones cancelled before reasons existed
    const ids = members.map((u) => u._id);
    const range = { $gte: `${month}-01`, $lte: `${month}-31` };
    const cancels = await DeductionCancel.find({ user: { $in: ids }, date: range }).populate('user', 'name').populate('cancelledBy', 'name');
    const known = new Set(cancels.map((c) => String(c.attendance)));
    for (const c of cancels) {
      items.push({
        id: String(c.attendance),
        userId: c.user ? c.user._id : null,
        name: c.user ? c.user.name : '',
        date: c.date,
        status: c.status,
        lateMinutes: c.lateMinutes,
        amount: c.amount,
        cancelled: true,
        reason: c.reason,
        by: c.cancelledBy ? c.cancelledBy.name : '',
        at: c.createdAt,
      });
    }
    const nameOfUser = new Map(members.map((u) => [String(u._id), u.name]));
    const legacy = await Attendance.find({ user: { $in: ids }, date: range, deductionCancelled: true });
    for (const r of legacy) {
      if (known.has(String(r._id))) continue;
      items.push({
        id: String(r._id),
        userId: r.user,
        name: nameOfUser.get(String(r.user)) || '',
        date: r.date,
        status: r.status,
        lateMinutes: r.lateMinutes || 0,
        amount: 0,
        cancelled: true,
        reason: '',
        by: '',
      });
    }

    items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    res.json({ month, items });
  } catch (err) {
    next(err);
  }
}

// POST /api/deductions/:id/cancel  { reason }  (owner) -> the day's deduction is cancelled (:id = the attendance record)
async function cancel(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const reason = typeof (req.body && req.body.reason) === 'string' ? req.body.reason.trim() : '';
    if (reason.length < 3) return res.status(400).json({ error: 'Please write why the deduction is cancelled' });
    if (reason.length > 300) return res.status(400).json({ error: 'Reason is too long (300 characters max)' });

    const rec = await Attendance.findById(req.params.id);
    if (!rec) return res.status(404).json({ error: 'Not found' });
    if (!['late', 'very_late'].includes(rec.status) || rec.deductionCancelled) {
      return res.status(400).json({ error: 'There is no deduction on that day' });
    }
    const month = rec.date.slice(0, 7);
    if (await MonthClose.exists({ month })) return res.status(409).json({ error: 'This month is closed' });

    // How much is being cancelled: the amount the month calculation gives that day right now
    let amount = 0;
    const person = await User.findById(rec.user);
    if (person) {
      const [b] = await buildTeamMonth([person], month, dateKey());
      const day = b.days.find((d) => d.id && String(d.id) === String(rec._id));
      amount = day ? day.deduction || 0 : 0;
    }

    rec.deductionCancelled = true;
    await rec.save();
    try {
      await DeductionCancel.create({
        attendance: rec._id,
        user: rec.user,
        date: rec.date,
        status: rec.status,
        lateMinutes: rec.lateMinutes || 0,
        amount,
        reason,
        cancelledBy: req.user._id,
      });
    } catch (err) {
      if (!(err && err.code === 11000)) throw err; // already recorded: fine
    }
    await audit(req, 'deduction.cancel', `Cancelled the deduction of ${await nameOf(rec.user)} on ${rec.date}`);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, cancel };