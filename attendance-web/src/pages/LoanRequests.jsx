import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { StatusTabs, Empty, DecideBox, RequestRow } from '../components/ReqParts.jsx';
import '../styles-req.css';

const FILTERS = ['pending', 'approved', 'rejected'];
const SHOW = 10; // how many rows a tab shows before "show the rest"
const HEAVY = 40; // an installment above this share of the salary gets a warning
const LRI = '\u2066';
const PDI = '\u2069';
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Owner: salary advance requests
export default function LoanRequests({ onChanged }) {
  const { t, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [status, setStatus] = useState('pending');
  const [data, setData] = useState({ pending: [], approved: [], rejected: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);

  function load() {
    return Promise.all(FILTERS.map((f) => api.get(`/loans?status=${f}`)))
      .then(([p, a, r]) => {
        setData({ pending: p.loans, approved: a.loans, rejected: r.loans });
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
      await api.post(`/loans/${id}/decision`, { decision, note });
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const counts = { pending: data.pending.length, approved: data.approved.length, rejected: data.rejected.length };
  // waiting: the oldest request first. Done: the latest first.
  const list = [...data[status]].sort((a, b) => (status === 'pending' ? cmp(a.createdAt, b.createdAt) : cmp(b.createdAt, a.createdAt)));
  const shown = all ? list : list.slice(0, SHOW);
  const cur = t('adj.currency');

  return (
    <div className="stack">
      <section className="card">
        <h2>{t('dc.loansTitle')}</h2>
        <StatusTabs value={status} onChange={(f) => { setStatus(f); setAll(false); }} counts={counts} />

        {error && <div className="error" role="alert">{error}</div>}
        {loading && <p className="muted">{t('common.loading')}</p>}
        {!loading && list.length === 0 && <Empty status={status} />}

        {shown.map((l) => {
          const pct = l.salary > 0 ? Math.round((l.monthlyAmount / l.salary) * 100) : null;
          return (
            <RequestRow
              key={l.id}
              name={l.user ? l.user.name : t('rq.unknown')}
              status={l.status}
              reason={l.reason}
              decisionNote={l.decisionNote}
              meta={(
                <>
                  <strong>{t('dc.loanLine', { amount: l.amount, months: l.months })}</strong>
                  {' · '}{L('القسط', 'Installment')} <bdi>{l.monthlyAmount}</bdi> {cur}
                  {pct !== null && <> · {L('المرتب', 'Salary')} <bdi>{l.salary}</bdi> ({LRI}{pct}%{PDI})</>}
                  {l.status === 'approved' && l.startMonth && <> · {L('بداية الخصم', 'Starts')} <bdi>{l.startMonth}</bdi></>}
                </>
              )}
            >
              {l.status === 'pending' && pct !== null && pct >= HEAVY && (
                <p className="small bad-text">{L(`القسط ${pct}% من المرتب، وده عالي.`, `The installment is ${pct}% of the salary, which is high.`)}</p>
              )}
              {l.status === 'pending' && (
                <DecideBox busy={busy} onDecide={(decision, note) => decide(l.id, decision, note)} />
              )}
            </RequestRow>
          );
        })}

        {list.length > shown.length && (
          <button type="button" className="btn small secondary rq-more" onClick={() => setAll(true)}>
            {L('عرض الباقي', 'Show the rest')} ({list.length - shown.length})
          </button>
        )}
      </section>
    </div>
  );
}