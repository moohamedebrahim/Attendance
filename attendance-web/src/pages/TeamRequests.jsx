import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import LeaveRequests from './LeaveRequests.jsx';
import PermissionRequests from './PermissionRequests.jsx';
import RemoteApprovals from '../components/RemoteApprovals.jsx';
import '../styles-req.css';

// The manager's requests in one place: leaves and permissions, with a switch between them
export default function TeamRequests({ initial = 'leaves' }) {
  const { t, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [kind, setKind] = useState(initial); // 'leaves' | 'perms'
  const [pending, setPending] = useState({ leaves: 0, permissions: 0 });

  // How many of each are waiting, so the switch can show it
  function refresh() {
    return api.get('/inbox')
      .then((d) => setPending({ leaves: (d.pending && d.pending.leaves) || 0, permissions: (d.pending && d.pending.permissions) || 0 }))
      .catch(() => {});
  }

  useEffect(() => { refresh(); }, []);

  const kinds = [
    { key: 'leaves', label: L('إجازات', 'Leaves'), n: pending.leaves },
    { key: 'perms', label: L('أذونات', 'Permissions'), n: pending.permissions },
  ];

  return (
    <div className="stack">
      <div className="rq-kinds" role="tablist" aria-label={L('نوع الطلب', 'Request type')}>
        {kinds.map((k) => (
          <button
            key={k.key}
            type="button"
            role="tab"
            aria-selected={kind === k.key}
            className={`rq-kind ${k.n > 0 ? 'hot' : ''}`}
            onClick={() => setKind(k.key)}
          >
            {k.label}
            <span className="rq-count">{k.n}</span>
          </button>
        ))}
      </div>

      {kind === 'leaves' ? (
        <LeaveRequests path="/leaves/team" title={t('page.teamLeaves')} onChanged={refresh} />
      ) : (
        <>
          <RemoteApprovals />
          <PermissionRequests path="/permissions/team" title={t('page.teamPermissions')} onChanged={refresh} />
        </>
      )}
    </div>
  );
}