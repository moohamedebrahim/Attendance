import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import LeaveRequests from './LeaveRequests.jsx';
import PermissionRequests from './PermissionRequests.jsx';
import LoanRequests from './LoanRequests.jsx';
import OwnerApprovals from './OwnerApprovals.jsx';
import RemoteApprovals from '../components/RemoteApprovals.jsx';
import '../styles-or.css';

// One page for everything the owner has to decide on: leaves, short permissions, loans, remote work and bonuses.
// `initial` (optional) is the kind to open first; otherwise the first kind that has something waiting.
export default function OwnerRequests({ initial }) {
  const { t, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [kind, setKind] = useState(initial || null);
  const [counts, setCounts] = useState(null);

  const refresh = useCallback(() => (
    Promise.all([
      api.get('/inbox').then((d) => d.pending).catch(() => ({})),
      api.get('/remote/team').catch(() => ({ pending: [], reports: [] })),
      api.get('/approvals').then((d) => d.pending.length).catch(() => 0),
    ]).then(([p, r, bonus]) => {
      const c = {
        leaves: p.leaves || 0,
        perms: p.permissions || 0,
        loans: p.loans || 0,
        remote: (r.pending || []).length + (r.reports || []).filter((x) => x.report && x.reviewStatus === 'pending').length,
        bonus,
      };
      setCounts(c);
      setKind((k) => k || (c.leaves ? 'leaves' : c.perms ? 'perms' : c.loans ? 'loans' : c.remote ? 'remote' : c.bonus ? 'bonus' : 'leaves'));
    })
  ), []);

  useEffect(() => { refresh(); }, [refresh]);

  if (!counts || !kind) return <p className="muted">{t('common.loading')}</p>;

  const kinds = [
    ['leaves', L('إجازات', 'Leaves')],
    ['perms', L('أذونات', 'Permissions')],
    ['loans', L('سلف', 'Advances')],
    ['remote', L('شغل من بره', 'Remote work')],
    ['bonus', L('بونص', 'Bonuses')],
  ];
  const total = counts.leaves + counts.perms + counts.loans + counts.remote + counts.bonus;

  return (
    <div className="stack">
      <div className="or-kinds" role="tablist">
        {kinds.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={kind === key}
            className={`or-kind${kind === key ? ' on' : ''}`}
            onClick={() => { setKind(key); refresh(); }}
          >
            {label}
            {counts[key] > 0 && <span className="or-n">{counts[key]}</span>}
          </button>
        ))}
      </div>

      {total === 0 && <div className="notice" role="status">✓ {L('مفيش حاجة مستنية قرارك دلوقتي.', 'Nothing is waiting for your decision.')}</div>}

      {kind === 'leaves' && <LeaveRequests key="leaves" onChanged={refresh} />}
      {kind === 'perms' && <PermissionRequests key="perms" onChanged={refresh} />}
      {kind === 'loans' && <LoanRequests key="loans" onChanged={refresh} />}
      {kind === 'bonus' && <OwnerApprovals key="bonus" onChanged={refresh} />}
      {kind === 'remote' && (
        <>
          {counts.remote === 0 && <p className="muted">{L('مفيش طلبات شغل من بره ولا إثباتات مستنية مراجعتك.', 'No remote-work requests or proofs are waiting for you.')}</p>}
          <RemoteApprovals key="remote" onChanged={refresh} />
        </>
      )}
    </div>
  );
}