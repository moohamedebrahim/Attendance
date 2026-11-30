import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { Donut, Ring } from '../components/Charts.jsx';
import AuthImage from '../components/AuthImage.jsx';
import TopBottom from '../components/TopBottom.jsx';
import { currentMonth, shiftMonth, monthLabel, monthName, weekdayOf, weekdayNames, formatTime } from '../lib/month.js';
import { fmtMin } from '../lib/duration.js';
import '../styles-or.css';
import '../styles-oh.css';
import '../styles-hm.css';
import WarningProposals from '../components/WarningProposals.jsx';

const PILL = { on_time: 'ok', late: 'bad', very_late: 'bad' };
const pad = (n) => String(n).padStart(2, '0');
const LRI = '\u2066';
const PDI = '\u2069';
const NO_ATTENTION = { notCheckedIn: [], remotePending: 0, remoteNoReport: [], overtimeActive: [], forgotCheckout: [], absentStreak: [] };
const NO_TODAY = { present: 0, late: 0, absent: 0, onLeave: 0, waiting: 0, dayOff: false, notCheckedIn: [] };

const dmy = (key) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : key || '';
};
const money = (n) => Number(n || 0).toLocaleString('en-US');

// How the whole company did on one day -> the colour of the calendar cell
function cellClass(st) {
  if (!st) return 'none';
  if (st.working === 0) return st.leave > 0 ? 'leave' : 'off';
  const bad = st.late + st.absent;
  if (bad === 0) return 'ok';
  return bad / st.working >= 0.5 ? 'bad' : 'warn';
}

// The tab the owner looked at last is remembered (only a convenience, the page works without it)
const readTab = () => {
  try { return localStorage.getItem('owner_home_tab') === 'month' ? 'month' : 'today'; } catch { return 'today'; }
};

