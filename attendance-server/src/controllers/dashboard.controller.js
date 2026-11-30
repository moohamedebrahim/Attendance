const User = require('../models/User');
const Department = require('../models/Department');
const Attendance = require('../models/Attendance');
const Leave = require('../models/Leave');
const Permission = require('../models/Permission');
const Holiday = require('../models/Holiday');
const Objection = require('../models/Objection');
const AttendancePhoto = require('../models/AttendancePhoto');
const Adjustment = require('../models/Adjustment');
const RemoteWork = require('../models/RemoteWork');
const Overtime = require('../models/Overtime');
const rules = require('../config/rules');
const { extraPointsMap, extraOf } = require('../utils/points');
const { dateKey, monthKey, isValidMonth, minutesOfDay, hhmmToMinutes } = require('../utils/time');
const { buildMonth } = require('../utils/attendanceRules');
const { leaveDateSet } = require('../utils/leaves');
const { addMonths } = require('../utils/loans');
const { sumTotals, commitmentOf, calendarOf } = require('../utils/teamSummary');
const { forgottenItems } = require('./corrections.controller');

const STREAK_DAYS = 3; // absent this many working days in a row -> the owner is told

// The months of every member, built the same way the reports build them
async function buildTeamMonth(members, month, todayKey) {
  const ids = members.map((u) => u._id);
  const range = { $gte: `${month}-01`, $lte: `${month}-31` };
  const records = await Attendance.find({ user: { $in: ids }, date: range });
  const leaves = await Leave.find({ user: { $in: ids }, status: 'approved', startDate: { $lte: `${month}-31` }, endDate: { $gte: `${month}-01` } });
  const holidays = new Set((await Holiday.find({ date: range })).map((h) => h.date));
  const extra = await extraPointsMap(ids, month);

  return members.map((u) => {
    const mine = records.filter((r) => String(r.user) === String(u._id));
    const myLeaves = leaves.filter((l) => String(l.user) === String(u._id));
    return {
      user: u,
      ...buildMonth({
        userId: u._id,
        month,
        records: mine,
        leaveDates: leaveDateSet(myLeaves),
        holidayDates: holidays,
        extraPoints: extraOf(extra, u._id),
        weeklyOff: u.weeklyOff,
        createdKey: u.createdAt ? dateKey(u.createdAt) : '0000-00-00',
        todayKey,
      }),
    };
  });
}

// The last movements, with a flag when a check-in photo exists
async function lastMovements(filter, limit) {
  const latest = await Attendance.find(filter).sort({ checkIn: -1 }).limit(limit).populate('user', 'name');
  const withPhoto = new Set(
    (await AttendancePhoto.find({ attendance: { $in: latest.map((r) => r._id) } }).select('attendance')).map((p) => String(p.attendance))
  );
  return latest.map((r) => ({
    id: r._id,
    photo: withPhoto.has(String(r.id)),
    name: r.user ? r.user.name : '',
    date: r.date,
    checkIn: r.checkIn,
    status: r.status,
  }));
}

// Who was absent on STREAK_DAYS working days in a row, counting back from today (this month only).
// Days off and holidays do not break the line; a day he came, a leave or a cancelled absence does.
function absentStreaks(built, today) {
  const out = [];
  for (const b of built) {
    const days = b.days.filter((d) => d.date <= today).sort((a, c) => (a.date < c.date ? 1 : a.date > c.date ? -1 : 0)); // newest first
    let n = 0;
    for (const d of days) {
      if (d.status === 'pending' || d.status === 'off' || d.status === 'holiday') continue;
      if (d.status === 'absent' && !d.cancelled && !d.forgiven) n += 1;
      else break;
    }
    if (n >= STREAK_DAYS) out.push({ id: b.user._id, name: b.user.name, days: n });
  }
  return out.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
}

