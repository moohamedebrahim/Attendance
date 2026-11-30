import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import '../styles-ac.css';

// The server's English messages, in Arabic
const AR_ERRORS = [
  [/already used/i, 'الإيميل ده مستخدم قبل كده'],
  [/Current password is required/i, 'اكتب كلمة السر الحالية علشان تغيّر الإيميل'],
  [/Current password is wrong/i, 'كلمة السر الحالية غلط'],
  [/at least 8 characters/i, 'كلمة السر لازم تكون 8 حروف أو أرقام على الأقل'],
  [/at least one letter and one number/i, 'كلمة السر لازم فيها حرف ورقم على الأقل'],
  [/too common/i, 'كلمة السر دي معروفة وسهلة التخمين، اختار غيرها'],
  [/too long/i, 'كلمة السر طويلة قوي'],
  [/Email is not valid/i, 'الإيميل مش مكتوب صح'],
];
const MIN_PW = /^(?=.*\p{L})(?=.*\p{Nd}).{8,}$/u;

const pick = (d) => ({ name: d.profile.name, email: d.profile.email, phone: d.profile.phone || '' });

// A password box with a "show / hide" button
function PwBox({ id, value, onChange, autoComplete, show, label, showText, hideText }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ac-pw">
      <input id={id} type={open ? 'text' : 'password'} dir="ltr" autoComplete={autoComplete} value={value} onChange={onChange} required />
      <button type="button" className="ac-eye" onClick={() => setOpen(!open)} aria-pressed={open} aria-label={`${open ? hideText : showText} ${label}`}>
        {open ? hideText : showText}
      </button>
    </div>
  );
}

// 0..4 - only a hint for the person, the server decides what is accepted
function strength(p) {
  if (!p) return 0;
  let s = 0;
  if (p.length >= 8) s += 1;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s += 1;
  if (/\d/.test(p)) s += 1;
  if (/[^A-Za-z0-9]/.test(p) || p.length >= 12) s += 1;
  return s;
}

