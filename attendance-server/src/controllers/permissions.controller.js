const Permission = require('../models/Permission');
const Leave = require('../models/Leave');
const User = require('../models/User');
const Holiday = require('../models/Holiday');
const Department = require('../models/Department');
const rules = require('../config/rules');
const v = require('../utils/validate');
const { dateKey, monthKey, hhmmToMinutes, weekdayOfKey } = require('../utils/time');
const { isValidDateKey } = require('../utils/leaves');
const { audit, nameOf } = require('../utils/audit');
const { getFeatures } = require('../utils/features');

const STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];
const isId = (x) => typeof x === 'string' && /^[a-f\d]{24}$/i.test(x);

function publicPermission(p) {
  const u = p.user && p.user.name ? { id: p.user._id, name: p.user.name, email: p.user.email } : undefined;
  return {
    id: p._id,
    user: u,
    date: p.date,
    from: p.from,
    to: p.to,
    minutes: p.minutes,
    reason: p.reason,
    status: p.status,
    decisionNote: p.decisionNote,
    decidedAt: p.decidedAt,
    createdAt: p.createdAt,
  };
}

// Permissions of one person in one month that still count (waiting or approved)
async function countInMonth(userId, month) {
  const list = await Permission.find({
    user: userId,
    status: { $in: ['pending', 'approved'] },
    date: { $gte: `${month}-01`, $lte: `${month}-31` },
  });
  return list.length;
}

// POST /api/permissions  { date, from, to, reason }
async function create(req, res, next) {
  try {
    const b = req.body || {};
    const reason = typeof b.reason === 'string' ? b.reason.trim() : '';

    if (!isValidDateKey(b.date)) return res.status(400).json({ error: 'Date must look like 2026-10-25' });
    if (b.date < dateKey()) return res.status(400).json({ error: 'The date cannot be in the past' });
    const timeError = v.checkTime(b.from, 'from') || v.checkTime(b.to, 'to');
    if (timeError) return res.status(400).json({ error: timeError });

    const minutes = hhmmToMinutes(b.to) - hhmmToMinutes(b.from);
    if (minutes <= 0) return res.status(400).json({ error: 'The end time must be after the start time' });
    if (minutes < rules.permissionMinMinutes) {
      return res.status(400).json({ error: `A permission is at least ${rules.permissionMinMinutes} minutes` });
    }
    if (minutes > rules.permissionMaxMinutes) {
      return res.status(400).json({ error: `A permission is at most ${rules.permissionMaxMinutes / 60} hours. For longer, ask for a leave` });
    }
    if (reason.length < 3) return res.status(400).json({ error: 'Please write a reason' });
    if (reason.length > 300) return res.status(400).json({ error: 'Reason is too long (300 characters max)' });

    if (req.user.weeklyOff.includes(weekdayOfKey(b.date))) {
      return res.status(400).json({ error: 'That day is your weekly day off' });
    }
    if (await Holiday.exists({ date: b.date })) {
      return res.status(400).json({ error: 'That day is a company holiday' });
    }
    const onLeave = await Leave.exists({
      user: req.user._id,
      status: 'approved',
      startDate: { $lte: b.date },
      endDate: { $gte: b.date },
    });
    if (onLeave) return res.status(400).json({ error: 'You are on an approved leave that day' });

    const sameDay = await Permission.find({ user: req.user._id, date: b.date, status: { $in: ['pending', 'approved'] } });
    const clash = sameDay.some((p) => hhmmToMinutes(p.from) < hhmmToMinutes(b.to) && hhmmToMinutes(b.from) < hhmmToMinutes(p.to));
    if (clash) return res.status(409).json({ error: 'You already have a permission at these hours' });

    const month = b.date.slice(0, 7);
    if ((await countInMonth(req.user._id, month)) >= rules.permissionsPerMonth) {
      return res.status(400).json({ error: `You already used your ${rules.permissionsPerMonth} permissions for ${month}` });
    }

    const permission = await Permission.create({
      user: req.user._id,
      date: b.date,
      from: b.from,
      to: b.to,
      minutes,
      reason,
    });
    res.status(201).json({ permission: publicPermission(permission) });
  } catch (err) {
    next(err);
  }
}

