const Leave = require('../models/Leave');
const User = require('../models/User');
const Department = require('../models/Department');
const rules = require('../config/rules');
const { dateKey } = require('../utils/time');
const { isValidDateKey, workingDaysBetween } = require('../utils/leaves');
const { audit, nameOf } = require('../utils/audit');
const { anyClosed, CLOSED_MESSAGE } = require('../utils/monthLock');
const { getFeatures } = require('../utils/features');

const MAX_RANGE_DAYS = 366;
const STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];

function publicLeave(l) {
  const u = l.user && l.user.name ? { id: l.user._id, name: l.user.name, email: l.user.email } : undefined;
  return {
    id: l._id,
    user: u,
    startDate: l.startDate,
    endDate: l.endDate,
    days: l.days,
    reason: l.reason,
    status: l.status,
    decisionNote: l.decisionNote,
    decidedAt: l.decidedAt,
    createdAt: l.createdAt,
  };
}

const isId = (v) => /^[a-f\d]{24}$/i.test(v);

const allowanceOf = (user) => (typeof user.annualLeaveDays === 'number' ? user.annualLeaveDays : rules.annualLeaveDays);

// Working days this person already has in a year: approved ones, and ones still waiting for an answer.
// A leave that crosses New Year only counts the days that fall inside that year.
async function usage(user, year) {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const leaves = await Leave.find({
    user: user._id,
    status: { $in: ['pending', 'approved'] },
    startDate: { $lte: last },
    endDate: { $gte: first },
  });
  let approved = 0;
  let pending = 0;
  for (const l of leaves) {
    const from = l.startDate < first ? first : l.startDate;
    const to = l.endDate > last ? last : l.endDate;
    const n = workingDaysBetween(from, to, user.weeklyOff).length;
    if (l.status === 'approved') approved += n;
    else pending += n;
  }
  return { approved, pending };
}

// POST /api/leaves  { startDate, endDate, reason }  -> ask for a leave
async function create(req, res, next) {
  try {
    const b = req.body || {};
    const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
    const endDate = b.endDate === undefined ? b.startDate : b.endDate;

    if (!isValidDateKey(b.startDate) || !isValidDateKey(endDate)) {
      return res.status(400).json({ error: 'Dates must look like 2026-10-25' });
    }
    if (endDate < b.startDate) {
      return res.status(400).json({ error: 'End date cannot be before the start date' });
    }
    if (b.startDate < dateKey()) {
      return res.status(400).json({ error: 'Start date cannot be in the past' });
    }
    if (reason.length < 3) return res.status(400).json({ error: 'Please write a reason' });
    if (reason.length > 300) return res.status(400).json({ error: 'Reason is too long (300 characters max)' });

    const workDays = workingDaysBetween(b.startDate, endDate, req.user.weeklyOff);
    if (workDays.length === 0) {
      return res.status(400).json({ error: 'There are no working days in this range' });
    }
    if (workDays.length > MAX_RANGE_DAYS) {
      return res.status(400).json({ error: 'The range is too long' });
    }

    // Annual balance: check every year the request touches
    const allowance = allowanceOf(req.user);
    const years = [...new Set(workDays.map((d) => d.slice(0, 4)))];
    for (const year of years) {
      const asked = workDays.filter((d) => d.startsWith(year)).length;
      const { approved, pending } = await usage(req.user, year);
      const left = Math.max(0, allowance - approved - pending);
      if (asked > left) {
        return res.status(400).json({
          error: `Not enough leave balance for ${year}: you asked for ${asked} day${asked === 1 ? '' : 's'} but only ${left} ${left === 1 ? 'is' : 'are'} left`,
        });
      }
    }

    const overlap = await Leave.exists({
      user: req.user._id,
      status: { $in: ['pending', 'approved'] },
      startDate: { $lte: endDate },
      endDate: { $gte: b.startDate },
    });
    if (overlap) {
      return res.status(409).json({ error: 'You already have a leave request on these days' });
    }

    const leave = await Leave.create({
      user: req.user._id,
      startDate: b.startDate,
      endDate,
      days: workDays.length,
      reason,
    });
    res.status(201).json({ leave: publicLeave(leave) });
  } catch (err) {
    next(err);
  }
}

// GET /api/leaves/balance?year=2026  -> my leave balance for a year
async function balance(req, res, next) {
  try {
    const year = req.query.year === undefined ? dateKey().slice(0, 4) : req.query.year;
    if (!/^\d{4}$/.test(String(year))) return res.status(400).json({ error: 'year must look like 2026' });
    const allowance = allowanceOf(req.user);
    const { approved, pending } = await usage(req.user, year);
    res.json({ year, allowance, used: approved, pending, remaining: allowance - approved - pending });
  } catch (err) {
    next(err);
  }
}

// GET /api/leaves/mine  -> my own requests, newest first
async function mine(req, res, next) {
  try {
    const leaves = await Leave.find({ user: req.user._id }).sort({ createdAt: -1 });
    res.json({ leaves: leaves.map(publicLeave) });
  } catch (err) {
    next(err);
  }
}

// POST /api/leaves/:id/cancel  -> withdraw my own request while it is still pending
async function cancel(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid leave id' });
    const leave = await Leave.findById(req.params.id);
    if (!leave || String(leave.user) !== String(req.user._id)) {
      return res.status(404).json({ error: 'Leave request not found' });
    }
    if (leave.status !== 'pending') {
      return res.status(409).json({ error: 'Only a pending request can be cancelled' });
    }
    leave.status = 'cancelled';
    await leave.save();
    res.json({ leave: publicLeave(leave) });
  } catch (err) {
    next(err);
  }
}

