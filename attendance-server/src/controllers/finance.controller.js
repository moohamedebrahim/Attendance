const Loan = require('../models/Loan');
const Adjustment = require('../models/Adjustment');
const Rating = require('../models/Rating');
const User = require('../models/User');
const Department = require('../models/Department');
const MonthClose = require('../models/MonthClose');
const { dateKey, monthKey, isValidMonth } = require('../utils/time');
const { installmentFor } = require('../utils/loans');
const { audit } = require('../utils/audit');
const EmployeeProfile = require('../models/EmployeeProfile');
const { netOf, prorate } = require('../utils/payroll');
const { isValidDateKey } = require('../utils/leaves');
const rules = require('../config/rules');
const { buildTeamMonth } = require('./dashboard.controller');

// GET /api/finance/me?month=2026-10  -> my base salary, the loan installments and the approved bonus/deductions of that month
async function me(req, res, next) {
  try {
    const month = req.query.month === undefined ? monthKey() : req.query.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'month must look like 2026-10' });

    const loans = await Loan.find({ user: req.user._id, status: 'approved' });
    const installments = [];
    for (const l of loans) {
      const due = installmentFor(l, month);
      if (due) installments.push({ loanId: l._id, ...due });
    }
    const adj = await Adjustment.find({ user: req.user._id, month, status: 'approved' }).sort({ createdAt: 1 });
    const adjustments = adj.map((a) => ({ id: a._id, type: a.type, amount: a.amount, reason: a.reason }));
    const adjustmentsNet = adj.reduce((s, a) => s + (a.type === 'bonus' ? a.amount : -a.amount), 0);
    const rated = await Rating.find({ employee: req.user._id, month, bonusStatus: 'approved' });
    const ratingBonus = rated.reduce((s, r) => s + (r.bonusAmount || 0), 0);
    res.json({
      month,
      adjustments,
      adjustmentsNet,
      ratingBonus,
      baseSalary: req.user.baseSalary || 0,
      installments,
      installmentsTotal: installments.reduce((s, x) => s + x.amount, 0),
    });
  } catch (err) {
    next(err);
  }
}

const sum = (list, pick) => list.reduce((s, x) => s + pick(x), 0);

// The salary of that month: prorated when he started (hire date, else the day the account was made)
// or stopped (the day the account was switched off) in the middle of it.
// Returns { base, days, endKey } where endKey is the last day to count (null = the whole month).
function monthPay(user, hireDate, month) {
  const startKey = hireDate && isValidDateKey(hireDate) ? hireDate : user.createdAt ? dateKey(user.createdAt) : null;
  const endKey = !user.isActive && user.deactivatedAt ? dateKey(user.deactivatedAt) : null;
  const full = Number(user.baseSalary || 0) || 0;
  const p = prorate(full, month, startKey, endKey);
  return { base: p.base, days: p.days, endKey };
}

// Debts carried from one month to the next start with the month the new rules started
const CARRY_FROM = rules.decisionsFrom.slice(0, 7);
const CARRY_MAX_MONTHS = 6; // how many months back a debt is followed

function prevMonth(month) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// What each person still owes from the months before: the part of last month's deductions his salary could not cover.
// Returns a Map userId -> amount.
async function carriedIn(month, depth) {
  const prev = prevMonth(month);
  const out = new Map();
  if (prev < CARRY_FROM || depth >= CARRY_MAX_MONTHS) return out;
  // a closed month is read from its saved snapshot, so what it carried never changes afterwards
  const closed = await MonthClose.findOne({ month: prev });
  if (closed) {
    for (const r of closed.rows) if (r.unpaid > 0) out.set(String(r.user), r.unpaid);
    return out;
  }
  const before = await computeCost(prev, depth + 1);
  for (const r of before.rows) if (r.unpaid > 0) out.set(String(r.id), r.unpaid);
  return out;
}

