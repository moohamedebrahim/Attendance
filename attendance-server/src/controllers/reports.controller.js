const User = require('../models/User');
const Attendance = require('../models/Attendance');
const Leave = require('../models/Leave');
const Rating = require('../models/Rating');
const Holiday = require('../models/Holiday');
const Adjustment = require('../models/Adjustment');
const { leaveDateSet } = require('../utils/leaves');
const { dateKey, monthKey, isValidMonth } = require('../utils/time');
const { buildMonth } = require('../utils/attendanceRules');
const { extraPointsMap, extraOf } = require('../utils/points');
const rules = require('../config/rules');
const { fullHeavy } = require('../utils/payroll');
const { sumTotals, commitmentOf } = require('../utils/teamSummary');

function readMonth(req) {
  const m = req.query.month === undefined ? monthKey() : req.query.month;
  return isValidMonth(m) ? m : null;
}

// The company holidays inside one month, as a Set of "YYYY-MM-DD"
async function holidaysOf(month) {
  const items = await Holiday.find({ date: { $gte: `${month}-01`, $lte: `${month}-31` } });
  return new Set(items.map((h) => h.date));
}

// What the rating adds to the month: the stars, and the bonus only when the owner approved it
function ratingInfo(r) {
  if (!r) return { stars: null, reason: '', ratingBonus: 0 };
  return { stars: r.stars, reason: r.reason, ratingBonus: r.bonusStatus === 'approved' ? r.bonusAmount : 0 };
}

function build(user, records, month, leaves = [], holidayDates = new Set(), extraPoints = {}) {
  return buildMonth({
    userId: user._id,
    month,
    records,
    leaveDates: leaveDateSet(leaves),
    holidayDates,
    extraPoints,
    weeklyOff: user.weeklyOff,
    createdKey: user.createdAt ? dateKey(user.createdAt) : '0000-00-00',
    todayKey: dateKey(),
  });
}

// GET /api/reports/month?month=2026-10  -> one line per employee
// The owner sees everyone. A manager (req.department is set) sees only the people of his own department.
async function monthSummary(req, res, next) {
  try {
    const month = readMonth(req);
    if (!month) return res.status(400).json({ error: 'month must look like 2026-10' });

    const filter = { role: 'employee', isActive: true };
    if (req.department) {
      filter.department = req.department._id;
      filter._id = { $ne: req.user._id };
    }
    const users = await User.find(filter).sort({ name: 1 });
    const records = await Attendance.find({
      user: { $in: users.map((u) => u._id) },
      date: { $gte: `${month}-01`, $lte: `${month}-31` },
    });

    const leaves = await Leave.find({
      user: { $in: users.map((u) => u._id) },
      status: 'approved',
      startDate: { $lte: `${month}-31` },
      endDate: { $gte: `${month}-01` },
    });

    const holidayDates = await holidaysOf(month);
    const extra = await extraPointsMap(users.map((u) => u._id), month);
    const ratings = await Rating.find({ month, employee: { $in: users.map((u) => u._id) } });
    const adjs = await Adjustment.find({ month, status: 'approved', user: { $in: users.map((u) => u._id) } });
    const adjOf = (id) => adjs.filter((a) => String(a.user) === String(id)).reduce((s, a) => s + (a.type === 'bonus' ? a.amount : -a.amount), 0);

    const employees = users.map((u) => {
      const mine = records.filter((r) => String(r.user) === String(u._id));
      const myLeaves = leaves.filter((l) => String(l.user) === String(u._id));
      const totals = build(u, mine, month, myLeaves, holidayDates, extraOf(extra, u._id)).totals;
      const rating = ratingInfo(ratings.find((r) => String(r.employee) === String(u._id)));
      return {
        id: u._id,
        name: u.name,
        email: u.email,
        totals,
        stars: rating.stars,
        ratingBonus: rating.ratingBonus,
        finalNet: totals.net + rating.ratingBonus + adjOf(u._id), // attendance net + rating bonus + approved bonus/deductions
      };
    });
    res.json({ month, employees });
  } catch (err) {
    next(err);
  }
}

