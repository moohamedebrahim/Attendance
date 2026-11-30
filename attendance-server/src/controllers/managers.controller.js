const User = require('../models/User');
const Department = require('../models/Department');
const Attendance = require('../models/Attendance');
const Leave = require('../models/Leave');
const Permission = require('../models/Permission');
const Objection = require('../models/Objection');
const DayDecision = require('../models/DayDecision');
const { buildTeamMonth } = require('./dashboard.controller');
const { sumTotals, commitmentOf } = require('../utils/teamSummary');
const { dateKey, monthKey } = require('../utils/time');

const isOwner = (req) => req.user.role === 'owner';
const validId = (id) => /^[a-f\d]{24}$/i.test(String(id));

// The people of one department (without the manager) and what happened this month
async function teamOf(dep) {
  const people = await User.find({ department: dep._id, isActive: true }).sort({ name: 1 });
  const members = people.filter((u) => String(u._id) !== String(dep.manager._id));
  const today = dateKey();
  const built = await buildTeamMonth(members, monthKey(), today);
  const records = await Attendance.find({ user: { $in: members.map((u) => u._id) }, date: today });
  const todayBy = new Map(records.map((r) => [String(r.user), r.status]));
  return { members, built, todayBy };
}

// GET /api/managers (owner) -> every department manager with a short summary of his team
async function list(req, res, next) {
  try {
    if (!isOwner(req)) return res.status(403).json({ error: 'You do not have permission to do this' });
    const deps = await Department.find({ manager: { $ne: null } }).populate('manager', 'name email isActive').sort({ name: 1 });
    const out = [];
    for (const dep of deps) {
      if (!dep.manager) continue;
      const { members, built, todayBy } = await teamOf(dep);
      const ids = members.map((u) => u._id);
      out.push({
        id: String(dep.manager._id),
        name: dep.manager.name,
        isActive: dep.manager.isActive,
        department: dep.name,
        members: members.length,
        commitment: commitmentOf(sumTotals(built)),
        presentToday: todayBy.size,
        lateToday: [...todayBy.values()].filter((s) => s !== 'on_time').length,
        waiting:
          (await Leave.countDocuments({ user: { $in: ids }, status: 'pending' })) +
          (await Permission.countDocuments({ user: { $in: ids }, status: 'pending' })) +
          (await Objection.countDocuments({ user: { $in: ids }, status: 'pending_manager' })),
      });
    }
    res.json({ managers: out });
  } catch (err) {
    next(err);
  }
}

// GET /api/managers/:id (owner) -> one manager: his department, his people, and the opinions he gave
async function one(req, res, next) {
  try {
    if (!isOwner(req)) return res.status(403).json({ error: 'You do not have permission to do this' });
    if (!validId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const dep = await Department.findOne({ manager: req.params.id }).populate('manager', 'name email phone isActive');
    if (!dep || !dep.manager) return res.status(404).json({ error: 'Manager not found' });

    const { members, built, todayBy } = await teamOf(dep);
    const ids = members.map((u) => u._id);
    const summary = sumTotals(built);

    const given = await DayDecision.find({ 'opinion.by': dep.manager._id }).sort({ 'opinion.at': -1 }).limit(10).populate('user', 'name');

    res.json({
      manager: { id: String(dep.manager._id), name: dep.manager.name, email: dep.manager.email, phone: dep.manager.phone || '', isActive: dep.manager.isActive },
      department: { id: String(dep._id), name: dep.name },
      summary: { ...summary, commitment: commitmentOf(summary) },
      today: { present: todayBy.size, late: [...todayBy.values()].filter((s) => s !== 'on_time').length },
      waiting: {
        leaves: await Leave.countDocuments({ user: { $in: ids }, status: 'pending' }),
        permissions: await Permission.countDocuments({ user: { $in: ids }, status: 'pending' }),
        objections: await Objection.countDocuments({ user: { $in: ids }, status: 'pending_manager' }),
        atOwner: await Objection.countDocuments({ user: { $in: ids }, status: 'pending_owner' }),
      },
      members: built.map((b) => ({
        id: String(b.user._id),
        name: b.user.name,
        shiftStart: b.user.shiftStart,
        today: todayBy.get(String(b.user._id)) || null,
        commitment: commitmentOf(sumTotals([b])),
        lates: b.totals.late + b.totals.veryLate,
        absents: b.totals.absent,
        pendingDays: b.totals.pending || 0,
      })),
      opinions: given.map((d) => ({
        name: d.user ? d.user.name : '',
        date: d.date,
        kind: d.kind,
        amount: d.opinion.amount,
        note: d.opinion.note || '',
        decided: Boolean(d.decision && d.decision.amount !== undefined && d.decision.amount !== null),
        finalAmount: d.decision && d.decision.amount !== undefined ? d.decision.amount : null,
      })),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, one };