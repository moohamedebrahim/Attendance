import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import '../styles-pj.css';

// The server writes its errors in English; an Arabic reader gets them in Arabic
const AR_ERRORS = {
  'The project name must be 2 to 60 characters': 'اسم المشروع لازم يكون من 2 لـ 60 حرف',
  'The description is too long (500 characters max)': 'الوصف طويل (500 حرف كحد أقصى)',
  'The role must be up to 60 characters': 'الدور لازم يكون لحد 60 حرف',
  'The status must be ongoing or done': 'الحالة لازم تكون جاري أو منتهي',
  'The start date is not valid': 'تاريخ البداية مش صحيح',
  'The start date cannot be in the future': 'تاريخ البداية مينفعش يبقى في المستقبل',
  'The end date is not valid': 'تاريخ النهاية مش صحيح',
  'The end date cannot be in the future': 'تاريخ النهاية مينفعش يبقى في المستقبل',
  'The end date cannot be before the start date': 'تاريخ النهاية لازم يكون بعد تاريخ البداية',
  'Project not found': 'المشروع مش موجود',
  'Invalid id': 'الرقم مش صحيح',
  'Invalid user id': 'الرقم مش صحيح',
  'User not found': 'الموظف مش موجود',
  'You do not have permission to do this': 'مفيش عندك صلاحية للحاجة دي',
};

const EMPTY = { name: '', role: '', status: 'ongoing', startDate: '', endDate: '', description: '' };

// 2026-11-09 -> 09/11/2026 (kept left-to-right inside Arabic text)
const dmy = (k) => {
  const [y, m, d] = String(k).split('-');
  return `\u2066${d}/${m}/${y}\u2069`;
};

