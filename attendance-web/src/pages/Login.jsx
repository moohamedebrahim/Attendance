import { useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';

const eye = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
const eyeOff = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a19.8 19.8 0 0 1 5.06-5.94" />
    <path d="M9.9 4.24A10.9 10.9 0 0 1 12 5c7 0 11 7 11 7a19.9 19.9 0 0 1-3.17 4.19" />
    <path d="M14.12 14.12A3 3 0 1 1 9.88 9.88" />
    <line x1="1" y1="1" x2="23" y2="23" />
  </svg>
);

const globe = (
  <svg className="lang-globe" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10" />
    <path d="M2 12h20" />
    <path d="M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z" />
  </svg>
);

// A small "pill" with the two languages: the chosen one is a blue chip, the other one is plain text
const LANG_CSS = `
.lang-switch { position: fixed; top: 16px; inset-inline-end: 16px; z-index: 10; display: flex; align-items: center; gap: 2px;
  padding: 4px; border-radius: 999px; background: rgba(255,255,255,0.75); border: 1px solid #e5e7eb;
  box-shadow: 0 4px 14px rgba(15,23,42,0.08); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
.lang-switch .lang-globe { color: #9ca3af; margin-inline: 8px 4px; }
.lang-switch button { all: unset; box-sizing: border-box; cursor: pointer; padding: 7px 16px; border-radius: 999px;
  font-size: 13px; font-weight: 600; line-height: 1; color: #6b7280; transition: background .2s, color .2s, box-shadow .2s, transform .1s; }
.lang-switch button:hover { color: #111827; }
.lang-switch button:active { transform: scale(0.96); }
.lang-switch button.on { background: #4f6bed; color: #fff; box-shadow: 0 2px 8px rgba(79,107,237,0.35); }
.lang-switch button:focus-visible { outline: 2px solid #4f6bed; outline-offset: 2px; }
@media (max-width: 420px) { .lang-switch .lang-globe { display: none; } .lang-switch button { padding: 7px 13px; } }
.otp-input { text-align: center; font-size: 28px; letter-spacing: 10px; font-weight: 700; direction: ltr; }
`;

