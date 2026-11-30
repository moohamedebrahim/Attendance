import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { currentMonth, shiftMonth } from '../lib/month.js';
import { localizeError } from '../lib/errors.js';

const pad = (n) => String(n).padStart(2, '0');
// A date key (YYYY-MM-DD) for today plus some days
function localDay(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// "2026-10-22" -> "22/10/2026"
const fmt = (key) => {
  if (!key) return '';
  const [y, m, d] = String(key).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};
// Keep numbers in one piece inside Arabic text (LRI) and free text in its own direction (FSI)
const lri = (s) => `\u2066${s}\u2069`;
const fsi = (s) => `\u2068${s}\u2069`;

const KINDS = {
  leave: { ar: 'إجازة', en: 'Leave', path: 'leaves' },
  permission: { ar: 'إذن', en: 'Permission', path: 'permissions' },
  correction: { ar: 'تصحيح حضور', en: 'Attendance fix', path: 'corrections/requests' },
  loan: { ar: 'سلفة', en: 'Loan', path: 'loans' },
  objection: { ar: 'اعتراض', en: 'Objection', path: 'objections' },
};
const TABS = ['leave', 'permission', 'correction', 'loan', 'objection'];
const PENDING = ['pending', 'pending_manager', 'pending_owner'];
const PILL = { pending: 'warn', pending_manager: 'warn', pending_owner: 'warn', approved: 'ok', rejected: 'bad', cancelled: 'grey' };
const SHOWN = 5;

// A 24-hour time box: type 1430 and it becomes 14:30
function TimeInput({ id, value, onChange, required }) {
  function handle(e) {
    let d = e.target.value.replace(/\D/g, '').slice(0, 4);
    if (d.length > 2) d = `${d.slice(0, 2)}:${d.slice(2)}`;
    onChange(d);
  }
  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      dir="ltr"
      placeholder="HH:MM"
      maxLength={5}
      pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
      title="HH:MM"
      autoComplete="off"
      value={value}
      onChange={handle}
      required={required}
    />
  );
}

// The leave balance card (the same card as before)
function LeaveBalance({ refresh }) {
  const { t } = useI18n();
  const [balance, setBalance] = useState(null);
  useEffect(() => {
    api.get('/leaves/balance').then(setBalance).catch(() => {});
  }, [refresh]);
  if (!balance) return null;
  return (
    <div className="card wide">
      <h2>{t('my.leave.balance', { year: balance.year })}</h2>
      <div className="totals">
        <div><span>{t('my.leave.perYear')}</span><strong>{balance.allowance}</strong></div>
        <div><span>{t('my.leave.taken')}</span><strong>{balance.used}</strong></div>
        <div><span>{t('my.leave.waiting')}</span><strong>{balance.pending}</strong></div>
        <div><span>{t('my.leave.left')}</span><strong className={balance.remaining < 0 ? 'bad-text' : 'ok-text'}>{balance.remaining}</strong></div>
      </div>
    </div>
  );
}

function LeaveForm({ onSent }) {
  const { t } = useI18n();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError(''); setDone(false); setBusy(true);
    try {
      const body = { startDate, reason };
      if (endDate) body.endDate = endDate;
      await api.post('/leaves', body);
      setStartDate(''); setEndDate(''); setReason(''); setDone(true);
      onSent();
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="req-form" onSubmit={submit}>
      <div className="row">
        <div>
          <label htmlFor="from">{t('my.from')}</label>
          <input id="from" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
        </div>
        <div>
          <label htmlFor="to">{t('my.leave.toOptional')}</label>
          <input id="to" type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </div>
      <label htmlFor="reason">{t('my.reason')}</label>
      <textarea id="reason" className="fb-text" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required />
      {error && <div className="error" role="alert">{error}</div>}
      {done && <div className="notice" role="status">{t('rq.sent')}</div>}
      <button className="btn" type="submit" disabled={busy}>{t('my.send')}</button>
    </form>
  );
}