// The projects of a person. He writes them himself (the "+" button); the owner and his department manager only read them.
export default function ProjectsSection({ userId, own }) {
  const { lang } = useI18n();
  const ar = lang === 'ar';
  const L = (a, e) => (ar ? a : e);
  const [items, setItems] = useState(null);
  const [max, setMax] = useState(20);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [confirmId, setConfirmId] = useState(null); // the project that waits for "yes, delete"
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

  const fail = (e) => {
    const m = (e && e.message) || '';
    const limit = m.match(/^You can add up to (\d+) projects/);
    if (!ar) setError(m);
    else setError(limit ? `ينفع تضيف لحد ${limit[1]} مشروع. امسح واحد الأول` : (AR_ERRORS[m] || m));
  };

  const load = useCallback(() => (
    api.get(`/projects/${userId}`)
      .then((d) => { setItems(d.items); if (d.max) setMax(d.max); })
      .catch((e) => { setItems([]); fail(e); })
  ), [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  function close() {
    setOpen(false);
    setEditId(null);
    setForm(EMPTY);
    setError('');
  }

  function startAdd() {
    setEditId(null);
    setForm(EMPTY);
    setError('');
    setConfirmId(null);
    setOpen(true);
  }

  function startEdit(p) {
    setEditId(p.id);
    setForm({ name: p.name, role: p.role, status: p.status, startDate: p.startDate, endDate: p.endDate, description: p.description });
    setError('');
    setConfirmId(null);
    setOpen(true);
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setError('');
    if (form.name.trim().length < 2) { setError(L('اكتب اسم المشروع.', 'Write the project name.')); return; }
    if (form.status === 'done' && form.startDate && form.endDate && form.endDate < form.startDate) {
      setError(L('تاريخ النهاية لازم يكون بعد تاريخ البداية.', 'The end date must be after the start date.'));
      return;
    }
    setBusy(true);
    try {
      const body = { ...form, endDate: form.status === 'done' ? form.endDate : '' };
      if (editId) await api.patch(`/projects/${editId}`, body);
      else await api.post('/projects', body);
      close();
      await load();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function remove(p) {
    setError('');
    try {
      await api.del(`/projects/${p.id}`);
      setConfirmId(null);
      await load();
    } catch (err) {
      fail(err);
    }
  }

  if (!items) return null;
  if (!own && items.length === 0) return null;

  const full = items.length >= max;

  return (
    <section className="card pj-card">
      <div className="pj-head">
        <h2>{own ? L('مشاريعي', 'My projects') : L('مشاريعه', 'Projects')}</h2>
        {own && !open && (
          <button className="btn small pj-add" type="button" disabled={full} onClick={startAdd} aria-label={L('مشروع جديد', 'New project')}>
            <span aria-hidden="true">+</span> {L('مشروع جديد', 'New project')}
          </button>
        )}
      </div>

      {own && open && (
        <form className="pj-form" onSubmit={save}>
          <h3>{editId ? L('تعديل المشروع', 'Edit the project') : L('مشروع جديد', 'New project')}</h3>
          <div className="row">
            <div>
              <label htmlFor="pj-name">{L('اسم المشروع', 'Project name')}</label>
              <input id="pj-name" value={form.name} onChange={set('name')} maxLength={60} required autoFocus />
            </div>
            <div>
              <label htmlFor="pj-role">{L('دوري فيه', 'My role')}</label>
              <input id="pj-role" value={form.role} onChange={set('role')} maxLength={60} placeholder={L('مثال: مسؤول التنفيذ', 'Example: lead developer')} />
            </div>
          </div>
          <div className="row">
            <div>
              <label htmlFor="pj-status">{L('الحالة', 'Status')}</label>
              <select id="pj-status" value={form.status} onChange={set('status')}>
                <option value="ongoing">{L('جاري', 'Ongoing')}</option>
                <option value="done">{L('منتهي', 'Finished')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="pj-start">{L('تاريخ البداية', 'Start date')}</label>
              <input id="pj-start" type="date" value={form.startDate} max={today} onChange={set('startDate')} />
            </div>
            {form.status === 'done' && (
              <div>
                <label htmlFor="pj-end">{L('تاريخ النهاية', 'End date')}</label>
                <input id="pj-end" type="date" value={form.endDate} min={form.startDate || undefined} max={today} onChange={set('endDate')} />
              </div>
            )}
          </div>
          <label htmlFor="pj-desc">{L('وصف المشروع', 'Description')}</label>
          <textarea id="pj-desc" className="fb-text" rows={4} value={form.description} onChange={set('description')} maxLength={500} />
          <p className="muted small"><bdi dir="ltr">{form.description.length} / 500</bdi></p>
          {error && <div className="error" role="alert">{error}</div>}
          <div className="actions">
            <button className="btn" type="submit" disabled={busy}>{L('حفظ', 'Save')}</button>
            <button className="btn secondary" type="button" onClick={close}>{L('إلغاء', 'Cancel')}</button>
          </div>
        </form>
      )}

      {!open && error && <div className="error" role="alert">{error}</div>}

      {items.length === 0 && !open && (
        <p className="muted">{L('لسه ماضفتش مشاريع. دوس على "+ مشروع جديد" وابدأ.', 'No projects yet. Press "+ New project" to start.')}</p>
      )}

      {own && full && <p className="muted small">{L(`وصلت للحد الأقصى (${max} مشروع). امسح مشروع عشان تضيف تاني.`, `You reached the limit (${max} projects). Delete one to add another.`)}</p>}

      {items.map((p) => (
        <div className="pj-item" key={p.id}>
          <div className="pj-item-head">
            <strong className="pj-name"><bdi>{p.name}</bdi></strong>
            <span className={`pill ${p.status === 'ongoing' ? 'ok' : 'grey'}`}>{p.status === 'ongoing' ? L('جاري', 'Ongoing') : L('منتهي', 'Finished')}</span>
          </div>
          <div className="pj-meta muted small">
            {p.role && <span>{L('الدور', 'Role')}: <bdi>{p.role}</bdi></span>}
            {(p.startDate || p.endDate) && (
              <span>
                {p.startDate ? dmy(p.startDate) : '…'} – {p.status === 'ongoing' ? L('لحد دلوقتي', 'now') : (p.endDate ? dmy(p.endDate) : '…')}
              </span>
            )}
          </div>
          {p.description && <p className="pj-desc">{p.description}</p>}
          {own && (
            confirmId === p.id ? (
              <div className="actions">
                <span className="small">{L('تمسح المشروع ده؟', 'Delete this project?')}</span>
                <button className="btn small danger" type="button" onClick={() => remove(p)}>{L('أيوه، امسح', 'Yes, delete')}</button>
                <button className="btn small secondary" type="button" onClick={() => setConfirmId(null)}>{L('لأ', 'No')}</button>
              </div>
            ) : (
              <div className="actions">
                <button className="btn small secondary" type="button" onClick={() => startEdit(p)}>{L('تعديل', 'Edit')}</button>
                <button className="btn small danger" type="button" onClick={() => { setOpen(false); setConfirmId(p.id); }}>{L('مسح', 'Delete')}</button>
              </div>
            )
          )}
        </div>
      ))}
    </section>
  );
}