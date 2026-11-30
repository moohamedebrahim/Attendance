const User = require('../models/User');
const Rating = require('../models/Rating');
const Attendance = require('../models/Attendance');

const named = (u) => (u && u.name ? { id: u._id, name: u.name } : null);

// GET /api/approvals  (owner) -> what waits for a decision, what managers did alone, and the latest decisions
async function overview(req, res, next) {
  try {
    const pending = await Rating.find({ bonusStatus: 'pending' })
      .sort({ createdAt: -1 })
      .populate('employee', 'name')
      .populate('ratedBy', 'name');

    const ownerIds = (await User.find({ role: 'owner' }).select('_id')).map((u) => u._id);
    const corrections = await Attendance.find({ correctedBy: { $ne: null, $nin: ownerIds } })
      .sort({ correctedAt: -1 })
      .limit(10)
      .populate('user', 'name')
      .populate('correctedBy', 'name');

    const decided = await Rating.find({ bonusStatus: { $in: ['approved', 'rejected'] }, bonusDecidedBy: { $ne: null } })
      .sort({ bonusDecidedAt: -1 })
      .limit(8)
      .populate('employee', 'name')
      .populate('bonusDecidedBy', 'name');

    res.json({
      pending: pending.map((r) => ({
        id: r._id,
        employee: named(r.employee),
        by: named(r.ratedBy),
        month: r.month,
        stars: r.stars,
        reason: r.reason,
        amount: r.bonusAmount,
      })),
      executed: corrections.map((a) => ({
        id: a._id,
        employee: named(a.user),
        by: named(a.correctedBy),
        date: a.date,
        status: a.status,
        reason: a.correctionReason,
        at: a.correctedAt,
      })),
      decisions: decided.map((r) => ({
        id: r._id,
        employee: named(r.employee),
        by: named(r.bonusDecidedBy),
        month: r.month,
        amount: r.bonusAmount,
        status: r.bonusStatus,
        at: r.bonusDecidedAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { overview };