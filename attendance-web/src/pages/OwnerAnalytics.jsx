import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { currentMonth, shiftMonth, monthLabel, weekdayNames } from '../lib/month.js';
import '../styles-an.css';

const LRI = '\u2066';
const PDI = '\u2069';
const TOP = 5; // rows of "most late" shown before "show the rest"
const BAR_H = 130; // tallest bar, in pixels

function Bars({ items }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="an-bars">
      {items.map((i) => (
        <div className={`an-col${i.off ? ' off' : ''}${i.value === max && i.value > 0 ? ' peak' : ''}`} key={i.label}>
          <span className="an-val">{i.value || ''}</span>
          <div className="an-bar" style={{ height: `${i.value ? Math.max(6, (i.value / max) * BAR_H) : 3}px` }} />
          <span className="an-lbl"><bdi>{i.label}</bdi></span>
        </div>
      ))}
    </div>
  );
}

export default function OwnerAnalytics({ onOpenEmployee }) {
  const { t, locale, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);
  const thisMonth = currentMonth();

  useEffect(() => {
    setFailed(false);
    setAll(false);
    api.get(`/analytics?month=${month}`).then(setData).catch(() => setFailed(true));
  }, [month]);

  if (failed) return <p className="error">{t('an.error')}</p>;
  if (!data) return <p className="muted">{t('common.loading')}</p>;

  const names = weekdayNames(locale);
  const hm = (m) => {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return h > 0 ? L(`${h} س ${r} د`, `${h}h ${r}m`) : L(`${r} د`, `${r}m`);
  };

  // "worst day" sentence: names every day that ties for the top count
  let insight = null;
  if (data.insight) {
    const { days, count, percent } = data.insight;
    const list = days.map((d) => names[d]).join(L(' و', ' & '));
    insight = days.length === 1
      ? L(`أكتر يوم تأخيرًا هو ${list}: ${count} مرة (${LRI}${percent}%${PDI} من التأخيرات).`,
        `The most late day is ${list}: ${count} times (${LRI}${percent}%${PDI} of the lates).`)
      : L(`أكتر الأيام تأخيرًا: ${list} (${count} مرة لكل يوم).`,
        `The most late days: ${list} (${count} times each).`);
  }

  // compare with last month (only when last month has real data)
  const delta = (now, before, fmt) => {
    if (!data.prev) return null;
    const diff = now - before;
    if (diff === 0) return <span className="an-delta same">{L('زي الشهر اللي فات', 'Same as last month')}</span>;
    return (
      <span className={`an-delta ${diff > 0 ? 'up' : 'down'}`}>
        {diff > 0 ? '↑' : '↓'} <bdi>{fmt(Math.abs(diff))}</bdi> {L('عن الشهر اللي فات', 'vs last month')}
      </span>
    );
  };

  // hours: a continuous range so the gaps between the bars are real
  let hourItems = [];
  if (data.byHour.length > 0) {
    const map = new Map(data.byHour.map((h) => [h.hour, h.count]));
    const from = data.byHour[0].hour;
    const to = data.byHour[data.byHour.length - 1].hour;
    for (let h = from; h <= to; h += 1) hourItems.push({ label: `${String(h).padStart(2, '0')}:00`, value: map.get(h) || 0 });
  }

  const weekdayItems = data.byWeekday.map((v, d) => ({ label: names[d], value: v, off: data.open[d] === 0 }));
  const maxLates = Math.max(1, ...data.topLate.map((p) => p.lates));
  const shown = all ? data.topLate : data.topLate.slice(0, TOP);
  const avg = data.total > 0 ? Math.round(data.minutes / data.total) : 0;

  return (
    <div className="stack">
      <section className="card">
        <div className="an-head">
          <h2>{t('an.title')}</h2>
          <div className="an-nav">
            <button type="button" aria-label={t('dash.prev')} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
            <span className="an-month">{monthLabel(month, locale)}</span>
            <button type="button" aria-label={t('dash.next')} disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
          </div>
        </div>
        {insight ? <p className="insight">{insight}</p> : <p className="muted">✓ {L('مفيش تأخيرات في الشهر ده.', 'No lates this month.')}</p>}
      </section>

      {data.total > 0 && (
        <>
          <div className="an-tiles">
            <div className="an-tile">
              <span>{L('عدد التأخيرات', 'Lates')}</span>
              <b><bdi>{data.total}</bdi></b>
              {delta(data.total, data.prev ? data.prev.total : 0, (n) => n)}
            </div>
            <div className="an-tile">
              <span>{L('إجمالي وقت التأخير', 'Total late time')}</span>
              <b><bdi>{hm(data.minutes)}</bdi></b>
              {delta(data.minutes, data.prev ? data.prev.minutes : 0, hm)}
            </div>
            <div className="an-tile">
              <span>{L('موظفين اتأخروا', 'People late')}</span>
              <b><bdi>{data.people}</bdi></b>
            </div>
            <div className="an-tile">
              <span>{L('متوسط التأخير', 'Average late')}</span>
              <b><bdi>{hm(avg)}</bdi></b>
            </div>
          </div>

          <section className="card">
            <h2>{t('an.byDay')}</h2>
            <Bars items={weekdayItems} />
            {weekdayItems.some((i) => i.off) && <p className="muted small">{L('الأيام الرمادي مفيهاش شغل.', 'Grey days are days off.')}</p>}
          </section>

          <section className="card">
            <h2>{t('an.byHour')}</h2>
            <Bars items={hourItems} />
          </section>

          <section className="card">
            <h2>{t('an.top')}</h2>
            {shown.map((p, i) => (
              <div className="an-row" key={p.id}>
                <span className="an-rank"><bdi>{i + 1}</bdi></span>
                <div className="an-who">
                  <button type="button" className="namelink" onClick={() => onOpenEmployee && onOpenEmployee(p.id)}>{p.name}</button>
                  <div className="an-meter"><i style={{ width: `${(p.lates / maxLates) * 100}%` }} /></div>
                </div>
                <div className="an-stats">
                  <strong>{L(`${p.lates} مرة`, `${p.lates} times`)}</strong>
                  <span>{hm(p.minutes)} · {L('متوسط', 'avg')} <bdi>{hm(Math.round(p.minutes / p.lates))}</bdi></span>
                </div>
              </div>
            ))}
            {data.topLate.length > shown.length && (
              <button type="button" className="btn small secondary an-more" onClick={() => setAll(true)}>
                {L('عرض الباقي', 'Show the rest')} ({data.topLate.length - shown.length})
              </button>
            )}
          </section>
        </>
      )}
    </div>
  );
}