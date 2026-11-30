import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { auditText } from '../lib/auditText.js';
import '../styles-au.css';

const GROUPS = ['', 'user', 'department', 'leave', 'permission', 'rating', 'attendance', 'holiday', 'loan', 'settings', 'month', 'profile'];
const PAGE = 50;

// Latin words, numbers and dates inside an Arabic sentence get their own direction, so they never flip around
const LATIN = /[A-Za-z0-9][\w'’.:/@+-]*(?: [A-Za-z0-9][\w'’.:/@+-]*)*/g;
function isolate(text) {
  const out = [];
  let last = 0;
  text.replace(LATIN, (m, i) => {
    if (i > last) out.push(text.slice(last, i));
    out.push(<bdi key={i}>{m}</bdi>);
    last = i + m.length;
    return m;
  });
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// colour of a line: red for refusals / removals, green for approvals / additions
function tone(e) {
  if (/reject|delet|remov|cancel|reset|refus/i.test(`${e.action} ${e.text}`)) return 'bad';
  if (/approv|grant|added|creat|accept/i.test(`${e.action} ${e.text}`)) return 'ok';
  return '';
}

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Owner only: who changed what, newest first.
export default function AuditLog() {
  const { t, lang, locale } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [group, setGroup] = useState('');
  const [entries, setEntries] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');

  const url = (before) => {
    const p = new URLSearchParams({ limit: String(PAGE) });
    if (group) p.set('group', group);
    if (before) p.set('before', before);
    return `/audit?${p.toString()}`;
  };

  useEffect(() => {
    setLoading(true);
    setError('');
    api.get(url())
      .then((d) => { setEntries(d.entries); setHasMore(d.hasMore); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [group]);

  async function loadMore() {
    setMore(true);
    setError('');
    try {
      const d = await api.get(url(entries[entries.length - 1].createdAt));
      const have = new Set(entries.map((x) => x.id));
      setEntries([...entries, ...d.entries.filter((x) => !have.has(x.id))]);
      setHasMore(d.hasMore);
    } catch (err) {
      setError(err.message);
    } finally {
      setMore(false);
    }
  }

  const textOf = (e) => auditText(e, lang);
  const needle = q.trim().toLowerCase();
  const shown = needle ? entries.filter((e) => `${e.actorName} ${textOf(e)}`.toLowerCase().includes(needle)) : entries;

  const today = dayKey(new Date());
  const yest = dayKey(new Date(Date.now() - 86400000));
  const dayTitle = (d) => {
    const k = dayKey(d);
    if (k === today) return L('النهارده', 'Today');
    if (k === yest) return L('امبارح', 'Yesterday');
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
  };
  const timeOf = (d) => d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });

  // group the lines by day (the list is already newest first)
  const days = [];
  for (const e of shown) {
    const d = new Date(e.createdAt);
    const k = dayKey(d);
    let g = days.find((x) => x.k === k);
    if (!g) { g = { k, title: dayTitle(d), list: [] }; days.push(g); }
    g.list.push({ e, d });
  }

  return (
    <div className="stack au">
      <section className="card">
        <h2>{t('aud.title')}</h2>
        <div className="days">
          {GROUPS.map((g) => (
            <button key={g} type="button" className={`day ${group === g ? 'on' : ''}`} onClick={() => setGroup(g)}>
              {t(`aud.${g || 'all'}`)}
            </button>
          ))}
        </div>

        <div className="au-search">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('ابحث بالاسم أو الكلمة في اللي معروض…', 'Search the lines shown by name or word…')} aria-label={L('بحث', 'Search')} />
        </div>

        {error && <div className="error" role="alert">{error}</div>}
        {loading && <p className="muted">{t('common.loading')}</p>}
        {!loading && !error && entries.length === 0 && <p className="muted">{t('aud.none')}</p>}
        {!loading && needle && shown.length === 0 && entries.length > 0 && (
          <p className="muted">{L('مفيش نتيجة في المعروض.', 'Nothing found in the lines shown.')}{hasMore && ` ${L('جرّب "عرض الأقدم" الأول.', 'Try "Show older" first.')}`}</p>
        )}

        {days.map((g) => (
          <div key={g.k}>
            <h3 className="au-day">{g.title}</h3>
            {g.list.map(({ e, d }) => (
              <div className="au-row" key={e.id}>
                <span className="au-time"><bdi>{timeOf(d)}</bdi></span>
                <div className={`au-body ${tone(e)}`}>
                  <strong>{isolate(e.actorName)}</strong>
                  <span className="au-text">{isolate(textOf(e))}</span>
                </div>
              </div>
            ))}
          </div>
        ))}

        {hasMore && !loading && (
          <button type="button" className="btn small secondary au-more" disabled={more} onClick={loadMore}>
            {more ? t('common.loading') : L('عرض الأقدم', 'Show older')}
          </button>
        )}
        {!loading && !hasMore && entries.length > PAGE && <p className="muted small">{L('ده آخر السجل.', 'That is the end of the log.')}</p>}
      </section>
    </div>
  );
}