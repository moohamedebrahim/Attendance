import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';

const HOW_MANY = 3;

// Owner home: the three most committed and the three least committed employees of the month
export default function TopBottom({ month }) {
  const { lang } = useI18n();
  const ar = lang === 'ar';
  const [rows, setRows] = useState(null);

  useEffect(() => {
    setRows(null);
    api.get(`/reports/overview?month=${month}&salaries=0`)
      .then((d) => setRows(d.commitment.filter((r) => r.workDays > 0)))
      .catch(() => setRows([]));
  }, [month]);

  if (!rows || rows.length < 2) return null;

  // best first: higher commitment, then fewer absences, then fewer lates
  const sorted = [...rows].sort((a, b) => b.commitment - a.commitment || a.absent - b.absent || a.late - b.late);
  const k = Math.min(HOW_MANY, Math.floor(sorted.length / 2));
  const top = sorted.slice(0, k);
  const bottom = sorted.slice(-k).reverse().filter((r) => r.level !== 'good'); // the weakest first, only if not good

  const List = ({ list, tone }) => list.map((r, i) => (
    <div className="line" key={r.id}>
      <div>
        <strong>{i + 1}. {r.name}</strong>
        <div className="muted small">
          {ar ? `تأخير ${r.late} · غياب ${r.absent}` : `Late ${r.late} · Absent ${r.absent}`}
        </div>
      </div>
      <span className={`pill ${tone}`}><bdi>{r.commitment}%</bdi></span>
    </div>
  ));

  return (
    <div className="dash-mid" style={{ marginTop: 16 }}>
      <section className="card">
        <h2>{ar ? 'الأكثر التزامًا' : 'Most committed'}</h2>
        <List list={top} tone="ok" />
      </section>
      <section className="card">
        <h2>{ar ? 'الأقل التزامًا' : 'Least committed'}</h2>
        {bottom.length === 0
          ? <p className="muted small">{ar ? 'الكل ملتزم الشهر ده 👏' : 'Everyone is committed this month'}</p>
          : <List list={bottom} tone="bad" />}
      </section>
    </div>
  );
}