import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import '../styles-wn.css';

const LRI = '\u2066';
const PDI = '\u2069';

// "Needs your attention": employees who reached the notice / warning ratio. The owner reads the text, changes it if he wants, and sends.
export default function WarningProposals() {
  const { lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [list, setList] = useState(null);
  const [open, setOpen] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  useEffect(() => {
    api.get('/warnings/proposals').then(setList).catch(() => setList([]));
  }, []);

  const keyOf = (p) => `${p.userId}|${p.level}`;
  const word = (level) => (level === 'warning' ? L('إنذار', 'Warning') : L('تنبيه', 'Notice'));

  function start(p) {
    setOpen(keyOf(p));
    setText(p.text);
    setError('');
    setDone('');
  }

  async function send(p) {
    setBusy(true);
    setError('');
    try {
      await api.post('/warnings', { userId: p.userId, level: p.level, text });
      setList(list.filter((x) => keyOf(x) !== keyOf(p)));
      setOpen('');
      setDone(L(`اتبعت ${word(p.level)} لـ ${p.name}.`, `${word(p.level)} sent to ${p.name}.`));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!list || (list.length === 0 && !done)) return null;

  return (
    <section className="card wn-card">
      <h2>{L('غياب محتاج تنبيه أو إنذار', 'Absence that needs a notice or warning')}</h2>
      {done && <div className="notice" role="status">✓ {done}</div>}
      {list.map((p) => (
        <div className="wn-row" key={keyOf(p)}>
          <div className="wn-top">
            <div className="wn-who">
              <strong><bdi>{p.name}</bdi></strong>
              <span className="muted small">
                {p.department && <><bdi>{p.department}</bdi> · </>}
                {L(`غاب ${p.absentDays} من ${p.workDays} يوم شغل`, `Absent ${p.absentDays} of ${p.workDays} working days`)} ({LRI}{p.percent}%{PDI})
              </span>
            </div>
            <div className="actions">
              <span className={`pill ${p.level === 'warning' ? 'bad' : 'warn'}`}>{word(p.level)}</span>
              {open !== keyOf(p) && (
                <button type="button" className="btn small" onClick={() => start(p)}>{L('مراجعة وإرسال', 'Review and send')}</button>
              )}
            </div>
          </div>
          {open === keyOf(p) && (
            <div className="wn-edit">
              <label htmlFor={`wn-${keyOf(p)}`}>{L('نص الرسالة (تقدر تعدّله)', 'Message (you can edit it)')}</label>
              <textarea id={`wn-${keyOf(p)}`} dir="auto" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
              <span className="wn-count">{LRI}{text.length}/500{PDI}</span>
              {error && <div className="error" role="alert">{error}</div>}
              <div className="actions">
                <button type="button" className="btn small" disabled={busy || !text.trim()} onClick={() => send(p)}>{L('إرسال', 'Send')}</button>
                <button type="button" className="btn small secondary" disabled={busy} onClick={() => setOpen('')}>{L('إلغاء', 'Cancel')}</button>
              </div>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}