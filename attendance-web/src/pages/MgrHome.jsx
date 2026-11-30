import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { Donut, Ring } from '../components/Charts.jsx';
import AuthImage from '../components/AuthImage.jsx';
import { currentMonth, shiftMonth, monthLabel, monthName, weekdayOf, weekdayNames, formatTime } from '../lib/month.js';
import { fmtMin } from '../lib/duration.js';
import '../styles-mgr.css';
import '../styles-mh.css';
import '../styles-mgr-cal.css';

const CELL = { on_time: 'ok', late: 'bad', very_late: 'bad', absent: 'dark', leave: 'leave', off: 'off', holiday: 'off' };
const PILL = { on_time: 'ok', late: 'bad', very_late: 'bad' };

// 2026-11-09 -> 09/11/2026 (kept left-to-right inside Arabic text)
const dmy = (k) => {
  const [y, m, d] = String(k).split('-');
  return `\u2066${d}/${m}/${y}\u2069`;
};

function Num({ value, label, tone }) {
  return (
    <div className={`mh-num ${tone || ''}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

export default function MgrHome({ onNavigate }) {
  const { t, locale, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [decisions, setDecisions] = useState(0); // very late / absent days waiting for his opinion
  const [corrections, setCorrections] = useState(0); // attendance correction requests waiting for him
  const [failed, setFailed] = useState(false);
  const [sel, setSel] = useState(null); // the calendar day that is open
  const [photo, setPhoto] = useState(null); // { label, loading, url, error }
  const thisMonth = currentMonth();
  const todayKey = new Date().toLocaleDateString('en-CA'); // 2026-11-10 in the local time zone

  useEffect(() => {
    setFailed(false);
    setSel(null);
    api.get(`/dashboard/department?month=${month}`).then(setData).catch(() => setFailed(true));
  }, [month]);

  useEffect(() => {
    api.get('/inbox').then((d) => setDecisions((d.pending && d.pending.decisions) || 0)).catch(() => {});
    api.get('/corrections/requests/counts').then((d) => setCorrections((d && d.pending) || 0)).catch(() => {});
  }, []);

  function closePhoto() {
    if (photo && photo.url) URL.revokeObjectURL(photo.url);
    setPhoto(null);
  }

  // Escape closes the big photo
  useEffect(() => {
    if (!photo) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') closePhoto(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [photo]);

  async function openPhoto(r) {
    const label = `${r.name} · ${dmy(r.date)}`;
    setPhoto({ label, loading: true });
    try {
      const token = localStorage.getItem('attendance_token');
      const res = await fetch(`/api/photos/${r.id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('no photo');
      setPhoto({ label, url: URL.createObjectURL(await res.blob()) });
    } catch {
      setPhoto({ label, error: true });
    }
  }

  if (failed) return <p className="error">{t('mgr.error')}</p>;
  if (!data) return <p className="muted">{t('common.loading')}</p>;

  const s = data.summary;
  const days = L('يوم', 'days');
  const pct = (n) => (s.total ? `${Math.round((n / s.total) * 1000) / 10}%` : '0%');

  const td = data.today;
  const notYet = td.notCheckedIn || [];
  const shownNames = notYet.slice(0, 8);

  const [cy, cm] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(cy, cm, 0)).getUTCDate();
  const lead = weekdayOf(`${month}-01`);
  const byDate = new Map(data.calendar.map((d) => [d.date, d]));
  const names = weekdayNames(locale);

  // The people of the day that is open under the calendar
  const dayPeople = sel ? ((data.dayList || {})[sel] || []) : [];
  const group = (...statuses) => dayPeople.filter((p) => statuses.includes(p.status));
  const absentToday = group('absent');
  const lateList = group('late', 'very_late');
  const leaveList = group('leave');
  const selStatus = sel ? (byDate.get(sel) || {}).status : null;

  const waiting = [
    { key: 'leaves', n: data.pending.leaves, page: 'teamleaves', label: t('mgr.leaves') },
    { key: 'permissions', n: data.pending.permissions, page: 'teampermissions', label: t('mgr.permissions') },
    { key: 'objections', n: data.pending.objections, page: 'objections', label: t('mgr.objections') },
    { key: 'decisions', n: decisions, page: 'decisions', label: L('أيام مستنية رأيك', 'Days waiting for your opinion') },
    { key: 'corrections', n: corrections, page: 'corrections', label: L('طلبات تصحيح حضور', 'Attendance corrections') },
  ].filter((x) => x.n > 0);

  const legend = [
    { cls: 'ok', label: L('في الوقت', 'On time') },
    { cls: 'bad', label: L('متأخر', 'Late') },
    { cls: 'dark', label: L('غياب', 'Absent') },
    { cls: 'leave', label: L('إجازة', 'Leave') },
    { cls: 'off', label: L('إجازة أسبوعية أو عطلة', 'Weekly day off or holiday') },
    { cls: 'none', label: L('مفيش بيانات', 'No data') },
  ];

  return (
    <div className="dash">
      {/* 1) What needs the manager now */}
      <section className={`card mh-attn ${waiting.length ? 'has' : ''}`}>
        {waiting.length === 0 ? (
          <span className="mh-attn-title">✓ {t('mgr.nothingWaiting')}</span>
        ) : (
          <>
            <span className="mh-attn-title">{L('محتاج انتباهك', 'Needs your attention')}</span>
            {waiting.map((w) => (
              <button key={w.key} type="button" className="mh-chip" onClick={() => onNavigate(w.page)}>
                <b>{w.n}</b>
                <span>{w.label}</span>
              </button>
            ))}
          </>
        )}
        {data.atOwner > 0 && (
          <span className="mh-chip soft">
            <b>{data.atOwner}</b>
            <span>{L('عند المالك', 'With the owner')}</span>
          </span>
        )}
      </section>

      {/* 2) Today + this month */}
      <div className="mh-grid">
        <section className="card mh-card">
          <div className="mh-head">
            <h2>{L('النهارده', 'Today')}</h2>
            <button type="button" className="mh-link" onClick={() => onNavigate('team')}>
              {L(`عرض الفريق (${data.members})`, `View team (${data.members})`)}
            </button>
          </div>
          {td.dayOff ? (
            <p className="muted">{L('النهارده إجازة، مفيش حضور مطلوب.', 'Today is a day off. No attendance is expected.')}</p>
          ) : (
            <>
              <div className="mh-nums">
                <Num value={td.present} label={L('سجّلوا حضور', 'Checked in')} tone="ok" />
                <Num value={td.late} label={L('منهم متأخرين', 'of them late')} tone={td.late ? 'bad' : ''} />
                <Num value={notYet.length} label={L('لسه ماسجلوش', 'Not in yet')} tone={notYet.length ? 'warn' : ''} />
                <Num value={td.onLeave || 0} label={L('في إجازة', 'On leave')} />
              </div>
              {notYet.length > 0 && (
                <div className="mh-names">
                  <p className="muted">{L('لسه ماسجلوش حضور:', 'Has not checked in yet:')}</p>
                  <ul>
                    {shownNames.map((p) => (
                      <li key={p.id}>
                        <span>{`\u2068${p.name}\u2069`}</span>
                        <small>{L('ميعاده', 'shift')} <bdi>{p.shiftStart}</bdi></small>
                      </li>
                    ))}
                    {notYet.length > shownNames.length && <li className="more">+{notYet.length - shownNames.length}</li>}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>

        <section className="card mh-card">
          <div className="mh-head">
            <h2>{L('ملخص الشهر · قسم ', 'Month summary · ')}<bdi>{data.department.name}</bdi></h2>
            <div className="mh-month">
              <button type="button" aria-label={t('dash.prev')} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
              <span>{monthLabel(month, locale)}</span>
              <button type="button" aria-label={t('dash.next')} disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
            </div>
          </div>
          <div className="donut-row">
            <Donut big={`${s.commitment}%`} small={t('mgr.commitment')} segments={[
              { value: s.onTime, color: '#2fa36b' },
              { value: s.late, color: '#e0525a' },
              { value: s.absent, color: '#374151' },
              { value: s.other, color: '#d1d5db' },
            ]} />
            <ul className="legend">
              <li><span><i className="dotc" style={{ background: '#2fa36b' }} />{t('dash.onTime')}</span><bdi>{s.onTime} {days} · {pct(s.onTime)}</bdi></li>
              <li><span><i className="dotc" style={{ background: '#e0525a' }} />{t('dash.late')}</span><bdi>{s.late} {days} · {pct(s.late)}</bdi></li>
              <li><span><i className="dotc" style={{ background: '#374151' }} />{t('dash.absent')}</span><bdi>{s.absent} {days} · {pct(s.absent)}</bdi></li>
              <li><span><i className="dotc" style={{ background: '#d1d5db' }} />{t('dash.holiday')}</span><bdi>{s.other} {days} · {pct(s.other)}</bdi></li>
            </ul>
          </div>
          <p className="mh-committed">
            {L(
              <>{data.committed} من {data.members} موظف التزامهم <bdi>90%</bdi> أو أكتر</>,
              <>{data.committed} of {data.members} members are at <bdi>90%</bdi> or more</>
            )}
          </p>
          <div className="mh-sep">
            <h3>{t('dash.progress')}</h3>
            <div className="rings">
              {data.months.map((m) => <Ring key={m.month} percent={m.commitment} label={monthName(m.month, locale)} />)}
            </div>
          </div>
        </section>
      </div>

      {/* 3) Calendar + latest movements */}
      <div className="dash-bottom">
        <section className="card">
          <div className="cal-head">
            <h2>{t('dash.calendar')} - {monthLabel(month, locale)}</h2>
          </div>
          <div className="cal-grid">
            {names.map((n) => <div key={n} className="cal-wd">{n}</div>)}
            {Array.from({ length: lead }, (_, i) => <div key={`b${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const key = `${month}-${String(i + 1).padStart(2, '0')}`;
              const d = byDate.get(key);
              const cls = d ? CELL[d.status] || '' : 'none';
              const open = () => setSel(key === sel ? null : key);
              return (
                <div
                  key={key}
                  className={`cal-day ${cls}${key === todayKey ? ' today' : ''}${key === sel ? ' sel' : ''}`}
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

          <ul className="mg-key">
            {legend.map((k) => (
              <li key={k.cls}><i className={`cal-day ${k.cls} mg-sw`} />{k.label}</li>
            ))}
            <li><i className="mg-sw mg-sw-today" />{L('النهارده', 'Today')}</li>
          </ul>

          {sel ? (
            <div className="mg-daybox" role="region" aria-live="polite">
              <div className="mg-daybox-head">
                <h3>{names[weekdayOf(sel)]} {dmy(sel)}</h3>
                <button type="button" className="btn small secondary" onClick={() => setSel(null)}>{L('إغلاق', 'Close')}</button>
              </div>
              {!byDate.get(sel) && <p className="muted">{L('مفيش بيانات لليوم ده.', 'No data for this day.')}</p>}
              {(selStatus === 'off' || selStatus === 'holiday') && dayPeople.length === 0 && (
                <p className="muted">{L('إجازة أسبوعية أو عطلة، مفيش حضور مطلوب.', 'Weekly day off or holiday. No attendance is expected.')}</p>
              )}
              {byDate.get(sel) && selStatus !== 'off' && selStatus !== 'holiday' && dayPeople.length === 0 && (
                <p className="muted">{L('✓ مفيش حد اتأخر أو غاب.', '✓ Nobody was late or absent.')}</p>
              )}
              {absentToday.length > 0 && (
                <div className="mg-daygroup bad">
                  <small>{L('غياب', 'Absent')}</small>
                  <ul>
                    {absentToday.map((p, i) => (
                      <li key={i}><bdi>{p.name}</bdi>{p.pending ? <> · {L('مستني قرار', 'waiting')}</> : null}</li>
                    ))}
                  </ul>
                </div>
              )}
              {lateList.length > 0 && (
                <div className="mg-daygroup warn">
                  <small>{L('متأخرين', 'Late')}</small>
                  <ul>
                    {lateList.map((p, i) => (
                      <li key={i}><bdi>{p.name}</bdi>{p.lateMinutes > 0 ? <> · <bdi>{fmtMin(p.lateMinutes, lang)}</bdi></> : null}{p.pending ? <> · {L('مستني قرار', 'waiting')}</> : null}</li>
                    ))}
                  </ul>
                </div>
              )}
              {leaveList.length > 0 && (
                <div className="mg-daygroup">
                  <small>{L('في إجازة', 'On leave')}</small>
                  <ul>
                    {leaveList.map((p, i) => <li key={i}><bdi>{p.name}</bdi></li>)}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <p className="muted small mg-hint">{L('اضغط على يوم عشان تشوف مين اتأخر أو غاب.', 'Tap a day to see who was late or absent.')}</p>
          )}
        </section>

        <div className="dash-side">
          <section className="card">
            <h2>{t('mgr.latestMoves')}</h2>
            {data.lastCheckIns.length === 0 ? <p className="muted">{t('mgr.noMoves')}</p> : (
              <div className="table-wrap">
                <table className="moves">
                  <thead><tr><th>{t('mgr.colName')}</th><th>{t('mgr.colDate')}</th><th>{t('mgr.colTime')}</th><th>{t('mgr.colStatus')}</th><th>{t('mgr.colPhoto')}</th></tr></thead>
                  <tbody>
                    {data.lastCheckIns.map((r, i) => (
                      <tr key={r.id || i}>
                        <td>{r.name}</td>
                        <td>{dmy(r.date)}</td>
                        <td><bdi>{formatTime(r.checkIn)}</bdi></td>
                        <td><span className={`pill ${PILL[r.status] || ''}`}>{t(`status.${r.status}`)}</span></td>
                        <td>
                          {r.photo ? (
                            <button type="button" className="mg-thumb" title={L('اضغط للتكبير', 'Click to enlarge')} onClick={() => openPhoto(r)}>
                              <AuthImage path={`/photos/${r.id}`} alt={r.name} />
                            </button>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>

      {photo && (
        <div className="mg-lightbox" role="dialog" aria-label={photo.label} onClick={closePhoto}>
          <div className="mg-lightbox-box" onClick={(e) => e.stopPropagation()}>
            <div className="mg-lightbox-title">{photo.label}</div>
            {photo.loading && <p className="muted">{t('common.loading')}</p>}
            {photo.error && <p className="muted">{L('مفيش صورة لليوم ده', 'No photo for this day')}</p>}
            {photo.url && <img src={photo.url} alt={photo.label} />}
            <button type="button" className="btn small secondary" onClick={closePhoto}>{L('إغلاق', 'Close')}</button>
          </div>
        </div>
      )}
    </div>
  );
}