function totalsOf(rows) {
  return {
    base: sum(rows, (r) => r.base),
    bonuses: sum(rows, (r) => r.bonuses),
    deductions: sum(rows, (r) => r.deductions),
    installments: sum(rows, (r) => r.installments),
    unpaid: sum(rows, (r) => r.unpaid || 0),
    net: sum(rows, (r) => r.net),
  };
}

// The cost of every team, biggest first
function groupTeams(rows) {
  const teamMap = new Map();
  for (const r of rows) {
    const key = r.departmentId || 'none';
    const t = teamMap.get(key) || { id: key, name: r.department, count: 0, base: 0, net: 0 };
    t.count += 1;
    t.base += r.base;
    t.net += r.net;
    teamMap.set(key, t);
  }
  return [...teamMap.values()].sort((a, b) => b.net - a.net);
}

// The payroll of every active employee for one month.
// net = base + (attendance bonuses + manual bonuses + rating bonuses) - (attendance deductions + manual deductions) - installments
async function computeCost(month, depth = 0) {
  const carry = await carriedIn(month, depth);
  // active people, plus the ones switched off during this month or later (they still get their part of the month)
  const members = await User.find({
    role: 'employee',
    $or: [{ isActive: true }, { deactivatedAt: { $gte: new Date(`${month}-01T00:00:00Z`) } }],
  }).sort({ name: 1 });
  const ids = members.map((u) => u._id);
  const profiles = await EmployeeProfile.find({ user: { $in: ids } }).select('user hireDate');
  const hireOf = new Map(profiles.map((p) => [String(p.user), p.hireDate]));
  const built = await buildTeamMonth(members, month, dateKey());
  const adjs = await Adjustment.find({ month, status: 'approved', user: { $in: ids } });
  const ratings = await Rating.find({ month, bonusStatus: 'approved', employee: { $in: ids } });
  const loans = await Loan.find({ status: 'approved', user: { $in: ids } });
  const depts = await Department.find();
  const deptName = new Map(depts.map((d) => [String(d._id), d.name]));

  let pendingTotal = 0;
  const breakdown = { late: 0, veryLate: 0, absent: 0, manualDeduction: 0, early: 0, manualBonus: 0, ratingBonus: 0, carryOver: 0 };

  const rows = built.map((b) => {
    const id = String(b.user._id);
    const myAdj = adjs.filter((a) => String(a.user) === id);
    const manualBonus = sum(myAdj.filter((a) => a.type === 'bonus'), (a) => a.amount);
    const manualDeduction = sum(myAdj.filter((a) => a.type === 'deduction'), (a) => a.amount);
    const ratingBonus = sum(ratings.filter((r) => String(r.employee) === id), (r) => r.bonusAmount || 0);
    const installments = sum(
      loans.filter((l) => String(l.user) === id).map((l) => installmentFor(l, month)).filter(Boolean),
      (x) => x.amount
    );

    const pay = monthPay(b.user, hireOf.get(id), month);
    const days = pay.endKey ? b.days.filter((d) => d.date <= pay.endKey) : b.days; // nothing counts after he left
    const attBonus = sum(days, (d) => d.bonus || 0);
    const attDeduction = sum(days, (d) => d.deduction || 0);
    pendingTotal += days.filter((d) => d.pending).length;

    for (const d of days) {
      if (d.status === 'late') breakdown.late += d.deduction || 0;
      else if (d.status === 'very_late') breakdown.veryLate += d.deduction || 0;
      else if (d.status === 'absent') breakdown.absent += d.deduction || 0;
    }
    breakdown.manualDeduction += manualDeduction;
    breakdown.early += attBonus;
    breakdown.manualBonus += manualBonus;
    breakdown.ratingBonus += ratingBonus;

    const base = pay.base;
    const bonuses = attBonus + manualBonus + ratingBonus;
    const carryIn = carry.get(id) || 0;
    const deductions = attDeduction + manualDeduction + carryIn;
    breakdown.carryOver += carryIn;
    const { net, unpaid } = netOf({ base, bonuses, deductions, installments });
    return {
      id: b.user._id,
      name: b.user.name,
      department: b.user.department ? deptName.get(String(b.user.department)) || '' : '',
      departmentId: b.user.department ? String(b.user.department) : null,
      base,
      daysPaid: pay.days, // null = the whole month, otherwise the days he was on the payroll
      fullBase: Number(b.user.baseSalary || 0) || 0, // the full monthly salary (base above is the part that month pays)
      bonuses,
      deductions,
      carryIn, // the part of last month's deductions that was not covered (already inside deductions)
      installments,
      unpaid, // deductions the salary could not cover (the net never goes below zero)
      net,
    };
  });

  // Very late / absent days that still wait for the owner's decision (they have no deduction yet)
  const pending = pendingTotal;

  return { rows, totals: totalsOf(rows), breakdown, teams: groupTeams(rows), pending };
}

