import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { shrinkPhoto } from '../lib/photo.js';
import ProfileSections from '../components/ProfileSections.jsx';
import ProjectsSection from '../components/ProjectsSection.jsx';
import WarningLog from '../components/WarningLog.jsx';

const MAX_FILE = 2 * 1024 * 1024;
const TYPES = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  txt: 'text/plain',
};

const token = () => { try { return localStorage.getItem('attendance_token'); } catch { return null; } };

// "2026-11-02" -> "02/11/2026" (kept in one piece inside Arabic text)
const dmy = (key) => {
  const [y, m, d] = String(key).slice(0, 10).split('-');
  return `\u2066${d}/${m}/${y}\u2069`;
};

// The person's picture (loaded with the login token), or the first letter of his name
export function Avatar({ userId, has, name, size = 64 }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (!has || !userId) { setSrc(null); return undefined; }
    let url = null;
    let cancelled = false;
    fetch(`/api/profile/avatar/${userId}`, { headers: { Authorization: `Bearer ${token()}` }, cache: 'no-store' })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => { if (b && !cancelled) { url = URL.createObjectURL(b); setSrc(url); } })
      .catch(() => {});
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [userId, has]);

  const box = { width: size, height: size, borderRadius: '50%', flexShrink: 0, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#e7ebfd', color: '#4f6bed', fontWeight: 700, fontSize: size * 0.42 };
  if (src) return <img src={src} alt="" style={{ ...box, objectFit: 'cover' }} />;
  return <span style={box} aria-hidden="true">{(name || '?').trim().charAt(0)}</span>;
}

