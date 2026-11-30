import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import QuickButton from './QuickButton.jsx';

// The extra parts of a profile (skills, certificates, about me...). The person writes them himself;
// the owner and his department manager only read them.
export default function ProfileSections({ userId, own }) {
  const { lang } = useI18n();
  const ar = lang === 'ar';
  const L = (a, e) => (ar ? a : e);
  const [items, setItems] = useState(null);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState({ title: '', body: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => (
    api.get(`/profile-sections/${userId}`)
      .then((d) => setItems(d.items))
      .catch((e) => { setItems([]); setError(e.message); })
  ), [userId]);

  useEffect(() => { load(); }, [load]);

  function close() {
    setOpen(false);
    setEditId(null);
    setForm({ title: '', body: '' });
    setError('');
  }

  function startEdit(s) {
    setEditId(s.id);
    setForm({ title: s.title, body: s.body });
    setError('');
    setOpen(true);
  }

  async function save(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (editId) await api.patch(`/profile-sections/${editId}`, form);
      else await api.post('/profile-sections', form);
      close();
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(s) {
    if (!window.confirm(L(`تمسح القسم "${s.title}"؟`, `Delete the section "${s.title}"?`))) return;
    setError('');
    try {
      await api.del(`/profile-sections/${s.id}`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!items) return null;
  if (!own && items.length === 0) return null;

  return (
    <>
      {own && (
        <QuickButton
          title={L('إضافة قسم', 'Add a section')}
          hint={L('معلومات زيادة عنك: مهارات، شهادات، نبذة...', 'Extra about you: skills, certificates, about me...')}
          open={open}
          onClick={() => (open ? close() : setOpen(true))}
        />
      )}

      {own && open && (
        <form className="card req-form" onSubmit={save}>
          <h2>{editId ? L('تعديل القسم', 'Edit the section') : L('قسم جديد', 'New section')}</h2>
          <label htmlFor="ps-title">{L('عنوان القسم', 'Section title')}</label>
          <input
            id="ps-title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            maxLength={40}
            placeholder={L('مثال: مهاراتي', 'Example: My skills')}
            required
            autoFocus
          />
          <label htmlFor="ps-body">{L('المحتوى', 'Content')}</label>
          <textarea id="ps-body" className="fb-text" rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} maxLength={1000} required />
          <p className="muted small"><bdi dir="ltr">{form.body.length} / 1000</bdi></p>
          {error && <div className="error" role="alert">{error}</div>}
          <div className="actions">
            <button className="btn" type="submit" disabled={busy}>{L('حفظ', 'Save')}</button>
            <button className="btn secondary" type="button" onClick={close}>{L('إلغاء', 'Cancel')}</button>
          </div>
        </form>
      )}

      {!open && error && <div className="error" role="alert">{error}</div>}

      {items.map((s) => (
        <section className="card" key={s.id}>
          <div className="pf-sec-head">
            <h2 style={{ margin: 0 }}>{s.title}</h2>
            {own && (
              <div className="actions">
                <button className="btn small secondary" type="button" onClick={() => startEdit(s)}>{L('تعديل', 'Edit')}</button>
                <button className="btn small danger" type="button" onClick={() => remove(s)}>{L('مسح', 'Delete')}</button>
              </div>
            )}
          </div>
          <p className="pf-sec-body">{s.body}</p>
        </section>
      ))}
    </>
  );
}