const Adjustment = require('../models/Adjustment');
const User = require('../models/User');
const Department = require('../models/Department');
const rules = require('../config/rules');
const { monthKey, isValidMonth } = require('../utils/time');
const { audit, nameOf } = require('../utils/audit');
const { isClosed, CLOSED_MESSAGE } = require('../utils/monthLock');
const { getFeatures } = require('../utils/features');

const isId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);
const MAX = () => rules.maxBonus || 5000;
const POINTS = ['green', 'red', 'black'];

function pub(a) {
  const named = (u) => (u && u.name ? { id: u._id, name: u.name } : null);
  return {
    id: a._id,
    user: named(a.user),
    createdBy: named(a.createdBy),
    month: a.month,
    type: a.type,
    amount: a.amount,
    reason: a.reason,
    point: a.point || null,
    status: a.status,
    decisionNote: a.decisionNote,
    createdAt: a.createdAt,
  };
}

// The employees this person may touch: the owner everyone, a manager only his department
async function allowedPeople(req) {
  if (req.user.role === 'owner') return User.find({ role: 'employee', isActive: true }).sort({ name: 1 });
  const dep = await Department.findOne({ manager: req.user._id });
  if (!dep) return null;
  const people = await User.find({ department: dep._id, isActive: true, role: 'employee' }).sort({ name: 1 });
  return people.filter((u) => String(u._id) !== String(req.user._id));
}

// POST /api/adjustments { employeeId, type, amount, reason, point?, month? }  (manager or owner)
// A manager can do this only while the owner lets managers add bonus and deductions.
async function create(req, res, next) {
  try {
    if (req.user.role !== 'owner' && !(await getFeatures()).managerCanAdjust) {
      return res.status(403).json({ error: 'You do not have permission to do this' });
    }

    const b = req.body || {};
    if (!isId(b.employeeId)) return res.status(400).json({ error: 'Invalid employee id' });
    if (!['bonus', 'deduction'].includes(b.type)) return res.status(400).json({ error: 'Type must be bonus or deduction' });
    if (typeof b.amount !== 'number' || !Number.isFinite(b.amount) || b.amount < 1 || b.amount > MAX()) {
      return res.status(400).json({ error: `Amount must be a number from 1 to ${MAX()}` });
    }
    const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
    if (reason.length < 3) return res.status(400).json({ error: 'Please write the reason' });
    if (reason.length > 300) return res.status(400).json({ error: 'Reason is too long (300 characters max)' });
    const month = b.month === undefined ? monthKey() : b.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'Month must look like 2026-10' });
    if (month > monthKey()) return res.status(400).json({ error: 'You cannot use a future month' });
    if (await isClosed(month)) return res.status(409).json({ error: CLOSED_MESSAGE });

    let point = null;
    if (b.point !== undefined && b.point !== null && b.point !== '') {
      if (!POINTS.includes(b.point)) return res.status(400).json({ error: 'Point must be green, red or black' });
      point = b.point;
    }

    const people = await allowedPeople(req);
    if (!people) return res.status(403).json({ error: 'You do not have permission to do this' });
    const employee = people.find((u) => String(u._id) === b.employeeId);
    if (!employee) return res.status(403).json({ error: 'You can only do this for people in your own department' });

    const isOwner = req.user.role === 'owner';
    const a = await Adjustment.create({
      user: employee._id,
      month,
      type: b.type,
      amount: Math.round(b.amount),
      reason,
      point,
      createdBy: req.user._id,
      status: isOwner ? 'approved' : 'pending',
      decidedBy: isOwner ? req.user._id : null,
      decidedAt: isOwner ? new Date() : null,
    });
    await audit(req, 'adjustment.create', `${b.type} ${a.amount}${point ? ` + ${point} point` : ''} for ${employee.name} (${month}): ${a.status}`);
    res.status(201).json({ adjustment: pub(a) });
  } catch (err) {
    next(err);
  }
}

// GET /api/adjustments?status=  -> { members: [{id,name}], items: [...], max }
async function list(req, res, next) {
  try {
    const people = await allowedPeople(req);
    if (!people) return res.status(403).json({ error: 'You do not have permission to do this' });
    const filter = { user: { $in: people.map((u) => u._id) } };
    if (req.query.status !== undefined) {
      if (!['pending', 'approved', 'rejected', 'cancelled'].includes(req.query.status)) {
        return res.status(400).json({ error: 'Unknown status' });
      }
      filter.status = req.query.status;
    }
    const items = await Adjustment.find(filter).sort({ createdAt: -1 }).limit(300).populate('user', 'name').populate('createdBy', 'name');
    res.json({ members: people.map((u) => ({ id: u._id, name: u.name })), items: items.map(pub), max: MAX() });
  } catch (err) {
    next(err);
  }
}

// POST /api/adjustments/:id/cancel  { note? }
//  - the one who made it, while it is pending
//  - the owner, for an approved one of a month that is still open (the reason is required)
async function cancel(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const a = await Adjustment.findById(req.params.id);
    if (!a) return res.status(404).json({ error: 'Not found' });

    if (a.status === 'approved') {
      if (req.user.role !== 'owner') return res.status(403).json({ error: 'You do not have permission to do this' });
      const note = typeof (req.body || {}).note === 'string' ? req.body.note.trim() : '';
      if (note.length < 3) return res.status(400).json({ error: 'Please write the reason' });
      if (note.length > 300) return res.status(400).json({ error: 'Note is too long (300 characters max)' });
      if (await isClosed(a.month)) return res.status(409).json({ error: CLOSED_MESSAGE });
      a.status = 'cancelled';
      a.decisionNote = note;
      a.decidedBy = req.user._id;
      a.decidedAt = new Date();
      await a.save();
      await audit(req, 'adjustment.cancel', `${a.type} ${a.amount} for ${await nameOf(a.user)} (${a.month}): cancelled`);
      return res.json({ adjustment: pub(a) });
    }

    if (String(a.createdBy) !== String(req.user._id)) return res.status(404).json({ error: 'Not found' });
    if (a.status !== 'pending') return res.status(409).json({ error: 'Only a waiting request can be cancelled' });
    a.status = 'cancelled';
    await a.save();
    res.json({ adjustment: pub(a) });
  } catch (err) {
    next(err);
  }
}

// POST /api/adjustments/:id/decision { decision, note }  (owner)
async function decide(req, res, next) {
  try {
    const b = req.body || {};
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    if (!['approved', 'rejected'].includes(b.decision)) return res.status(400).json({ error: 'decision must be "approved" or "rejected"' });
    const note = typeof b.note === 'string' ? b.note.trim() : '';
    if (note.length > 300) return res.status(400).json({ error: 'Note is too long (300 characters max)' });
    const a = await Adjustment.findById(req.params.id);
    if (!a) return res.status(404).json({ error: 'Not found' });
    if (a.status !== 'pending') return res.status(409).json({ error: 'This request was already decided' });
    // Approving would change the money of a month the owner already closed (rejecting changes nothing)
    if (b.decision === 'approved' && (await isClosed(a.month))) return res.status(409).json({ error: CLOSED_MESSAGE });
    a.status = b.decision;
    a.decidedBy = req.user._id;
    a.decidedAt = new Date();
    a.decisionNote = note;
    await a.save();
    await audit(req, 'adjustment.decide', `${a.type} ${a.amount} for ${await nameOf(a.user)} (${a.month}): ${b.decision}`);
    res.json({ adjustment: pub(a) });
  } catch (err) {
    next(err);
  }
}

module.exports = { create, list, cancel, decide };