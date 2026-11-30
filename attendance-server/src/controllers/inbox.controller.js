const User = require('../models/User');
const Department = require('../models/Department');
const Leave = require('../models/Leave');
const Permission = require('../models/Permission');
const Objection = require('../models/Objection');
const Loan = require('../models/Loan');
const Adjustment = require('../models/Adjustment');
const DayDecision = require('../models/DayDecision');
const Warning = require('../models/Warning');
const rules = require('../config/rules');
const { countWaiting } = require('./decisions.controller');
const { buildTeamMonth, attentionOf } = require('./dashboard.controller');
const { dateKey, monthKey } = require('../utils/time');

const KEEP_DAYS = 14; // decisions older than this are never shown as news

// Ids of the people a manager decides for (his department, never himself)
async function teamIds(user, department) {
  const people = await User.find({ department: department._id, isActive: true });
  return people.filter((u) => String(u._id) !== String(user._id)).map((u) => u._id);
}

// How many things need the owner's attention today (the list of the "Alerts" tab). Never throws: it feeds a counter.
async function countAttention() {
  try {
    const members = await User.find({ role: 'employee', isActive: true });
    const today = dateKey();
    const built = await buildTeamMonth(members, monthKey(), today);
    const a = await attentionOf(built, today);
    return a.notCheckedIn.length + a.remotePending + a.remoteNoReport.length + a.overtimeActive.length + a.forgotCheckout.length;
  } catch (err) {
    console.error('Could not count the attention items:', err.message);
    return 0;
  }
}

// GET /api/inbox
//   pending: how many requests wait for MY decision (owner: everyone's, manager: his team's)
//   updates: decisions on MY own requests that I have not seen yet
async function inbox(req, res, next) {
  try {
    const user = req.user;
    const pending = { leaves: 0, permissions: 0, objections: 0, loans: 0, adjustments: 0, decisions: 0, attention: 0 };

    if (user.role === 'owner') {
      pending.leaves = await Leave.countDocuments({ status: 'pending' });
      pending.permissions = await Permission.countDocuments({ status: 'pending' });
      pending.objections = await Objection.countDocuments({ status: 'pending_owner' });
      pending.loans = await Loan.countDocuments({ status: 'pending' });
      pending.adjustments = await Adjustment.countDocuments({ status: 'pending' });
      pending.decisions = await countWaiting(user); // very late / absent days he can decide now
      pending.attention = await countAttention(); // the "Alerts" tab
    } else {
      const department = await Department.findOne({ manager: user._id });
      if (department) {
        const ids = await teamIds(user, department);
        const leaves = await Leave.find({ status: 'pending', user: { $in: ids } });
        pending.leaves = leaves.filter((l) => l.days <= rules.managerLeaveMaxDays).length; // longer ones are the owner's
        pending.permissions = await Permission.countDocuments({ status: 'pending', user: { $in: ids } });
        pending.objections = await Objection.countDocuments({ status: 'pending_manager', user: { $in: ids } });
        pending.decisions = await countWaiting(user); // very late / absent days of his team that wait for his opinion
      }
    }

    const floor = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000);
    const since = user.notificationsSeenAt && user.notificationsSeenAt > floor ? user.notificationsSeenAt : floor;
    const decided = { $in: ['approved', 'rejected'] };
    const leaves = await Leave.find({ user: user._id, status: decided, decidedAt: { $gt: since } });
    const permissions = await Permission.find({ user: user._id, status: decided, decidedAt: { $gt: since } });
    // The owner's decision about my very late / absent days
    const dayDecisions = await DayDecision.find({ user: user._id, 'decision.at': { $gt: since } });
    // A notice or a warning the owner sent me about my absence
    const warnings = await Warning.find({ user: user._id, createdAt: { $gt: since } });

    const updates = [
      ...leaves.map((l) => ({
        type: 'leave',
        status: l.status,
        what: l.startDate === l.endDate ? l.startDate : `${l.startDate} to ${l.endDate}`,
        note: l.decisionNote || '',
        decidedAt: l.decidedAt,
      })),
      ...permissions.map((p) => ({
        type: 'permission',
        status: p.status,
        what: `${p.date} ${p.from}-${p.to}`,
        note: p.decisionNote || '',
        decidedAt: p.decidedAt,
      })),
      ...dayDecisions.map((d) => ({
        type: 'decision',
        status: 'approved',
        what: d.date,
        amount: d.decision.amount,
        kind: d.kind,
        note: d.decision.note || '',
        decidedAt: d.decision.at,
      })),
      ...warnings.map((w) => ({
        type: 'warning',
        status: 'approved',
        level: w.level,
        what: w.month,
        note: '',
        decidedAt: w.createdAt,
      })),
    ].sort((a, b) => new Date(b.decidedAt) - new Date(a.decidedAt)).slice(0, 20);

    res.json({ pending, updates });
  } catch (err) {
    next(err);
  }
}

// POST /api/inbox/seen  -> "I read my updates"
async function seen(req, res, next) {
  try {
    req.user.notificationsSeenAt = new Date();
    await req.user.save();
    await Warning.updateMany({ user: req.user._id, seenAt: null }, { $set: { seenAt: new Date() } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { inbox, seen };