function PermissionForm({ usage, onSent }) {
  const { t } = useI18n();
  const [date, setDate] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError(''); setDone(false); setBusy(true);
    try {
      await api.post('/permissions', { date, from, to, reason });
      setDate(''); setFrom(''); setTo(''); setReason(''); setDone(true);
      onSent();
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="req-form" onSubmit={submit}>
      <p className="muted small">{t('my.perm.hint')}</p>
      {usage && <p className="muted small">{t('my.perm.used', usage)}</p>}
      <label htmlFor="pdate">{t('my.date')}</label>
      <input id="pdate" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      <div className="row">
        <div>
          <label htmlFor="pfrom">{t('my.from')}</label>
          <TimeInput id="pfrom" value={from} onChange={setFrom} required />
        </div>
        <div>
          <label htmlFor="pto">{t('my.to')}</label>
          <TimeInput id="pto" value={to} onChange={setTo} required />
        </div>
      </div>
      <label htmlFor="preason">{t('my.reason')}</label>
      <textarea id="preason" className="fb-text" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required />
      {error && <div className="error" role="alert">{error}</div>}
      {done && <div className="notice" role="status">{t('rq.sent')}</div>}
      <button className="btn" type="submit" disabled={busy}>{t('my.send')}</button>
    </form>
  );
}

function CorrectionForm({ onSent }) {
  const { t } = useI18n();
  const today = useMemo(() => localDay(0), []);
  const oldest = useMemo(() => localDay(-14), []);
  const [date, setDate] = useState(today);
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError(''); setDone(false); setBusy(true);
    try {
      const body = { date, checkIn, reason };
      if (checkOut) body.checkOut = checkOut;
      await api.post('/corrections/requests', body);
      setCheckIn(''); setCheckOut(''); setReason(''); setDone(true);
      onSent();
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="req-form" onSubmit={submit}>
      <p className="muted small">{t('rq.corrHint')}</p>
      <label htmlFor="corr-date">{t('rq.corrDate')}</label>
      <input id="corr-date" type="date" value={date} min={oldest} max={today} onChange={(e) => setDate(e.target.value)} required />
      <div className="row">
        <div>
          <label htmlFor="corr-in">{t('rq.corrIn')}</label>
          <TimeInput id="corr-in" value={checkIn} onChange={setCheckIn} required />
        </div>
        <div>
          <label htmlFor="corr-out">{t('rq.corrOut')}</label>
          <TimeInput id="corr-out" value={checkOut} onChange={setCheckOut} />
        </div>
      </div>
      <label htmlFor="corr-reason">{t('rq.corrReason')}</label>
      <textarea id="corr-reason" className="fb-text" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={300} />
      {error && <div className="error" role="alert">{error}</div>}
      {done && <div className="notice" role="status">{t('rq.sent')}</div>}
      <button className="btn" type="submit" disabled={busy}>{t('rq.submit')}</button>
    </form>
  );
}

function LoanForm({ onSent }) {
  const { t } = useI18n();
  const [amount, setAmount] = useState('');
  const [months, setMonths] = useState(2);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError(''); setDone(false); setBusy(true);
    try {
      await api.post('/loans', { amount: Number(amount), months: Number(months), reason });
      setAmount(''); setReason(''); setDone(true);
      onSent();
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="req-form" onSubmit={submit}>
      <p className="muted small">{t('rq.loanHint')}</p>
      <div className="row">
        <div>
          <label htmlFor="loan-amount">{t('rq.loanAmount')}</label>
          <input id="loan-amount" type="number" min="1" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </div>
        <div>
          <label htmlFor="loan-months">{t('rq.loanMonths')}</label>
          <select id="loan-months" value={months} onChange={(e) => setMonths(e.target.value)}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
      </div>
      <label htmlFor="loan-reason">{t('rq.loanReason')}</label>
      <textarea id="loan-reason" className="fb-text" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={300} />
      {error && <div className="error" role="alert">{error}</div>}
      {done && <div className="notice" role="status">{t('rq.sent')}</div>}
      <button className="btn" type="submit" disabled={busy}>{t('rq.submit')}</button>
    </form>
  );
}

