import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { Donut, Ring } from '../components/Charts.jsx';
import OvertimeBox from '../components/OvertimeBox.jsx';
import RemoteWorkBox from '../components/RemoteWorkBox.jsx';
import { Avatar } from './Profile.jsx';
import { currentMonth, shiftMonth, monthLabel, monthName, weekdayOf, weekdayNames, summarize, formatTime } from '../lib/month.js';
import { fmtMin } from '../lib/duration.js';
import '../styles-eh.css';

const CELL = { on_time: 'ok', late: 'bad', very_late: 'bad', absent: 'dark', leave: 'leave', off: 'off', holiday: 'off' };

// What the day panel calls each status: [Arabic, English, pill color]
const STATUS = {
  on_time: ['في الوقت', 'On time', 'ok'],
  late: ['متأخر', 'Late', 'bad'],
  very_late: ['تأخير كبير', 'Very late', 'bad'],
  absent: ['غياب', 'Absent', 'dark'],
  leave: ['إجازة', 'Leave', ''],
  off: ['إجازة أسبوعية', 'Weekly day off', 'grey'],
  holiday: ['عطلة رسمية', 'Holiday', 'grey'],
  pending: ['اليوم لسه ماخلصش', 'Today is not over yet', 'grey'],
};

// 2026-11-09 -> 09/11/2026 (kept left-to-right inside Arabic text)
const dmy = (k) => {
  const [y, m, d] = String(k).split('-');
  return `\u2066${d}/${m}/${y}\u2069`;
};

const isData = (d) => Boolean(d) && !d.failed;

