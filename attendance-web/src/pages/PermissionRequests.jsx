import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { StatusTabs, Empty, DecideBox, RequestRow, dmy } from '../components/ReqParts.jsx';
import '../styles-req.css';

const FILTERS = ['pending', 'approved', 'rejected'];
const SHOW = 10; // how many rows a tab shows before "show the rest"
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Used by the owner (everyone) and by a department manager (his team).
// The manager version passes path="/permissions/team" and a different title.
// onChanged (optional) is called after a request is approved or rejected.
export default function PermissionRequests({ path = '/permissions', title, onChanged }) {
  const { t, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [status, setStatus] = useState('pending');
  const [data, setData] = useState({ pending: [], approved: [], rejected: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);

  function load() {
    return Promise.all(FILTERS.map((f) => api.get(`${path}?status=${f}`)))
      .then(([p, a, r]) => {
        setData({ pending: p.permissions, approved: a.permissions, rejected: r.permissions });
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
      await api.post(`/permissions/${id}/decision`, { decision, note });
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const counts = { pending: data.pending.length, approved: data.approved.length, rejected: data.rejected.length };
  // waiting: the soonest first. Done: the latest first.
  const sortKey = (p) => `${p.date} ${p.from}`;
  const list = [...data[status]].sort((a, b) => (status === 'pending' ? cmp(sortKey(a), sortKey(b)) : cmp(sortKey(b), sortKey(a))));
  const shown = all ? list : list.slice(0, SHOW);

  return (
    <div className="stack">
      <section className="card">
        <h2>{title || t('rq.permsTitle')}</h2>
        <StatusTabs value={status} onChange={(f) => { setStatus(f); setAll(false); }} counts={counts} />

        {error && <div className="error" role="alert">{error}</div>}
        {loading && <p className="muted">{t('common.loading')}</p>}
        {!loading && list.length === 0 && <Empty status={status} />}

        {shown.map((p) => (
          <RequestRow
            key={p.id}
            name={p.user ? p.user.name : t('rq.unknown')}
            status={p.status}
            reason={p.reason}
            decisionNote={p.decisionNote}
            overlaps={p.overlaps}
            meta={(
              <>
                <bdi>{dmy(p.date)}</bdi>
                {' · '}
                <bdi>{p.from}–{p.to}</bdi>
                {' · '}
                <strong>{t('my.perm.minutes', { n: p.minutes })}</strong>
              </>
            )}
          >
            {p.status === 'pending' && (
              <DecideBox busy={busy} onDecide={(decision, note) => decide(p.id, decision, note)} />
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