function ObjectionForm({ onSent }) {
  const { t } = useI18n();
  const thisMonth = useMemo(() => currentMonth(), []);
  const [options, setOptions] = useState(null);
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    Promise.all([
      api.get(`/attendance/month?month=${thisMonth}`),
      api.get(`/attendance/month?month=${shiftMonth(thisMonth, -1)}`),
      api.get('/objections/mine'),
    ]).then(([a, b, mine]) => {
      const taken = new Set(mine.objections.filter((o) => ['pending_manager', 'pending_owner', 'approved'].includes(o.status)).map((o) => o.date));
      const rows = [...b.days, ...a.days].filter((d) => d.deduction > 0 && !d.cancelled && !taken.has(d.date)).reverse();
      setOptions(rows);
      setDate(rows[0] ? rows[0].date : '');
    }).catch((e) => setError(localizeError(e.message)));
  }, [thisMonth]);

  useEffect(() => { load(); }, [load]);

  async function submit(e) {
    e.preventDefault();
    setError(''); setDone(false); setBusy(true);
    try {
      await api.post('/objections', { date, reason });
      setReason(''); setDone(true);
      load(); onSent();
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="req-form" onSubmit={submit}>
      <p className="muted small">{t('rq.objHint')}</p>
      {options && options.length === 0 ? <p className="muted">{t('rq.objNone')}</p> : (
        <>
          <label htmlFor="obj-day">{t('rq.objPick')}</label>
          <select id="obj-day" value={date} onChange={(e) => setDate(e.target.value)} required>
            {(options || []).map((d) => {
              const day = lri(fmt(d.date));
              return (
                <option key={d.date} value={d.date}>
                  {d.status === 'absent'
                    ? t('rq.objAbsent', { date: day, amount: d.deduction })
                    : t('rq.objOption', { date: day, n: d.lateMinutes, amount: d.deduction })}
                </option>
              );
            })}
          </select>
          <label htmlFor="obj-reason">{t('rq.objReason')}</label>
          <textarea id="obj-reason" className="fb-text" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={300} />
          {error && <div className="error" role="alert">{error}</div>}
          {done && <div className="notice" role="status">{t('rq.sent')}</div>}
          <button className="btn" type="submit" disabled={busy || !date}>{t('rq.submit')}</button>
        </>
      )}
      {options && options.length === 0 && error && <div className="error" role="alert">{error}</div>}
    </form>
  );
}

