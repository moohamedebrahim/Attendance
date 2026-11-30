import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { dayLabel, monthLabel } from '../lib/month.js';
import '../styles-an.css';
import '../styles-hl.css';

const MAX_RANGE = 14; // the longest holiday that can be added in one go

// Holidays whose date is the same every year [month-day, Arabic, English]. The moving ones (Eids, Hijri new year, ...) are added by hand.
const FIXED = [
  ['01-01', 'رأس السنة الميلادية', 'New Year'],
  ['01-07', 'عيد الميلاد المجيد', 'Coptic Christmas'],
  ['01-25', 'عيد الثورة وعيد الشرطة', 'Revolution and Police Day'],
  ['04-25', 'عيد تحرير سيناء', 'Sinai Liberation Day'],
  ['05-01', 'عيد العمال', 'Labour Day'],
  ['06-30', 'ذكرى ثورة 30 يونيو', '30 June Revolution'],
  ['07-23', 'ذكرى ثورة 23 يوليو', '23 July Revolution'],
  ['10-06', 'عيد القوات المسلحة', 'Armed Forces Day'],
];

const pad = (n) => String(n).padStart(2, '0');
const localKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// every day from "from" to "to", inclusive
function rangeKeys(from, to) {
  const out = [];
  let d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end && out.length <= MAX_RANGE) {
    out.push(d.toISOString().slice(0, 10));
    d = new Date(d.getTime() + 86400000);
  }
  return out;
}

