const Objection = require('../models/Objection');
const Attendance = require('../models/Attendance');
const Permission = require('../models/Permission');
const User = require('../models/User');
const Department = require('../models/Department');
const { dateKey } = require('../utils/time');
const { isValidDateKey } = require('../utils/leaves');
const { buildMonth } = require('../utils/attendanceRules');
const { audit, nameOf } = require('../utils/audit');

const STATUSES = ['pending_manager', 'pending_owner', 'approved', 'rejected', 'cancelled'];
const isId = (x) => typeof x === 'string' && /^[a-f\d]{24}$/i.test(x);
const OPEN = ['pending_manager', 'pending_owner'];
const MAX_AGE_DAYS = 60;

function publicObjection(o, ctx) {
  const u = o.user && o.user.name ? { id: o.user._id, name: o.user.name, email: o.user.email } : undefined;
  return {
    id: o._id,
    user: u,
    date: o.date,
    attendanceStatus: o.attendanceStatus,
    lateMinutes: o.lateMinutes,
    deduction: o.deduction,
    reason: o.reason,
    status: o.status,
    managerNote: o.managerNote,
    decisionNote: o.decisionNote,
    decidedAt: o.decidedAt,
    createdAt: o.createdAt,
    ...(ctx || {}),
  };
}

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

// The manager (not the person himself) who looks first, or null when the owner decides directly
async function managerOf(user) {
  if (!user.department) return null;
  const dep = await Department.findById(user.department);
  if (!dep || !dep.manager || String(dep.manager) === String(user._id)) return null;
  return dep.manager;
}

// Context of the day for each objection: shift, check-in time and an approved permission
async function withContext(items) {
  if (items.length === 0) return [];
  const ids = [...new Set(items.map((o) => String(o.user && o.user._id ? o.user._id : o.user)))];
  const dates = [...new Set(items.map((o) => o.date))];
  const [records, perms] = await Promise.all([
    Attendance.find({ user: { $in: ids }, date: { $in: dates } }),
    Permission.find({ user: { $in: ids }, date: { $in: dates }, status: 'approved' }),
  ]);
  const users = await User.find({ _id: { $in: ids } }).select('shiftStart shiftEnd');
  const rec = new Map(records.map((r) => [`${r.user}|${r.date}`, r]));
  const perm = new Map(perms.map((p) => [`${p.user}|${p.date}`, p]));
  const shift = new Map(users.map((u) => [String(u._id), u]));
  return items.map((o) => {
    const uid = String(o.user && o.user._id ? o.user._id : o.user);
    const key = `${uid}|${o.date}`;
    const r = rec.get(key);
    const p = perm.get(key);
    const s = shift.get(uid);
    return publicObjection(o, {
      shiftStart: (s && s.shiftStart) || '',
      shiftEnd: (s && s.shiftEnd) || '',
      checkIn: r && r.checkIn ? r.checkIn : null,
      permission: p ? { from: p.from, to: p.to } : null,
    });
  });
}

// POST /api/objections  { date, reason }  -> object to the deduction of one late day
async function create(req, res, next) {
  try {
    const b = req.body || {};
    const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
    if (!isValidDateKey(b.date)) return res.status(400).json({ error: 'Date must look like 2026-10-25' });
    if (reason.length < 3) return res.status(400).json({ error: 'Please write a reason' });
    if (reason.length > 300) return res.status(400).json({ error: 'Reason is too long (300 characters max)' });
    if (b.date > dateKey()) return res.status(400).json({ error: 'That day has not happened yet' });
    if (daysBetween(b.date, dateKey()) > MAX_AGE_DAYS) {
      return res.status(400).json({ error: `You can only object to the last ${MAX_AGE_DAYS} days` });
    }

    const month = b.date.slice(0, 7);
    const records = await Attendance.find({ user: req.user._id, date: { $gte: `${month}-01`, $lte: `${month}-31` } });
    // Only the records matter for the deduction of a day that has one, so no leaves or holidays are needed here
    const built = buildMonth({
      userId: req.user._id,
      month,
      records,
      weeklyOff: req.user.weeklyOff,
      createdKey: '0000-00-00',
      todayKey: dateKey(),
    });
    const row = built.days.find((d) => d.date === b.date);
    if (!row || row.deduction <= 0) return res.status(400).json({ error: 'There is no deduction on that day' });

    if (await Objection.exists({ user: req.user._id, date: b.date, status: { $in: [...OPEN, 'approved'] } })) {
      return res.status(409).json({ error: 'You already objected to that day' });
    }

    const manager = await managerOf(req.user);
    const objection = await Objection.create({
      user: req.user._id,
      date: b.date,
      attendanceStatus: row.status,
      lateMinutes: row.lateMinutes || 0,
      deduction: row.deduction,
      reason,
      status: manager ? 'pending_manager' : 'pending_owner',
    });
    res.status(201).json({ objection: publicObjection(objection) });
  } catch (err) {
    next(err);
  }
}