// What the owner should look at today. "built" is the current month of every active employee.
async function attentionOf(built, today) {
  const ids = built.map((b) => b.user._id);
  const nowMinutes = minutesOfDay(new Date());
  const weekAgo = dateKey(new Date(Date.now() - 7 * 86400000));
  const permissions = await Permission.find({ user: { $in: ids }, date: today, status: 'approved' });

  // Working today, shift start (plus grace) is behind us and no check-in yet.
  // An approved permission that covers the start of the shift moves the time to the end of the permission.
  const notCheckedIn = [];
  for (const b of built) {
    const day = b.days.find((d) => d.date === today);
    if (!day || day.status !== 'pending') continue;
    const start = hhmmToMinutes(b.user.shiftStart);
    const covering = permissions
      .filter((p) => String(p.user) === String(b.user._id) && hhmmToMinutes(p.from) <= start)
      .map((p) => hhmmToMinutes(p.to));
    const from = Math.max(start, ...covering);
    if (nowMinutes > from + rules.graceMinutes) {
      notCheckedIn.push({ id: b.user._id, name: b.user.name, shiftStart: b.user.shiftStart });
    }
  }

  const remotePending = await RemoteWork.countDocuments({ status: 'pending', date: { $gte: today }, user: { $in: ids } });
  const noReport = await RemoteWork.find({ status: 'approved', report: '', date: { $gte: weekAgo, $lt: today }, user: { $in: ids } })
    .sort({ date: -1 })
    .limit(10)
    .populate('user', 'name');
  const overtime = await Overtime.find({ status: 'active', date: today, user: { $in: ids } }).populate('user', 'name');
  // The same list as the "forgot to check out" tab of the corrections page, so the two numbers always agree
  const forgot = await forgottenItems(built.map((b) => b.user));

  return {
    notCheckedIn,
    remotePending,
    remoteNoReport: noReport.map((r) => ({ id: r._id, name: r.user ? r.user.name : '', date: r.date })),
    overtimeActive: overtime.map((o) => ({ id: o._id, name: o.user ? o.user.name : '', until: o.until })),
    forgotCheckout: forgot.map((x) => ({ id: `${x.userId}|${x.date}`, name: x.name, date: x.date })),
    absentStreak: absentStreaks(built, today),
  };
}