export default function EmpRequests() {
  const { t, lang } = useI18n();
  const ar = lang === 'ar';
  const [tab, setTab] = useState('leave');
  const [refresh, setRefresh] = useState(0);
  const [items, setItems] = useState(null);
  const [usage, setUsage] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(null); // the request that waits for "yes, cancel"

  const bump = () => setRefresh((n) => n + 1);

  const load = useCallback(() => {
    Promise.all([
      api.get('/leaves/mine'),
      api.get('/permissions/mine'),
      api.get('/objections/mine'),
      api.get('/loans/mine'),
      api.get('/corrections/requests/mine'),
    ]).then(([l, p, o, ln, c]) => {
      setUsage({ month: p.month, used: p.used, max: p.max });
      const all = [
        ...l.leaves.map((x) => ({ kind: 'leave', id: x.id, at: x.createdAt || x.startDate || '', status: x.status, raw: x })),
        ...p.permissions.map((x) => ({ kind: 'permission', id: x.id, at: x.createdAt || x.date || '', status: x.status, raw: x })),
        ...o.objections.map((x) => ({ kind: 'objection', id: x.id, at: x.createdAt || x.date || '', status: x.status, raw: x })),
        ...ln.loans.map((x) => ({ kind: 'loan', id: x.id, at: x.createdAt || '', status: x.status, raw: x })),
        ...c.requests.map((x) => ({ kind: 'correction', id: x.id, at: x.createdAt || x.date || '', status: x.status, raw: x })),
      ].sort((a, b) => (a.at < b.at ? 1 : -1));
      setItems(all);
      api.post('/corrections/requests/seen').catch(() => {});
    }).catch((e) => setError(localizeError(e.message)));
  }, []);

  useEffect(() => { load(); }, [load, refresh]);

  async function cancel(item) {
    setError('');
    setBusy(true);
    try {
      await api.post(`/${KINDS[item.kind].path}/${item.id}/cancel`);
      bump();
    } catch (e) {
      setError(localizeError(e.message));
    } finally {
      setConfirming(null);
      setBusy(false);
    }
  }

  // main line, small line and the owner's / manager's note of one request
  function describe(it) {
    const x = it.raw;
    const join = (...parts) => parts.filter(Boolean).join(' · ');
    if (it.kind === 'leave') {
      const range = x.endDate && x.endDate !== x.startDate ? `${fmt(x.startDate)} – ${fmt(x.endDate)}` : fmt(x.startDate);
      return {
        main: lri(range),
        sub: join(t('my.leave.days', { n: x.days }), x.reason && fsi(x.reason)),
        note: x.decisionNote ? t('my.leave.ownerNote', { note: fsi(x.decisionNote) }) : '',
      };
    }
    if (it.kind === 'permission') {
      return {
        main: lri(`${fmt(x.date)} · ${x.from}–${x.to}`),
        sub: join(t('my.perm.minutes', { n: x.minutes }), x.reason && fsi(x.reason)),
        note: x.decisionNote ? t('my.perm.note', { note: fsi(x.decisionNote) }) : '',
      };
    }
    if (it.kind === 'objection') {
      return {
        main: t('rq.objLine', { date: lri(fmt(x.date)) }),
        sub: x.reason ? fsi(x.reason) : '',
        note: (x.decisionNote || x.managerNote) ? fsi(x.decisionNote || x.managerNote) : '',
      };
    }
    if (it.kind === 'loan') {
      return {
        main: t('rq.loanLine', { amount: x.amount, months: x.months }),
        sub: x.reason ? fsi(x.reason) : '',
        note: x.decisionNote ? fsi(x.decisionNote) : '',
      };
    }
    return {
      main: t('rq.corrLine', { date: lri(fmt(x.date)), times: lri(x.checkOut ? `${x.checkIn} – ${x.checkOut}` : x.checkIn) }),
      sub: x.reason ? fsi(x.reason) : '',
      note: x.decisionNote ? fsi(x.decisionNote) : '',
    };
  }

  const statusLabel = (it) => (it.kind === 'leave' || it.kind === 'permission' ? t(`my.status.${it.status}`) : t(`st.${it.status}`));

  const FILTERS = [
    ['all', ar ? 'الكل' : 'All'],
    ['waiting', ar ? 'تحت المراجعة' : 'Waiting'],
    ['approved', ar ? 'اتقبل' : 'Approved'],
    ['rejected', ar ? 'اترفض' : 'Rejected'],
  ];
  const matches = (it) => {
    if (filter === 'waiting') return PENDING.includes(it.status);
    if (filter === 'approved') return it.status === 'approved';
    if (filter === 'rejected') return it.status === 'rejected';
    return true;
  };
  const list = (items || []).filter(matches);
  const shown = showAll ? list : list.slice(0, SHOWN);

  return (
    <div className="requests-tab">
      <LeaveBalance refresh={refresh} />

      <section className="card wide">
        <div className="req-tabs" role="tablist">
          {TABS.map((k) => (
            <button key={k} type="button" role="tab" className="req-tab" aria-selected={tab === k} onClick={() => setTab(k)}>
              {KINDS[k][ar ? 'ar' : 'en']}
            </button>
          ))}
        </div>
        {tab === 'leave' && <LeaveForm onSent={bump} />}
        {tab === 'permission' && <PermissionForm usage={usage} onSent={bump} />}
        {tab === 'correction' && <CorrectionForm onSent={bump} />}
        {tab === 'loan' && <LoanForm onSent={bump} />}
        {tab === 'objection' && <ObjectionForm onSent={bump} />}
      </section>

      <section className="card wide">
        <h2>{t('rq.mine')}</h2>
        <div className="req-tabs req-filters" role="group">
          {FILTERS.map(([k, label]) => (
            <button key={k} type="button" className="req-tab" aria-selected={filter === k} onClick={() => { setFilter(k); setShowAll(false); }}>{label}</button>
          ))}
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        {items && list.length === 0 && <p className="muted">{t('rq.none')}</p>}
        {shown.map((it) => {
          const d = describe(it);
          return (
            <div key={`${it.kind}${it.id}`} className="req-row">
              <div className="req-main">
                <div>
                  <span className="pill grey">{KINDS[it.kind][ar ? 'ar' : 'en']}</span>{' '}
                  <strong>{d.main}</strong>
                </div>
                {d.sub && <div className="muted small">{d.sub}</div>}
                {d.note && <div className="muted small">{d.note}</div>}
              </div>
              <div className="line-end">
                <span className={`pill ${PILL[it.status] || ''}`}>{statusLabel(it)}</span>
                {PENDING.includes(it.status) && (
                  confirming === `${it.kind}${it.id}` ? (
                    <>
                      <span className="small">{ar ? 'تلغي الطلب ده؟' : 'Cancel this request?'}</span>
                      <button className="btn small danger" type="button" disabled={busy} onClick={() => cancel(it)}>{ar ? 'أيوه، الغي' : 'Yes, cancel'}</button>
                      <button className="btn small secondary" type="button" disabled={busy} onClick={() => setConfirming(null)}>{ar ? 'لأ' : 'No'}</button>
                    </>
                  ) : (
                    <button className="btn small secondary" type="button" disabled={busy} onClick={() => setConfirming(`${it.kind}${it.id}`)}>{t('rq.cancel')}</button>
                  )
                )}
              </div>
            </div>
          );
        })}
        {list.length > SHOWN && (
          <button className="linkbtn" type="button" onClick={() => setShowAll(!showAll)}>
            {showAll ? (ar ? 'عرض أقل' : 'Show less') : (ar ? `عرض الكل (${list.length})` : `Show all (${list.length})`)}
          </button>
        )}
      </section>
    </div>
  );
}