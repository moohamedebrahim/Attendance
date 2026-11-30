import { useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';

export default function ChangePassword({ onBack }) {
  const { t } = useI18n();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (next !== again) return setError(t('pw.mismatch'));
    setBusy(true);
    try {
      const d = await api.post('/auth/change-password', { currentPassword: current, newPassword: next });
      // The old token stops working after a password change, so keep the fresh one
      try { if (d && d.token) localStorage.setItem('attendance_token', d.token); } catch { /* ignore */ }
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="center">
        <div className="card">
          <h1>{t('pw.doneTitle')}</h1>
          <p className="muted">{t('pw.doneText')}</p>
          <button className="btn" onClick={onBack}>{t('pw.back')}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="center">
      <form className="card" onSubmit={handleSubmit}>
        <h1>{t('pw.title')}</h1>

        <label htmlFor="cur">{t('pw.current')}</label>
        <input id="cur" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />

        <label htmlFor="new">{t('pw.new')}</label>
        <input id="new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />

        <label htmlFor="again">{t('pw.again')}</label>
        <input id="again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />

        {error && <div className="error" role="alert">{error}</div>}

        <button className="btn" type="submit" disabled={busy}>{t('pw.save')}</button>
        <button className="btn secondary" type="button" onClick={onBack}>{t('adj.cancel')}</button>
      </form>
    </div>
  );
}