// GET /api/dashboard/department?month=2026-10  (managers) -> everything the manager's home page needs
async function department(req, res, next) {
  try {
    const nowMonth = monthKey();
    const month = req.query.month === undefined ? nowMonth : req.query.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'month must look like 2026-10' });

    const people = await User.find({ department: req.department._id, isActive: true });
    const members = people.filter((u) => String(u._id) !== String(req.user._id));
    const ids = members.map((u) => u._id);
    const today = dateKey();

    const built = await buildTeamMonth(members, month, today);
    const summary = sumTotals(built);

    // The last three months for the progress rings (the current month last)
    const cache = new Map([[month, built]]);
    const months = [];
    for (const m of [addMonths(nowMonth, -2), addMonths(nowMonth, -1), nowMonth]) {
      if (!cache.has(m)) cache.set(m, await buildTeamMonth(members, m, today));
      months.push({ month: m, commitment: commitmentOf(sumTotals(cache.get(m))) });
    }

    // Today: who checked in, who is late, who is on leave, who has not checked in yet
    const nowBuilt = cache.get(nowMonth);
    const todayRecords = await Attendance.find({ user: { $in: ids }, date: today });
    const presentToday = todayRecords.length;
    const lateToday = todayRecords.filter((r) => r.status !== 'on_time').length;
    const todayDays = nowBuilt.map((b) => b.days.find((d) => d.date === today));
    const onLeave = todayDays.filter((d) => d && d.status === 'leave').length;
    const dayOff = members.length > 0 && todayDays.every((d) => d && (d.status === 'off' || d.status === 'holiday'));
    const { notCheckedIn } = await attentionOf(nowBuilt, today);

    // Who was late, absent or on leave on each day of the month (for the day list under the calendar)
    const dayList = {};
    for (const b of built) {
      for (const d of b.days) {
        if (!['late', 'very_late', 'absent', 'leave'].includes(d.status)) continue;
        (dayList[d.date] = dayList[d.date] || []).push({
          name: b.user.name,
          status: d.status,
          lateMinutes: d.lateMinutes || 0,
          pending: Boolean(d.pending),
        });
      }
    }

    // Members whose commitment is 90% or more this month
    const committed = built.filter((b) => commitmentOf(sumTotals([b])) >= 90).length;

    // Things waiting for this manager
    const pendingLeaves = await Leave.countDocuments({ user: { $in: ids }, status: 'pending' });
    const pendingPermissions = await Permission.countDocuments({ user: { $in: ids }, status: 'pending' });
    const pendingObjections = await Objection.countDocuments({ user: { $in: ids }, status: 'pending_manager' });
    const atOwner = await Objection.countDocuments({ user: { $in: ids }, status: 'pending_owner' });

    const lastCheckIns = await lastMovements({ user: { $in: ids } }, 5);

    res.json({
      department: { id: req.department._id, name: req.department.name },
      month,
      members: members.length,
      summary: { ...summary, commitment: commitmentOf(summary) },
      calendar: calendarOf(built),
      months,
      today: { present: presentToday, late: lateToday, onLeave, dayOff, notCheckedIn },
      dayList,
      committed,
      pending: { leaves: pendingLeaves, permissions: pendingPermissions, objections: pendingObjections },
      atOwner,
      lastCheckIns,
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/dashboard/company?month=2026-10  (owner) -> everything the owner's home page needs
async function company(req, res, next) {
  try {
    const nowMonth = monthKey();
    const month = req.query.month === undefined ? nowMonth : req.query.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'month must look like 2026-10' });

    const members = await User.find({ role: 'employee', isActive: true });
    const ids = members.map((u) => u._id);
    const today = dateKey();

    const built = await buildTeamMonth(members, month, today);
    const summary = sumTotals(built);

    // The last three months for the progress rings (the current month last).
    // hasData is false for a month with no working day at all, so the page does not show a fake 100%.
    const cache = new Map([[month, built]]);
    const months = [];
    for (const m of [addMonths(nowMonth, -2), addMonths(nowMonth, -1), nowMonth]) {
      if (!cache.has(m)) cache.set(m, await buildTeamMonth(members, m, today));
      const sum = sumTotals(cache.get(m));
      months.push({ month: m, commitment: commitmentOf(sum), hasData: sum.onTime + sum.late + sum.absent > 0 });
    }

    // The month before the shown one, to show how the commitment moved
    const prevKey = addMonths(month, -1);
    if (!cache.has(prevKey)) cache.set(prevKey, await buildTeamMonth(members, prevKey, today));
    const prevSum = sumTotals(cache.get(prevKey));
    const prev = { month: prevKey, commitment: commitmentOf(prevSum), hasData: prevSum.onTime + prevSum.late + prevSum.absent > 0 };

    // Today: who checked in, who is late, absent, on leave, and who has not checked in yet
    const nowBuilt = cache.get(nowMonth);
    const todayRecords = await Attendance.find({ user: { $in: ids }, date: today });
    const presentToday = todayRecords.length;
    const lateToday = todayRecords.filter((r) => r.status !== 'on_time').length;
    const todayDays = nowBuilt.map((b) => b.days.find((d) => d.date === today));
    const absentToday = todayDays.filter((d) => d && d.status === 'absent').length;
    const onLeaveToday = todayDays.filter((d) => d && d.status === 'leave').length;
    const waitingToday = todayDays.filter((d) => d && d.status === 'pending').length;
    const dayOff = members.length > 0 && todayDays.every((d) => d && (d.status === 'off' || d.status === 'holiday'));

    // This month's money: the same payroll as the cost screen (carried debts, installments, the closed-month snapshot).
    // Loaded here so the two controllers never wait for each other at start-up.
    const { loadCost } = require('./finance.controller');
    const cost = await loadCost(month);
    const tot = cost.data.totals;
    const moneyBlock = {
      salaries: tot.base,
      bonuses: tot.bonuses,
      deductions: tot.deductions,
      installments: tot.installments,
      unpaid: tot.unpaid || 0,
      net: tot.net,
    };

    const lastCheckIns = await lastMovements({ user: { $in: ids } }, 8);

    // "What needs your attention today" always looks at the current month, whatever month the page shows
    const attention = await attentionOf(nowBuilt, today);

    // Per day of the shown month: how many were working, on time, late, absent, on leave (for the colours of the calendar)
    // and who exactly was late, absent or on leave (for the day box under it)
    const dayStats = {};
    const dayList = {};
    for (const b of built) {
      for (const d of b.days) {
        const st = (dayStats[d.date] = dayStats[d.date] || { working: 0, onTime: 0, late: 0, absent: 0, leave: 0 });
        if (d.status === 'on_time') { st.working += 1; st.onTime += 1; }
        else if (d.status === 'late' || d.status === 'very_late') { st.working += 1; st.late += 1; }
        else if (d.status === 'absent') { st.working += 1; st.absent += 1; }
        else if (d.status === 'leave') st.leave += 1;

        if (!['late', 'very_late', 'absent', 'leave'].includes(d.status)) continue;
        (dayList[d.date] = dayList[d.date] || []).push({
          name: b.user.name,
          status: d.status,
          lateMinutes: d.lateMinutes || 0,
          pending: Boolean(d.pending),
        });
      }
    }

    res.json({
      month,
      members: members.length,
      summary: { ...summary, commitment: commitmentOf(summary) },
      prev,
      calendar: calendarOf(built),
      months,
      today: {
        present: presentToday,
        late: lateToday,
        absent: absentToday,
        onLeave: onLeaveToday,
        waiting: waitingToday,
        dayOff,
        notCheckedIn: attention.notCheckedIn,
      },
      money: moneyBlock,
      dayStats,
      dayList,
      lastCheckIns,
      attention,
    });
  } catch (err) {
    next(err);
  }
}
// The reason written on a granted commitment bonus. Also how we know it was already granted.
const COMMITMENT_REASON = 'بونص الالتزام';

