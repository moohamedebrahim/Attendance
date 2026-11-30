import { useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';

// A button that resets one person's password and shows the temporary one a single time
export default function ResetPassword({ userId }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [temp, setTemp] = useState('');
  const [copied, setCopied] = useState(false);

  async function reset() {
    if (!window.confirm(t('rpw.confirm'))) return;
    setError('');
    setCopied(false);
    setBusy(true);
    try {
      const d = await api.post(`/auth/reset-password/${userId}`);
      setTemp(d.temporaryPassword);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(temp);
      setCopied(true);
    } catch { /* the password is on the screen anyway */ }
  }

  return (
    <div style={{ marginTop: 10 }}>
      {error && <div className="error" role="alert">{error}</div>}

      {temp ? (
        <div className="notice" role="status">
          <strong>{t('rpw.title')}</strong>
          <div style={{ margin: '8px 0' }}>
            <bdi dir="ltr" style={{ fontSize: '1.3rem', fontWeight: 700, letterSpacing: 2, userSelect: 'all' }}>{temp}</bdi>
          </div>
          <p className="muted small">{t('rpw.hint')}</p>
          <div className="actions">
            <button type="button" className="btn small" onClick={copy}>{copied ? t('rpw.copied') : t('rpw.copy')}</button>
            <button type="button" className="btn small secondary" onClick={() => setTemp('')}>{t('rpw.done')}</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn small secondary" disabled={busy} onClick={reset}>{t('rpw.button')}</button>
      )}
    </div>
  );
}