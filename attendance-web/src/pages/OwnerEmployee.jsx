import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import { shiftWarning } from '../lib/shift.js';
import { Donut, Ring } from '../components/Charts.jsx';
import AuthImage from '../components/AuthImage.jsx';
import Stars from '../components/Stars.jsx';
import RatingForm from '../components/RatingForm.jsx';
import Profile from './Profile.jsx';
import Payslip from './Payslip.jsx';
import LoginHistory from '../components/LoginHistory.jsx';
import EmployeeNotes from '../components/EmployeeNotes.jsx';
import PurgeEmployee from '../components/PurgeEmployee.jsx';
import ConsentStatus from '../components/ConsentStatus.jsx';
import WarningLog from '../components/WarningLog.jsx';
import { currentMonth, shiftMonth, monthLabel, monthName, weekdayOf, weekdayNames, formatTime, dayLabel } from '../lib/month.js';
import '../styles-or.css';
import '../styles-ep.css';

const CELL = { on_time: 'ok', late: 'bad', very_late: 'bad', absent: 'dark', leave: 'leave', off: 'off', holiday: 'off' };
const LEVEL_CLS = { good: 'ok', average: 'warn', poor: 'bad' };
const EVENT_CLS = { on_time: 'ok', late: 'warn', very_late: 'bad', absent: 'bad' };
const DAYS = [0, 1, 2, 3, 4, 5, 6];
const pad = (n) => String(n).padStart(2, '0');

