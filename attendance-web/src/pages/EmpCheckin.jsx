import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { formatTime } from '../lib/month.js';
import { localizeError } from '../lib/errors.js';
import { shrinkPhoto } from '../lib/photo.js';
import CameraCapture from '../components/CameraCapture.jsx';
import PhotoConsent from '../components/PhotoConsent.jsx';
import '../styles-ck.css';

const STATUS_CLS = { on_time: 'ok', late: 'warn', very_late: 'bad' };

function formatMinutes(total, t) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? t('fmt.hm', { h, m }) : t('fmt.m', { m });
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 20000);
    return () => clearInterval(id);
  }, []);
  return now;
}

// Ticks every second, only while "active" (the employee is checked in and not checked out yet)
function useSecond(active) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

// 3725 seconds -> "01:02:05"
function hms(totalSeconds) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

export default function EmpCheckin({ user }) {
  const { t, locale, lang } = useI18n();
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const now = useClock();
  const fileRef = useRef(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [consent, setConsent] = useState(null); // null = loading; { accepted, text }

  // The "how long since I checked in" counter runs until he checks out
  const running = Boolean(record && !record.checkOut);
  const tick = useSecond(running);
  const elapsed = running ? Math.max(0, Math.floor((tick - new Date(record.checkIn).getTime()) / 1000)) : 0;

  useEffect(() => {
    api.get('/attendance/today').then((d) => setRecord(d.attendance)).catch((e) => setError(localizeError(e.message))).finally(() => setLoading(false));
    api.get('/consent/me').then(setConsent).catch(() => setConsent({ accepted: true, text: { ar: '', en: '' } }));
  }, []);

  // The live camera opens (when the browser allows it); otherwise the phone's own camera app is used
  function startPhoto() {
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) setCameraOpen(true);
    else if (fileRef.current) fileRef.current.click();
  }

  function onCaptured(photo) {
    setCameraOpen(false);
    act('/attendance/check-in', { photo });
  }

  // Fallback: a picture chosen from the phone's camera app is shrunk and sent with the check-in
  async function onPhoto(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const photo = await shrinkPhoto(file);
      await act('/attendance/check-in', { photo });
    } catch {
      setError(t('ck.photoFail'));
    }
  }

  async function act(path, body) {
    setError('');
    setBusy(true);
    try {
      const d = await api.post(path, body);
      setRecord(d.attendance);
    } catch (e) {
      setError(localizeError(e.message));
    } finally {
      setBusy(false);
    }
  }

  const clock = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Cairo' });
  const date = now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' });

  // Late time as hours and minutes: "(تأخير 2 س 44 د)" / "(2 h 44 m late)"
  const lateText = record && record.lateMinutes > 0
    ? (lang === 'ar'
      ? `(تأخير ${formatMinutes(record.lateMinutes, t)})`
      : `(${formatMinutes(record.lateMinutes, t)} late)`)
    : '';

  return (
    <div className="dash">
      <div className="banner">
        {record
          ? (record.checkOut ? t('dash.checkedOut', { time: formatTime(record.checkOut) }) : t('dash.checkedIn', { time: formatTime(record.checkIn) }))
          : t('dash.notYet')}
        {user.shiftStart && <> · {t('ck.shift', { from: user.shiftStart, to: user.shiftEnd })}</>}
      </div>

      <section className="card punch-card">
        <h2>{t('ck.title')}</h2>
        <div className="punch-time">{clock}</div>
        <div className="punch-date">{date}</div>

        {loading && <p className="muted">{t('common.loading')}</p>}

        {running && (
          <div className="ck-timer">
            <div className="muted small">{lang === 'ar' ? 'بقالك مسجّل دخول' : 'Time since you checked in'}</div>
            <div className="ck-timer-num">{hms(elapsed)}</div>
          </div>
        )}

        {record && (
          <table className="info"><tbody>
            <tr><td>{t('home.checkedInAt')}</td><td>{formatTime(record.checkIn)}</td></tr>
            <tr>
              <td>{t('home.status')}</td>
              <td>
                <span className={`pill ${STATUS_CLS[record.status]}`}>{t(`status.${record.status}`)}</span>
                {lateText && ` ${lateText}`}
              </td>
            </tr>
            <tr><td>{t('home.checkedOutAt')}</td><td>{record.checkOut ? formatTime(record.checkOut) : '—'}</td></tr>
            {record.checkOut && <tr><td>{t('home.worked')}</td><td>{formatMinutes(record.workedMinutes, t)}</td></tr>}
          </tbody></table>
        )}

        {error && <div className="error" role="alert">{error}</div>}

        {!loading && !record && consent && !consent.accepted && (
          <PhotoConsent text={consent.text} onAccepted={() => setConsent({ ...consent, accepted: true })} />
        )}

        {!loading && !record && consent && consent.accepted && (
          <>
            <input ref={fileRef} type="file" accept="image/*" capture="user" hidden onChange={onPhoto} />
            <button className="btn" onClick={startPhoto} disabled={busy}>{t('ck.withPhoto')}</button>
          </>
        )}
        {record && !record.checkOut && <button className="btn out" onClick={() => act('/attendance/check-out')} disabled={busy}>{t('home.checkOut')}</button>}
        {record && record.checkOut && <p className="muted" style={{ marginTop: 14 }}>{t('home.done')}</p>}
      </section>

      {cameraOpen && <CameraCapture onCapture={onCaptured} onClose={() => setCameraOpen(false)} />}
    </div>
  );
}