export default function Login({ onLoggedIn }) {
  const { t, lang, setLang } = useI18n();
  const ar = lang === 'ar';
  const L = (a, e) => (ar ? a : e);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('password'); // 'password' or 'otp' (the code that was emailed to the owner)
  const [code, setCode] = useState('');
  const [locked, setLocked] = useState(false); // too many wrong passwords: offer "send me a code"

  // What the person reads for each answer of the code endpoints
  function codeMessage(c, wait) {
    if (c === 'otp_wrong') return L('الكود غلط. راجعه وجرّب تاني.', 'Wrong code. Check it and try again.');
    if (c === 'otp_expired') return L('الكود انتهى أو اتستخدم قبل كده. اطلب كود جديد.', 'The code expired or was already used. Ask for a new one.');
    if (c === 'otp_locked') return L('اتحاولت غلط كتير. اطلب كود جديد، أو جرّب بعد ساعة.', 'Too many wrong tries. Ask for a new code, or try again in an hour.');
    if (c === 'otp_wait') return L(`استنى ${wait || 60} ثانية وبعدين اطلب كود جديد.`, `Wait ${wait || 60} seconds, then ask for a new code.`);
    if (c === 'otp_unavailable') return L('مقدرناش نبعت الإيميل دلوقتي. جرّب بعد شوية.', 'We could not send the email right now. Try again in a little while.');
    return L('حصلت مشكلة. جرّب تاني.', 'Something went wrong. Try again.');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLocked(false);
    setBusy(true);
    try {
      const user = await api.login(email, password);
      onLoggedIn(user);
    } catch (err) {
      const d = err.data || {};
      if (d.otp) {
        // The owner: a code was emailed (or one is already waiting). The page asks for it.
        setStep('otp');
        setCode('');
        setNotice(err.status === 429
          ? L('فيه كود اتبعت على إيميل الحساب. اكتبه هنا، أو اطلب كود جديد.', 'A code was sent to the account email. Type it here, or ask for a new one.')
          : L('غلطت في الباسورد 5 مرات. بعتنالك كود من 6 أرقام على إيميل الحساب. اكتبه هنا.', 'Five wrong passwords. We sent a 6-digit code to the account email. Type it here.'));
      } else if (d.code === 'otp_unavailable') {
        setError(codeMessage('otp_unavailable'));
      } else {
        setError(err.message);
        setLocked(err.status === 429);
      }
      setBusy(false);
    }
  }

  // "Send me a code" (after the sign-in was locked by wrong passwords) and "send it again"
  async function sendCode() {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api.otpSend(email);
      setStep('otp');
      setCode('');
      setNotice(L(
        'لو ده إيميل المالك، بعتنالك كود من 6 أرقام. صالح 10 دقايق. بص في Spam لو ماوصلش.',
        'If this is the owner email, a 6-digit code was sent. It is valid for 10 minutes. Check Spam if it does not arrive.'
      ));
    } catch (err) {
      const d = err.data || {};
      setError(d.code ? codeMessage(d.code, d.wait) : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const user = await api.otpVerify(email, code);
      onLoggedIn(user);
    } catch (err) {
      const d = err.data || {};
      setError(d.code ? codeMessage(d.code, d.wait) : err.message);
      setBusy(false);
    }
  }

  function backToPassword() {
    setStep('password');
    setCode('');
    setError('');
    setNotice('');
    setPassword('');
  }

  return (
    <div className="center">
      <style>{LANG_CSS}</style>

      {/* The language of the whole site */}
      <div className="lang-switch" role="group" aria-label={ar ? 'اللغة' : 'Language'}>
        {globe}
        {[['ar', 'العربية'], ['en', 'English']].map(([c, label]) => (
          <button
            key={c}
            type="button"
            className={lang === c ? 'on' : ''}
            aria-pressed={lang === c}
            onClick={() => setLang(c)}
          >
            {label}
          </button>
        ))}
      </div>

      {step === 'otp' ? (
        <form className="card" onSubmit={handleVerify}>
          <h1>{L('اكتب الكود', 'Enter the code')}</h1>
          {notice && <p className="muted">{notice}</p>}

          <label htmlFor="otp">{L('الكود (6 أرقام)', 'Code (6 digits)')}</label>
          <input
            id="otp"
            className="otp-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            autoFocus
            required
          />

          {error && <div className="error" role="alert">{error}</div>}

          <button className="btn" type="submit" disabled={busy || code.length < 6}>
            {busy ? t('login.busy') : L('تأكيد', 'Confirm')}
          </button>
          <button className="btn secondary" type="button" disabled={busy} onClick={sendCode}>
            {L('ابعت الكود تاني', 'Send the code again')}
          </button>
          <button className="btn secondary" type="button" disabled={busy} onClick={backToPassword}>
            {L('رجوع', 'Back')}
          </button>
        </form>
      ) : (
        <form className="card" onSubmit={handleSubmit}>
          <h1>{ar ? 'أهلًا بك' : 'Welcome'}</h1>
          <p className="muted">{ar ? 'تسجيل حضور' : 'Check in'}</p>

          <label htmlFor="email">{t('login.email')}</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <label htmlFor="password">{t('login.password')}</label>
          <div style={{ position: 'relative' }}>
            <input
              id="password"
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ paddingInlineEnd: 46 }}
              required
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? (ar ? 'إخفاء كلمة السر' : 'Hide password') : (ar ? 'إظهار كلمة السر' : 'Show password')}
              aria-pressed={show}
              style={{
                position: 'absolute', top: '50%', insetInlineEnd: 10, transform: 'translateY(-50%)',
                background: 'none', border: 0, padding: 4, cursor: 'pointer', color: '#6b7280',
                display: 'flex', alignItems: 'center',
              }}
            >
              {show ? eyeOff : eye}
            </button>
          </div>

          {error && <div className="error" role="alert">{error}</div>}

          <button className="btn" type="submit" disabled={busy}>
            {busy ? t('login.busy') : t('login.submit')}
          </button>

          {locked && (
            <button className="btn secondary" type="button" disabled={busy || !email} onClick={sendCode}>
              {L('ابعتلي كود على الإيميل', 'Email me a code')}
            </button>
          )}
        </form>
      )}
    </div>
  );
}