import { useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';

// The photo notice. The employee ticks "I know and I agree" once, before his first check-in.
// What he accepts is saved with its date and time and nobody can change it afterwards.
export default function PhotoConsent({ text, onAccepted }) {
  const { lang } = useI18n();
  const ar = lang === 'ar';
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function accept() {
    setError('');
    setBusy(true);
    try {
      await api.post('/consent/accept', { agree: true, lang });
      onAccepted();
    } catch (e) {
      setError(localizeError(e.message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ textAlign: 'start', marginTop: 12, padding: 14, borderRadius: 12, border: '1px solid #f0c36d', background: '#fff8e6', color: '#5b4a1a' }}>
      <strong>{ar ? 'إشعار مهم عن صورة الحضور' : 'Important notice about the check-in photo'}</strong>
      <p style={{ margin: '8px 0', lineHeight: 1.8 }}>{text[ar ? 'ar' : 'en']}</p>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ width: 20, height: 20, margin: 0 }} />
        {ar ? 'أعلم وأوافق' : 'I know and I agree'}
      </label>
      <p className="small" style={{ margin: '8px 0' }}>
        {ar ? 'هيتسجّل إقرارك بتاريخه ووقته، ومش هتقدر تغيّره أو تلغيه بعد كده.' : 'Your acceptance is saved with its date and time. You cannot change or cancel it afterwards.'}
      </p>
      {error && <div className="error" role="alert">{error}</div>}
      <button className="btn" type="button" disabled={!agree || busy} onClick={accept}>
        {ar ? 'تأكيد' : 'Confirm'}
      </button>
    </div>
  );
}