// GET /api/reports/users/:id/month?month=2026-10  -> the day-by-day detail of one employee
// A manager can open only people of his own department.
async function userMonth(req, res, next) {
  try {
    const month = readMonth(req);
    if (!month) return res.status(400).json({ error: 'month must look like 2026-10' });
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (req.department && String(user.department) !== String(req.department._id)) {
      return res.status(403).json({ error: 'You can only do this for people in your own department' });
    }

    const records = await Attendance.find({
      user: user._id,
      date: { $gte: `${month}-01`, $lte: `${month}-31` },
    }).sort({ date: 1 });

    const leaves = await Leave.find({
      user: user._id,
      status: 'approved',
      startDate: { $lte: `${month}-31` },
      endDate: { $gte: `${month}-01` },
    });

    const extra = await extraPointsMap([user._id], month);
    const built = build(user, records, month, leaves, await holidaysOf(month), extraOf(extra, user._id));
    const rating = ratingInfo(await Rating.findOne({ employee: user._id, month }));
    const adjList = await Adjustment.find({ user: user._id, month, status: 'approved' });
    const adjNet = adjList.reduce((s, a) => s + (a.type === 'bonus' ? a.amount : -a.amount), 0);

    res.json({
      month,
      user: { id: user._id, name: user.name, email: user.email },
      ...built,
      rating: { stars: rating.stars, reason: rating.reason, bonus: rating.ratingBonus },
      finalNet: built.totals.net + rating.ratingBonus + adjNet,
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/reports/overview?month=2026-10[&salaries=0]  (owner) -> the three tables of the Reports page
// The salaries are the same numbers as the cost screen (carried debts, people who left, the closed-month snapshot).
// salaries=0 skips them (the page asks that way for the month before, only to compare the commitment).
async function overview(req, res, next) {
  try {
    const month = readMonth(req);
    if (!month) return res.status(400).json({ error: 'month must look like 2026-10' });

    const users = await User.find({ role: 'employee', isActive: true }).sort({ name: 1 });
    const ids = users.map((u) => u._id);
    const range = { $gte: `${month}-01`, $lte: `${month}-31` };
    const records = await Attendance.find({ user: { $in: ids }, date: range });
    const leaves = await Leave.find({ user: { $in: ids }, status: 'approved', startDate: { $lte: `${month}-31` }, endDate: { $gte: `${month}-01` } });
    const holidayDates = await holidaysOf(month);
    const extra = await extraPointsMap(ids, month);
    const levels = rules.commitmentLevels || { good: 90, average: 85 };

    const commitment = [];
    const events = [];

    for (const u of users) {
      const mine = records.filter((r) => String(r.user) === String(u._id));
      const myLeaves = leaves.filter((l) => String(l.user) === String(u._id));
      const built = build(u, mine, month, myLeaves, holidayDates, extraOf(extra, u._id));
      const tot = built.totals;

      // 1) commitment and absence
      const workDays = tot.onTime + tot.late + tot.veryLate + tot.absent;
      const pct = commitmentOf(sumTotals([built]));
      commitment.push({
        id: u._id,
        name: u.name,
        workDays,
        onTime: tot.onTime,
        late: tot.late + tot.veryLate,
        absent: tot.absent,
        absentRate: workDays ? Math.round((tot.absent / workDays) * 100) : 0,
        commitment: pct,
        level: pct >= levels.good ? 'good' : pct >= levels.average ? 'average' : 'poor',
      });

      // 2) late and absent days: deducted or not
      for (const d of built.days) {
        if (!['late', 'very_late', 'absent'].includes(d.status) || d.forgiven) continue;
        const cancelled = Boolean(d.cancelled || d.pointsCancelled);
        if (d.deduction <= 0 && !cancelled) continue;
        const full = d.status === 'late' ? rules.lateDeduction : fullHeavy(d.status, u.baseSalary || 0);
        events.push({
          userId: u._id,
          name: u.name,
          date: d.date,
          status: d.status,
          lateMinutes: d.lateMinutes || 0,
          amount: d.deduction > 0 ? d.deduction : full,
          state: cancelled ? 'cancelled' : 'deducted',
          reason: d.pointsCancelled ? 'points' : 'objection',
        });
      }
    }
    events.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

    // 3) salaries: the same payroll as the cost screen
    let salaries = [];
    let totalNet = 0;
    let closed = false;
    if (req.query.salaries !== '0') {
      const { loadCost } = require('./finance.controller'); // loaded here so the two controllers never wait for each other at start-up
      const cost = await loadCost(month);
      closed = Boolean(cost.closed);
      salaries = cost.data.rows.map((r) => ({
        id: r.id,
        name: r.name,
        department: r.department || '',
        base: r.base,
        additions: r.bonuses,
        deductions: r.deductions,
        installments: r.installments,
        carryIn: r.carryIn || 0,
        unpaid: r.unpaid || 0,
        net: r.net,
      }));
      totalNet = cost.data.totals.net;
    }

    res.json({ month, closed, commitment, salaries, totalNet, events });
  } catch (err) {
    next(err);
  }
}

module.exports = { monthSummary, userMonth, overview };