// A month of my attendance. A failed month is kept as { failed: true } so the page can say so.
function useMonth(cache, setCache, month, tick) {
  useEffect(() => {
    if (cache[month]) return;
    api.get(`/attendance/month?month=${month}`)
      .then((d) => setCache((c) => ({ ...c, [month]: d })))
      .catch(() => setCache((c) => ({ ...c, [month]: { failed: true } })));
  }, [month, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return cache[month];
}

export default function EmpHome({ onNavigate }) {
  const { t, locale, lang } = useI18n();
  const ar = lang === 'ar';
  const L = (a, e) => (ar ? a : e);
  const thisMonth = useMemo(() => currentMonth(), []);
  const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const [cache, setCache] = useState({});
  const [tick, setTick] = useState(0);
  const [calMonth, setCalMonth] = useState(thisMonth);
  const [sel, setSel] = useState(null); // the calendar day that is open
  const [today, setToday] = useState(undefined); // undefined = loading, null = nothing yet
  const [me, setMe] = useState(null); // my name and department for the greeting
  const [warn, setWarn] = useState(null); // the newest warning I have not opened yet
  const [panel, setPanel] = useState(undefined); // the open panel on top: 'ot' | 'rw' | null (undefined = open by itself when needed)

  const cur = useMonth(cache, setCache, thisMonth, tick);
  const prev1 = useMonth(cache, setCache, shiftMonth(thisMonth, -1), tick);
  const prev2 = useMonth(cache, setCache, shiftMonth(thisMonth, -2), tick);
  const cal = useMonth(cache, setCache, calMonth, tick);

  useEffect(() => {
    api.get('/attendance/today').then((d) => setToday(d.attendance)).catch(() => setToday(null));
    api.get('/profile').then((d) => setMe(d.profile)).catch(() => {});
    // Only a warning he has not opened yet shows up here; opening "Notifications" marks it as read
    api.get('/warnings/mine')
      .then((list) => {
        const fresh = (list || []).filter((w) => !w.seen);
        const pick = fresh.filter((w) => w.level === 'warning').concat(fresh)[0];
        setWarn(pick || null);
      })
      .catch(() => {});
  }, []);

  function retry() {
    setCache({});
    setTick((n) => n + 1);
  }

  const s = isData(cur) ? summarize(cur) : null;
  const pct = (n) => (s && s.total ? `${(Math.round((n / s.total) * 1000) / 10)}%` : '0%');
  const failed = (cur && cur.failed) || (cal && cal.failed);

  // "On time X of Y": days he came on time (grace minutes and early days count; a forgiven late day does not)
  const RESULT = ['on_time', 'late', 'very_late', 'absent'];
  const resultDays = isData(cur) ? cur.days.filter((d) => RESULT.includes(d.status)) : [];
  const pendingDays = isData(cur) ? cur.days.filter((d) => d.pending).length : 0;
  const onTimeDays = resultDays.filter((d) => d.status === 'on_time').length;

  // The calendar grid: blank cells before the 1st, then one cell per day of the month
  const [cy, cm] = calMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(cy, cm, 0)).getUTCDate();
  const lead = weekdayOf(`${calMonth}-01`);
  const byDate = new Map((isData(cal) ? cal.days : []).map((d) => [d.date, d]));
  const names = weekdayNames(locale);

  const hm = (m) => {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return ar ? `${h} ساعة و ${r} دقيقة` : `${h} h ${r} min`;
  };

  // What happened on the open day
  function renderDay() {
    const d = byDate.get(sel);
    const st = d ? STATUS[d.status] : null;
    const notes = [];
    if (d) {
      if (d.pending) notes.push(L('لسه ماحدش قرر في اليوم ده، فمفيش عليه خصم ولا نقطة لحد ما يتقرر.', 'Nobody has decided about this day yet, so it has no deduction and no point until it is decided.'));
      if (d.remoteFailed) notes.push(L('شغل عن بُعد من غير إثبات مقبول.', 'Remote work without an accepted proof.'));
      if (d.forgiven) notes.push(L('تأخير اتسامح فيه (من التأخيرات المسموحة في الشهر).', 'A late day that was forgiven (one of the lates allowed in the month).'));
      if (d.cancelled) notes.push(L('الخصم اتلغى بعد اعتراضك.', 'The deduction was cancelled after your objection.'));
      if (d.pointsCancelled) notes.push(L('الخصم اتلغى بنقط الحضور المبكر.', 'The deduction was cancelled by your early-arrival points.'));
      if (d.corrected) notes.push(L('الحضور ده اتصحّح.', 'This attendance was corrected.'));
    }
    return (
      <div className="eh-day" role="region" aria-live="polite">
        <div className="eh-day-head">
          <h3>{names[weekdayOf(sel)]} {dmy(sel)}</h3>
          <button type="button" className="btn small secondary" onClick={() => setSel(null)}>{L('إغلاق', 'Close')}</button>
        </div>
        {!d && <p className="muted">{L('مفيش بيانات لليوم ده.', 'No data for this day.')}</p>}
        {d && (
          <>
            <p><span className={`pill ${st ? st[2] : ''}`}>{st ? L(st[0], st[1]) : d.status}</span></p>
            {(d.checkIn || d.deduction > 0 || d.bonus > 0) && (
              <table className="info"><tbody>
                {d.checkIn && <tr><td>{t('dash.in')}</td><td><bdi>{formatTime(d.checkIn)}</bdi></td></tr>}
                {d.checkIn && <tr><td>{t('dash.out')}</td><td>{d.checkOut ? <bdi>{formatTime(d.checkOut)}</bdi> : '—'}</td></tr>}
                {d.workedMinutes > 0 && <tr><td>{L('ساعات الشغل', 'Worked')}</td><td><bdi>{hm(d.workedMinutes)}</bdi></td></tr>}
                {d.lateMinutes > 0 && <tr><td>{L('التأخير', 'Late by')}</td><td><bdi>{fmtMin(d.lateMinutes, lang)}</bdi></td></tr>}
                {d.deduction > 0 && <tr><td>{L('الخصم', 'Deduction')}</td><td><bdi>{d.deduction} {t('sal.currency')}</bdi></td></tr>}
                {d.bonus > 0 && <tr><td>{L('مكافأة الحضور المبكر', 'Early bonus')}</td><td><bdi>{d.bonus} {t('sal.currency')}</bdi></td></tr>}
              </tbody></table>
            )}
            {notes.map((n, i) => <p key={i} className="muted small">{n}</p>)}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="dash">
      {me && (
        <section className="card eh-hello" onClick={() => onNavigate('profile')}>
          <Avatar userId={me.id} has={me.hasAvatar} name={me.name} size={60} />
          <div className="eh-hello-main">
            <div className="eh-hello-name">
              {L(`أهلًا يا ${me.name.trim().split(/\s+/)[0]}`, `Welcome, ${me.name.trim().split(/\s+/)[0]}`)}
            </div>
            {(me.workDept || me.department) && <span className="eh-hello-dept">{me.workDept || me.department}</span>}
          </div>
        </section>
      )}

      {warn && (
        <section className={`card eh-warn ${warn.level === 'warning' ? 'bad' : ''}`} role="alert">
          <div className="eh-warn-head">
            <strong>{warn.level === 'warning' ? L('وصلك إنذار غياب جديد', 'You got a new absence warning') : L('وصلك تنبيه غياب جديد', 'You got a new absence notice')}</strong>
            <button type="button" className="btn small secondary" onClick={() => onNavigate('notifications')}>{L('افتح الإشعارات', 'Open notifications')}</button>
          </div>
          <p className="eh-warn-text" dir="auto">{warn.text}</p>
        </section>
      )}

      <section className="card eh-status">
        <strong>{t('dash.yourStatus')}</strong>
        <span className="eh-status-text">
          <i className="dotc" style={{ background: today ? '#2fa36b' : '#9ca3af' }} />
          {today === undefined
            ? t('common.loading')
            : today
              ? (today.checkOut ? t('dash.checkedOut', { time: formatTime(today.checkOut) }) : t('dash.checkedIn', { time: formatTime(today.checkIn) }))
              : t('dash.notYet')}
        </span>
      </section>

      <div className="quick">
        <OvertimeBox sel={panel} onSelect={setPanel} />
        <RemoteWorkBox sel={panel} onSelect={setPanel} />
      </div>

      {failed && (
        <section className="card eh-fail" role="alert">
          <span>{L('مقدرناش نحمّل بيانات الحضور.', 'Could not load your attendance.')}</span>
          <button type="button" className="btn small secondary" onClick={retry}>{L('حاول تاني', 'Try again')}</button>
        </section>
      )}

      <div className="pair">
        {isData(cur) && resultDays.length > 0 && (
          <section className="card eh-ontime">
            <strong>{L('جيت في ميعادك', 'Days on time')}</strong>
            <span className="eh-ontime-num">
              <strong>{onTimeDays}</strong>
              <bdi className="muted">{L(`يوم من ${resultDays.length}`, `of ${resultDays.length} days`)}</bdi>
            </span>
          </section>
        )}

        {pendingDays > 0 && (
          <section className="card">
            <strong>{L(`عندك ${pendingDays} يوم في انتظار قرار الإدارة`, `${pendingDays} day(s) waiting for management's decision`)}</strong>
            <p className="muted small">{L('لحد ما يتقرر، مفيش خصم على اليوم ده ولا نقطة.', 'Until it is decided there is no deduction and no point for that day.')}</p>
          </section>
        )}
      </div>

      <div className="dash-mid">
        <section className="card">
          <h2>{t('dash.monthSummary')}</h2>
          {!cur && <p className="muted">{t('common.loading')}</p>}
          {s && (
            <div className="donut-row">
              <Donut big={s.total} small={t('dash.total')} segments={[
                { value: s.onTime, color: '#2fa36b' },
                { value: s.late, color: '#e0525a' },
                { value: s.absent, color: '#374151' },
                { value: s.other, color: '#d1d5db' },
              ]} />
              <ul className="legend">
                <li><span><i className="dotc" style={{ background: '#2fa36b' }} />{t('dash.onTime')}</span><bdi>{s.onTime} · {pct(s.onTime)}</bdi></li>
                <li><span><i className="dotc" style={{ background: '#e0525a' }} />{t('dash.late')}</span><bdi>{s.late} · {pct(s.late)}</bdi></li>
                <li><span><i className="dotc" style={{ background: '#374151' }} />{t('dash.absent')}</span><bdi>{s.absent} · {pct(s.absent)}</bdi></li>
                <li><span><i className="dotc" style={{ background: '#d1d5db' }} />{t('dash.holiday')}</span><bdi>{s.other} · {pct(s.other)}</bdi></li>
              </ul>
            </div>
          )}
        </section>
        <section className="card">
          <h2>{t('dash.progress')}</h2>
          <div className="rings">
            {[prev2, prev1, cur].map((d, i) => isData(d) && (
              <Ring key={i} percent={summarize(d).commitment} label={monthName(shiftMonth(thisMonth, i - 2), locale)} />
            ))}
          </div>
        </section>
      </div>

      <div className="dash-bottom">
        <section className="card eh-cal">
          <div className="cal-head">
            <h2>{t('dash.calendar')} - {monthLabel(calMonth, locale)}</h2>
            <div className="cal-nav">
              <button aria-label={t('dash.prev')} onClick={() => { setSel(null); setCalMonth(shiftMonth(calMonth, -1)); }}>‹</button>
              <button aria-label={t('dash.next')} disabled={calMonth >= thisMonth} onClick={() => { setSel(null); setCalMonth(shiftMonth(calMonth, 1)); }}>›</button>
            </div>
          </div>
          {!cal && <p className="muted">{t('common.loading')}</p>}
          <div className="cal-grid">
            {names.map((n) => <div key={n} className="cal-wd">{n}</div>)}
            {Array.from({ length: lead }, (_, i) => <div key={`b${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const key = `${calMonth}-${String(i + 1).padStart(2, '0')}`;
              const d = byDate.get(key);
              const open = () => setSel(key === sel ? null : key);
              return (
                <div
                  key={key}
                  className={`cal-day ${d ? CELL[d.status] || '' : 'none'}${key === todayKey ? ' today' : ''}${key === sel ? ' sel' : ''}`}
                  role="button"
                  tabIndex={0}
                  aria-pressed={key === sel}
                  onClick={open}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }}
                >
                  {i + 1}
                </div>
              );
            })}
          </div>
          <div className="cal-legend">
            <span className="pill ok">{t('dash.onTime')}</span>
            <span className="pill bad">{t('dash.late')}</span>
            <span className="pill dark">{t('dash.absent')}</span>
            <span className="pill">{t('dash.leave')}</span>
            <span className="pill grey">{t('dash.holiday')}</span>
            <span className="pill eh-today-key">{L('النهارده', 'Today')}</span>
          </div>
          {sel ? renderDay() : <p className="muted small">{L('اضغط على يوم عشان تشوف تفاصيله.', 'Tap a day to see its details.')}</p>}
        </section>

        <div className="dash-side">
          <section className="card">
            <h2>{t('dash.todayDetails')}</h2>
            {today ? (
              <table className="info"><tbody>
                <tr><td>{t('dash.in')}</td><td>{formatTime(today.checkIn)}</td></tr>
                <tr><td>{t('dash.out')}</td><td>{today.checkOut ? formatTime(today.checkOut) : '—'}</td></tr>
                {today.lateMinutes > 0 && <tr><td>{L('التأخير', 'Late by')}</td><td><bdi>{fmtMin(today.lateMinutes, lang)}</bdi></td></tr>}
              </tbody></table>
            ) : <p className="muted">{t('dash.noneToday')}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}