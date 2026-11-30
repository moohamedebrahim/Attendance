const Loan = require('../models/Loan');
const User = require('../models/User');
const { monthKey } = require('../utils/time');
const { addMonths } = require('../utils/loans');
const { audit, nameOf } = require('../utils/audit');

const MAX_MONTHS = 12;
const MAX_SALARIES = 3; // a loan can be at most this many base salaries
const STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];
const isId = (x) => typeof x === 'string' && /^[a-f\d]{24}$/i.test(x);

function publicLoan(l) {
  const u = l.user && l.user.name ? { id: l.user._id, name: l.user.name, email: l.user.email } : undefined;
  return {
    id: l._id,
    user: u,
    // The owner sees the salary next to the request so he can judge the installment
    salary: l.user && typeof l.user.baseSalary === 'number' ? l.user.baseSalary : null,
    amount: l.amount,
    months: l.months,
    monthlyAmount: l.monthlyAmount,
    reason: l.reason,
    status: l.status,
    startMonth: l.startMonth,
    decisionNote: l.decisionNote,
    decidedAt: l.decidedAt,
    createdAt: l.createdAt,
  };
}

// POST /api/loans  { amount, months, reason }
async function create(req, res, next) {
  try {
    const b = req.body || {};
    const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
    if (!Number.isInteger(b.amount) || b.amount < 1) return res.status(400).json({ error: 'Amount must be a whole number above 0' });
    if (!Number.isInteger(b.months) || b.months < 1 || b.months > MAX_MONTHS) {
      return res.status(400).json({ error: `Installments must be from 1 to ${MAX_MONTHS} months` });
    }
    if (reason.length < 3) return res.status(400).json({ error: 'Please write a reason' });
    if (reason.length > 300) return res.status(400).json({ error: 'Reason is too long (300 characters max)' });

    const salary = req.user.baseSalary || 0;
    if (salary > 0 && b.amount > salary * MAX_SALARIES) {
      return res.status(400).json({ error: `A loan can be at most ${MAX_SALARIES} times your salary` });
    }

    // One open loan at a time: waiting, or approved and still being paid
    const mine = await Loan.find({ user: req.user._id, status: { $in: ['pending', 'approved'] } });
    const thisMonth = monthKey();
    const open = mine.some((l) => l.status === 'pending' || addMonths(l.startMonth, l.months - 1) >= thisMonth);
    if (open) return res.status(409).json({ error: 'You already have a loan that is waiting or not fully paid' });

    const loan = await Loan.create({
      user: req.user._id,
      amount: b.amount,
      months: b.months,
      monthlyAmount: Math.ceil(b.amount / b.months),
      reason,
    });
    res.status(201).json({ loan: publicLoan(loan) });
  } catch (err) {
    next(err);
  }
}

// GET /api/loans/mine
async function mine(req, res, next) {
  try {
    const list = await Loan.find({ user: req.user._id }).sort({ createdAt: -1 });
    res.json({ loans: list.map(publicLoan) });
  } catch (err) {
    next(err);
  }
}

// POST /api/loans/:id/cancel
async function cancel(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid loan id' });
    const l = await Loan.findById(req.params.id);
    if (!l || String(l.user) !== String(req.user._id)) return res.status(404).json({ error: 'Loan not found' });
    if (l.status !== 'pending') return res.status(409).json({ error: 'Only a pending request can be cancelled' });
    l.status = 'cancelled';
    await l.save();
    res.json({ loan: publicLoan(l) });
  } catch (err) {
    next(err);
  }
}

// GET /api/loans?status=pending  (owner)
async function list(req, res, next) {
  try {
    const filter = {};
    if (req.query.status !== undefined) {
      if (!STATUSES.includes(req.query.status)) return res.status(400).json({ error: 'Unknown status' });
      filter.status = req.query.status;
    }
    const items = await Loan.find(filter).sort({ createdAt: -1 }).populate('user', 'name email baseSalary');
    res.json({ loans: items.map(publicLoan) });
  } catch (err) {
    next(err);
  }
}

// POST /api/loans/:id/decision  { decision, note }  (owner)
async function decide(req, res, next) {
  try {
    const b = req.body || {};
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid loan id' });
    if (!['approved', 'rejected'].includes(b.decision)) {
      return res.status(400).json({ error: 'decision must be "approved" or "rejected"' });
    }
    const note = typeof b.note === 'string' ? b.note.trim() : '';
    if (note.length > 300) return res.status(400).json({ error: 'Note is too long (300 characters max)' });
    if (b.decision === 'rejected' && note.length < 3) {
      return res.status(400).json({ error: 'Please write a note for the employee when rejecting' });
    }

    const l = await Loan.findById(req.params.id);
    if (!l) return res.status(404).json({ error: 'Loan not found' });
    if (l.status !== 'pending') return res.status(409).json({ error: 'This request was already handled' });
    if (b.decision === 'approved' && !(await User.findById(l.user))) return res.status(404).json({ error: 'User not found' });

    l.status = b.decision;
    l.decidedBy = req.user._id;
    l.decidedAt = new Date();
    l.decisionNote = note;
    if (b.decision === 'approved') l.startMonth = addMonths(monthKey(), 1); // the installments start next month
    await l.save();
    await audit(req, 'loan.decide', `${b.decision === 'approved' ? 'Approved' : 'Rejected'} loan of ${l.amount} for ${await nameOf(l.user)} (${l.months} months)`);
    res.json({ loan: publicLoan(l) });
  } catch (err) {
    next(err);
  }
}

module.exports = { create, mine, cancel, list, decide };