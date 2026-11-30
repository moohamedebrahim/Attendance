import { useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import '../styles-pg.css';

// [Arabic, English] of what is counted
const LABELS = {
  attendance: ['أيام حضور', 'Attendance days'],
  photos: ['صور حضور', 'Check-in photos'],
  leaves: ['إجازات', 'Leaves'],
  permissions: ['أذونات', 'Permissions'],
  objections: ['اعتراضات', 'Objections'],
  loans: ['سلف', 'Loans'],
  adjustments: ['بونص وخصم', 'Bonus / deductions'],
  ratings: ['تقييمات', 'Ratings'],
  decisions: ['قرارات أيام', 'Day decisions'],
  corrections: ['طلبات تصحيح', 'Correction requests'],
  remote: ['شغل عن بُعد', 'Remote work'],
  overtime: ['أوفرتايم', 'Overtime'],
  notes: ['ملاحظات عنه', 'Notes about him'],
  profile: ['ملف شخصي', 'Profile'],
  profileFiles: ['ملفات', 'Files'],
  profileSections: ['أقسام الملف', 'Profile sections'],
  consent: ['موافقة الصور', 'Photo consent'],
  logins: ['سجل دخول', 'Sign-ins'],
  messages: ['رسائل', 'Messages'],
  audit: ['سجل نشاطه', 'His activity log'],
};

// For an employee who is disabled (he left): delete all of his data for good. A copy to download first is optional.
export default function PurgeEmployee({ id, name, onBack }) {
  const { lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [downloaded, setDownloaded] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState(null); // { deleted }

  async function openPanel() {
    setOpen(true);
    setError('');
    try {
      setInfo(await api.get(`/employees/${id}/purge-check`));
    } catch (err) {
      setError(localizeError(err.message));
    }
  }

  async function download() {
    setError('');
    setBusy('download');
    try {
      const d = await api.get(`/employees/${id}/export`);
      const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `employee-${id}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDownloaded(true);
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy('');
    }
  }

  async function purge() {
    setError('');
    setBusy('purge');
    try {
      const d = await api.post(`/employees/${id}/purge`, { confirmName: typed });
      setDone(d);
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy('');
    }
  }

  if (done) {
    return (
      <section className="card pg-card">
        <div className="notice" role="status">
          {L(`✓ اتمسحت بيانات ${name} نهائيًا (${done.deleted} سجل).`, `✓ All the data of ${name} was deleted (${done.deleted} records).`)}
        </div>
        <button type="button" className="btn" onClick={onBack}>{L('رجوع للموظفين', 'Back to the employees')}</button>
      </section>
    );
  }

  const blocked = info && !info.canDelete;
  const nameOk = typed.trim() === String(name).trim();
  const items = info ? Object.entries(info.counts).filter(([, n]) => n > 0) : [];

  return (
    <section className="card pg-card">
      <h2>{L('مسح بياناته نهائيًا', 'Delete his data for good')}</h2>
      <p className="muted small">
        {L('للموظف اللي مشي. بيتمسح كل حاجة عنه ومفيش رجوع.', 'For an employee who left. Everything about him is deleted and it cannot be undone.')}
      </p>
      {error && <div className="error" role="alert">{error}</div>}

      {!open && (
        <button type="button" className="btn danger" onClick={openPanel}>{L('تجهيز المسح', 'Prepare the deletion')}</button>
      )}

      {open && !info && !error && <p className="muted">...</p>}

      {open && info && (
        <>
          {items.length === 0
            ? <p className="muted">{L('مفيش بيانات مسجّلة عنه.', 'There is no data about him.')}</p>
            : (
              <ul className="pg-counts">
                {items.map(([key, n]) => (
                  <li key={key}>{L(LABELS[key][0], LABELS[key][1])} <bdi>{n}</bdi></li>
                ))}
              </ul>
            )}

          {info.isManager && (
            <div className="error" role="alert">{L('ده مدير قسم. غيّر مدير القسم الأول.', 'He manages a department. Change the department manager first.')}</div>
          )}
          {info.closedMonths.length > 0 && (
            <div className="error" role="alert">
              {L('اسمه ظاهر في شهور مقفولة، وبيانات الشهر المقفول ماينفعش تتمسح:', 'He is in closed months, and the data of a closed month cannot be deleted:')}{' '}
              <bdi>{info.closedMonths.join(' · ')}</bdi>
            </div>
          )}

          {!blocked && (
            <div className="pg-steps">
              <div className="pg-step">
                <strong>{L('اختياري: نزّل نسخة من بياناته', 'Optional: download a copy of his data')}</strong>
                <p className="muted small">{L('ملف فيه الحضور والطلبات والتسويات وغيرها. صور الحضور نفسها مش فيه (حجمها كبير).', 'A file with attendance, requests, adjustments and more. The check-in pictures themselves are not inside (they are too big).')}</p>
                <button type="button" className="btn secondary" disabled={busy !== ''} onClick={download}>
                  {downloaded ? L('✓ اتنزّل. نزّله تاني', '✓ Downloaded. Download again') : L('تنزيل النسخة', 'Download the copy')}
                </button>
              </div>

              <div className="pg-step">
                <strong>{L('اكتب اسمه عشان تأكد', 'Type his name to confirm')}</strong>
                <p className="muted small">{L('الاسم بالظبط:', 'The name exactly:')} <bdi>{name}</bdi></p>
                <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={name} />
                <button type="button" className="btn danger" disabled={!nameOk || busy !== ''} onClick={purge}>
                  {L('امسح بياناته نهائيًا', 'Delete his data for good')}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}