// GET /api/objections/mine
async function mine(req, res, next) {
  try {
    const list = await Objection.find({ user: req.user._id }).sort({ createdAt: -1 });
    res.json({ objections: list.map((o) => publicObjection(o)) });
  } catch (err) {
    next(err);
  }
}

// POST /api/objections/:id/cancel
async function cancel(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid objection id' });
    const o = await Objection.findById(req.params.id);
    if (!o || String(o.user) !== String(req.user._id)) return res.status(404).json({ error: 'Objection not found' });
    if (!OPEN.includes(o.status)) return res.status(409).json({ error: 'Only a waiting request can be cancelled' });
    o.status = 'cancelled';
    await o.save();
    res.json({ objection: publicObjection(o) });
  } catch (err) {
    next(err);
  }
}

function readStatus(req, res) {
  if (req.query.status === undefined) return {};
  if (!STATUSES.includes(req.query.status)) {
    res.status(400).json({ error: 'Unknown status' });
    return null;
  }
  return { status: req.query.status };
}

// GET /api/objections?status=pending_owner  (owner)
async function list(req, res, next) {
  try {
    const filter = readStatus(req, res);
    if (!filter) return;
    const items = await Objection.find(filter).sort({ createdAt: -1 }).populate('user', 'name email');
    res.json({ objections: await withContext(items) });
  } catch (err) {
    next(err);
  }
}

// GET /api/objections/team  (managers) -> objections of my department
async function teamList(req, res, next) {
  try {
    const filter = readStatus(req, res);
    if (!filter) return;
    const people = await User.find({ department: req.department._id, isActive: true });
    const ids = people.filter((u) => String(u._id) !== String(req.user._id)).map((u) => u._id);
    const items = await Objection.find({ ...filter, user: { $in: ids } }).sort({ createdAt: -1 }).populate('user', 'name email');
    res.json({ objections: await withContext(items) });
  } catch (err) {
    next(err);
  }
}

// POST /api/objections/:id/decision  { decision, note }
//   manager: rejects (final) or accepts (goes to the owner)
//   owner:   approves (the deduction is cancelled) or rejects
async function decide(req, res, next) {
  try {
    const b = req.body || {};
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid objection id' });
    if (!['approved', 'rejected'].includes(b.decision)) {
      return res.status(400).json({ error: 'decision must be "approved" or "rejected"' });
    }
    const note = typeof b.note === 'string' ? b.note.trim() : '';
    if (note.length > 300) return res.status(400).json({ error: 'Note is too long (300 characters max)' });
    if (b.decision === 'rejected' && note.length < 3) {
      return res.status(400).json({ error: 'Please write a note for the employee when rejecting' });
    }

    const o = await Objection.findById(req.params.id);
    if (!o) return res.status(404).json({ error: 'Objection not found' });
    if (!OPEN.includes(o.status)) return res.status(409).json({ error: 'This request was already handled' });

    const who = await nameOf(o.user);
    if (req.user.role === 'owner') {
      o.status = b.decision;
      o.decidedBy = req.user._id;
      o.decidedAt = new Date();
      o.decisionNote = note;
      if (b.decision === 'approved') {
        // The deduction of that day is cancelled on the attendance record itself,
        // so every report and salary screen sees it
        await Attendance.updateOne({ user: o.user, date: o.date }, { $set: { deductionCancelled: true } });
      }
      await o.save();
      await audit(req, 'objection.decide', `${b.decision === 'approved' ? 'Approved' : 'Rejected'} objection of ${who} (${o.date})`);
      return res.json({ objection: publicObjection(o) });
    }

    // A manager: only requests of his own team, only at the manager stage, never his own
    const dep = await Department.findOne({ manager: req.user._id });
    const requester = await User.findById(o.user);
    if (!dep || !requester || String(requester.department) !== String(dep._id) || String(requester._id) === String(req.user._id)) {
      return res.status(403).json({ error: 'You can only decide requests from your own team' });
    }
    if (o.status !== 'pending_manager') return res.status(409).json({ error: 'This request is waiting for the owner' });

    o.managerNote = note;
    o.managerDecidedBy = req.user._id;
    if (b.decision === 'rejected') {
      o.status = 'rejected';
      o.decidedBy = req.user._id;
      o.decidedAt = new Date();
      o.decisionNote = note;
    } else {
      o.status = 'pending_owner';
    }
    await o.save();
    await audit(req, 'objection.manager', `${b.decision === 'approved' ? 'Accepted and sent to the owner' : 'Rejected'} objection of ${who} (${o.date})`);
    res.json({ objection: publicObjection(o) });
  } catch (err) {
    next(err);
  }
}

module.exports = { create, mine, cancel, list, teamList, decide };