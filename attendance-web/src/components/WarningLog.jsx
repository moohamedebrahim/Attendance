import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import '../styles-wn.css';

const LRI = '\u2066';
const PDI = '\u2069';

const dmy = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB');
};

// The notices and warnings of one employee.
//   own = the employee looking at his own (shown only when there is something)
//   otherwise the owner, or the manager of his department, looking at the log of userId
export default function WarningLog({ userId, own }) {
  const { lang } = useI18n();
  const ar = lang === 'ar';
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setList(null);
    setFailed(false);
    api.get(own ? '/warnings/mine' : `/warnings/user/${userId}`).then(setList).catch(() => setFailed(true));
  }, [userId, own]);

  if (failed) return null;
  if (!list) return null;
  if (own && list.length === 0) return null;

  return (
    <section className={`card${own ? ' wn-card' : ''}`}>
      <h2>{own ? (ar ? 'تنبيهاتي وإنذاراتي' : 'My notices and warnings') : (ar ? 'سجل التنبيهات والإنذارات' : 'Notices and warnings log')}</h2>
      {list.length === 0 && <p className="muted">{ar ? 'مفيش تنبيهات أو إنذارات.' : 'No notices or warnings.'}</p>}
      {list.map((w) => (
        <div className="wn-row" key={w.id}>
          <div className="wn-top">
            <div className="wn-who">
              <strong>{w.level === 'warning' ? (ar ? 'إنذار غياب' : 'Absence warning') : (ar ? 'تنبيه غياب' : 'Absence notice')}</strong>
              <span className="muted small">
                {ar ? `شهر ${w.month}` : `Month ${w.month}`} · {LRI}{dmy(w.createdAt)}{PDI}
                {w.sentBy && <> · {ar ? 'من' : 'by'} <bdi>{w.sentBy}</bdi></>}
                {' · '}{ar ? `غياب ${w.absentDays} من ${w.workDays} (${w.percent}%)` : `absent ${w.absentDays} of ${w.workDays} (${w.percent}%)`}
              </span>
            </div>
            <div className="actions">
              {!own && <span className={`pill ${w.seen ? 'ok' : 'grey'}`}>{w.seen ? (ar ? 'اتقرا' : 'Read') : (ar ? 'لسه ما اتقراش' : 'Not read yet')}</span>}
              <span className={`pill ${w.level === 'warning' ? 'bad' : 'warn'}`}>{w.level === 'warning' ? (ar ? 'إنذار' : 'Warning') : (ar ? 'تنبيه' : 'Notice')}</span>
            </div>
          </div>
          <p className="wn-text" dir="auto">{w.text}</p>
        </div>
      ))}
    </section>
  );
}