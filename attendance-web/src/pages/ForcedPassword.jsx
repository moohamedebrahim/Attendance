import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';

// Shown instead of the whole site after a reset: the person must replace the temporary password.
// After a correct emailed code (the owner) the old password is not asked, he only chooses a new one.
export default function ForcedPassword({ onDone, onLogout }) {
  const { t, lang } = useI18n();
  const ar = lang === 'ar';
  const [otpReset, setOtpReset] = useState(null); // null = still asking the server
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api.me()
      .then((u) => { if (alive) setOtpReset(Boolean(u.otpReset)); })
      .catch(() => { if (alive) setOtpReset(false); });
    return () => { alive = false; };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (next !== again) return setError(t('pw.mismatch'));
    setBusy(true);
    try {
      const d = otpReset
        ? await api.post('/auth/set-password', { newPassword: next })
        : await api.post('/auth/change-password', { currentPassword: current, newPassword: next });
      try { if (d && d.token) localStorage.setItem('attendance_token', d.token); } catch { /* ignore */ }
      await onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (otpReset === null) {
    return <div className="center"><p className="muted">{t('common.loading')}</p></div>;
  }

  return (
    <div className="center">
      <form className="card" onSubmit={handleSubmit}>
        <h1>{otpReset ? (ar ? 'اختار باسورد جديد' : 'Choose a new password') : t('pw.forcedTitle')}</h1>
        <p className="muted">
          {otpReset
            ? (ar ? 'دخلت بالكود اللي اتبعت على إيميلك. اختار باسورد جديد عشان تكمل.' : 'You signed in with the code sent to your email. Choose a new password to continue.')
            : t('pw.forcedText')}
        </p>

        {!otpReset && (
          <>
            <label htmlFor="fp-cur">{t('pw.forcedCurrent')}</label>
            <input id="fp-cur" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </>
        )}

        <label htmlFor="fp-new">{t('pw.new')}</label>
        <input id="fp-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />

        <label htmlFor="fp-again">{t('pw.again')}</label>
        <input id="fp-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />

        {error && <div className="error" role="alert">{error}</div>}

        <button className="btn" type="submit" disabled={busy}>{t('pw.save')}</button>
        <button className="btn secondary" type="button" onClick={onLogout}>{t('pw.forcedLogout')}</button>
      </form>
    </div>
  );
}