// GET /api/permissions/mine  -> my requests, newest first, plus how many I used this month
async function mine(req, res, next) {
  try {
    const month = monthKey();
    const list = await Permission.find({ user: req.user._id }).sort({ createdAt: -1 });
    res.json({
      permissions: list.map(publicPermission),
      month,
      used: await countInMonth(req.user._id, month),
      max: rules.permissionsPerMonth,
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/permissions/:id/cancel
async function cancel(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid permission id' });
    const p = await Permission.findById(req.params.id);
    if (!p || String(p.user) !== String(req.user._id)) {
      return res.status(404).json({ error: 'Permission not found' });
    }
    if (p.status !== 'pending') return res.status(409).json({ error: 'Only a pending request can be cancelled' });
    p.status = 'cancelled';
    await p.save();
    res.json({ permission: publicPermission(p) });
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

// GET /api/permissions?status=pending  -> everyone's requests (owner)
async function list(req, res, next) {
  try {
    const filter = readStatus(req, res);
    if (!filter) return;
    const items = await Permission.find(filter).sort({ createdAt: -1 }).populate('user', 'name email');
    res.json({ permissions: items.map(publicPermission) });
  } catch (err) {
    next(err);
  }
}

// GET /api/permissions/team?status=pending  -> requests of my department (managers)
async function teamList(req, res, next) {
  try {
    const filter = readStatus(req, res);
    if (!filter) return;
    const people = await User.find({ department: req.department._id, isActive: true });
    const ids = people.filter((u) => String(u._id) !== String(req.user._id)).map((u) => u._id);
    const items = await Permission.find({ ...filter, user: { $in: ids } }).sort({ createdAt: -1 }).populate('user', 'name email');
    res.json({ permissions: items.map(publicPermission) });
  } catch (err) {
    next(err);
  }
}

const requesterId = (p) => (p.user && p.user._id ? p.user._id : p.user);

// POST /api/permissions/:id/decision  { decision, note }
// Owner: any request. Manager: requests of people in his own department (never his own),
// and only while the owner lets managers decide permissions.
async function decide(req, res, next) {
  try {
    const b = req.body || {};
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid permission id' });
    if (!['approved', 'rejected'].includes(b.decision)) {
      return res.status(400).json({ error: 'decision must be "approved" or "rejected"' });
    }
    const note = typeof b.note === 'string' ? b.note.trim() : '';
    if (note.length > 300) return res.status(400).json({ error: 'Note is too long (300 characters max)' });

    const p = await Permission.findById(req.params.id);
    if (!p) return res.status(404).json({ error: 'Permission not found' });

    if (req.user.role !== 'owner') {
      if (!(await getFeatures()).managerCanDecidePermissions) {
        return res.status(403).json({ error: 'You do not have permission to do this' });
      }
      const department = await Department.findOne({ manager: req.user._id });
      if (!department) return res.status(403).json({ error: 'You do not have permission to do this' });
      const requester = await User.findById(requesterId(p));
      const inMyTeam = requester && String(requester.department) === String(department._id);
      if (!inMyTeam || String(requester._id) === String(req.user._id)) {
        return res.status(403).json({ error: 'You can only decide requests from your own team' });
      }
    }
    if (p.status !== 'pending') return res.status(409).json({ error: 'This request was already handled' });

    p.status = b.decision;
    p.decidedBy = req.user._id;
    p.decidedAt = new Date();
    p.decisionNote = note;
    await p.save();
    await audit(req, 'permission.decide', `${b.decision === 'approved' ? 'Approved' : 'Rejected'} permission of ${await nameOf(requesterId(p))} (${p.date} ${p.from}-${p.to})`);
    res.json({ permission: publicPermission(p) });
  } catch (err) {
    next(err);
  }
}

module.exports = { create, mine, cancel, list, teamList, decide };