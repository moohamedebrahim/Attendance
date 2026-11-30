import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import AuthImage from '../components/AuthImage.jsx';
import PointDots from '../components/PointDots.jsx';
import EmployeeForm from '../components/EmployeeForm.jsx';
import { formatTime } from '../lib/month.js';
import '../styles-ot.css';
import '../styles-tm.css';

const LRI = '\u2066';
const PDI = '\u2069';
const initial = (name) => (name || '?').trim().charAt(0).toUpperCase();

// The day statuses grouped into the five numbers on top
const GROUP = { on_time: 'ok', late: 'late', very_late: 'late', absent: 'absent', pending: 'pending', leave: 'off', off: 'off', holiday: 'off' };
const CLS = { on_time: 'ok', late: 'warn', very_late: 'bad', absent: 'bad', leave: 'ok' };
// Who needs the owner first: absent, very late, late, not in yet, then the rest
const ATTENTION = { absent: 0, very_late: 1, late: 2, pending: 3 };
// Same levels as the commitment levels of the rules (good from 90, average from 85)
const GOOD = 90;
const AVERAGE = 85;

const toMin = (s) => { const [h, m] = String(s || '').split(':').map(Number); return h * 60 + m; };
// A shift shorter than 4 hours is most likely a wrong entry
const shiftOdd = (u) => {
  const len = (toMin(u.shiftEnd) - toMin(u.shiftStart) + 1440) % 1440;
  return !Number.isFinite(len) || len < 240;
};

