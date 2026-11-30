const User = require('../models/User');
const { dateKey, monthKey, isValidMonth, weekdayOfKey, minutesOfDay } = require('../utils/time');
const { buildTeamMonth } = require('./dashboard.controller');

function prevMonthKey(m) {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const isLate = (d) => d.status === 'late' || d.status === 'very_late';

// Total lates / minutes of a built month, plus whether the month has any real data
function tally(built) {
  let total = 0;
  let minutes = 0;
  let hasData = false;
  for (const b of built) {
    for (const d of b.days) {
      if (['on_time', 'late', 'very_late', 'absent'].includes(d.status)) hasData = true;
      if (isLate(d)) {
        total += 1;
        minutes += d.lateMinutes || 0;
      }
    }
  }
  return { total, minutes, hasData };
}

// GET /api/analytics?month=2026-10  (owner) -> when and who is late
async function overview(req, res, next) {
  try {
    const month = req.query.month === undefined ? monthKey() : req.query.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'Month must look like 2026-10' });

    const users = await User.find({ role: 'employee', isActive: true }).sort({ name: 1 });
    const today = dateKey();
    const built = await buildTeamMonth(users, month, today);
    const prevBuilt = await buildTeamMonth(users, prevMonthKey(month), today);

    const byWeekday = [0, 0, 0, 0, 0, 0, 0];
    const open = [0, 0, 0, 0, 0, 0, 0]; // working days of each weekday in this month
    const hours = new Map();
    const people = [];
    let total = 0;
    let minutesTotal = 0;

    built.forEach((b, i) => {
      let lates = 0;
      let minutes = 0;
      for (const d of b.days) {
        if (d.status !== 'off' && d.status !== 'holiday') open[weekdayOfKey(d.date)] += 1;
        if (!isLate(d)) continue;
        lates += 1;
        minutes += d.lateMinutes || 0;
        byWeekday[weekdayOfKey(d.date)] += 1;
        if (d.checkIn) {
          const h = Math.floor(minutesOfDay(new Date(d.checkIn)) / 60);
          hours.set(h, (hours.get(h) || 0) + 1);
        }
      }
      total += lates;
      minutesTotal += minutes;
      if (lates > 0) people.push({ id: users[i]._id, name: users[i].name, lates, minutes });
    });

    people.sort((a, b) => b.lates - a.lates || b.minutes - a.minutes);

    const byHour = [...hours.entries()].map(([hour, count]) => ({ hour, count })).sort((a, b) => a.hour - b.hour);

    // The worst day(s): every weekday that ties for the top count is reported
    const top = Math.max(...byWeekday);
    const insight = total > 0
      ? { days: byWeekday.map((c, d) => (c === top ? d : -1)).filter((d) => d >= 0), count: top, percent: Math.round((top / total) * 100) }
      : null;

    const prev = tally(prevBuilt);

    res.json({
      month,
      total,
      minutes: minutesTotal,
      people: people.length,
      prev: prev.hasData ? { total: prev.total, minutes: prev.minutes } : null,
      byWeekday,
      open,
      byHour,
      topLate: people.slice(0, 15),
      insight,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { overview };