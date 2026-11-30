import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import '../styles-mg.css';

// Same levels as the commitment levels of the rules (good from 90, average from 85)
const levelOf = (pct) => (pct >= 90 ? 'good' : pct >= 85 ? 'average' : 'poor');

// The owner's list of department managers. The ones who need him most come first. A tap opens everything about one.
export default function OwnerManagers({ onOpenManager }) {
  const { lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');

  useEffect(() => {
    api.get('/managers').then((d) => setList(d.managers)).catch((e) => setError(localizeError(e.message)));
  }, []);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!list) return <p className="muted">{L('جاري التحميل...', 'Loading...')}</p>;

  const needle = q.trim().toLowerCase();
  const shown = list
    .filter((m) => (!needle || `${m.name} ${m.department}`.toLowerCase().includes(needle))
      && (filter === '' || (filter === 'waiting' && m.waiting > 0) || (filter === 'off' && !m.isActive)))
    .sort((a, b) => (
      Number(b.isActive) - Number(a.isActive)
      || b.waiting - a.waiting
      || a.commitment - b.commitment
      || String(a.name).localeCompare(String(b.name))
    ));

  return (
    <div className="stack">
      <section className="card">
        <h2>{L('مدراء الأقسام', 'Department managers')}</h2>
        {list.length === 0 && <p className="muted">{L('مفيش مدير قسم لسه. حدد مدير من صفحة الأقسام.', 'No department manager yet. Pick one in the departments page.')}</p>}
        {list.length > 0 && (
          <div className="mg-filters">
            <input type="search" aria-label={L('بحث', 'Search')} placeholder={L('بحث بالاسم أو القسم', 'Search by name or department')} value={q} onChange={(e) => setQ(e.target.value)} />
            <select aria-label={L('الحالة', 'Status')} value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">{L('الكل', 'All')}</option>
              <option value="waiting">{L('عنده طلبات مستنية', 'With waiting requests')}</option>
              <option value="off">{L('موقوف', 'Disabled')}</option>
            </select>
          </div>
        )}
        {list.length > 0 && <p className="muted small">{L('اللي عنده طلبات مستنية والتزامه أقل بيظهر الأول.', 'The ones with waiting requests and lower commitment come first.')}</p>}
        {list.length > 0 && shown.length === 0 && <p className="muted">{L('مفيش نتايج.', 'No results.')}</p>}
      </section>

      <div className="mg-grid">
        {shown.map((m) => (
          <button key={m.id} type="button" className={`card mg-card${m.isActive ? '' : ' off'}`} onClick={() => onOpenManager(m.id)}>
            <div className="mg-top">
              <strong><bdi>{m.name}</bdi></strong>
              {!m.isActive && <span className="pill bad">{L('موقوف', 'Disabled')}</span>}
            </div>
            <span><span className="pill ok"><bdi>{m.department}</bdi></span></span>
            <div className="mg-commit">
              <div className="mg-meter" aria-hidden="true"><i className={`lv-${levelOf(m.commitment)}`} style={{ width: `${Math.max(0, Math.min(100, m.commitment))}%` }} /></div>
              <strong><bdi>{m.commitment}%</bdi></strong>
            </div>
            <span className="muted small">{L(`${m.members} موظف · حاضر النهارده ${m.presentToday} · متأخر ${m.lateToday}`, `${m.members} employees · present today ${m.presentToday} · late ${m.lateToday}`)}</span>
            {m.waiting > 0 && <span className="pill warn">{L(`${m.waiting} طلب مستني المدير`, `${m.waiting} waiting for him`)}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}