function sizeText(n) {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

const AR_ERRORS = {
  'Company ID must be up to 30 characters': 'رقم الموظف لازم يكون لحد 30 حرف',
  'File name is required': 'اسم الملف مطلوب',
  'File not found': 'الملف مش موجود',
  'Hire date cannot be in the future': 'تاريخ التعيين مينفعش يبقى في المستقبل',
  'Hire date must be a valid date': 'تاريخ التعيين مش صحيح',
  'Invalid id': 'الرقم مش صحيح',
  'No picture': 'مفيش صورة',
  'Nothing to change': 'مفيش حاجة اتغيرت',
  'The file does not match its type': 'الملف مش من النوع اللي اتقال',
  'The file is not valid': 'الملف مش صالح',
  'The file must be up to 2 MB': 'الملف لازم يكون 2 ميجا أو أقل',
  'The picture must be a small JPEG': 'الصورة لازم تكون JPEG صغيرة',
  'This company ID is already used': 'رقم الموظف ده مستخدم قبل كده',
  'This email is already used': 'البريد الإلكتروني ده مستخدم قبل كده',
  'This file type is not allowed. Use PDF, image, Word, Excel or text': 'النوع ده مش مسموح. ارفع PDF أو صورة أو Word أو Excel أو نص',
  'User not found': 'الموظف مش موجود',
  'You do not have permission to do this': 'مفيش عندك صلاحية للحاجة دي',
};

// The profile page. own = the person looking at his own profile (he can edit it).
// Otherwise it is read-only, except that the owner can write the company ID and the hire date.
export default function Profile({ userId, own, isOwner }) {
  const { t, lang, locale } = useI18n();
  const ar = lang === 'ar';
  const [profile, setProfile] = useState(null);
  const [files, setFiles] = useState([]);
  const [form, setForm] = useState({ name: '', phone: '', specialty: '', address: '', workDept: '' });
  const [admin, setAdmin] = useState({ companyId: '', hireDate: '' });
  const [error, setError] = useState('');

  // The server writes its errors in English; an Arabic reader gets them in Arabic
  const fail = (e, fallback) => {
    const m = (e && e.message) || fallback || '';
    if (!ar) { setError(m); return; }
    const files = m.match(/^You can keep up to (\d+) files/);
    setError(files ? `ينفع ترفع لحد ${files[1]} ملفات. امسح واحد الأول` : (AR_ERRORS[m] || m));
  };
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [avatarKey, setAvatarKey] = useState(0);
  const fileRef = useRef(null);
  const picRef = useRef(null);

  const fill = useCallback((p) => {
    setProfile(p);
    setForm({ name: p.name, phone: p.phone, specialty: p.specialty, address: p.address, workDept: p.workDept });
    setAdmin({ companyId: p.companyId, hireDate: p.hireDate });
  }, []);

  const load = useCallback(() => {
    setError('');
    if (own) {
      api.get('/profile').then((d) => fill(d.profile)).catch((e) => fail(e));
      api.get('/profile/files').then((d) => setFiles(d.files)).catch(() => {});
    } else {
      api.get(`/profile/of/${userId}`).then((d) => { fill(d.profile); setFiles(d.files); }).catch((e) => fail(e));
    }
  }, [own, userId, fill]);
  useEffect(load, [load]);

  if (!profile) return error ? <div className="error" role="alert">{error}</div> : <p className="muted">{t('common.loading')}</p>;

  const set = (k) => (e) => { setSaved(''); setForm({ ...form, [k]: e.target.value }); };

  async function saveMine(e) {
    e.preventDefault();
    setError(''); setSaved(''); setBusy(true);
    try {
      const d = await api.patch('/profile', { name: form.name, phone: form.phone, specialty: form.specialty, address: form.address, workDept: form.workDept });
      fill(d.profile);
      setSaved('me');
    } catch (err) { fail(err); } finally { setBusy(false); }
  }

  async function saveAdmin(e) {
    e.preventDefault();
    setError(''); setSaved(''); setBusy(true);
    try {
      const d = await api.patch(`/profile/of/${profile.id}`, admin);
      fill(d.profile);
      setSaved('admin');
    } catch (err) { fail(err); } finally { setBusy(false); }
  }

  async function pickPicture(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const photo = await shrinkPhoto(file, 320, 0.8);
      const d = await api.post('/profile/avatar', { photo });
      fill(d.profile);
      setAvatarKey((k) => k + 1);
    } catch (err) { fail(err, ar ? 'الصورة مش مناسبة' : 'The picture is not suitable'); }
  }

  async function removePicture() {
    setError('');
    try { fill((await api.del('/profile/avatar')).profile); setAvatarKey((k) => k + 1); } catch (err) { fail(err); }
  }

  function pickFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const mime = TYPES[ext];
    if (!mime) { setError(ar ? 'النوع ده مش مسموح. ارفع PDF أو صورة أو Word أو Excel أو نص' : 'This type is not allowed. Use PDF, image, Word, Excel or text'); return; }
    if (file.size > MAX_FILE) { setError(ar ? 'الملف لازم يكون 2 ميجا أو أقل' : 'The file must be 2 MB or less'); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      setBusy(true);
      try {
        const base64 = String(reader.result).split(',')[1] || '';
        await api.post('/profile/files', { name: file.name, data: `data:${mime};base64,${base64}` });
        const d = await api.get('/profile/files');
        setFiles(d.files);
      } catch (err) { fail(err); } finally { setBusy(false); }
    };
    reader.onerror = () => setError(ar ? 'مقدرتش أقرأ الملف' : 'Could not read the file');
    reader.readAsDataURL(file);
  }

  async function download(f) {
    setError('');
    try {
      const res = await fetch(`/api/profile/files/${f.id}`, { headers: { Authorization: `Bearer ${token()}` } });
      if (!res.ok) throw new Error(ar ? 'تعذر تحميل الملف' : 'Could not download the file');
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url; a.download = f.name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) { fail(err); }
  }

  async function removeFile(f) {
    if (!window.confirm(ar ? `تمسح "${f.name}"؟` : `Delete "${f.name}"?`)) return;
    try {
      await api.del(`/profile/files/${f.id}`);
      setFiles(files.filter((x) => x.id !== f.id));
    } catch (err) { fail(err); }
  }

  const L = (a, e) => (ar ? a : e);

  const tn = profile.tenure;
  const tenureText = tn
    ? [
      tn.years ? (ar ? `${tn.years} سنة` : `${tn.years} y`) : '',
      tn.months ? (ar ? `${tn.months} شهر` : `${tn.months} m`) : '',
      (tn.days || (!tn.years && !tn.months)) ? (ar ? `${tn.days} يوم` : `${tn.days} d`) : '',
    ].filter(Boolean).join(ar ? ' و ' : ' ')
    : '';

  // Facts about him in the company: only the ones that have a value
  const pill = profile.workDept || profile.department;
  const facts = [
    profile.companyId && [L('رقم الموظف', 'Company ID'), <bdi key="c">{profile.companyId}</bdi>],
    profile.workDept && profile.department && profile.workDept !== profile.department && [L('القسم', 'Department'), profile.department],
    profile.hireDate && [L('تاريخ التعيين', 'Hire date'), dmy(profile.hireDate)],
    tenureText && [L('مدة العمل', 'Time in the company'), tenureText],
  ].filter(Boolean);

  // How complete his profile is (his own page only)
  const checks = [
    [L('رقم التليفون', 'Phone'), Boolean(profile.phone)],
    [L('التخصص', 'Specialty'), Boolean(profile.specialty)],
    [L('القسم اللي بشتغل فيه', 'The department I work in'), Boolean(profile.workDept)],
    [L('العنوان', 'Address'), Boolean(profile.address)],
    [L('الصورة', 'Picture'), Boolean(profile.hasAvatar)],
  ];
  const doneCount = checks.filter((c) => c[1]).length;
  const percent = Math.round(((doneCount + 1) / (checks.length + 1)) * 100); // the name is always there
  const missing = checks.filter((c) => !c[1]).map((c) => c[0]);

  const dirty = ['name', 'phone', 'specialty', 'address', 'workDept'].some((k) => (form[k] || '') !== (profile[k] || ''));
  const when = (iso) => { try { return new Date(iso).toLocaleDateString(locale, { year: 'numeric', month: 'numeric', day: 'numeric' }); } catch { return ''; } };

  return (
    <div className="stack profile-page">
      {error && <div className="error" role="alert">{error}</div>}

      <section className="card">
        <div className="pf-head">
          <div className="pf-avatar">
            <Avatar key={avatarKey} userId={profile.id} has={profile.hasAvatar} name={profile.name} size={84} />
            {own && (
              <>
                <input ref={picRef} type="file" accept="image/*" hidden onChange={pickPicture} />
                <button
                  className="pf-cam"
                  type="button"
                  aria-label={profile.hasAvatar ? L('غيّر الصورة', 'Change picture') : L('ضيف صورتك', 'Add your picture')}
                  onClick={() => picRef.current && picRef.current.click()}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" />
                  </svg>
                </button>
              </>
            )}
          </div>
          <div style={{ flex: 1, minWidth: 160 }}>
            <h2 style={{ margin: 0 }}>{profile.name}</h2>
            {profile.specialty && <div className="muted small">{profile.specialty}</div>}
            {pill && <span className="pill ok" style={{ marginTop: 6, display: 'inline-block' }}>{pill}</span>}
            {own && profile.hasAvatar && (
              <div><button className="linkbtn" type="button" onClick={removePicture}>{L('شيل الصورة', 'Remove picture')}</button></div>
            )}
          </div>
        </div>

        {facts.length > 0 && (
          <div className="pf-facts">
            {facts.map(([label, value], i) => (
              <div key={i}><span>{label}</span><strong>{value}</strong></div>
            ))}
          </div>
        )}
        {own && (!profile.companyId || !profile.hireDate) && (
          <p className="muted small">{L('رقم الموظف وتاريخ التعيين بيكتبهم المالك.', 'The company ID and hire date are written by the owner.')}</p>
        )}

        {own && percent < 100 && (
          <>
            <div className="pf-bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${percent}%` }} /></div>
            <p className="muted small">
              {L('اكتمال ملفك', 'Profile complete')}: <bdi>{percent}%</bdi> · {L('ناقص', 'Missing')}: {missing.join(ar ? '، ' : ', ')}
            </p>
          </>
        )}
      </section>

      {own ? (
        <form className="card" onSubmit={saveMine}>
          <h2>{L('بياناتي', 'My details')}</h2>
          <div className="row">
            <div>
              <label htmlFor="pf-name">{L('الاسم', 'Name')}</label>
              <input id="pf-name" value={form.name} onChange={set('name')} required />
            </div>
            <div>
              <label htmlFor="pf-phone">{L('رقم التليفون', 'Phone')}</label>
              <input id="pf-phone" type="tel" dir="ltr" value={form.phone} onChange={set('phone')} />
            </div>
          </div>
          <div className="row">
            <div>
              <label htmlFor="pf-spec">{L('التخصص', 'Specialty')}</label>
              <input id="pf-spec" value={form.specialty} onChange={set('specialty')} maxLength={60} />
            </div>
            <div>
              <label htmlFor="pf-dept">{L('القسم اللي بشتغل فيه', 'The department I work in')}</label>
              <input id="pf-dept" value={form.workDept} onChange={set('workDept')} maxLength={60} />
            </div>
          </div>
          <p className="muted small">
            {L('"القسم اللي بشتغل فيه" هو شغلك الفعلي. القسم الإداري بيحدده المالك.', '"The department I work in" is your actual work. The official department is set by the owner.')}
          </p>
          <label htmlFor="pf-addr">{L('العنوان', 'Address')}</label>
          <input id="pf-addr" value={form.address} onChange={set('address')} maxLength={120} />
          {saved === 'me' && <div className="notice" role="status">{L('اتحفظ', 'Saved')}</div>}
          <button className="btn pf-main" type="submit" disabled={busy || !dirty}>{L('حفظ', 'Save')}</button>
        </form>
      ) : (
        <section className="card">
          <h2>{L('البيانات', 'Details')}</h2>
          <table className="info"><tbody>
            <tr><td>{L('رقم التليفون', 'Phone')}</td><td><bdi>{profile.phone || '—'}</bdi></td></tr>
            <tr><td>{L('البريد', 'Email')}</td><td><bdi>{profile.email}</bdi></td></tr>
            <tr><td>{L('التخصص', 'Specialty')}</td><td>{profile.specialty || '—'}</td></tr>
            <tr><td>{L('القسم اللي بيشتغل فيه', 'Works in')}</td><td>{profile.workDept || '—'}</td></tr>
            <tr><td>{L('العنوان', 'Address')}</td><td>{profile.address || '—'}</td></tr>
          </tbody></table>
        </section>
      )}

      {isOwner && (
        <form className="card" onSubmit={saveAdmin}>
          <h2>{L('تحديد بيانات الشركة', 'Set company details')}</h2>
          <div className="row">
            <div>
              <label htmlFor="pf-cid">{L('رقم الموظف', 'Company ID')}</label>
              <input id="pf-cid" value={admin.companyId} onChange={(e) => { setSaved(''); setAdmin({ ...admin, companyId: e.target.value }); }} maxLength={30} />
            </div>
            <div>
              <label htmlFor="pf-hd">{L('تاريخ التعيين', 'Hire date')}</label>
              <input id="pf-hd" type="date" value={admin.hireDate} onChange={(e) => { setSaved(''); setAdmin({ ...admin, hireDate: e.target.value }); }} />
            </div>
          </div>
          {saved === 'admin' && <div className="notice" role="status">{L('اتحفظ', 'Saved')}</div>}
          <button className="btn pf-main" type="submit" disabled={busy}>{L('حفظ', 'Save')}</button>
        </form>
      )}

      <ProfileSections userId={profile.id} own={own} />

      <ProjectsSection userId={profile.id} own={own} />

      {own && <WarningLog own />}

      <section className="card">
        <h2>{L('ملفاتي', 'Files')}</h2>
        <p className="muted small">
          {own
            ? L('ارفع أي ملف تحب (PDF أو صورة أو Word أو Excel) لحد 2 ميجا. بيشوفها إنت والمالك ومدير قسمك بس، وتقدر تمسحها في أي وقت.',
              'Upload any file (PDF, image, Word, Excel) up to 2 MB. Only you, the owner and your department manager can see it. You can delete it any time.')
            : L('الملفات اللي رفعها الموظف.', 'Files uploaded by the employee.')}
        </p>

        {files.length === 0 && (
          <div className="pf-empty">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 16V4" /><path d="M7 9l5-5 5 5" /><path d="M4 20h16" />
            </svg>
            <span>{L('مفيش ملفات.', 'No files.')}</span>
          </div>
        )}

        {files.map((f) => (
          <div className="line" key={f.id}>
            <div className="pf-file">
              <span className="pf-ext" aria-hidden="true">{(f.name.split('.').pop() || '').slice(0, 4).toUpperCase()}</span>
              <div>
                <div><bdi>{f.name}</bdi></div>
                <div className="muted small">{sizeText(f.size)}{f.createdAt ? ` · ${when(f.createdAt)}` : ''}</div>
              </div>
            </div>
            <div className="actions">
              <button className="btn small secondary" type="button" onClick={() => download(f)}>{L('تحميل', 'Download')}</button>
              {own && <button className="btn small danger" type="button" onClick={() => removeFile(f)}>{L('مسح', 'Delete')}</button>}
            </div>
          </div>
        ))}

        {own && (
          <>
            <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.txt" hidden onChange={pickFile} />
            <button className="btn pf-main" type="button" disabled={busy} onClick={() => fileRef.current && fileRef.current.click()}>{L('ارفع ملف', 'Upload a file')}</button>
          </>
        )}
      </section>
    </div>
  );
}