const User = require('../models/User');
const Attendance = require('../models/Attendance');
const { dateKey, monthKey } = require('../utils/time');
const { buildTeamMonth, attentionOf } = require('./dashboard.controller');

// GET /api/team  -> the people in the manager's department, with today's status
async function team(req, res, next) {
  try {
    const all = await User.find({ department: req.department._id, isActive: true }).sort({ name: 1 });
    const members = all.filter((u) => String(u._id) !== String(req.user._id)); // not the manager himself
    const today = dateKey();

    const records = await Attendance.find({
      user: { $in: members.map((u) => u._id) },
      date: today,
    });
    const byUser = new Map(records.map((r) => [String(r.user), r]));

    // Same rules as the manager's home page: leave / day off / not in yet
    const built = await buildTeamMonth(members, monthKey(), today);
    const dayOf = new Map(built.map((b) => [String(b.user._id), b.days.find((d) => d.date === today)]));
    const { notCheckedIn } = await attentionOf(built, today);
    const lateIds = new Set(notCheckedIn.map((n) => String(n.id)));

    res.json({
      department: { id: req.department._id, name: req.department.name },
      members: members.map((u) => {
        const rec = byUser.get(String(u._id));
        const day = dayOf.get(String(u._id));
        let state = 'before'; // shift has not started yet
        if (rec) state = 'in';
        else if (day && day.status === 'leave') state = 'leave';
        else if (day && (day.status === 'off' || day.status === 'holiday')) state = 'off';
        else if (lateIds.has(String(u._id))) state = 'notin';
        return {
          id: u._id,
          name: u.name,
          email: u.email,
          shiftStart: u.shiftStart,
          shiftEnd: u.shiftEnd,
          today: rec ? rec.status : null,
          checkIn: rec ? rec.checkIn : null,
          checkedOut: Boolean(rec && rec.checkOut),
          state,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { team };