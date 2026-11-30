import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';

const CLS = { note: 'grey', warning: 'bad', praise: 'ok' };

// Private notes about an employee (warnings, praise, anything): only the owner and the manager of his department see them
export default function EmployeeNotes({ userId }) {
  const { locale, lang } = useI18n();
  const ar = lang === 'ar';
  const [items, setItems] = useState(null);
  const [kind, setKind] = useState('note');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const KIND = {
    note: ar ? 'ملاحظة' : 'Note',
    warning: ar ? 'تحذير' : 'Warning',
    praise: ar ? 'إنجاز' : 'Achievement',
  };

  const load = useCallback(() => {
    api.get(`/notes/${userId}`).then((d) => setItems(d.items)).catch((err) => { setItems([]); setError(err.message); });
  }, [userId]);

  useEffect(() => { setItems(null); setError(''); load(); }, [load]);

  async function add() {
    setError('');
    setBusy(true);
    try {
      await api.post(`/notes/${userId}`, { kind, text });
      setText('');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(n) {
    if (!window.confirm(ar ? 'تمسح الملاحظة دي؟' : 'Delete this note?')) return;
    setError('');
    try {
      await api.del(`/notes/${n.id}`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!items) return null;
  const when = (v) => `\u2066${new Date(v).toLocaleDateString(locale, { year: 'numeric', month: 'numeric', day: 'numeric' })}\u2069`;

  return (
    <section className="card">
      <h2>{ar ? 'ملاحظات خاصة' : 'Private notes'}</h2>
      <p className="muted small">{ar ? 'المالك ومدير القسم بس هما اللي بيشوفوها. الموظف مابيشوفهاش.' : 'Only the owner and the department manager see these. The employee does not.'}</p>
      {error && <div className="error" role="alert">{error}</div>}

      <div className="edit">
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label={ar ? 'النوع' : 'Type'}>
          {Object.keys(KIND).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}
        </select>
        <textarea
          className="fb-text"
          rows={3}
          maxLength={1000}
          placeholder={ar ? 'اكتب الملاحظة...' : 'Write the note...'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn small" type="button" disabled={busy || text.trim().length < 3} onClick={add}>{ar ? 'إضافة' : 'Add'}</button>
      </div>

      {items.length === 0 && <p className="muted small">{ar ? 'مفيش ملاحظات لسه.' : 'No notes yet.'}</p>}
      {items.map((n) => (
        <div className="line" key={n.id}>
          <div>
            <span className={`pill ${CLS[n.kind] || 'grey'}`}>{KIND[n.kind]}</span>{' '}
            <span className="muted small">{n.by} · {when(n.at)}</span>
            <p className="small" style={{ whiteSpace: 'pre-wrap' }}>{n.text}</p>
          </div>
          {n.canDelete && <button className="btn small secondary" type="button" onClick={() => remove(n)}>{ar ? 'مسح' : 'Delete'}</button>}
        </div>
      ))}
    </section>
  );
}