// Owner: "My account" - own details and the password
export default function OwnerAccount({ onSaved }) {
  const { t, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const fail = (err) => {
    const m = String((err && err.message) || '');
    if (lang !== 'ar') return m;
    const wait = /Too many failed attempts.*?(\d+)/i.exec(m);
    if (wait) return `محاولات غلط كتير. جرّب تاني بعد ${wait[1]} دقيقة`;
    const hit = AR_ERRORS.find(([re]) => re.test(m));
    return hit ? hit[1] : m;
  };
  const [form, setForm] = useState(null);
  const [orig, setOrig] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [emailPw, setEmailPw] = useState('');

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwDone, setPwDone] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);

  useEffect(() => {
    api.get('/profile')
      .then((d) => { const f = pick(d); setForm(f); setOrig(f); })
      .catch((e) => setError(e.message));
  }, []);

  const dirty = Boolean(form && orig && (form.name !== orig.name || form.email !== orig.email || form.phone !== orig.phone));
  const emailEdited = Boolean(form && orig && form.email.trim().toLowerCase() !== orig.email.toLowerCase());
  const set = (k) => (e) => { setSaved(false); setForm({ ...form, [k]: e.target.value }); };

  async function save(e) {
    e.preventDefault();
    setError('');
    setSaved(false);
    setBusy(true);
    try {
      const d = await api.patch('/profile', emailEdited ? { ...form, currentPassword: emailPw } : form);
      const f = pick(d);
      setForm(f);
      setOrig(f);
      setEmailPw('');
      setSaved(true);
      if (onSaved) onSaved();
    } catch (err) {
      setError(fail(err));
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(e) {
    e.preventDefault();
    setPwError('');
    setPwDone(false);
    if (next !== again) return setPwError(t('pw.mismatch'));
    if (!MIN_PW.test(next)) return setPwError(L('كلمة السر لازم تكون 8 حروف أو أرقام على الأقل، وفيها حرف ورقم.', 'The password needs 8 characters or more, with a letter and a number.'));
    setPwBusy(true);
    try {
      const d = await api.post('/auth/change-password', { currentPassword: current, newPassword: next });
      // The old token stops working after a password change, so keep the fresh one
      try { if (d && d.token) localStorage.setItem('attendance_token', d.token); } catch { /* ignore */ }
      setCurrent('');
      setNext('');
      setAgain('');
      setPwDone(true);
    } catch (err) {
      setPwError(fail(err));
    } finally {
      setPwBusy(false);
    }
  }

  const score = strength(next);
  const scoreText = [L('', ''), L('ضعيفة', 'Weak'), L('مقبولة', 'Fair'), L('كويسة', 'Good'), L('قوية', 'Strong')][score];
  const mismatch = again !== '' && next !== again;
  const matches = again !== '' && next === again;
  const showText = L('إظهار', 'Show');
  const hideText = L('إخفاء', 'Hide');

  return (
    <div className="ac-grid">
      <form className="card" onSubmit={save}>
        <h2>{t('ac.title')}</h2>
        {error && <div className="error" role="alert">{error}</div>}
        {!form && !error && <p className="muted">{t('common.loading')}</p>}
        {form && (
          <>
            <label htmlFor="oa-name">{t('ac.name')}</label>
            <input id="oa-name" autoComplete="name" value={form.name} onChange={set('name')} required />
            <label htmlFor="oa-email">{t('ac.email')}</label>
            <input id="oa-email" className="ac-ltr" type="email" dir="ltr" autoComplete="email" value={form.email} onChange={set('email')} required />
            <label htmlFor="oa-phone">{t('ac.phone')}</label>
            <input id="oa-phone" className="ac-ltr" type="tel" dir="ltr" autoComplete="tel" value={form.phone} onChange={set('phone')} />
            {emailEdited && (
              <>
                <label htmlFor="oa-emailpw">{L('كلمة السر الحالية (مطلوبة لتغيير الإيميل)', 'Current password (needed to change the email)')}</label>
                <PwBox id="oa-emailpw" autoComplete="current-password" value={emailPw} label={L('كلمة السر الحالية', 'Current password')} showText={showText} hideText={hideText}
                  onChange={(e) => setEmailPw(e.target.value)} />
              </>
            )}
            {saved && !dirty && <div className="notice" role="status">✓ {t('ac.saved')}</div>}
            <div className="actions">
              <button className="btn" type="submit" disabled={busy || !dirty || (emailEdited && !emailPw)}>{t('ac.save')}</button>
              {dirty && <button className="btn secondary" type="button" disabled={busy} onClick={() => { setForm(orig); setEmailPw(''); setSaved(false); setError(''); }}>{L('تراجع', 'Undo')}</button>}
            </div>
          </>
        )}
      </form>

      <form className="card" onSubmit={changePassword}>
        <h2>{t('pw.title')}</h2>
        <label htmlFor="oa-cur">{t('pw.current')}</label>
        <PwBox id="oa-cur" autoComplete="current-password" value={current} label={t('pw.current')} showText={showText} hideText={hideText}
          onChange={(e) => { setPwDone(false); setCurrent(e.target.value); }} />

        <label htmlFor="oa-new">{t('pw.new')}</label>
        <PwBox id="oa-new" autoComplete="new-password" value={next} label={t('pw.new')} showText={showText} hideText={hideText}
          onChange={(e) => { setPwDone(false); setNext(e.target.value); }} />
        {next && (
          <div className="ac-meter" aria-live="polite">
            <span className="ac-bars" aria-hidden="true">
              {[1, 2, 3, 4].map((i) => <i key={i} className={i <= score ? `on s${score}` : ''} />)}
            </span>
            <span className="muted small">{L('قوة كلمة السر', 'Strength')}: {scoreText}</span>
          </div>
        )}
        <p className="muted small">{L('8 حروف أو أرقام على الأقل، وفيها حرف ورقم.', 'At least 8 characters, with a letter and a number.')}</p>

        <label htmlFor="oa-again">{t('pw.again')}</label>
        <PwBox id="oa-again" autoComplete="new-password" value={again} label={t('pw.again')} showText={showText} hideText={hideText}
          onChange={(e) => { setPwDone(false); setAgain(e.target.value); }} />
        {mismatch && <p className="small bad-text">{t('pw.mismatch')}</p>}
        {matches && <p className="small ok-text">✓ {L('متطابقتين', 'They match')}</p>}

        {pwError && <div className="error" role="alert">{pwError}</div>}
        {pwDone && (
          <div className="notice" role="status">
            ✓ {t('pw.doneTitle')}
            <div className="small">{L('الأجهزة التانية اللي كانت مسجّلة دخول بالحساب ده اتسجّل خروجها.', 'Every other device signed in to this account was signed out.')}</div>
          </div>
        )}
        <button className="btn" type="submit" disabled={pwBusy || !current || !next || !again || mismatch}>{t('pw.save')}</button>
      </form>
    </div>
  );
}