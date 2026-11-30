import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';

// "My account" for employees and managers: login email, password, language, details only the owner changes.
// The name and phone are edited in "My profile".
export default function Account({ onOpenPassword }) {
  const { t, lang, setLang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [profile, setProfile] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(''); // the current password, asked only when the email changes
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/profile').then((d) => {
      setProfile(d.profile);
      setEmail(d.profile.email);
    }).catch((e) => setError(localizeError(e.message)));
  }, []);

  const dirty = profile ? email.trim() !== (profile.email || '') : false;

  async function save(e) {
    e.preventDefault();
    setError(''); setSaved(false);
    if (!password) {
      setError(L('اكتب كلمة السر الحالية عشان تغيّر الإيميل.', 'Enter your current password to change the email.'));
      return;
    }
    setBusy(true);
    try {
      // The name and phone go back as they are; only the email can change here
      const d = await api.patch('/profile', { name: profile.name, email, phone: profile.phone, currentPassword: password });
      setProfile(d.profile);
      setEmail(d.profile.email);
      setPassword('');
      setSaved(true);
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack profile-page">
      <form className="card" onSubmit={save}>
        <h2>{L('بيانات الدخول', 'Login details')}</h2>
        <label htmlFor="ac-email">{t('ac.email')}</label>
        <input id="ac-email" type="email" dir="ltr" value={email} onChange={(e) => { setSaved(false); setEmail(e.target.value); }} required />
        <p className="muted small">{L('ده البريد اللي بتسجّل بيه الدخول.', 'This is the email you sign in with.')}</p>
        {dirty && (
          <>
            <label htmlFor="ac-pw">{L('كلمة السر الحالية', 'Current password')}</label>
            <input id="ac-pw" type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(e) => { setError(''); setPassword(e.target.value); }} />
            <p className="muted small">{L('بنطلبها عشان نتأكد إنك إنت اللي بتغيّر الإيميل.', 'We ask for it to make sure it is you who changes the email.')}</p>
          </>
        )}
        <p className="muted small">{L('الاسم ورقم التليفون بتعدّلهم من صفحة "ملفي".', 'You edit your name and phone in "My profile".')}</p>
        {error && <div className="error" role="alert">{error}</div>}
        {saved && <div className="notice" role="status">{t('ac.saved')}</div>}
        <button className="btn pf-main" type="submit" disabled={busy || !profile || !dirty}>{t('ac.save')}</button>
      </form>

      <section className="card">
        <h2>{L('الأمان', 'Security')}</h2>
        <p className="muted small">{L('غيّر كلمة السر بين وقت والتاني عشان حسابك يفضل آمن.', 'Change your password from time to time to keep your account safe.')}</p>
        <button className="btn secondary pf-main" type="button" onClick={onOpenPassword}>{t('item.changePassword')}</button>
      </section>

      <section className="card">
        <h2>{t('settings.language')}</h2>
        <p className="muted small">{t('settings.languageHint')}</p>
        <div className="seg" role="group" aria-label={t('settings.language')}>
          <button className={lang === 'ar' ? 'on' : ''} onClick={() => setLang('ar')} aria-pressed={lang === 'ar'}>العربية</button>
          <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')} aria-pressed={lang === 'en'}>English</button>
        </div>
      </section>

      <section className="card">
        <h2>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: '-2px', marginInlineEnd: 8 }}>
            <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          {t('ac.byOwner')}
        </h2>
        {profile && (
          <table className="info"><tbody>
            <tr><td>{L('القسم', 'Department')}</td><td>{profile.department || '—'}</td></tr>
            <tr><td>{t('ac.shift')}</td><td>{L('من', 'From')} <bdi>{profile.shiftStart}</bdi> {L('إلى', 'to')} <bdi>{profile.shiftEnd}</bdi></td></tr>
            <tr><td>{t('ac.salary')}</td><td>{profile.baseSalary > 0 ? `${profile.baseSalary} ${t('sal.currency')}` : '—'}</td></tr>
          </tbody></table>
        )}
        <p className="muted small">{L('لو عايز تغيّر حاجة منهم كلّم المالك.', 'To change any of these, talk to the owner.')}</p>
      </section>
    </div>
  );
}