// GET /api/dashboard/team?month=2026-10  (owner) -> ranking by commitment + today's table
async function team(req, res, next) {
  try {
    const nowMonth = monthKey();
    const month = req.query.month === undefined ? nowMonth : req.query.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'month must look like 2026-10' });

    const members = await User.find({ role: 'employee', isActive: true }).sort({ name: 1 });
    const ids = members.map((u) => u._id);
    const today = dateKey();

    const built = await buildTeamMonth(members, month, today);
    const nowBuilt = month === nowMonth ? built : await buildTeamMonth(members, nowMonth, today);

    const depts = await Department.find().sort({ name: 1 });
    const deptName = new Map(depts.map((d) => [String(d._id), d.name]));

    // Commitment ranking
    const tiers = (rules.commitmentBonuses || []).slice().sort((a, b) => b.min - a.min);
    const bonusFor = (c) => (tiers.find((x) => c >= x.min) || { amount: 0 }).amount;
    const granted = new Set(
      (await Adjustment.find({ month, user: { $in: ids }, reason: COMMITMENT_REASON, status: { $in: ['approved', 'pending'] } }))
        .map((a) => String(a.user))
    );
    const ranking = built.map((b) => {
      const t = b.totals;
      const present = t.onTime + t.late + t.veryLate;
      const working = present + t.absent;
      const commitment = commitmentOf(sumTotals([b]));
      return {
        id: b.user._id,
        name: b.user.name,
        commitment,
        attendance: working ? Math.round((present / working) * 100) : 100,
        suggestedBonus: working ? bonusFor(commitment) : 0,
        granted: granted.has(String(b.user._id)),
      };
    }).sort((a, b) => b.commitment - a.commitment || b.attendance - a.attendance || a.name.localeCompare(b.name));

    // Today's table
    const todayRecords = await Attendance.find({ user: { $in: ids }, date: today });
    const recOf = new Map(todayRecords.map((r) => [String(r.user), r]));
    const withPhoto = new Set(
      (await AttendancePhoto.find({ attendance: { $in: todayRecords.map((r) => r._id) } }).select('attendance')).map((p) => String(p.attendance))
    );
    const nowAdjs = await Adjustment.find({ month: nowMonth, status: 'approved', user: { $in: ids } });
    const adjNet = (id) => nowAdjs.filter((a) => String(a.user) === String(id)).reduce((s, a) => s + (a.type === 'bonus' ? a.amount : -a.amount), 0);

    const todayRows = nowBuilt.map((b) => {
      const rec = recOf.get(String(b.user._id));
      const day = b.days.find((d) => d.date === today);
      return {
        id: b.user._id,
        name: b.user.name,
        department: b.user.department ? deptName.get(String(b.user.department)) || '' : '',
        departmentId: b.user.department || null,
        shiftStart: b.user.shiftStart,
        shiftEnd: b.user.shiftEnd,
        status: rec ? rec.status : (day ? day.status : 'pending'),
        checkIn: rec ? rec.checkIn : null,
        attendanceId: rec ? rec._id : null,
        photo: rec ? withPhoto.has(String(rec._id)) : false,
        balance: b.totals.net + adjNet(b.user._id),
        points: b.totals.points,
      };
    });

    res.json({
      month,
      reason: COMMITMENT_REASON,
      tiers,
      ranking,
      today: todayRows,
      departments: depts.map((d) => ({ id: d._id, name: d.name })),
    });
  } catch (err) {
    next(err);
  }
}
module.exports = { department, company, team, buildTeamMonth, attentionOf };