// Everyone can see the company holidays. Only the owner can add or remove them.
export default function Holidays({ isOwner }) {
  const { t, locale, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [year, setYear] = useState(new Date().getFullYear());
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState(null); // null | 'add' | 'suggest'
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [name, setName] = useState('');
  const [picked, setPicked] = useState([]); // month-day keys chosen in the suggestions
  const [confirm, setConfirm] = useState(null);

  function load() {
    setLoading(true);
    return api.get(`/holidays?year=${year}`)
      .then((d) => setItems(d.holidays))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }
  useEffect(() => { setConfirm(null); load(); }, [year]);

  async function run(fn) {
    setError('');
    setNote('');
    setBusy(true);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const done = (d) => setNote(L(`✓ اتضاف ${d.added} يوم${d.skipped ? ` (وكان ${d.skipped} موجود قبل كده)` : ''}.`, `✓ Added ${d.added} day(s)${d.skipped ? ` (${d.skipped} already existed)` : ''}.`));

  function handleAdd(e) {
    e.preventDefault();
    const last = to && to > from ? to : from;
    if (to && to < from) { setError(L('تاريخ "إلى" لازم يكون بعد "من".', '"To" must be after "From".')); return; }
    const days = rangeKeys(from, last);
    if (days.length > MAX_RANGE) { setError(L(`الفترة أطول من ${MAX_RANGE} يوم.`, `The period is longer than ${MAX_RANGE} days.`)); return; }
    run(async () => {
      if (days.length === 1) {
        await api.post('/holidays', { date: from, name });
        setNote(L('✓ اتضافت الإجازة.', '✓ Holiday added.'));
      } else {
        done(await api.post('/holidays/bulk', { items: days.map((date, i) => ({ date, name: `${name.trim()} (${i + 1}/${days.length})` })) }));
      }
      setFrom('');
      setTo('');
      setName('');
    });
  }

  const have = new Set(items.map((h) => h.date));
  const openSuggest = () => {
    setPicked(FIXED.map((f) => f[0]).filter((md) => !have.has(`${year}-${md}`)));
    setPanel(panel === 'suggest' ? null : 'suggest');
  };
  const toggle = (md) => setPicked(picked.includes(md) ? picked.filter((x) => x !== md) : [...picked, md]);

  function addPicked() {
    const list = FIXED.filter((f) => picked.includes(f[0])).map((f) => ({ date: `${year}-${f[0]}`, name: L(f[1], f[2]) }));
    run(async () => {
      done(await api.post('/holidays/bulk', { items: list }));
      setPanel(null);
    });
  }

  // group by month
  const months = [];
  for (const h of items) {
    const m = h.date.slice(5, 7);
    let g = months.find((x) => x.m === m);
    if (!g) { g = { m, list: [] }; months.push(g); }
    g.list.push(h);
  }
  const today = localKey(new Date());
  const nextId = (items.find((h) => h.date >= today) || {}).id;
  const thisYear = new Date().getFullYear();

  return (
    <div className="stack">
      {error && <div className="error" role="alert">{error}</div>}
      {note && <div className="notice" role="status">{note}</div>}

      <section className="card hl-card">
        <div className="an-head">
          <h2>{t('hol.in', { year })}</h2>
          <div className="an-nav">
            <button type="button" aria-label={t('hol.prev')} onClick={() => setYear(year - 1)}>‹</button>
            <span className="an-month"><bdi>{year}</bdi></span>
            <button type="button" aria-label={t('hol.next')} onClick={() => setYear(year + 1)}>›</button>
          </div>
        </div>

        {isOwner && (
          <div className="actions hl-actions">
            <button type="button" className="btn small" onClick={() => setPanel(panel === 'add' ? null : 'add')}>+ {L('إجازة رسمية', 'Holiday')}</button>
            <button type="button" className="btn small secondary" onClick={openSuggest}>{L('اقتراحات الإجازات الثابتة', 'Fixed-date suggestions')}</button>
          </div>
        )}

        {isOwner && panel === 'add' && (
          <form className="hl-form" onSubmit={handleAdd}>
            <p className="muted small">{t('hol.help')}</p>
            <div className="hl-fields">
              <div>
                <label htmlFor="hfrom">{L('من', 'From')}</label>
                <input id="hfrom" type="date" value={from} onChange={(e) => setFrom(e.target.value)} required />
              </div>
              <div>
                <label htmlFor="hto">{L('إلى (لو أكتر من يوم)', 'To (if more than a day)')}</label>
                <input id="hto" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
              </div>
              <div className="hl-name">
                <label htmlFor="hname">{t('hol.name')}</label>
                <input id="hname" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
              </div>
            </div>
            <button className="btn" type="submit" disabled={busy}>{t('hol.addBtn')}</button>
          </form>
        )}

        {isOwner && panel === 'suggest' && (
          <div className="hl-form">
            <p className="muted small">{L('دي إجازات تاريخها ثابت كل سنة. راجع الأسماء والتواريخ، وشيل اللي مش عايزه. الأعياد المتحركة (الفطر والأضحى والمولد وشم النسيم...) ضيفها بإيدك لأن تواريخها بتتحدد كل سنة.', 'These holidays fall on the same date every year. Check the names and dates and untick what you do not want. Moving holidays (Eids, Mawlid, Sham El-Nessim...) are added by hand.')}</p>
            {FIXED.map((f) => {
              const exists = have.has(`${year}-${f[0]}`);
              return (
                <label className={`hl-pick${exists ? ' hl-exists' : ''}`} key={f[0]}>
                  <input type="checkbox" disabled={exists} checked={!exists && picked.includes(f[0])} onChange={() => toggle(f[0])} />
                  <span>{L(f[1], f[2])}</span>
                  <span className="muted small"><bdi>{`${f[0].slice(3)}/${f[0].slice(0, 2)}`}</bdi>{exists ? ` · ${L('مضافة', 'added')}` : ''}</span>
                </label>
              );
            })}
            <button className="btn" type="button" disabled={busy || picked.length === 0} onClick={addPicked}>
              {L('أضف المحدد', 'Add the selected')} ({picked.length})
            </button>
          </div>
        )}
      </section>

      <section className="card hl-card">
        {loading && <p className="muted">{t('common.loading')}</p>}
        {!loading && items.length === 0 && (
          <p className="muted">
            {isOwner
              ? L(`مفيش إجازات رسمية في ${year} لسه. ضيف إجازة، أو جرّب "اقتراحات الإجازات الثابتة".`, `No holidays in ${year} yet. Add one, or try the fixed-date suggestions.`)
              : t('hol.none')}
          </p>
        )}
        {months.map((g) => (
          <div className="hl-month" key={g.m}>
            <h3>{monthLabel(`${year}-${g.m}`, locale)}</h3>
            {g.list.map((h) => (
              <div className={`hl-row${h.date < today ? ' hl-past' : ''}`} key={h.id}>
                <div className="hl-info">
                  <strong>{h.name}</strong>
                  {h.id === nextId && year >= thisYear && <span className="pill ok">{L('الجاية', 'Next')}</span>}
                  <div className="muted small"><bdi>{dayLabel(h.date, locale)}</bdi></div>
                </div>
                {isOwner && (confirm === h.id ? (
                  <div className="actions">
                    <button type="button" className="btn small danger" disabled={busy} onClick={() => run(async () => { await api.del(`/holidays/${h.id}`); setConfirm(null); })}>{L('أيوه، احذف', 'Yes, remove')}</button>
                    <button type="button" className="btn small secondary" disabled={busy} onClick={() => setConfirm(null)}>{L('لأ', 'No')}</button>
                  </div>
                ) : (
                  <button type="button" className="btn small secondary" disabled={busy} onClick={() => setConfirm(h.id)}>{t('hol.remove')}</button>
                ))}
              </div>
            ))}
          </div>
        ))}
      </section>
    </div>
  );
}