// The payroll of one month: the saved snapshot when the month is closed, otherwise calculated now.
// Used by the cost screen and by the reports, so both always show the same numbers.
async function loadCost(month) {
  const closed = await MonthClose.findOne({ month }).populate('closedBy', 'name');
  let data;
  if (closed) {
    const rows = closed.rows.map((r) => ({
      id: r.user,
      name: r.name,
      department: r.department || '',
      departmentId: r.departmentId || null,
      base: r.base,
      bonuses: r.bonuses,
      deductions: r.deductions,
      installments: r.installments,
      unpaid: r.unpaid || 0,
      carryIn: r.carryIn || 0,
      fullBase: r.fullBase || r.base,
      net: r.net,
    }));
    const breakdown = closed.breakdown || (await computeCost(month)).breakdown;
    data = { rows, totals: totalsOf(rows), breakdown, teams: groupTeams(rows), pending: 0 };
  } else {
    data = await computeCost(month);
  }
  return { closed, data };
}

// GET /api/finance/cost?month=2026-10  (owner)
// A closed month shows the saved snapshot, so a later change of a salary does not move its numbers.
async function cost(req, res, next) {
  try {
    const month = req.query.month === undefined ? monthKey() : req.query.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'month must look like 2026-10' });

    const { closed, data } = await loadCost(month);

    res.json({
      month,
      closed: closed ? { at: closed.closedAt, by: closed.closedBy ? closed.closedBy.name : '' } : null,
      locked: Boolean(closed),
      pendingDecisions: data.pending || 0,
      canClose: month < monthKey(),
      ...data,
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/finance/close  { month }  (owner) -> saves the payroll of a finished month
async function close(req, res, next) {
  try {
    const month = req.body && req.body.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'month must look like 2026-10' });
    if (month >= monthKey()) return res.status(400).json({ error: 'You can only close a month that has ended' });
    if (await MonthClose.findOne({ month })) return res.status(409).json({ error: 'This month is already closed' });

    const data = await computeCost(month);
    if (data.pending > 0) {
      return res.status(409).json({ error: `${data.pending} days are waiting for a decision. Decide them before closing the month` });
    }
    await MonthClose.create({
      month,
      closedBy: req.user._id,
      rows: data.rows.map((r) => ({
        user: r.id,
        name: r.name,
        department: r.department,
        departmentId: r.departmentId,
        base: r.base,
        bonuses: r.bonuses,
        deductions: r.deductions,
        installments: r.installments,
        unpaid: r.unpaid || 0,
        carryIn: r.carryIn || 0,
        fullBase: r.fullBase || r.base,
        net: r.net,
      })),
      totals: data.totals,
      breakdown: data.breakdown,
    });
    await audit(req, 'month.close', `Closed ${month}: net ${data.totals.net}, installments ${data.totals.installments}`);
    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

// POST /api/finance/reopen  { month }  (owner) -> removes the snapshot, the month can be changed again
async function reopen(req, res, next) {
  try {
    const month = req.body && req.body.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'month must look like 2026-10' });
    const doc = await MonthClose.findOneAndDelete({ month });
    if (!doc) return res.status(404).json({ error: 'This month is not closed' });
    await audit(req, 'month.reopen', `Reopened ${month}`);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

// GET /api/finance/payslip?month=2026-10[&user=<id>]
// Everything one payslip shows. An employee opens his own; the owner can open anyone's.
// The totals use the same formula as the cost report, and the saved snapshot when the month is closed.
async function payslip(req, res, next) {
  try {
    const month = req.query.month === undefined ? monthKey() : req.query.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'month must look like 2026-10' });
    if (month > monthKey()) return res.status(400).json({ error: 'This month has not started yet' });

    let target = req.user;
    if (req.query.user !== undefined && String(req.query.user) !== String(req.user._id)) {
      if (req.user.role !== 'owner') return res.status(403).json({ error: 'You can only open your own payslip' });
      if (!/^[a-f\d]{24}$/i.test(String(req.query.user))) return res.status(400).json({ error: 'Invalid user id' });
      target = await User.findById(req.query.user);
      if (!target) return res.status(404).json({ error: 'User not found' });
    }
    if (target.role !== 'employee') return res.status(400).json({ error: 'The owner has no payslip' });

    const [built] = await buildTeamMonth([target], month, dateKey());
    const adjs = await Adjustment.find({ user: target._id, month, status: 'approved' }).sort({ createdAt: 1 });
    const ratings = await Rating.find({ employee: target._id, month, bonusStatus: 'approved' });
    const loans = await Loan.find({ user: target._id, status: 'approved' });
    const installments = loans.map((l) => installmentFor(l, month)).filter(Boolean);
    const dept = target.department ? await Department.findById(target.department) : null;

    const manualBonus = sum(adjs.filter((a) => a.type === 'bonus'), (a) => a.amount);
    const manualDeduction = sum(adjs.filter((a) => a.type === 'deduction'), (a) => a.amount);
    const ratingBonus = sum(ratings, (r) => r.bonusAmount || 0);
    const installmentsTotal = sum(installments, (x) => x.amount);

    const profile = await EmployeeProfile.findOne({ user: target._id }).select('hireDate');
    const pay = monthPay(target, profile ? profile.hireDate : '', month);
    const days = pay.endKey ? built.days.filter((d) => d.date <= pay.endKey) : built.days;
    const base = pay.base;
    const bonuses = sum(days, (d) => d.bonus || 0) + manualBonus + ratingBonus;
    // what he still owes from last month (already inside the deductions below)
    const carryIn = (await carriedIn(month, 0)).get(String(target._id)) || 0;
    const deductions = sum(days, (d) => d.deduction || 0) + manualDeduction + carryIn;
    const result = netOf({ base, bonuses, deductions, installments: installmentsTotal });
    let totals = { base, bonuses, deductions, installments: installmentsTotal, unpaid: result.unpaid, net: result.net };

    const closed = await MonthClose.findOne({ month });
    if (closed) {
      const row = closed.rows.find((r) => String(r.user) === String(target._id));
      if (row) totals = { base: row.base, bonuses: row.bonuses, deductions: row.deductions, installments: row.installments, unpaid: row.unpaid || 0, net: row.net };
    }

    res.json({
      month,
      closed: Boolean(closed),
      provisional: month >= monthKey(),
      employee: { name: target.name, email: target.email, department: dept ? dept.name : '' },
      base: totals.base,
      daysPaid: pay.days,
      carryIn,
      bonusDays: days.filter((d) => d.bonus > 0).map((d) => ({ date: d.date, amount: d.bonus })),
      pendingDays: days.filter((d) => d.pending).map((d) => ({ date: d.date, status: d.status })),
      deductionDays: days
        .filter((d) => d.deduction > 0 || d.forgiven || d.cancelled)
        .map((d) => {
          const waived = Boolean(d.forgiven || d.cancelled);
          return { date: d.date, status: d.status, lateMinutes: d.lateMinutes || 0, amount: waived ? 0 : d.deduction, waived };
        }),
      adjustments: adjs.map((a) => ({ type: a.type, amount: a.amount, reason: a.reason })),
      ratingBonus,
      installments: installments.map((i) => ({ number: i.number, of: i.of, amount: i.amount })),
      totals,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { me, cost, close, reopen, payslip, loadCost };