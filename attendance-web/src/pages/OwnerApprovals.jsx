import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import Stars from '../components/Stars.jsx';
import { StatusTabs, Empty, RequestRow } from '../components/ReqParts.jsx';
import { dayLabel } from '../lib/month.js';
import '../styles-req.css';

const SHOW = 10; // rows a tab shows before "show the rest"
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Owner: bonuses the managers asked for (pending / granted / refused) + a small log of what managers did without approval
export default function OwnerApprovals({ onChanged }) {
  const { t, locale, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('pending');
  const [all, setAll] = useState(false);
  const [notes, setNotes] = useState({});
  const cur = t('ot.cur');

  function load() {
    return api.get('/approvals').then((d) => { setData(d); setFailed(false); }).catch(() => setFailed(true));
  }
  useEffect(() => { load(); }, []);

  async function decide(id, decision) {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await api.post(`/ratings/${id}/bonus`, { decision, note: (notes[id] || '').trim() });
      setMessage(decision === 'approved' ? L('اتمنح البونص.', 'The bonus was granted.') : L('اتسجّل: من غير بونص.', 'Saved: no bonus.'));
      const c = { ...notes };
      delete c[id];
      setNotes(c);
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  if (failed) return <p className="error">{t('ap.error')}</p>;
  if (!data) return <p className="muted">{t('common.loading')}</p>;

  const when = (d) => (d ? new Date(d).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-GB') : '');
  const approved = data.decisions.filter((r) => r.status === 'approved');
  const rejected = data.decisions.filter((r) => r.status === 'rejected');
  const counts = { pending: data.pending.length, approved: approved.length, rejected: rejected.length };
  const rows = status === 'pending'
    ? [...data.pending].sort((a, b) => cmp(a.month, b.month))
    : [...(status === 'approved' ? approved : rejected)].sort((a, b) => cmp(b.at || '', a.at || ''));
  const shown = all ? rows : rows.slice(0, SHOW);

  return (
    <div className="stack">
      <section className="card">
        <h2>{L('بونص التقييمات', 'Rating bonuses')}</h2>
        <p className="muted small">{L('المديرين بيرشّحوا بونص مع التقييم، والقرار ليك.', 'Managers suggest a bonus with a rating. The decision is yours.')}</p>
        <StatusTabs value={status} onChange={(s) => { setStatus(s); setAll(false); }} counts={counts} />

        {error && <div className="error" role="alert">{error}</div>}
        {message && <div className="notice" role="status">{message}</div>}
        {rows.length === 0 && <Empty status={status} />}

        {shown.map((r) => (
          <RequestRow
            key={r.id}
            name={r.employee ? r.employee.name : '—'}
            status={status === 'pending' ? 'pending' : r.status}
            reason={status === 'pending' ? r.reason : undefined}
            decisionNote={status !== 'pending' ? r.note : undefined}
            meta={(
              <>
                <strong><bdi>{r.amount}</bdi> {cur}</strong>
                {' · '}{L('شهر', 'Month')} <bdi>{r.month}</bdi>
                {' · '}{L('رشّحه', 'Suggested by')} <bdi>{r.by ? r.by.name : '—'}</bdi>
                {status !== 'pending' && r.at && <> · <bdi>{when(r.at)}</bdi></>}
              </>
            )}
          >
            {status === 'pending' && (
              <>
                <div><Stars value={r.stars} /></div>
                <input
                  placeholder={L('ملاحظة للمدير (اختياري)', 'Note for the manager (optional)')}
                  value={notes[r.id] || ''}
                  maxLength={300}
                  onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                />
                <div className="actions">
                  <button type="button" className="btn small ok" disabled={busy} onClick={() => decide(r.id, 'approved')}>{L('امنح البونص', 'Grant the bonus')}</button>
                  <button type="button" className="btn small secondary" disabled={busy} onClick={() => decide(r.id, 'rejected')}>{L('من غير بونص', 'No bonus')}</button>
                </div>
              </>
            )}
          </RequestRow>
        ))}

        {rows.length > shown.length && (
          <button type="button" className="btn small secondary rq-more" onClick={() => setAll(true)}>
            {L('عرض الباقي', 'Show the rest')} ({rows.length - shown.length})
          </button>
        )}
      </section>

      {data.executed.length > 0 && (
        <details className="card oa-log">
          <summary>
            <strong>{L('تصحيحات اتنفذت من غير موافقتك', 'Corrections done without your approval')}</strong>
            {' '}<span className="pill grey">{data.executed.length}</span>
          </summary>
          <p className="muted small">{t('ap.executedHint')}</p>
          {data.executed.map((a) => (
            <div className="oa-row" key={a.id}>
              <div>
                <strong>{a.employee ? a.employee.name : '—'}</strong>{' '}
                <span className="muted small"><bdi>{dayLabel(a.date, locale)}</bdi></span>
                <div className="small">{t(`mv.${a.status}`)} · {a.reason}</div>
              </div>
              <div className="muted small oa-by">
                <bdi>{a.by ? a.by.name : '—'}</bdi>
                <br /><bdi>{when(a.at)}</bdi>
              </div>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}