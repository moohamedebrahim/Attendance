import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import { dayLabel, currentMonth, shiftMonth, monthLabel } from '../lib/month.js';
import Objections from './Objections.jsx';
import '../styles-or.css';
import '../styles-an.css';
import '../styles-dd.css';
import '../styles-dx.css';

const SHOW = 10; // rows shown before "show the rest"

// Owner: objections to deductions + the automatic deductions of a month
export default function OwnerDeductions() {
  const { t, locale, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [tab, setTab] = useState('objections');
  const [waiting, setWaiting] = useState(0);
  const [month, setMonth] = useState(currentMonth());
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null); // id of the deduction whose cancel is being confirmed
  const [reason, setReason] = useState('');
  const [all, setAll] = useState(false);
  const thisMonth = currentMonth();
  const cur = t('ot.cur');

  // how many objections wait for the owner (for the badge on the first tab)
  useEffect(() => {
    api.get('/inbox').then((d) => setWaiting((d.pending && d.pending.objections) || 0)).catch(() => {});
  }, [tab]);

  function load() {
    setError('');
    return api.get(`/deductions?month=${month}`)
      .then((d) => setItems(d.items))
      .catch((err) => setError(localizeError(err.message)));
  }
  useEffect(() => { setItems(null); setConfirm(null); setReason(''); setAll(false); load(); }, [month]); // eslint-disable-line react-hooks/exhaustive-deps

  async function cancel(id) {
    setError('');
    setBusy(true);
    try {
      await api.post(`/deductions/${id}/cancel`, { reason: reason.trim() });
      setConfirm(null);
      setReason('');
      await load();
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  const describe = (r) => (r.status === 'very_late'
    ? t('ded.veryLate', { n: r.lateMinutes })
    : t('ded.late', { n: r.lateMinutes }));

  const list = items ? [...items].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) : [];
  const shown = all ? list : list.slice(0, SHOW);
  const active = list.filter((r) => !r.cancelled);
  const cancelledCount = list.length - active.length;
  const total = active.reduce((s, r) => s + (r.amount || 0), 0);
  const people = new Set(active.map((r) => r.name)).size;
  const reasonOk = reason.trim().length >= 3;

  return (
    <div className="stack">
      <div className="or-kinds" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'objections'} className={`or-kind${tab === 'objections' ? ' on' : ''}`} onClick={() => setTab('objections')}>
          {L('الاعتراضات', 'Objections')}
          {waiting > 0 && <span className="or-n">{waiting}</span>}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'deductions'} className={`or-kind${tab === 'deductions' ? ' on' : ''}`} onClick={() => setTab('deductions')}>
          {L('خصومات الشهر', 'Month deductions')}
        </button>
      </div>

      {tab === 'objections' && <Objections path="/objections" isOwner />}

      {tab === 'deductions' && (
        <section className="card">
          <div className="an-head">
            <h2>{t('ded.current')}</h2>
            <div className="an-nav">
              <button type="button" aria-label={t('dash.prev')} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
              <span className="an-month">{monthLabel(month, locale)}</span>
              <button type="button" aria-label={t('dash.next')} disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
            </div>
          </div>

          {error && <div className="error" role="alert">{error}</div>}
          {!items && !error && <p className="muted">{t('common.loading')}</p>}
          {items && list.length === 0 && <p className="muted">✓ {t('ded.none')}</p>}

          {items && list.length > 0 && (
            <p className="dd-sum">
              {L('إجمالي الخصومات', 'Total deductions')}: <strong dir="ltr"><bdi>{total}</bdi></strong> {cur}
              {' · '}{L('على', 'for')} <bdi>{people}</bdi> {L('موظف', 'people')}
              {cancelledCount > 0 && <> {' · '}{L('الملغي', 'Cancelled')}: <bdi>{cancelledCount}</bdi></>}
            </p>
          )}

          {shown.map((r) => (
            <div key={r.id}>
              <div className={`dd-row${r.cancelled ? ' dx-cancelled' : ''}`}>
                <span className="dd-av" aria-hidden="true">{(r.name || '?').trim().charAt(0).toUpperCase()}</span>
                <div className="dd-main">
                  <strong>{r.name}</strong>
                  <div className="small">{describe(r)}</div>
                  <div className="muted small"><bdi>{dayLabel(r.date, locale)}</bdi></div>
                </div>
                <div className="dd-side">
                  {r.cancelled ? (
                    <>
                      <span className="pill grey">{L('ملغي', 'Cancelled')}</span>
                      {r.amount > 0 && <span className="muted dx-strike"><bdi dir="ltr">−{r.amount}</bdi> {cur}</span>}
                    </>
                  ) : (
                    <>
                      <span className="bad-text dd-amt"><bdi dir="ltr">−{r.amount}</bdi> {cur}</span>
                      {confirm !== r.id && (
                        <button type="button" className="btn small secondary" disabled={busy} onClick={() => { setConfirm(r.id); setReason(''); setError(''); }}>{t('ded.cancel')}</button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {r.cancelled && (
                <p className="muted small dx-reason">
                  {r.reason
                    ? <>{L('سبب الإلغاء', 'Reason')}: <bdi>{r.reason}</bdi>{r.by && <> · <bdi>{r.by}</bdi></>}</>
                    : L('اتلغى قبل ما الأسباب تتسجّل.', 'Cancelled before reasons were recorded.')}
                </p>
              )}

              {confirm === r.id && !r.cancelled && (
                <div className="dx-panel">
                  <p className="small">{L('الخصم هيتلغي من المرتب، ويفضل ظاهر هنا بالسبب.', 'The deduction is removed from the salary and stays listed here with the reason.')}</p>
                  <label htmlFor={`dx-${r.id}`}>{L('سبب الإلغاء (مطلوب)', 'Reason (required)')}</label>
                  <textarea id={`dx-${r.id}`} dir="auto" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
                  <div className="actions">
                    <button type="button" className="btn small danger" disabled={busy || !reasonOk} onClick={() => cancel(r.id)}>{L('أيوه، ألغِ الخصم', 'Yes, cancel it')}</button>
                    <button type="button" className="btn small secondary" disabled={busy} onClick={() => { setConfirm(null); setReason(''); }}>{L('لأ', 'No')}</button>
                  </div>
                </div>
              )}
            </div>
          ))}

          {list.length > shown.length && (
            <button type="button" className="btn small secondary dd-more" onClick={() => setAll(true)}>
              {L('عرض الباقي', 'Show the rest')} ({list.length - shown.length})
            </button>
          )}
        </section>
      )}
    </div>
  );
}