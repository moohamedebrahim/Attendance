import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { ownerGroupOf, ownerCanon, ownerBadge } from './ownerNav.js';
import '../styles-subnav.css';

// The pages of the open owner tab, shown as small buttons above the page
export default function SubNav({ page, fromManager, onNavigate }) {
  const { lang } = useI18n();
  const [pending, setPending] = useState({});
  const [corr, setCorr] = useState({ pending: 0 });

  useEffect(() => {
    api.get('/inbox').then((d) => setPending(d.pending)).catch(() => {});
    api.get('/corrections/requests/counts').then(setCorr).catch(() => {});
  }, [page]);

  const group = ownerGroupOf(page, fromManager);
  if (!group || group.pages.length < 2) return null;
  const active = ownerCanon(page, fromManager);

  return (
    <nav className="subnav" aria-label={group.text ? group.text[lang === 'ar' ? 0 : 1] : ''}>
      {group.pages.map((p) => {
        const n = ownerBadge(p.page, pending, corr, null);
        return (
          <button
            key={p.page}
            type="button"
            className={`sn-btn${active === p.page ? ' on' : ''}`}
            aria-current={active === p.page ? 'page' : undefined}
            onClick={() => onNavigate(p.page)}
          >
            {p.text[lang === 'ar' ? 0 : 1]}
            {n > 0 && <span className="sn-n">{n}</span>}
          </button>
        );
      })}
    </nav>
  );
}