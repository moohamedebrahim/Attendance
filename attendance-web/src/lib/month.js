// Small helpers shared by the employee pages. All dates are "YYYY-MM-DD" / "YYYY-MM" strings.
const TZ = 'Africa/Cairo';

export function currentMonth(now = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit' }).format(now);
  return p.slice(0, 7);
}

export function shiftMonth(m, delta) {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthLabel(m, locale) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function monthName(m, locale) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString(locale, { month: 'long', timeZone: 'UTC' });
}

// "2026-10-15" -> 4 (Thursday), 0 = Sunday
export function weekdayOf(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function dayLabel(key, locale, opts = { weekday: 'short', day: 'numeric' }) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale, { ...opts, timeZone: 'UTC' });
}

export function weekdayNames(locale) {
  // 2023-01-01 was a Sunday
  return Array.from({ length: 7 }, (_, i) =>
    new Date(Date.UTC(2023, 0, 1 + i)).toLocaleDateString(locale, { weekday: 'long', timeZone: 'UTC' }));
}

// Counts used by the cards, the donut and the rings
export function summarize(data) {
  const t = data.totals;
  const lateAll = t.late + t.veryLate;
  const working = t.onTime + lateAll + t.absent;
  const other = data.days.length - working;
  const commitment = working ? Math.round(((t.onTime + t.forgiven) / working) * 100) : 100;
  const absentRate = working ? Math.round((t.absent / working) * 100) : 0;
  return { onTime: t.onTime, late: lateAll, absent: t.absent, other, total: data.days.length, commitment, absentRate };
}

export function formatTime(iso) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
}