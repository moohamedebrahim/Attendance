const Rating = require('../models/Rating');
const User = require('../models/User');
const Department = require('../models/Department');
const rules = require('../config/rules');
const { monthKey, isValidMonth } = require('../utils/time');
const { audit, nameOf } = require('../utils/audit');
const { getFeatures } = require('../utils/features');
const { isClosed, CLOSED_MESSAGE } = require('../utils/monthLock');

const isId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);

function publicRating(r) {
  const named = (u) => (u && u.name ? { id: u._id, name: u.name } : undefined);
  return {
    id: r._id,
    employee: named(r.employee),
    ratedBy: named(r.ratedBy),
    month: r.month,
    stars: r.stars,
    reason: r.reason,
    bonusAmount: r.bonusAmount,
    bonusStatus: r.bonusStatus,
    bonusNote: r.bonusNote,
    bonusDecidedAt: r.bonusDecidedAt,
  };
}

// POST /api/ratings  { employeeId, stars, reason, month?, bonusAmount? }   (owner or department manager)
// Rating the same employee in the same month again replaces the old one.
async function rate(req, res, next) {
  try {
    const b = req.body || {};
    if (!isId(b.employeeId)) return res.status(400).json({ error: 'Invalid employee id' });
    if (!Number.isInteger(b.stars) || b.stars < 1 || b.stars > 5) {
      return res.status(400).json({ error: 'Stars must be a whole number from 1 to 5' });
    }
    const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
    if (reason.length < 3) return res.status(400).json({ error: 'Please write the reason for this rating' });
    if (reason.length > 300) return res.status(400).json({ error: 'Reason is too long (300 characters max)' });

    const month = b.month === undefined ? monthKey() : b.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'Month must look like 2026-10' });
    if (month > monthKey()) return res.status(400).json({ error: 'You cannot rate a future month' });
    if (await isClosed(month)) return res.status(409).json({ error: CLOSED_MESSAGE });

    let bonusAmount = 0;
    if (b.bonusAmount !== undefined && b.bonusAmount !== null) {
      if (typeof b.bonusAmount !== 'number' || !Number.isFinite(b.bonusAmount) || b.bonusAmount < 0 || b.bonusAmount > rules.maxBonus) {
        return res.status(400).json({ error: `Bonus must be a number from 0 to ${rules.maxBonus}` });
      }
      bonusAmount = Math.round(b.bonusAmount);
    }

    const employee = await User.findById(b.employeeId);
    if (!employee || !employee.isActive || employee.role !== 'employee') {
      return res.status(404).json({ error: 'Employee not found' });
    }
    if (String(employee._id) === String(req.user._id)) {
      return res.status(403).json({ error: 'You cannot rate yourself' });
    }

    const isOwner = req.user.role === 'owner';
    if (!isOwner) {
      // The owner may switch off the manager's right to ask for a bonus
      if (bonusAmount > 0 && !(await getFeatures()).managerCanAskBonus) {
        return res.status(403).json({ error: 'You do not have permission to do this' });
      }
      const department = await Department.findOne({ manager: req.user._id });
      if (!department) return res.status(403).json({ error: 'You do not have permission to do this' });
      if (String(employee.department) !== String(department._id)) {
        return res.status(403).json({ error: 'You can only rate people in your own department' });
      }
    }

    let rating = await Rating.findOne({ employee: employee._id, month });
    if (rating && ['approved', 'rejected'].includes(rating.bonusStatus) && !isOwner) {
      return res.status(409).json({ error: 'The owner already decided on this rating, it cannot be changed' });
    }

    if (!rating) {
      rating = new Rating({ employee: employee._id, month });
    }
    rating.ratedBy = req.user._id;
    rating.stars = b.stars;
    rating.reason = reason;
    rating.bonusAmount = bonusAmount;
    if (bonusAmount === 0) {
      rating.bonusStatus = 'none';
    } else if (isOwner) {
      rating.bonusStatus = 'approved'; // the owner asking for a bonus is the decision
      rating.bonusDecidedBy = req.user._id;
      rating.bonusDecidedAt = new Date();
    } else {
      rating.bonusStatus = 'pending';
      rating.bonusDecidedBy = null;
      rating.bonusDecidedAt = null;
      rating.bonusNote = '';
    }
    await rating.save();
    await audit(req, 'rating.save', `Rated ${employee.name} for ${month}: ${rating.stars} stars${bonusAmount > 0 ? `, bonus ${bonusAmount} (${rating.bonusStatus})` : ''}`);
    res.status(201).json({ rating: publicRating(rating) });
  } catch (err) {
    next(err);
  }
}

