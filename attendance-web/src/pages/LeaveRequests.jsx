import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { StatusTabs, Empty, DecideBox, RequestRow, dmy } from '../components/ReqParts.jsx';
import '../styles-req.css';

const FILTERS = ['pending', 'approved', 'rejected'];
const SHOW = 10; // how many rows a tab shows before "show the rest"
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Used by the owner (all requests) and by a department manager (his team's requests).
// The manager version passes path="/leaves/team" and a different title.
// onChanged (optional) is called after a request is approved or rejected.
export default function LeaveRequests({ path = '/leaves', title, onChanged }) {
  const { t, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [status, setStatus] = useState('pending');
  const [data, setData] = useState({ pending: [], approved: [], rejected: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [maxDays, setMaxDays] = useState(null); // manager only: the longest request he may decide
  const [all, setAll] = useState(false);

  function load() {
    return Promise.all(FILTERS.map((f) => api.get(`${path}?status=${f}`)))
      .then(([p, a, r]) => {
        setData({ pending: p.leaves, approved: a.leaves, rejected: r.leaves });
        setMaxDays(p.maxDays || null);
        setError('');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  async function decide(id, decision, note) {
    setError('');
    setBusy(true);
    try {
      await api.post(`/leaves/${id}/decision`, { decision, note });
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const counts = { pending: data.pending.length, approved: data.approved.length, rejected: data.rejected.length };
  // waiting: the soonest leave first. Done: the latest first.
  const list = [...data[status]].sort((a, b) => (status === 'pending' ? cmp(a.startDate, b.startDate) : cmp(b.startDate, a.startDate)));
  const shown = all ? list : list.slice(0, SHOW);

  return (
    <div className="stack">
      <section className="card">
        <h2>{title || t('rq.leavesTitle')}</h2>
        <StatusTabs value={status} onChange={(f) => { setStatus(f); setAll(false); }} counts={counts} />

        {error && <div className="error" role="alert">{error}</div>}
        {loading && <p className="muted">{t('common.loading')}</p>}
        {!loading && list.length === 0 && <Empty status={status} />}

        {shown.map((l) => (
          <RequestRow
            key={l.id}
            name={l.user ? l.user.name : t('rq.unknown')}
            status={l.status}
            reason={l.reason}
            decisionNote={l.decisionNote}
            overlaps={l.overlaps}
            meta={(
              <>
                {l.startDate === l.endDate
                  ? <bdi>{dmy(l.startDate)}</bdi>
                  : <>{L('من ', 'From ')}<bdi>{dmy(l.startDate)}</bdi>{L(' إلى ', ' to ')}<bdi>{dmy(l.endDate)}</bdi></>}
                {' · '}
                <strong>{t('my.leave.days', { n: l.days })}</strong>
              </>
            )}
          >
            {l.status === 'pending' && l.canDecide === false && (
              <p className="muted small">{t('rq.tooLong', { n: maxDays })}</p>
            )}
            {l.status === 'pending' && l.canDecide !== false && (
              <DecideBox busy={busy} onDecide={(decision, note) => decide(l.id, decision, note)} />
            )}
          </RequestRow>
        ))}

        {list.length > shown.length && (
          <button type="button" className="btn small secondary rq-more" onClick={() => setAll(true)}>
            {L('عرض الباقي', 'Show the rest')} ({list.length - shown.length})
          </button>
        )}
      </section>
    </div>
  );
}