// GET /api/leaves?status=pending  -> everyone's requests (owner only)
async function list(req, res, next) {
  try {
    const filter = {};
    if (req.query.status !== undefined) {
      if (!STATUSES.includes(req.query.status)) {
        return res.status(400).json({ error: 'Unknown status' });
      }
      filter.status = req.query.status;
    }
    const leaves = await Leave.find(filter).sort({ createdAt: -1 }).populate('user', 'name email');
    res.json({ leaves: leaves.map(publicLeave) });
  } catch (err) {
    next(err);
  }
}

// GET /api/leaves/team?status=pending  -> requests of the people in my department (managers only)
// canDecide tells the page whether I may approve it myself or whether it must go to the owner
// overlaps lists the teammates who already have an approved leave on the same days (only for waiting requests)
async function teamList(req, res, next) {
  try {
    const filter = {};
    if (req.query.status !== undefined) {
      if (!STATUSES.includes(req.query.status)) return res.status(400).json({ error: 'Unknown status' });
      filter.status = req.query.status;
    }
    const allowed = (await getFeatures()).managerCanDecideLeaves;
    const people = await User.find({ department: req.department._id, isActive: true });
    const ids = people.filter((u) => String(u._id) !== String(req.user._id)).map((u) => u._id);
    const leaves = await Leave.find({ ...filter, user: { $in: ids } }).sort({ createdAt: -1 }).populate('user', 'name email');

    const waiting = leaves.filter((l) => l.status === 'pending');
    let away = [];
    if (waiting.length) {
      const lastEnd = waiting.map((l) => l.endDate).sort().pop();
      const firstStart = waiting.map((l) => l.startDate).sort()[0];
      away = await Leave.find({
        user: { $in: ids },
        status: 'approved',
        startDate: { $lte: lastEnd },
        endDate: { $gte: firstStart },
      }).populate('user', 'name');
    }
    const overlapsOf = (l) => {
      if (l.status !== 'pending' || !l.user) return [];
      return away
        .filter((a) => a.user && String(a.user._id) !== String(l.user._id) && a.startDate <= l.endDate && a.endDate >= l.startDate)
        .map((a) => ({ kind: 'leave', name: a.user.name, startDate: a.startDate, endDate: a.endDate }));
    };

    res.json({
      maxDays: rules.managerLeaveMaxDays,
      leaves: leaves.map((l) => ({
        ...publicLeave(l),
        canDecide: allowed && l.days <= rules.managerLeaveMaxDays,
        overlaps: overlapsOf(l),
      })),
    });
  } catch (err) {
    next(err);
  }
}

// the requester's id, whether or not `user` was populated
const requesterId = (l) => (l.user && l.user._id ? l.user._id : l.user);

// POST /api/leaves/:id/decision  { decision: "approved" | "rejected", note }
// Owner: any request. Manager: only short requests from people in his own department,
// and only while the owner lets managers decide leaves.
async function decide(req, res, next) {
  try {
    const b = req.body || {};
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid leave id' });
    if (!['approved', 'rejected'].includes(b.decision)) {
      return res.status(400).json({ error: 'decision must be "approved" or "rejected"' });
    }
    const note = typeof b.note === 'string' ? b.note.trim() : '';
    if (note.length > 300) return res.status(400).json({ error: 'Note is too long (300 characters max)' });

    const leave = await Leave.findById(req.params.id);
    if (!leave) return res.status(404).json({ error: 'Leave request not found' });

    if (req.user.role !== 'owner') {
      if (!(await getFeatures()).managerCanDecideLeaves) {
        return res.status(403).json({ error: 'You do not have permission to do this' });
      }
      const department = await Department.findOne({ manager: req.user._id });
      if (!department) return res.status(403).json({ error: 'You do not have permission to do this' });
      const requester = await User.findById(requesterId(leave));
      const inMyTeam = requester && String(requester.department) === String(department._id);
      if (!inMyTeam || String(requester._id) === String(req.user._id)) {
        return res.status(403).json({ error: 'You can only decide requests from your own team' });
      }
      if (leave.days > rules.managerLeaveMaxDays) {
        return res.status(403).json({ error: `Requests longer than ${rules.managerLeaveMaxDays} working days need the owner's approval` });
      }
    }

    if (leave.status !== 'pending') {
      return res.status(409).json({ error: 'This request was already handled' });
    }
    // Approving would turn absences of a month the owner already closed into leave days (rejecting changes nothing)
    if (b.decision === 'approved' && (await anyClosed(leave.startDate, leave.endDate))) {
      return res.status(409).json({ error: CLOSED_MESSAGE });
    }

    leave.status = b.decision;
    leave.decidedBy = req.user._id;
    leave.decidedAt = new Date();
    leave.decisionNote = note;
    await leave.save();
    await audit(req, 'leave.decide', `${b.decision === 'approved' ? 'Approved' : 'Rejected'} leave of ${await nameOf(requesterId(leave))} (${leave.startDate}${leave.endDate !== leave.startDate ? ` to ${leave.endDate}` : ''})`);
    res.json({ leave: publicLeave(leave) });
  } catch (err) {
    next(err);
  }
}

module.exports = { create, mine, balance, cancel, list, teamList, decide };