// GET /api/ratings/mine  -> my own ratings. A bonus shows only once the owner approved it.
async function mine(req, res, next) {
  try {
    const ratings = await Rating.find({ employee: req.user._id }).sort({ month: -1 }).populate('ratedBy', 'name');
    res.json({
      ratings: ratings.map((r) => ({
        id: r._id,
        month: r.month,
        stars: r.stars,
        reason: r.reason,
        ratedBy: r.ratedBy && r.ratedBy.name ? r.ratedBy.name : null,
        bonus: r.bonusStatus === 'approved' ? r.bonusAmount : null,
      })),
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/ratings/team?month=2026-10  -> the ratings I gave in my department (managers)
async function team(req, res, next) {
  try {
    const month = req.query.month === undefined ? monthKey() : req.query.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'Month must look like 2026-10' });
    const people = await User.find({ department: req.department._id, isActive: true });
    const ids = people.filter((u) => String(u._id) !== String(req.user._id)).map((u) => u._id);
    const ratings = await Rating.find({ month, employee: { $in: ids } }).populate('employee', 'name').populate('ratedBy', 'name');
    res.json({ month, ratings: ratings.map(publicRating) });
  } catch (err) {
    next(err);
  }
}

// GET /api/ratings?month=2026-10&bonus=pending  -> everything (owner)
async function list(req, res, next) {
  try {
    const filter = {};
    if (req.query.month !== undefined) {
      if (!isValidMonth(req.query.month)) return res.status(400).json({ error: 'Month must look like 2026-10' });
      filter.month = req.query.month;
    }
    if (req.query.bonus !== undefined) {
      if (!['pending', 'approved', 'rejected'].includes(req.query.bonus)) {
        return res.status(400).json({ error: 'Unknown bonus status' });
      }
      filter.bonusStatus = req.query.bonus;
    }
    const ratings = await Rating.find(filter).sort({ month: -1 }).populate('employee', 'name').populate('ratedBy', 'name');
    res.json({ ratings: ratings.map(publicRating) });
  } catch (err) {
    next(err);
  }
}

// POST /api/ratings/:id/bonus  { decision: "approved" | "rejected", note }   (owner)
async function decideBonus(req, res, next) {
  try {
    const b = req.body || {};
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid rating id' });
    if (!['approved', 'rejected'].includes(b.decision)) {
      return res.status(400).json({ error: 'decision must be "approved" or "rejected"' });
    }
    const note = typeof b.note === 'string' ? b.note.trim() : '';
    if (note.length > 300) return res.status(400).json({ error: 'Note is too long (300 characters max)' });

    const rating = await Rating.findById(req.params.id);
    if (!rating) return res.status(404).json({ error: 'Rating not found' });
    if (rating.bonusStatus !== 'pending') {
      return res.status(409).json({ error: 'There is no pending bonus request on this rating' });
    }
    // Approving would change the money of a month the owner already closed (rejecting changes nothing)
    if (b.decision === 'approved' && (await isClosed(rating.month))) return res.status(409).json({ error: CLOSED_MESSAGE });
    rating.bonusStatus = b.decision;
    rating.bonusDecidedBy = req.user._id;
    rating.bonusDecidedAt = new Date();
    rating.bonusNote = note;
    await rating.save();
    await audit(req, 'rating.bonus', `Bonus ${rating.bonusAmount} for ${await nameOf(rating.employee)} (${rating.month}): ${b.decision}`);
    res.json({ rating: publicRating(rating) });
  } catch (err) {
    next(err);
  }
}

module.exports = { rate, mine, team, list, decideBonus };