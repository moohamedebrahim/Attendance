import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import '../styles-or.css';
import '../styles-adj.css';

const PILL = { pending: 'warn', approved: 'ok', rejected: 'bad', cancelled: 'grey' };
const LRI = '\u2066';
const FSI = '\u2068';
const PDI = '\u2069';

const monthKeyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

function lastMonths(n) {
  const out = [];
  const now = new Date();
  for (let i = 0; i < n; i += 1) out.push(monthKeyOf(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  return out;
}

function monthLabel(key, locale) {
  const m = /^(\d{4})-(\d{2})$/.exec(key || '');
  if (!m) return key || '';
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

const dmy = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

const initial = (name) => (name || '?').trim().charAt(0).toUpperCase();

// Manager: propose a bonus / deduction and follow it. Owner: add one directly, decide the waiting ones, and look back.
export default function Adjustments({ isOwner }) {
  const { t, locale, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const months = useMemo(() => lastMonths(3), []);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [employeeId, setEmployeeId] = useState('');
  const [type, setType] = useState('bonus');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [month, setMonth] = useState(months[0]);
  const [point, setPoint] = useState(''); // '' | green | red | black (owner only)
  const [review, setReview] = useState(false); // the owner looks at the summary before saving
  const [notes, setNotes] = useState({});
  const [tab, setTab] = useState(null);
  const [status, setStatus] = useState(isOwner ? 'approved' : 'pending'); // the filter of the history
  const [fMonth, setFMonth] = useState('');
  const [fEmp, setFEmp] = useState('');
  const [revoking, setRevoking] = useState(null); // id of the approved one the owner is cancelling
  const [revokeNote, setRevokeNote] = useState('');

  const load = useCallback(() => api.get('/adjustments')
    .then((d) => { setData(d); setError(''); })
    .catch((e) => setError(localizeError(e.message))), []);
  useEffect(() => { load(); }, [load]);

  if (!data) {
    return error
      ? (
        <section className="card">
          <div className="error" role="alert">{error}</div>
          <button type="button" className="btn small secondary" onClick={load}>{L('حاول تاني', 'Try again')}</button>
        </section>
      )
      : <p className="muted">{t('common.loading')}</p>;
  }

  const members = data.members;
  const max = data.max || null;
  const items = data.items;
  const picked = members.find((m) => m.id === employeeId);
  const amountNum = Number(amount);
  const valid = Boolean(employeeId) && Number.isInteger(amountNum) && amountNum >= 1 && (!max || amountNum <= max) && reason.trim().length >= 3;
  const sign = type === 'bonus' ? '+' : '−';
  const pointText = { green: L('نقطة خضرا', 'a green point'), red: L('نقطة حمرا', 'a red point'), black: L('نقطة سودا', 'a black point') };

  const waiting = items.filter((a) => a.status === 'pending');
  const cur = tab || (isOwner ? (waiting.length > 0 ? 'requests' : 'new') : 'new');

  // changing anything in the form closes the summary
  const edit = (setter) => (v) => { setter(v); setReview(false); };

  async function submit(e) {
    e.preventDefault();
    if (!valid) return;
    if (isOwner && !review) { setReview(true); return; }
    setError('');
    setOk('');
    setBusy(true);
    try {
      const body = { employeeId, type, amount: amountNum, reason: reason.trim(), month };
      if (isOwner && point) body.point = point;
      await api.post('/adjustments', body);
      setOk(isOwner ? L('تم التسجيل.', 'Saved.') : L('اتبعت للمالك وهيظهر في "مستني".', 'Sent to the owner. It shows under "Waiting".'));
      setEmployeeId('');
      setAmount('');
      setReason('');
      setPoint('');
      setReview(false);
      if (!isOwner) { setStatus('pending'); setTab('mine'); }
      load();
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  async function act(path, body, okMsg) {
    setError('');
    setOk('');
    try {
      await api.post(path, body);
      if (okMsg) setOk(okMsg);
      load();
      return true;
    } catch (err) {
      setError(localizeError(err.message));
      return false;
    }
  }

  function reject(a) {
    const note = (notes[a.id] || '').trim();
    if (note.length < 3) {
      setError(L('اكتب سبب الرفض قبل ما ترفض.', 'Write a reason before rejecting.'));
      return;
    }
    act(`/adjustments/${a.id}/decision`, { decision: 'rejected', note }, L('تم الرفض.', 'Rejected.'));
  }

  async function revoke(a) {
    const note = revokeNote.trim();
    if (note.length < 3) {
      setError(L('اكتب سبب الإلغاء.', 'Write the reason for cancelling.'));
      return;
    }
    if (await act(`/adjustments/${a.id}/cancel`, { note }, L('اتلغت التسوية.', 'The adjustment was cancelled.'))) {
      setRevoking(null);
      setRevokeNote('');
    }
  }

  const amountView = (a) => (
    <span className={`ad-amount ${a.type === 'bonus' ? 'ok-text' : 'bad-text'}`}>
      <bdi>{a.type === 'bonus' ? '+' : '−'}{a.amount} {t('adj.currency')}</bdi>
    </span>
  );

  const info = (a) => (
    <div className="ad-body">
      <div className="ad-top">
        <strong><bdi>{a.user ? a.user.name : ''}</bdi></strong>
        {amountView(a)}
      </div>
      <div className="muted small">
        {t(`adj.${a.type}`)} · {monthLabel(a.month, locale)}
        {isOwner && a.createdBy ? ` · ${t('adj.by', { name: a.createdBy.name })}` : ''}
        {a.createdAt ? ` · ${LRI}${dmy(a.createdAt)}${PDI}` : ''}
      </div>
      <p className="ad-reason">
        {a.point && <span className={`ad-pt ${a.point}`} title={pointText[a.point]} aria-label={pointText[a.point]} />}
        {FSI}{a.reason}{PDI}
      </p>
      {a.decisionNote && (
        <p className="ad-note">
          <span className="ad-label">{a.status === 'cancelled' ? L('سبب الإلغاء', 'Cancel reason') : L('رد المالك', "Owner's note")}:</span> {FSI}{a.decisionNote}{PDI}
        </p>
      )}
    </div>
  );

  // ---------- the form ----------
  const form = (
    <section className="card ad-form">
      <h2>{t('adj.new')}</h2>
      <p className="muted small">{isOwner ? t('adj.hintOwner') : t('adj.hintManager')}</p>
      <form onSubmit={submit}>
        <label htmlFor="adj-emp">{t('adj.employee')}</label>
        <select id="adj-emp" value={employeeId} onChange={(e) => edit(setEmployeeId)(e.target.value)}>
          <option value="">{t('adj.choose')}</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>

        <label>{t('adj.type')}</label>
        <div className="ad-type" role="group">
          <button type="button" className={`ad-t bonus${type === 'bonus' ? ' on' : ''}`} aria-pressed={type === 'bonus'} onClick={() => edit(setType)('bonus')}>+ {t('adj.bonus')}</button>
          <button type="button" className={`ad-t deduct${type === 'deduction' ? ' on' : ''}`} aria-pressed={type === 'deduction'} onClick={() => edit(setType)('deduction')}>− {t('adj.deduction')}</button>
        </div>

        <div className="row">
          <div>
            <label htmlFor="adj-amount">{t('adj.amount')} ({t('adj.currency')})</label>
            <input id="adj-amount" type="number" inputMode="numeric" min="1" step="1" max={max || undefined} value={amount} onChange={(e) => edit(setAmount)(e.target.value)} />
            {max && <div className="muted small">{L(`الحد الأقصى ${max}`, `Max ${max}`)}</div>}
          </div>
          <div>
            <label htmlFor="adj-month">{L('الشهر', 'Month')}</label>
            <select id="adj-month" value={month} onChange={(e) => edit(setMonth)(e.target.value)}>
              {months.map((m) => <option key={m} value={m}>{monthLabel(m, locale)}</option>)}
            </select>
          </div>
        </div>

        <label htmlFor="adj-reason">{t('adj.reason')}</label>
        <input id="adj-reason" value={reason} onChange={(e) => edit(setReason)(e.target.value)} maxLength={300} />
        <div className="muted small ad-count">{LRI}{reason.length}/300{PDI}</div>

        {isOwner && (
          <>
            <label>{L('نقطة مع التسوية (اختياري)', 'A point with it (optional)')}</label>
            <div className="ad-pts" role="group">
              {[['', L('بدون', 'None')], ['green', L('خضرا', 'Green')], ['red', L('حمرا', 'Red')], ['black', L('سودا', 'Black')]].map(([key, label]) => (
                <button key={key || 'none'} type="button" className={`ad-p${point === key ? ' on' : ''}`} aria-pressed={point === key} onClick={() => edit(setPoint)(key)}>
                  {key && <span className={`ad-pt ${key}`} aria-hidden="true" />}{label}
                </button>
              ))}
            </div>
          </>
        )}

        {valid && !review && (
          <div className={`ad-preview ${type === 'bonus' ? 'good' : 'bad'}`}>
            {L('هيتسجل', 'Will be recorded')}: <b>{t(`adj.${type}`)} <bdi>{sign}{amountNum} {t('adj.currency')}</bdi></b> {L('لـ', 'for')} <bdi>{picked ? picked.name : ''}</bdi> {L('على', 'in')} {monthLabel(month, locale)}
            {isOwner && point ? <> {L('ومعاه', 'with')} {pointText[point]}</> : null}
          </div>
        )}

        {review && (
          <div className="ad-review" role="alertdialog" aria-label={L('تأكيد التسوية', 'Confirm the adjustment')}>
            <strong>{L('راجع قبل الحفظ', 'Check before saving')}</strong>
            <p>
              <bdi>{picked ? picked.name : ''}</bdi>: {t(`adj.${type}`)} <b><bdi>{sign}{amountNum} {t('adj.currency')}</bdi></b> · {monthLabel(month, locale)}
              {point ? <> · {pointText[point]}</> : null}
            </p>
            <p>{FSI}{reason.trim()}{PDI}</p>
            <p className="muted small">{L('هيتسجل على طول من غير موافقة تانية.', 'It is applied at once, with no second approval.')}</p>
            <div className="actions">
              <button className="btn ok" type="submit" disabled={busy}>{L('تأكيد وحفظ', 'Confirm and save')}</button>
              <button className="btn secondary" type="button" disabled={busy} onClick={() => setReview(false)}>{L('رجوع', 'Back')}</button>
            </div>
          </div>
        )}

        {!review && (
          <button className="btn" type="submit" disabled={busy || !valid}>{isOwner ? L('مراجعة', 'Review') : t('adj.sendOwner')}</button>
        )}
      </form>
    </section>
  );

  // ---------- the waiting requests (owner) ----------
  const requests = (
    <section className="card">
      <h2>{t('adj.waiting', { n: waiting.length })}</h2>
      {waiting.length === 0 && <p className="muted">{t('adj.none')}</p>}
      {waiting.map((a) => (
        <div key={a.id} className="ad-item">
          <div className="ad-av" aria-hidden="true">{initial(a.user && a.user.name)}</div>
          {info(a)}
          <div className="ad-decide">
            <input placeholder={L('سبب الرفض (مطلوب لو هترفض)', 'Reason (required to reject)')} value={notes[a.id] || ''} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} maxLength={300} />
            <div className="actions">
              <button type="button" className="btn small ok" onClick={() => act(`/adjustments/${a.id}/decision`, { decision: 'approved', note: (notes[a.id] || '').trim() }, L('تمت الموافقة.', 'Approved.'))}>{t('adj.approve')}</button>
              <button type="button" className="btn small danger" onClick={() => reject(a)}>{t('adj.reject')}</button>
            </div>
          </div>
        </div>
      ))}
    </section>
  );

  // ---------- the history ----------
  const monthsInData = [...new Set(items.map((a) => a.month))].sort().reverse();
  const base = items.filter((a) => (!fMonth || a.month === fMonth) && (!fEmp || (a.user && a.user.id === fEmp)));
  const groups = isOwner
    ? [['approved', L('اتوافق عليها', 'Approved'), base.filter((a) => a.status === 'approved')], ['rejected', L('مرفوضة وملغية', 'Rejected and cancelled'), base.filter((a) => a.status === 'rejected' || a.status === 'cancelled')]]
    : [['pending', L('مستني', 'Waiting'), base.filter((a) => a.status === 'pending')], ['approved', L('اتوافق عليها', 'Approved'), base.filter((a) => a.status === 'approved')], ['rejected', L('مرفوضة', 'Rejected'), base.filter((a) => a.status === 'rejected' || a.status === 'cancelled')]];
  const shown = (groups.find((x) => x[0] === status) || groups[0])[2];
  const showingApproved = (groups.find((x) => x[0] === status) || groups[0])[0] === 'approved';
  const sumOf = (kind) => shown.filter((a) => a.type === kind).reduce((s, a) => s + a.amount, 0);
  const plus = sumOf('bonus');
  const minus = sumOf('deduction');

  const history = (
    <section className="card">
      <h2>{isOwner ? t('adj.history') : L('طلباتي', 'My requests')}</h2>

      <div className="ad-filters">
        <select aria-label={L('الشهر', 'Month')} value={fMonth} onChange={(e) => setFMonth(e.target.value)}>
          <option value="">{L('كل الشهور', 'All months')}</option>
          {monthsInData.map((m) => <option key={m} value={m}>{monthLabel(m, locale)}</option>)}
        </select>
        {isOwner && (
          <select aria-label={t('adj.employee')} value={fEmp} onChange={(e) => setFEmp(e.target.value)}>
            <option value="">{L('كل الموظفين', 'All employees')}</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        )}
      </div>

      <div className="ad-tabs" role="tablist">
        {groups.map(([key, label, list]) => (
          <button key={key} type="button" role="tab" aria-selected={status === key} className={`ad-tab${status === key ? ' on' : ''}`} onClick={() => setStatus(key)}>
            {label}<span className="ad-count">{list.length}</span>
          </button>
        ))}
      </div>

      {showingApproved && shown.length > 0 && (
        <div className="ad-total">
          <span className="ok-text">{L('مكافآت', 'Bonuses')} <bdi>+{plus} {t('adj.currency')}</bdi></span>
          <span className="bad-text">{L('خصومات', 'Deductions')} <bdi>−{minus} {t('adj.currency')}</bdi></span>
          <span>{L('الصافي', 'Net')} <bdi>{plus - minus >= 0 ? '+' : '−'}{Math.abs(plus - minus)} {t('adj.currency')}</bdi></span>
        </div>
      )}

      {shown.length === 0 && <p className="muted ad-empty">{t('adj.none')}</p>}
      {shown.map((a) => (
        <div key={a.id} className="ad-item">
          <div className="ad-av" aria-hidden="true">{initial(a.user && a.user.name)}</div>
          {info(a)}
          <div className="ad-side">
            <span className={`pill ${PILL[a.status]}`}>{t(`adj.st.${a.status}`)}</span>
            {!isOwner && a.status === 'pending' && (
              <button type="button" className="btn small secondary" onClick={() => {
                if (window.confirm(L('إلغاء الطلب ده؟', 'Cancel this request?'))) act(`/adjustments/${a.id}/cancel`, undefined, L('تم إلغاء الطلب.', 'Request cancelled.'));
              }}>{t('adj.cancel')}</button>
            )}
            {isOwner && a.status === 'approved' && (
              <button type="button" className="btn small secondary" onClick={() => { setRevoking(revoking === a.id ? null : a.id); setRevokeNote(''); }}>
                {revoking === a.id ? L('إلغاء', 'Close') : L('إلغاء التسوية', 'Cancel it')}
              </button>
            )}
          </div>
          {isOwner && revoking === a.id && (
            <div className="ad-decide">
              <input placeholder={L('سبب الإلغاء (مطلوب)', 'Reason for cancelling (required)')} value={revokeNote} onChange={(e) => setRevokeNote(e.target.value)} maxLength={300} />
              <div className="actions">
                <button type="button" className="btn small danger" onClick={() => revoke(a)}>{L('تأكيد الإلغاء', 'Confirm cancelling')}</button>
              </div>
              <p className="muted small">{L('التسوية بتفضل ظاهرة بحالة "ملغية" ومش بتتحسب في الراتب. مش بيتم لو الشهر مقفول.', 'It stays listed as cancelled and is not counted in the pay. Not possible when the month is closed.')}</p>
            </div>
          )}
        </div>
      ))}
    </section>
  );

  const topTabs = isOwner
    ? [['requests', L('طلبات المديرين', "Managers' requests"), waiting.length], ['new', L('إضافة', 'Add'), 0], ['history', L('السجل', 'History'), 0]]
    : [['new', L('طلب جديد', 'New request'), 0], ['mine', L('طلباتي', 'My requests'), waiting.length]];

  return (
    <div className="stack">
      <div className="or-kinds" role="tablist">
        {topTabs.map(([key, label, n]) => (
          <button key={key} type="button" role="tab" aria-selected={cur === key} className={`or-kind${cur === key ? ' on' : ''}`} onClick={() => { setTab(key); setError(''); setOk(''); }}>
            {label}
            {n > 0 && <span className="or-n">{n}</span>}
          </button>
        ))}
      </div>

      {error && <div className="error" role="alert">{error}</div>}
      {ok && <div className="notice" role="status">{ok}</div>}

      {cur === 'requests' && requests}
      {cur === 'new' && form}
      {(cur === 'history' || cur === 'mine') && history}
    </div>
  );
}