// Owner: all employees with today's status, quick facts and the commitment ranking.
// Editing, password and disabling live in the employee's full page.
export default function OwnerTeam({ onOpenEmployee }) {
  const { t, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [data, setData] = useState(null);
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [team, setTeam] = useState('');
  const [group, setGroup] = useState('');
  const [sort, setSort] = useState('name');
  const [showOff, setShowOff] = useState(false);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(null); // the employee whose quick facts are open
  const [confirmAll, setConfirmAll] = useState(false);
  const [created, setCreated] = useState(null); // the login details of the employee just created (shown once)
  const [copied, setCopied] = useState(false);

  function load() {
    return Promise.all([api.get('/dashboard/team'), api.get('/users'), api.get('/departments')])
      .then(([d, u, dep]) => {
        setData(d);
        setUsers(u.users.filter((x) => x.role === 'employee'));
        setDepartments(dep.departments);
      })
      .catch(() => setFailed(true));
  }
  useEffect(() => { load(); }, []);

  async function run(fn, okMsg) {
    setError('');
    setOk('');
    setBusy(true);
    try {
      await fn();
      if (okMsg) setOk(okMsg);
      await load();
      return true;
    } catch (err) {
      setError(localizeError(err.message));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(body) {
    if (await run(() => api.post('/users', body))) {
      setAdding(false);
      setCopied(false);
      setCreated({ name: body.name, email: body.email, password: body.password });
    }
  }

  // The text the owner sends to the new employee
  async function copyLogin() {
    if (!created) return;
    const text = `${L('الإيميل', 'Email')}: ${created.email}\n${L('كلمة السر', 'Password')}: ${created.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setError(L('تعذر النسخ. انسخ البيانات بإيدك.', 'Could not copy. Copy the details by hand.'));
    }
  }

  async function grant(r) {
    await run(() => api.post('/adjustments', { employeeId: r.id, type: 'bonus', amount: r.suggestedBonus, reason: data.reason, month: data.month }));
  }

  // The owner approves every waiting commitment bonus at once
  async function grantAll() {
    const list = data.ranking.filter((r) => r.suggestedBonus > 0 && !r.granted);
    if (list.length === 0) return;
    const done = await run(async () => {
      for (const r of list) {
        await api.post('/adjustments', { employeeId: r.id, type: 'bonus', amount: r.suggestedBonus, reason: data.reason, month: data.month });
      }
    }, L('اتمنحت مكافأة الالتزام.', 'The commitment bonus was granted.'));
    if (done) setConfirmAll(false);
  }

  const todayOf = useMemo(() => new Map((data ? data.today : []).map((r) => [String(r.id), r])), [data]);
  const deptName = useMemo(() => new Map(departments.map((d) => [String(d.id), d.name])), [departments]);

  if (failed) return <p className="error">{t('ot.error')}</p>;
  if (!data) return <p className="muted">{t('common.loading')}</p>;

  const cur = t('ot.cur');
  const active = users.filter((u) => u.isActive);
  const off = users.filter((u) => !u.isActive);
  const managers = users.filter((u) => u.managerOf).length;

  const counts = { ok: 0, late: 0, absent: 0, pending: 0, off: 0 };
  active.forEach((u) => {
    const r = todayOf.get(String(u.id));
    if (r && GROUP[r.status]) counts[GROUP[r.status]] += 1;
  });
  const tiles = [
    ['ok', L('في الميعاد', 'On time')],
    ['late', L('متأخر', 'Late')],
    ['absent', L('غايب', 'Absent')],
    ['pending', L('لسه ما سجّلش', 'Not in yet')],
    ['off', L('إجازة / عطلة', 'Leave / off')],
  ];

  const needle = q.trim().toLowerCase();
  const rows = users
    .filter((u) => showOff || u.isActive)
    .map((u) => ({ u, r: todayOf.get(String(u.id)) || null }))
    .filter(({ u, r }) => (
      u.name.toLowerCase().includes(needle)
      && (!team || String(u.department || '') === team)
      && (!group || (u.isActive && r && GROUP[r.status] === group))
    ))
    .sort((a, b) => {
      if (a.u.isActive !== b.u.isActive) return a.u.isActive ? -1 : 1; // the disabled always last
      if (sort === 'attention') {
        const x = a.r && ATTENTION[a.r.status] !== undefined ? ATTENTION[a.r.status] : 4;
        const y = b.r && ATTENTION[b.r.status] !== undefined ? ATTENTION[b.r.status] : 4;
        if (x !== y) return x - y;
      }
      if (sort === 'net') {
        const x = a.r ? a.r.balance : 0;
        const y = b.r ? b.r.balance : 0;
        if (x !== y) return y - x;
      }
      return a.u.name.localeCompare(b.u.name);
    });

  const waitingList = data.ranking.filter((r) => r.suggestedBonus > 0 && !r.granted);
  const waiting = waitingList.length;
  const waitingTotal = waitingList.reduce((s, r) => s + r.suggestedBonus, 0);
  const anyBonus = data.ranking.some((r) => r.suggestedBonus > 0);
  const rule = data.tiers.map((x) => `${x.min}% = ${x.amount} ${cur}`).join(' · ');
  const offDays = (u) => u.weeklyOff.map((d) => t(`emps.d${d}`)).join('، ') || t('emps.none');

  return (
    <div className="stack">
      {error && <div className="error" role="alert">{error}</div>}
      {ok && <div className="notice" role="status">{ok}</div>}

      <section className="card">
        <div className="tm-head">
          <h2>{L('الموظفين', 'Employees')}</h2>
          <button type="button" className="btn small" onClick={() => { setAdding(!adding); setOk(''); setCreated(null); }}>{adding ? L('إلغاء', 'Cancel') : `+ ${L('موظف جديد', 'New employee')}`}</button>
        </div>
        <p className="muted small tm-count">
          {LRI}{active.length}{PDI} {L('موظف نشط', 'active')} · {LRI}{managers}{PDI} {L('مدير', 'managers')}
          {off.length > 0 && <> · {LRI}{off.length}{PDI} {L('موقوف', 'disabled')}</>}
        </p>

        {created && (
          <div className="notice" role="status">
            <strong>✓ {L('تم إنشاء الموظف', 'Employee created')}: <bdi>{created.name}</bdi></strong>
            <p className="small">{L('كلمة السر مش هتظهر تاني بعد ما تقفل البطاقة دي. ابعت البيانات للموظف دلوقتي.', 'The password will not be shown again once you close this card. Send the details to the employee now.')}</p>
            <p><span className="muted small">{t('emps.email')}: </span><bdi dir="ltr">{created.email}</bdi></p>
            <p><span className="muted small">{L('كلمة السر', 'Password')}: </span><bdi dir="ltr"><b>{created.password}</b></bdi></p>
            <div className="actions">
              <button type="button" className="btn small" onClick={copyLogin}>{copied ? `✓ ${L('اتنسخت', 'Copied')}` : L('انسخ بيانات الدخول', 'Copy login details')}</button>
              <button type="button" className="btn small secondary" onClick={() => { setCreated(null); setCopied(false); }}>{L('قفل', 'Close')}</button>
            </div>
          </div>
        )}

        {adding && (
          <div className="tm-panel">
            <h3>{L('إضافة موظف', 'Add an employee')}</h3>
            <EmployeeForm mode="create" departments={departments} busy={busy} onSubmit={create} onCancel={() => setAdding(false)} />
          </div>
        )}

        <div className="tm-tiles">
          {tiles.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={group === key} className={`card tile tm-tile${group === key ? ' on' : ''}`} onClick={() => setGroup(group === key ? '' : key)}>
              <strong>{counts[key]}</strong>
              <span>{label}</span>
            </button>
          ))}
        </div>
        {group && <p className="muted small">{L('بتشوف الموظفين حسب الرقم اللي دوست عليه. دوس عليه تاني يرجّع الكل.', 'Filtered by the number you tapped. Tap it again to show everyone.')}</p>}

        <div className="tm-filters">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ot.search')} aria-label={t('ot.search')} />
          <select value={team} onChange={(e) => setTeam(e.target.value)} aria-label={t('ot.allTeams')}>
            <option value="">{t('ot.allTeams')}</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={L('ترتيب', 'Sort')}>
            <option value="name">{L('ترتيب: الاسم', 'Sort: name')}</option>
            <option value="attention">{L('ترتيب: الأحوج لانتباهك النهارده', 'Sort: needs you today')}</option>
            <option value="net">{L('ترتيب: الأعلى صافي', 'Sort: highest net')}</option>
          </select>
        </div>
        {off.length > 0 && (
          <label className="tm-check"><input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} /> {L('عرض الموقوفين', 'Show disabled')}</label>
        )}

        {rows.length === 0 && <p className="muted tm-empty">{t('ot.noPeople')}</p>}

        {rows.map(({ u, r }) => {
          const isOpen = open === u.id;
          const stText = !u.isActive ? L('موقوف', 'Disabled') : r ? (r.status === 'pending' ? L('لسه ما سجّلش', 'Not in yet') : t(`mv.${r.status}`)) : '—';
          const stCls = !u.isActive ? 'grey' : r ? (CLS[r.status] || 'grey') : 'grey';
          const bal = r ? r.balance : 0;
          const toggle = () => setOpen(isOpen ? null : u.id);
          return (
            <div className={`tm-item${u.isActive ? '' : ' off'}`} key={u.id}>
              <div
                className="tm-row"
                role="button"
                tabIndex={0}
                aria-expanded={isOpen}
                onClick={toggle}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}
              >
                <div className="tm-av" aria-hidden="true">{initial(u.name)}</div>
                <div className="tm-body">
                  <div className="tm-l1">
                    <strong><bdi>{u.name}</bdi></strong>
                    {u.managerOf && <span className="pill ok">{t('emps.managerBadge')} <bdi>{u.managerOf}</bdi></span>}
                    {u.isActive && shiftOdd(u) && <span className="pill warn" title={L('مواعيد الشغل أقل من 4 ساعات. راجعها في صفحة الموظف.', 'The shift is shorter than 4 hours. Check it in his page.')}>{L('راجع المواعيد', 'Check the shift')}</span>}
                    {u.isActive && !(u.baseSalary > 0) && <span className="pill grey">{L('من غير مرتب', 'No salary')}</span>}
                    <span className="tm-st">
                      <span className={`pill ${stCls}`}>{stText}</span>
                      {r && r.checkIn && <span className="muted small"><bdi>{formatTime(r.checkIn)}</bdi></span>}
                    </span>
                    <span className="tm-arrow" aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
                  </div>
                  <div className="tm-l2 muted small">
                    {u.department && <span><bdi>{deptName.get(String(u.department)) || ''}</bdi></span>}
                    <span><bdi>{LRI}{u.shiftStart}–{u.shiftEnd}{PDI}</bdi></span>
                    {u.isActive && r && (
                      <span title={L('صافي بونص وخصم الشهر', 'Net bonus and deduction this month')}>
                        {L('صافي الشهر', 'Month net')}{' '}
                        <b className={bal > 0 ? 'ok-text' : bal < 0 ? 'bad-text' : ''}><bdi>{bal > 0 ? `+${bal}` : bal < 0 ? `−${-bal}` : '—'}</bdi></b>
                      </span>
                    )}
                    {r ? <span><PointDots points={r.points} /></span> : null}
                  </div>
                </div>
              </div>

              {isOpen && (
                <div className="tm-detail">
                  <dl className="tm-facts">
                    <div><dt>{t('emps.email')}</dt><dd dir="ltr">{u.email}</dd></div>
                    <div><dt>{L('الإجازة الأسبوعية', 'Days off')}</dt><dd>{offDays(u)}</dd></div>
                    <div><dt>{t('emps.salary')}</dt><dd>{LRI}{u.baseSalary || 0}{PDI} {cur}</dd></div>
                    <div><dt>{L('الإجازة السنوية', 'Annual leave')}</dt><dd>{u.annualLeaveDays === null || u.annualLeaveDays === undefined ? L('الافتراضي للشركة', 'Company default') : `${u.annualLeaveDays}`}</dd></div>
                  </dl>
                  {r && r.photo && (
                    <div className="tm-photo">
                      <span className="muted small">{L('صورة حضور النهارده', "Today's check-in photo")}</span>
                      <AuthImage path={`/photos/${r.attendanceId}`} alt={u.name} />
                    </div>
                  )}
                  <div className="actions">
                    <button type="button" className="btn small" onClick={() => onOpenEmployee && onOpenEmployee(u.id)}>{L('الصفحة الكاملة', 'Full page')}</button>
                  </div>
                  <p className="muted small">{L('التعديل وكلمة السر والإيقاف من الصفحة الكاملة.', 'Editing, password and disabling are in the full page.')}</p>
                </div>
              )}
            </div>
          );
        })}

        <p className="muted small tm-legend">{L('صافي الشهر = البونص المعتمد ناقص الخصم المعتمد.', 'Month net = approved bonus minus approved deduction.')}</p>
        <p className="muted small tm-legend">{L('دوس على أي موظف تشوف بياناته السريعة.', 'Tap an employee for the quick facts.')}</p>
      </section>

      <details className="card tm-rank">
        <summary>
          <strong>{L('ترتيب الالتزام', 'Commitment ranking')}</strong>
          {waiting > 0 && <span className="badge">{waiting}</span>}
        </summary>

        {waiting > 0 && !confirmAll && (
          <p><button type="button" className="btn small" disabled={busy} onClick={() => setConfirmAll(true)}>{L(`منح الكل (${waiting})`, `Grant all (${waiting})`)}</button></p>
        )}
        {confirmAll && (
          <div className="tm-confirm" role="alertdialog" aria-label={L('تأكيد منح المكافآت', 'Confirm granting the bonuses')}>
            <strong>{L('منح مكافأة الالتزام', 'Grant the commitment bonus')}</strong>
            <p>{L('عدد الموظفين', 'People')} <bdi>{waiting}</bdi> · {L('الإجمالي', 'Total')} <b><bdi>{waitingTotal} {cur}</bdi></b></p>
            <div className="actions">
              <button type="button" className="btn small ok" disabled={busy} onClick={grantAll}>{L('تأكيد المنح', 'Confirm')}</button>
              <button type="button" className="btn small secondary" disabled={busy} onClick={() => setConfirmAll(false)}>{L('رجوع', 'Back')}</button>
            </div>
          </div>
        )}

        {data.ranking.length === 0 && <p className="muted">{t('ot.noPeople')}</p>}
        {data.ranking.map((r, i) => (
          <div className="tm-rk" key={r.id}>
            <span className="tm-rk-n">{i + 1}</span>
            <div className="tm-rk-main">
              <div>
                <button type="button" className="namelink" onClick={() => onOpenEmployee && onOpenEmployee(r.id)}><bdi>{r.name}</bdi></button>
                {i === 0 && r.commitment >= GOOD && <span className="pill ok"> {t('ot.empOfMonth')}</span>}
              </div>
              <div className="muted small">
                {t('ot.colCommit')} <span className={`pill ${r.commitment >= GOOD ? 'ok' : r.commitment >= AVERAGE ? 'warn' : 'bad'}`}>{LRI}{r.commitment}%{PDI}</span>
                {' · '}{t('ot.colAttend')} {LRI}{r.attendance}%{PDI}
              </div>
            </div>
            {anyBonus && (
              <div className="tm-rk-end">
                {r.suggestedBonus > 0 && <strong><bdi>{r.suggestedBonus} {cur}</bdi></strong>}
                {r.suggestedBonus > 0 && (r.granted
                  ? <span className="pill ok">{t('ot.granted')}</span>
                  : <button type="button" className="btn small" disabled={busy} onClick={() => grant(r)}>{t('ot.grant')}</button>)}
              </div>
            )}
          </div>
        ))}
        {!anyBonus && <p className="muted small">{L('محدش وصل لحد البونص هذا الشهر.', 'Nobody reached a bonus level this month.')}</p>}
        {rule && <p className="muted small">{t('ot.rule')}: <bdi>{rule}</bdi></p>}
      </details>
    </div>
  );
}