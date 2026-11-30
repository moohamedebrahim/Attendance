import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import '../styles-or.css';
import '../styles-wn.css';

const LRI = '\u2066';
const PDI = '\u2069';

const dmy = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB');
};

// One line of news. A decision about a very late / absent day says what the owner chose.
function updateText(u, t, ar) {
  if (u.type === 'decision') {
    const kind = u.kind === 'absent' ? (ar ? 'الغياب' : 'absence') : (ar ? 'التأخير الكبير' : 'very late day');
    const result = u.amount === 0
      ? (ar ? 'سماح، من غير خصم' : 'forgiven, no deduction')
      : (ar ? `خصم ${u.amount} ج` : `deduction ${u.amount} EGP`);
    return `${ar ? 'قرار بخصوص' : 'Decision about'} ${kind} ${u.what}: ${result}${u.note ? ` (${u.note})` : ''}`;
  }
  return `${u.type === 'leave' ? t('upd.leave') : t('upd.permission')} ${u.what}: ${u.status === 'approved' ? t('upd.approved') : t('upd.rejected')}${u.note ? ` (${u.note})` : ''}`;
}

export default function Notifications() {
  const { t, lang } = useI18n();
  const ar = lang === 'ar';
  const [updates, setUpdates] = useState(null);
  const [warnings, setWarnings] = useState([]);
  const [filter, setFilter] = useState('all'); // all | warning | decision | request
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/inbox').then((d) => setUpdates(d.updates)).catch((e) => setError(localizeError(e.message)));
    // Opening the page counts as reading the notices; the "new" tags stay until the page is closed
    api.get('/warnings/mine')
      .then((list) => {
        setWarnings(list);
        if (list.some((w) => !w.seen)) api.post('/warnings/mine/seen').catch(() => {});
      })
      .catch(() => {});
  }, []);

  async function markSeen() {
    try {
      await api.post('/inbox/seen');
      setUpdates([]);
    } catch (e) {
      setError(localizeError(e.message));
    }
  }

  // The news about warnings is shown in full in the warnings card, so it is not repeated as a line
  const news = (updates || []).filter((u) => u.type !== 'warning');
  const decisions = news.filter((u) => u.type === 'decision');
  const requests = news.filter((u) => u.type !== 'decision');
  const newWarnings = warnings.filter((w) => !w.seen).length;

  const chips = [
    ['all', ar ? 'الكل' : 'All', 0],
    ['warning', ar ? 'إنذارات' : 'Warnings', newWarnings],
    ['decision', ar ? 'قرارات' : 'Decisions', decisions.length],
    ['request', ar ? 'طلبات' : 'Requests', requests.length],
  ];

  const lines = filter === 'decision' ? decisions : filter === 'request' ? requests : news;
  const showLines = filter !== 'warning';
  const showWarnings = (filter === 'all' || filter === 'warning') && warnings.length > 0;
  const nothing = (!showLines || lines.length === 0) && !showWarnings;

  const warningsCard = showWarnings && (
    <section className="card wn-card">
      <h2>{ar ? 'إنذاراتي' : 'My notices and warnings'}</h2>
      {warnings.map((w) => (
        <div className="wn-row" key={w.id}>
          <div className="wn-top">
            <div className="wn-who">
              <strong>{w.level === 'warning' ? (ar ? 'إنذار غياب' : 'Absence warning') : (ar ? 'تنبيه غياب' : 'Absence notice')}</strong>
              <span className="muted small">
                {ar ? `شهر ${w.month}` : `Month ${w.month}`} · {LRI}{dmy(w.createdAt)}{PDI}
                {' · '}{ar ? `غياب ${w.absentDays} من ${w.workDays} يوم (${w.percent}%)` : `absent ${w.absentDays} of ${w.workDays} days (${w.percent}%)`}
              </span>
            </div>
            <div className="actions">
              {!w.seen && <span className="pill warn">{ar ? 'جديد' : 'New'}</span>}
              <span className={`pill ${w.level === 'warning' ? 'bad' : 'warn'}`}>{w.level === 'warning' ? (ar ? 'إنذار' : 'Warning') : (ar ? 'تنبيه' : 'Notice')}</span>
            </div>
          </div>
          <p className="wn-text" dir="auto">{w.text}</p>
        </div>
      ))}
    </section>
  );

  return (
    <>
      <div className="or-kinds" role="tablist">
        {chips.map(([key, label, n]) => (
          <button key={key} type="button" role="tab" aria-selected={filter === key} className={`or-kind${filter === key ? ' on' : ''}`} onClick={() => setFilter(key)}>
            {label}
            {n > 0 && <span className="or-n">{n}</span>}
          </button>
        ))}
      </div>

      {error && <div className="error" role="alert">{error}</div>}

      {/* Warnings come first: they are the ones that matter most */}
      {warningsCard}

      {showLines && lines.length > 0 && (
        <section className="card">
          <h2>{t('nt.title')}</h2>
          {lines.map((u, i) => (
            <div key={i} className="line">
              <span className={`pill ${u.type === 'decision' ? 'warn' : 'grey'}`}>{u.type === 'decision' ? (ar ? 'قرار' : 'Decision') : (ar ? 'طلب' : 'Request')}</span>
              {' '}<span>{updateText(u, t, ar)}</span>
            </div>
          ))}
          <button className="btn small secondary" onClick={markSeen}>{t('home.markRead')}</button>
        </section>
      )}

      {nothing && updates && (
        <section className="card">
          <p className="muted">{filter === 'all' ? t('nt.empty') : (ar ? 'مفيش حاجة هنا.' : 'Nothing here.')}</p>
        </section>
      )}
    </>
  );
}