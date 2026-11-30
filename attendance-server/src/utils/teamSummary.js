// Adds up the months of several employees into the numbers the manager's home page shows.
// "members" is a list of { days, totals } as returned by buildMonth.

const WORKING = ['on_time', 'late', 'very_late', 'absent'];

function sumTotals(members) {
  const s = { onTime: 0, late: 0, absent: 0, other: 0, total: 0, forgiven: 0 };
  for (const m of members) {
    s.onTime += m.totals.onTime;
    s.late += m.totals.late + m.totals.veryLate;
    s.absent += m.totals.absent;
    s.forgiven += m.totals.forgiven;
    s.total += m.days.length;
  }
  s.other = s.total - s.onTime - s.late - s.absent;
  return s;
}

// Share of working days that were on time (a forgiven late counts as on time)
function commitmentOf(totals) {
  const working = totals.onTime + totals.late + totals.absent;
  return working ? Math.round(((totals.onTime + totals.forgiven) / working) * 100) : 100;
}

// One colour per calendar day for the whole team:
// any absence -> absent, else any late -> late, else on_time, else leave, else off.
function calendarOf(members) {
  const byDate = new Map();
  for (const m of members) {
    for (const d of m.days) {
      if (!byDate.has(d.date)) byDate.set(d.date, new Set());
      byDate.get(d.date).add(d.status);
    }
  }
  const days = [];
  for (const [date, set] of [...byDate.entries()].sort()) {
    let status = 'off';
    if (set.has('absent')) status = 'absent';
    else if (set.has('late') || set.has('very_late')) status = 'late';
    else if (set.has('on_time')) status = 'on_time';
    else if (set.has('leave')) status = 'leave';
    else if (set.has('pending') && !set.has('off') && !set.has('holiday')) status = 'pending';
    days.push({ date, status });
  }
  return days;
}

module.exports = { sumTotals, commitmentOf, calendarOf, WORKING };