function Tile({ label, value }) {
  return (
    <div className="card tile">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

const toWork = (u) => ({
  name: u.name,
  department: u.department || '',
  shiftStart: u.shiftStart,
  shiftEnd: u.shiftEnd,
  weeklyOff: u.weeklyOff,
  annualLeaveDays: u.annualLeaveDays === null || u.annualLeaveDays === undefined ? '' : String(u.annualLeaveDays),
});

// Owner: everything about one employee, in tabs (overview / file / photos / ratings / account and edit)
export default function OwnerEmployee({ id, onBack }) {
  const { t, locale, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [month, setMonth] = useState(currentMonth());
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [work, setWork] = useState(null);
  const [shiftAsked, setShiftAsked] = useState(''); // the shift (start|end) the owner was already warned about
  const [salary, setSalary] = useState('');
  const [salaryWarn, setSalaryWarn] = useState(false);
  const [pw, setPw] = useState('');
  const [panel, setPanel] = useState(''); // '' | 'pw' | 'status'
  const [ratingOpen, setRatingOpen] = useState(false);
  const [slip, setSlip] = useState(false);
  const [sel, setSel] = useState(''); // the day whose details are open
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null); // { section, text }
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState(null); // { photo, url, loading, error }
  const thisMonth = currentMonth();

  const load = useCallback((m) => {
    setFailed(false);
    return api.get(`/employees/${id}/profile?month=${m}`)
      .then((d) => { setData(d); return d; })
      .catch(() => { setFailed(true); return null; });
  }, [id]);

  useEffect(() => { load(month); }, [month, load]);
  useEffect(() => {
    setTab('overview');
    setSel('');
    setPanel('');
    setRatingOpen(false);
    setMsg(null);
    setError('');
    setShiftAsked('');
    setMonth(currentMonth());
    load(currentMonth()).then((d) => {
      if (!d) return;
      setWork(toWork(d.user));
      setSalary(String(d.user.baseSalary || 0));
      setSalaryWarn(false);
      setPw('');
    });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api.get('/departments').then((d) => setDepartments(d.departments)).catch(() => {}); }, []);

  // Saves one section of the edit tab; only that section is reset from the server afterwards
  async function save(changes, section, text) {
    setError('');
    setMsg(null);
    setBusy(true);
    try {
      await api.patch(`/users/${id}`, changes);
      const d = await load(month);
      if (d) {
        if (section === 'work') { setWork(toWork(d.user)); setShiftAsked(''); }
        if (section === 'salary') { setSalary(String(d.user.baseSalary || 0)); setSalaryWarn(false); }
        if (section === 'pw') setPw('');
      }
      setPanel('');
      setMsg({ section, text });
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  function saveWork(e) {
    e.preventDefault();
    if (!work.name.trim()) return setError(L('اكتب اسم الموظف.', 'Write the employee name.'));
    // A shift that looks like a mistake (very short or very long) asks for a second press on save
    const key = `${work.shiftStart}|${work.shiftEnd}`;
    const changed = work.shiftStart !== data.user.shiftStart || work.shiftEnd !== data.user.shiftEnd;
    if (changed && shiftWarning(work.shiftStart, work.shiftEnd, lang) && shiftAsked !== key) {
      setError('');
      setShiftAsked(key);
      return undefined;
    }
    return save({
      name: work.name.trim(),
      department: work.department || null,
      shiftStart: work.shiftStart,
      shiftEnd: work.shiftEnd,
      weeklyOff: work.weeklyOff,
      annualLeaveDays: work.annualLeaveDays === '' ? null : Number(work.annualLeaveDays),
    }, 'work', L('اتحفظت بيانات الشغل.', 'Work details saved.'));
  }

  function saveSalary(e) {
    e.preventDefault();
    setError('');
    const n = Number(salary);
    if (salary === '' || !Number.isFinite(n) || n < 0) return setError(L('اكتب مرتب صحيح (رقم من صفر وأكتر).', 'Write a valid salary (a number, zero or more).'));
    const old = Number(data.user.baseSalary || 0);
    const odd = n === 0 || (old > 0 && n > old * 2);
    if (odd && !salaryWarn) { setSalaryWarn(true); return undefined; }
    return save({ baseSalary: n }, 'salary', L('اتحفظ المرتب.', 'Salary saved.'));
  }

  async function openPhoto(p) {
    setViewer({ photo: p, loading: true });
    try {
      const token = localStorage.getItem('attendance_token');
      const res = await fetch(`/api/photos/${p.id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('no photo');
      setViewer({ photo: p, url: URL.createObjectURL(await res.blob()) });
    } catch {
      setViewer({ photo: p, error: true });
    }
  }

  function closeViewer() {
    if (viewer && viewer.url) URL.revokeObjectURL(viewer.url);
    setViewer(null);
  }

  async function markReviewed() {
    try {
      await api.post(`/photos/${viewer.photo.id}/review`);
      setViewer({ ...viewer, photo: { ...viewer.photo, reviewed: true } });
      await load(month);
    } catch (err) {
      setError(localizeError(err.message));
    }
  }

  if (slip) return <Payslip userId={id} startMonth={month} onBack={() => setSlip(false)} />;
  if (failed) return <p className="error">{t('oe.error')}</p>;
  if (!data || !work) return <p className="muted">{t('common.loading')}</p>;

  const u = data.user;
  const s = data.stats;
  const tot = data.totals;
  const [cy, cm] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(cy, cm, 0)).getUTCDate();
  const lead = weekdayOf(`${month}-01`);
  const byDate = new Map(data.calendar.map((d) => [d.date, d]));
  const eventOf = new Map(data.events.map((e) => [e.date, e]));
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const otherDays = Math.max(0, data.calendar.length - tot.onTime - tot.late - tot.veryLate - tot.absent);
  const toggleDay = (d) => setWork({ ...work, weeklyOff: work.weeklyOff.includes(d) ? work.weeklyOff.filter((x) => x !== d) : [...work.weeklyOff, d].sort() });
  const thisRating = data.ratings.find((r) => r.month === month);
  const unreviewed = data.photos.filter((p) => !p.reviewed).length;

  // The shift looks like a mistake: the warning shows under the times and the save button asks to confirm
  const shiftKey = `${work.shiftStart}|${work.shiftEnd}`;
  const shiftChanged = work.shiftStart !== u.shiftStart || work.shiftEnd !== u.shiftEnd;
  const shiftWarn = shiftChanged ? shiftWarning(work.shiftStart, work.shiftEnd, lang) : '';
  const shiftConfirming = Boolean(shiftWarn) && shiftAsked === shiftKey;

  const statusText = (st) => {
    if (['on_time', 'late', 'very_late', 'absent'].includes(st)) return t(`mv.${st}`);
    if (st === 'leave') return L('إجازة', 'Leave');
    if (st === 'off') return L('إجازة أسبوعية', 'Weekly day off');
    if (st === 'holiday') return L('إجازة رسمية', 'Holiday');
    return L('لسه', 'Not yet');
  };

  // The details of the tapped day, from what the profile already has
  function dayDetails() {
    const d = byDate.get(sel);
    const e = eventOf.get(sel);
    const checkIn = (d && d.checkIn) || (e && e.checkIn);
    const lateMin = (d && d.lateMinutes) || (e && e.lateMinutes) || 0;
    return (
      <div className="ep-day" role="status">
        <div className="ep-day-top">
          <strong><bdi>{dayLabel(sel, locale)}</bdi></strong>
          {d && <span className={`pill ${EVENT_CLS[d.status] || 'grey'}`}>{statusText(d.status)}</span>}
          <button type="button" className="btn small secondary" onClick={() => setSel('')}>{L('إغلاق', 'Close')}</button>
        </div>
        {!d && !e && <p className="muted small">{L('مفيش بيانات لليوم ده.', 'No data for this day.')}</p>}
        {checkIn && <div className="small">{L('الحضور', 'Check-in')}: <bdi>{formatTime(checkIn)}</bdi></div>}
        {d && d.checkOut && <div className="small">{L('الانصراف', 'Check-out')}: <bdi>{formatTime(d.checkOut)}</bdi></div>}
        {lateMin > 0 && <div className="small">{t('mv.minutes', { n: lateMin })}</div>}
        {d && d.deduction > 0 && <div className="small bad-text">{L('خصم', 'Deduction')} <bdi>{d.deduction} {t('ot.cur')}</bdi></div>}
        {d && d.bonus > 0 && <div className="small ok-text">{L('بونص', 'Bonus')} <bdi>{d.bonus} {t('ot.cur')}</bdi></div>}
      </div>
    );
  }

  const tabs = [
    ['overview', L('نظرة عامة', 'Overview')],
    ['file', L('الملف', 'File')],
    ['photos', `${L('الصور', 'Photos')}${unreviewed ? ` (${unreviewed})` : ''}`],
    ['ratings', `${L('التقييمات', 'Ratings')} (${data.ratings.length})`],
    ['edit', L('الحساب والتعديل', 'Account and edit')],
  ];

  return (
    <div className="stack">
      {error && <div className="error" role="alert">{error}</div>}

      <section className="card">
        <button className="btn small secondary" type="button" onClick={onBack}>← {t('oe.back')}</button>
        <h2 className="ep-title">
          <bdi>{u.name}</bdi> <span className={`pill ${LEVEL_CLS[data.level]}`}>{t(`rp.level.${data.level}`)}</span>
          {!u.isActive && <span className="pill bad"> {t('emps.disabled')}</span>}
        </h2>
        <p className="muted small"><bdi>{u.email}</bdi>{u.departmentName && <> · <bdi>{u.departmentName}</bdi></>}</p>

        <div className="ep-nav">
          <button type="button" aria-label={t('dash.prev')} onClick={() => { setMonth(shiftMonth(month, -1)); setSel(''); }}>‹</button>
          <strong>{monthLabel(month, locale)}</strong>
          <button type="button" aria-label={t('dash.next')} disabled={month >= thisMonth} onClick={() => { setMonth(shiftMonth(month, 1)); setSel(''); }}>›</button>
        </div>

        <div className="actions ep-quick">
          <button className="btn small" type="button" onClick={() => setSlip(true)}>{L('كشف المرتب', 'Payslip')}</button>
          <button className="btn small secondary" type="button" onClick={() => { setTab('ratings'); setRatingOpen(true); }}>
            {thisRating ? L('تعديل تقييم الشهر', 'Edit the month rating') : L('تقييم الشهر', 'Rate the month')}
          </button>
        </div>
      </section>

      <div className="tiles">
        <Tile label={t('oe.attendance')} value={`${s.attendance}%`} />
        <Tile label={t('oe.commitment')} value={`${s.commitment}%`} />
        <Tile label={t('oe.lates')} value={s.lates} />
        <Tile label={t('oe.absents')} value={s.absents} />
      </div>

      <div className="or-kinds" role="tablist">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`or-kind${tab === key ? ' on' : ''}`} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
          <section className="card">
            <h2>{t('oe.monthTitle')} - {monthLabel(month, locale)}</h2>
            <p>{t('oe.workedOf', { a: s.presentDays, b: s.workDays })}</p>
            <div className="donut-row">
              <Donut big={`${s.attendance}%`} small={t('oe.attendance')} segments={[
                { value: tot.onTime, color: '#2fa36b' },
                { value: tot.late + tot.veryLate, color: '#e0525a' },
                { value: tot.absent, color: '#374151' },
                { value: otherDays, color: '#d1d5db' },
              ]} />
              <ul className="legend">
                <li><span><i className="dotc" style={{ background: '#2fa36b' }} />{t('dash.onTime')}</span><bdi>{tot.onTime}</bdi></li>
                <li><span><i className="dotc" style={{ background: '#e0525a' }} />{t('dash.late')}</span><bdi>{tot.late + tot.veryLate}</bdi></li>
                <li><span><i className="dotc" style={{ background: '#374151' }} />{t('dash.absent')}</span><bdi>{tot.absent}</bdi></li>
              </ul>
            </div>

            <div className="cal-grid">
              {weekdayNames(locale).map((n) => <div key={n} className="cal-wd">{n}</div>)}
              {Array.from({ length: lead }, (_, i) => <div key={`b${i}`} />)}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const key = `${month}-${pad(i + 1)}`;
                const d = byDate.get(key);
                return (
                  <div
                    key={key}
                    role="button"
                    tabIndex={0}
                    aria-label={dayLabel(key, locale)}
                    className={`cal-day ep-cal ${d ? CELL[d.status] || '' : 'none'}${sel === key ? ' sel' : ''}`}
                    style={key === todayKey ? { background: '#374151', color: '#fff' } : undefined}
                    onClick={() => setSel(sel === key ? '' : key)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(sel === key ? '' : key); } }}
                  >
                    {i + 1}
                  </div>
                );
              })}
            </div>

            <div className="ep-keys muted small">
              {[['ok', L('في الميعاد', 'On time')], ['bad', L('تأخير', 'Late')], ['dark', L('غياب', 'Absent')], ['leave', L('إجازة', 'Leave')], ['off', L('أجازة/عطلة', 'Off')]].map(([cls, label]) => (
                <span key={cls}><i className={`cal-day ${cls} ep-key`} />{label}</span>
              ))}
              <span>{L('دوس على أي يوم تشوف تفاصيله', 'Tap a day for details')}</span>
            </div>
            {sel && dayDetails()}
          </section>

          <section className="card">
            <h2>{t('oe.rings')}</h2>
            <div className="rings">
              {data.months.map((m) => <Ring key={m.month} percent={m.commitment} label={monthName(m.month, locale)} />)}
            </div>
          </section>

          <section className="card">
            <h2>{t('oe.events')}</h2>
            {data.events.length === 0 ? <p className="muted">{t('oe.noEvents')}</p> : data.events.map((e) => (
              <div className="line" key={e.id}>
                <div>
                  <span className={`pill ${EVENT_CLS[e.status] || 'grey'}`}>{t(`mv.${e.status}`)}</span>
                  {e.lateMinutes > 0 && <span className="muted small"> {t('mv.minutes', { n: e.lateMinutes })}</span>}
                </div>
                <div className="muted small">{dayLabel(e.date, locale)}{e.checkIn && <> · <bdi>{formatTime(e.checkIn)}</bdi></>}</div>
              </div>
            ))}
          </section>
        </>
      )}

      {tab === 'file' && (
        <>
          <Profile userId={id} isOwner />
          <EmployeeNotes userId={id} />
          <WarningLog userId={id} />
          <ConsentStatus userId={id} />
        </>
      )}

      {tab === 'photos' && (
        <section className="card">
          <h2>{t('oe.photos')}</h2>
          <p className="muted small">{t('oe.photosHint')}</p>
          {data.photos.length === 0 ? <p className="muted">{t('oe.noPhotos')}</p> : (
            <div className="ep-photos">
              {data.photos.map((p) => (
                <button key={p.id} type="button" className="ep-photo" onClick={() => openPhoto(p)}>
                  <AuthImage path={`/photos/${p.id}`} alt={p.date} />
                  <div className="muted small">{dayLabel(p.date, locale)}</div>
                  <span className={`pill ${p.reviewed ? 'ok' : 'warn'}`}>{p.reviewed ? t('oe.reviewed') : t('oe.notReviewed')}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'ratings' && (
        <section className="card">
          <h2>{t('oe.ratings')}</h2>
          {msg && msg.section === 'rating' && <div className="notice" role="status">{msg.text}</div>}
          {!ratingOpen && (
            <button className="btn small" type="button" onClick={() => setRatingOpen(true)}>
              {thisRating ? L(`تعديل تقييم ${monthLabel(month, locale)}`, `Edit the rating of ${monthLabel(month, locale)}`) : L(`قيّمه عن ${monthLabel(month, locale)}`, `Rate for ${monthLabel(month, locale)}`)}
            </button>
          )}
          {ratingOpen && (
            <RatingForm
              key={`${id}|${month}|${thisRating ? thisRating.id : 'new'}`}
              employeeId={id}
              existing={thisRating}
              month={month}
              confirmBonus
              onSaved={() => { setRatingOpen(false); setMsg({ section: 'rating', text: L('اتسجّل التقييم.', 'The rating was saved.') }); load(month); }}
              onCancel={() => setRatingOpen(false)}
            />
          )}
          {data.ratings.length === 0 ? <p className="muted">{t('oe.noRatings')}</p> : data.ratings.map((r) => (
            <div className="line" key={r.id}>
              <div>
                <Stars value={r.stars} /> <span className="muted small">{r.month}</span>
                <div><bdi>{r.reason}</bdi></div>
                {r.by && <div className="muted small">{t('oe.by', { name: r.by })}</div>}
              </div>
              <div>{r.bonusStatus === 'approved' && r.bonusAmount > 0 && <span className="pill ok">{t('rep.bonus', { n: r.bonusAmount })}</span>}</div>
            </div>
          ))}
        </section>
      )}

      {tab === 'edit' && (
        <>
          <section className="card">
            <h2>{L('بيانات الشغل', 'Work details')}</h2>
            <form onSubmit={saveWork}>
              <label htmlFor="oe-name">{t('oe.fName')}</label>
              <input id="oe-name" value={work.name} onChange={(e) => setWork({ ...work, name: e.target.value })} required />
              <label htmlFor="oe-dep">{t('emps.department')}</label>
              <select id="oe-dep" value={work.department} onChange={(e) => setWork({ ...work, department: e.target.value })}>
                <option value="">{t('emps.noDepartment')}</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <div className="row">
                <div>
                  <label htmlFor="oe-s">{t('emps.shiftStart')}</label>
                  <input id="oe-s" type="time" value={work.shiftStart} onChange={(e) => setWork({ ...work, shiftStart: e.target.value })} required />
                </div>
                <div>
                  <label htmlFor="oe-f">{t('emps.shiftEnd')}</label>
                  <input id="oe-f" type="time" value={work.shiftEnd} onChange={(e) => setWork({ ...work, shiftEnd: e.target.value })} required />
                </div>
              </div>
              {shiftWarn && <p className="ep-warn small" role="alert">{shiftWarn}</p>}
              <label htmlFor="oe-al">{t('emps.annual')}</label>
              <input id="oe-al" type="number" min="0" max="365" value={work.annualLeaveDays} onChange={(e) => setWork({ ...work, annualLeaveDays: e.target.value })} />
              <label>{t('emps.weeklyOff')}</label>
              <div className="days">
                {DAYS.map((d) => (
                  <button type="button" key={d} className={`day ${work.weeklyOff.includes(d) ? 'on' : ''}`} onClick={() => toggleDay(d)} aria-pressed={work.weeklyOff.includes(d)}>
                    {t(`emps.d${d}`)}
                  </button>
                ))}
              </div>
              <div className="actions"><button className="btn" type="submit" disabled={busy}>{shiftConfirming ? L('تأكيد وحفظ', 'Confirm and save') : t('oe.save')}</button></div>
              {msg && msg.section === 'work' && <p className="ok-text small" role="status">{msg.text}</p>}
            </form>
          </section>

          <section className="card">
            <h2>{L('المرتب', 'Salary')}</h2>
            <form onSubmit={saveSalary}>
              <label htmlFor="oe-sal">{t('emps.salary')} ({L('الشهري كامل', 'full monthly')})</label>
              <input id="oe-sal" type="number" min="0" max="10000000" inputMode="numeric" value={salary} onChange={(e) => { setSalary(e.target.value); setSalaryWarn(false); }} required />
              {salaryWarn && (
                <p className="ep-warn small">
                  {Number(salary) === 0
                    ? L('المرتب صفر. متأكد؟ اضغط حفظ تاني للتأكيد.', 'The salary is zero. Sure? Press save again to confirm.')
                    : L(`المرتب الجديد أكتر من ضعف القديم (${u.baseSalary}). متأكد؟ اضغط حفظ تاني للتأكيد.`, `The new salary is more than double the old one (${u.baseSalary}). Sure? Press save again to confirm.`)}
                </p>
              )}
              <div className="actions"><button className="btn" type="submit" disabled={busy}>{salaryWarn ? L('تأكيد وحفظ', 'Confirm and save') : t('oe.save')}</button></div>
              {msg && msg.section === 'salary' && <p className="ok-text small" role="status">{msg.text}</p>}
            </form>
          </section>

          <section className="card">
            <h2>{L('الحساب', 'Account')}</h2>

            <div className="ep-acc">
              <div>
                <strong>{L('كلمة السر', 'Password')}</strong>
                <p className="muted small">{L('اكتب كلمة سر جديدة وسلّمها للموظف.', 'Write a new password and hand it to the employee.')}</p>
              </div>
              <button className="btn small secondary" type="button" onClick={() => { setPanel(panel === 'pw' ? '' : 'pw'); setPw(''); }}>{L('تغيير كلمة السر', 'Change password')}</button>
            </div>
            {panel === 'pw' && (
              <div className="ep-confirm">
                <label htmlFor="oe-pw">{t('oe.fPassword')}</label>
                <input id="oe-pw" type="text" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="off" />
                <div className="actions">
                  <button className="btn small ok" type="button" disabled={busy || !pw.trim()} onClick={() => save({ password: pw }, 'pw', L('اتغيّرت كلمة السر.', 'The password was changed.'))}>{L('تأكيد التغيير', 'Confirm the change')}</button>
                  <button className="btn small secondary" type="button" disabled={busy} onClick={() => { setPanel(''); setPw(''); }}>{L('رجوع', 'Back')}</button>
                </div>
              </div>
            )}
            {msg && msg.section === 'pw' && <p className="ok-text small" role="status">{msg.text}</p>}

            <div className="ep-acc">
              <div>
                <strong>{u.isActive ? L('الحساب شغّال', 'The account is active') : L('الحساب موقوف', 'The account is disabled')}</strong>
                <p className="muted small">{u.isActive ? L('لو أوقفته مش هيقدر يدخل، وبياناته وحضوره بيفضلوا زي ما هم.', 'If you disable it he cannot log in; his data and attendance stay.') : L('لو شغّلته يقدر يدخل تاني.', 'If you enable it he can log in again.')}</p>
              </div>
              <button className={`btn small ${u.isActive ? 'danger' : ''}`} type="button" onClick={() => setPanel(panel === 'status' ? '' : 'status')}>
                {u.isActive ? t('emps.disable') : t('emps.enable')}
              </button>
            </div>
            {panel === 'status' && (
              <div className="ep-confirm">
                <strong>{u.isActive ? L(`إيقاف ${u.name}؟`, `Disable ${u.name}?`) : L(`تشغيل ${u.name} تاني؟`, `Enable ${u.name} again?`)}</strong>
                <div className="actions">
                  <button className={`btn small ${u.isActive ? 'danger' : 'ok'}`} type="button" disabled={busy} onClick={() => save({ isActive: !u.isActive }, 'status', L('اتحدّثت حالة الحساب.', 'The account status was updated.'))}>
                    {u.isActive ? L('أيوه، أوقفه', 'Yes, disable') : L('أيوه، شغّله', 'Yes, enable')}
                  </button>
                  <button className="btn small secondary" type="button" disabled={busy} onClick={() => setPanel('')}>{L('رجوع', 'Back')}</button>
                </div>
              </div>
            )}
            {msg && msg.section === 'status' && <p className="ok-text small" role="status">{msg.text}</p>}
          </section>

          <LoginHistory userId={id} />

          {!u.isActive && <PurgeEmployee id={id} name={u.name} onBack={onBack} />}
        </>
      )}

      {viewer && (
        <div className="ep-overlay" onClick={closeViewer} role="dialog">
          <div className="ep-viewer" onClick={(e) => e.stopPropagation()}>
            <div className="ep-viewer-title"><bdi>{u.name}</bdi> · {dayLabel(viewer.photo.date, locale)}</div>
            {viewer.loading && <p className="muted">{t('common.loading')}</p>}
            {viewer.error && <p className="muted">{t('oe.noPhotoDay')}</p>}
            {viewer.url && <img src={viewer.url} alt="" />}
            <div className="actions ep-viewer-actions">
              {viewer.url && !viewer.photo.reviewed && (
                <button className="btn" type="button" onClick={markReviewed}>{t('oe.markReviewed')}</button>
              )}
              {viewer.photo.reviewed && <span className="pill ok">{t('oe.reviewed')}</span>}
              <button className="btn secondary" type="button" onClick={closeViewer}>{t('oe.close')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}