export default function OwnerHome({ onNavigate }) {
  const { t, locale, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [month, setMonth] = useState(currentMonth());
  const [tab, setTab] = useState(readTab);
  const [data, setData] = useState(null);
  const [pending, setPending] = useState({ leaves: 0, permissions: 0, objections: 0, loans: 0, adjustments: 0, decisions: 0 });
  const [failed, setFailed] = useState(false);
  const [sel, setSel] = useState(null);
  const [photo, setPhoto] = useState(null); // { url, name }
  const thisMonth = currentMonth();

  function changeTab(key) {
    setTab(key);
    try { localStorage.setItem('owner_home_tab', key); } catch { /* ignore */ }
  }

  useEffect(() => {
    setFailed(false);
    setSel(null);
    api.get(`/dashboard/company?month=${month}`).then(setData).catch(() => setFailed(true));
  }, [month]);

  // The waiting counters come from the inbox. If this fails the page still works.
  useEffect(() => {
    api.get('/inbox').then((d) => setPending(d.pending)).catch(() => {});
  }, []);

  // The big photo: Esc closes it and the temporary address is released
  useEffect(() => {
    if (!photo) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setPhoto(null); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      URL.revokeObjectURL(photo.url);
    };
  }, [photo]);

  async function openPhoto(id, name) {
    try {
      const res = await fetch(`/api/photos/${id}`, { headers: { Authorization: `Bearer ${localStorage.getItem('attendance_token')}` } });
      if (!res.ok) return;
      setPhoto({ url: URL.createObjectURL(await res.blob()), name });
    } catch {
      /* the thumbnail stays as it is */
    }
  }

  if (failed) return <p className="error">{t('own.error')}</p>;
  if (!data) return <p className="muted">{t('common.loading')}</p>;

  const s = data.summary;
  const pct = (n) => (s.total ? `${Math.round((n / s.total) * 1000) / 10}%` : '0%');
  const today = data.today || NO_TODAY;
  const m = data.money;
  // The server sends the payroll net when it can; the old bonus - deduction is the fallback
  const net = m.net !== undefined ? m.net : m.bonuses - m.deductions;
  const att = data.attention || NO_ATTENTION;
  const streak = att.absentStreak || [];
  // How the commitment moved since the month before (null = no figure to compare with)
  const delta = data.prev && data.prev.hasData && s.total > 0 ? s.commitment - data.prev.commitment : null;

  const [cy, cm] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(cy, cm, 0)).getUTCDate();
  const lead = weekdayOf(`${month}-01`);
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const names = weekdayNames(locale);

  const streakNames = streak.map((x) => `${x.name} (${x.days})`).join('، ');
  const chips = [
    { key: 'decisions', label: L('أيام مستنية قرار', 'Days waiting for a decision'), n: pending.decisions || 0, page: 'decisions', tone: 'bad' },
    { key: 'streak', label: L(`غايب أيام ورا بعض: ${streakNames}`, `Absent several days in a row: ${streakNames}`), n: streak.length, page: 'employees', tone: 'bad' },
    { key: 'objections', label: t('mgr.objections'), n: pending.objections, page: 'objections', tone: 'bad' },
    { key: 'leaves', label: t('mgr.leaves'), n: pending.leaves, page: 'requests', tone: 'warn' },
    { key: 'permissions', label: t('mgr.permissions'), n: pending.permissions, page: 'permissions', tone: 'warn' },
    { key: 'remote', label: t('own.remote'), n: att.remotePending, page: 'requests', tone: 'warn' },
    { key: 'loans', label: t('item.loans'), n: pending.loans, page: 'loans', tone: 'warn' },
    { key: 'adjustments', label: t('own.mgrApprovals'), n: pending.adjustments, page: 'approvals', tone: 'warn' },
    { key: 'forgot', label: L('نسيوا الانصراف', 'Forgot to check out'), n: att.forgotCheckout.length, page: 'forgotten', tone: 'soft' },
    { key: 'noreport', label: L('شغل من بره من غير تقرير', 'Remote work without a report'), n: att.remoteNoReport.length, page: 'requests', tone: 'soft' },
  ].filter((c) => c.n > 0);

  const statusText = (d) => {
    if (d.status === 'absent') return L('غايب', 'Absent');
    if (d.status === 'leave') return L('في إجازة', 'On leave');
    if (d.status === 'very_late') return L(`متأخر جدًا ${fmtMin(d.lateMinutes, 'ar')}`, `Very late, ${fmtMin(d.lateMinutes, 'en')}`);
    return L(`متأخر ${fmtMin(d.lateMinutes, 'ar')}`, `Late, ${fmtMin(d.lateMinutes, 'en')}`);
  };

  const selStats = sel ? (data.dayStats || {})[sel] : null;
  const selList = sel ? (data.dayList || {})[sel] || [] : [];

  const tabs = [['today', L('النهارده', 'Today')], ['month', L('الشهر', 'This month')]];

  return (
    <div className="oh">
      <div className="oh-head">
        <h1>{L('نظرة عامة', 'Overview')}</h1>
        <div className="oh-month" role="group" aria-label={L('الشهر', 'Month')}>
          <button type="button" className="iconbtn" aria-label={t('dash.prev')} onClick={() => setMonth(shiftMonth(month, -1))}>{lang === 'ar' ? '›' : '‹'}</button>
          <strong>{monthLabel(month, locale)}</strong>
          <button type="button" className="iconbtn" aria-label={t('dash.next')} disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>{lang === 'ar' ? '‹' : '›'}</button>
        </div>
      </div>

      <section className="card oh-attn">
        <h2>{L('محتاج انتباهك', 'Needs your attention')}</h2>
        {chips.length === 0 ? (
          <p className="oh-clear">✓ {L('مفيش حاجة مستنية قرارك دلوقتي.', 'Nothing is waiting for you.')}</p>
        ) : (
          <div className="oh-chips">
            {chips.map((c) => (
              <button key={c.key} type="button" className={`oh-chip ${c.tone}`} onClick={() => onNavigate(c.page)}>
                {c.label}<span className="oh-chip-n">{LRI}{c.n}{PDI}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <WarningProposals />

      <div className="or-kinds hm-tabs" role="tablist">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`or-kind${tab === key ? ' on' : ''}`} onClick={() => changeTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'today' && (
        <>
          <div className="oh-grid">
            <section className="card">
              <h2>{L('النهارده', 'Today')}</h2>
              {today.dayOff ? (
                <p className="muted">{L('النهارده إجازة أو عطلة للكل.', 'Today is a day off for everyone.')}</p>
              ) : (
                <div className="oh-stats">
                  <div className="oh-stat"><strong className="ok-text">{today.present}</strong><span>{L(`حاضرين من ${data.members}`, `Present of ${data.members}`)}</span></div>
                  <div className="oh-stat"><strong className={today.late ? 'bad-text' : ''}>{today.late}</strong><span>{L('متأخرين', 'Late')}</span></div>
                  <div className="oh-stat"><strong className={today.absent ? 'bad-text' : ''}>{today.absent}</strong><span>{L('غايبين', 'Absent')}</span></div>
                  <div className="oh-stat"><strong>{today.onLeave}</strong><span>{L('في إجازة', 'On leave')}</span></div>
                  <div className="oh-stat"><strong>{today.waiting}</strong><span>{L('لسه ما سجّلوش', 'Not in yet')}</span></div>
                </div>
              )}
              {today.notCheckedIn.length > 0 && (
                <p className="oh-warn">
                  {L('عدّى ميعادهم ولسه ما سجّلوش حضور:', 'Past their start time, not checked in:')}{' '}
                  {today.notCheckedIn.map((x, i) => <span key={x.id}>{i > 0 && '، '}<bdi>{x.name}</bdi></span>)}
                </p>
              )}
              <button type="button" className="btn small secondary oh-link" onClick={() => onNavigate('employees')}>{L('عرض الموظفين', 'View employees')}</button>
            </section>

            <section className="card">
              <h2>{L('الفلوس', 'Money')} · {monthLabel(month, locale)}</h2>
              <table className="info oh-money">
                <tbody>
                  <tr><td>{t('own.salaries')}</td><td>{LRI}{money(m.salaries)}{PDI} {t('adj.currency')}</td></tr>
                  <tr><td>{t('own.totalBonuses')}</td><td><span className="ok-text">+{money(m.bonuses)}</span> {t('adj.currency')}</td></tr>
                  <tr><td>{t('own.totalDeductions')}</td><td><span className="bad-text">−{money(m.deductions)}</span> {t('adj.currency')}</td></tr>
                  {m.installments > 0 && (
                    <tr><td>{L('أقساط السلف', 'Loan installments')}</td><td><span className="bad-text">−{money(m.installments)}</span> {t('adj.currency')}</td></tr>
                  )}
                  <tr className="oh-net">
                    <td>{m.net !== undefined ? L('صافي المرتبات', 'Net payroll') : L('الصافي (بونص − خصم)', 'Net (bonus − deduction)')}</td>
                    <td><span className={net >= 0 ? 'ok-text' : 'bad-text'}>{m.net !== undefined ? '' : (net >= 0 ? '+' : '−')}{money(m.net !== undefined ? net : Math.abs(net))}</span> {t('adj.currency')}</td>
                  </tr>
                </tbody>
              </table>
              {m.unpaid > 0 && <p className="bad-text small">{L(`خصومات ماغطّاهاش المرتب: ${money(m.unpaid)} (هتترحّل)`, `Deductions the salary could not cover: ${money(m.unpaid)} (carried on)`)}</p>}
              <button type="button" className="btn small secondary oh-link" onClick={() => onNavigate('salaries')}>{L('عرض المرتبات', 'View salaries')}</button>
            </section>
          </div>

          <section className="card">
            <h2>{t('mgr.latestMoves')}</h2>
            {data.lastCheckIns.length === 0 && <p className="muted">{t('mgr.noMoves')}</p>}
            {data.lastCheckIns.map((r, i) => (
              <div className="hm-mv" key={r.id || i}>
                <div className="hm-mv-ph">
                  {r.photo ? (
                    <button type="button" className="oh-thumb" aria-label={L(`تكبير صورة ${r.name}`, `Enlarge photo of ${r.name}`)} onClick={() => openPhoto(r.id, r.name)}>
                      <AuthImage path={`/photos/${r.id}`} alt={r.name} />
                    </button>
                  ) : <span className="hm-mv-none" aria-hidden="true">—</span>}
                </div>
                <div className="hm-mv-main">
                  <strong><bdi>{r.name}</bdi></strong>
                  <div className="muted small">{LRI}{dmy(r.date)}{PDI} · <bdi>{formatTime(r.checkIn)}</bdi></div>
                </div>
                <span className={`pill ${PILL[r.status] || ''}`}>{t(`status.${r.status}`)}</span>
              </div>
            ))}
          </section>
        </>
      )}

      {tab === 'month' && (
        <>
          <div className="oh-grid">
            <section className="card">
              <h2>{t('dash.monthSummary')}</h2>
              <div className="donut-row">
                <Donut big={`${s.total}`} small={L('يوم موظف', 'staff-days')} segments={[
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
              <p className="muted small oh-note">
                {L('كل يوم عمل لكل موظف بيتحسب يوم واحد. نسبة الالتزام للشهر:', 'Each working day of each employee counts once. Commitment this month:')} <b>{LRI}{s.commitment}%{PDI}</b>
                {delta !== null && (
                  <span className={delta > 0 ? 'ok-text' : delta < 0 ? 'bad-text' : ''}>
                    {' '}{delta > 0 ? `▲ +${delta}%` : delta < 0 ? `▼ −${-delta}%` : '＝ 0%'} {L('عن الشهر اللي فات', 'vs last month')}
                  </span>
                )}
              </p>
            </section>

            <section className="card">
              <h2>{L('نسبة الالتزام في آخر 3 شهور', 'Commitment, last 3 months')}</h2>
              <div className="rings">
                {[...data.months].reverse().map((x) => (
                  x.hasData
                    ? <Ring key={x.month} percent={x.commitment} label={monthName(x.month, locale)} />
                    : <div key={x.month} className="oh-ring-empty"><span>—</span><small>{monthName(x.month, locale)}</small><small className="muted">{L('مفيش بيانات', 'No data')}</small></div>
                ))}
              </div>
              <p className="muted small oh-note">{L('الالتزام = الحضور في الميعاد بالنسبة لأيام الشغل.', 'Commitment = on-time days out of working days.')}</p>
            </section>
          </div>

          <TopBottom month={month} />

          <section className="card oh-cal">
            <h2>{t('dash.calendar')} · {monthLabel(month, locale)}</h2>
            <div className="oh-calgrid">
              {names.map((n) => <div key={n} className="oh-wd">{n}</div>)}
              {Array.from({ length: lead }, (_, i) => <div key={`b${i}`} />)}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const key = `${month}-${pad(i + 1)}`;
                const future = key > todayKey;
                const cls = future ? 'none' : cellClass((data.dayStats || {})[key]);
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={future}
                    aria-pressed={sel === key}
                    className={`oh-day ${cls}${key === todayKey ? ' today' : ''}${sel === key ? ' sel' : ''}`}
                    onClick={() => setSel(sel === key ? null : key)}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>

            <div className="oh-key">
              <span><i className="oh-sw ok" />{L('الكل في الميعاد', 'All on time')}</span>
              <span><i className="oh-sw warn" />{L('فيه متأخر أو غايب', 'Some late or absent')}</span>
              <span><i className="oh-sw bad" />{L('نص الموظفين أو أكتر', 'Half or more')}</span>
              <span><i className="oh-sw leave" />{L('إجازة', 'Leave')}</span>
              <span><i className="oh-sw off" />{L('عطلة', 'Off')}</span>
            </div>

            {sel ? (
              <div className="oh-daybox">
                <strong>{names[weekdayOf(sel)]} · {LRI}{dmy(sel)}{PDI}</strong>
                {selStats && selStats.working > 0 && (
                  <p className="muted small">{L(`${selStats.onTime} في الميعاد من ${selStats.working} كانوا شغالين`, `${selStats.onTime} on time out of ${selStats.working} working`)}</p>
                )}
                {selList.length === 0 ? (
                  <p className="muted small">{L('مفيش حد اتأخر أو غاب أو كان في إجازة.', 'Nobody was late, absent or on leave.')}</p>
                ) : (
                  <ul className="oh-daylist">
                    {selList.map((d, i) => (
                      <li key={i}>
                        <span><bdi>{d.name}</bdi></span>
                        <span className="muted small">{statusText(d)}{d.pending ? ` · ${L('مستني قرار', 'waiting for a decision')}` : ''}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <p className="muted small oh-note">{L('دوس على أي يوم تشوف مين اتأخر أو غاب فيه.', 'Tap a day to see who was late or absent.')}</p>
            )}
          </section>
        </>
      )}

      {photo && (
        <div className="oh-lightbox" role="dialog" aria-modal="true" aria-label={photo.name} onClick={() => setPhoto(null)}>
          <figure onClick={(e) => e.stopPropagation()}>
            <img src={photo.url} alt={photo.name} />
            <figcaption><bdi>{photo.name}</bdi></figcaption>
            <button type="button" className="btn small" onClick={() => setPhoto(null)}>{L('إغلاق', 'Close')}</button>
          </figure>
        </div>
      )}
    </div>
  );
}