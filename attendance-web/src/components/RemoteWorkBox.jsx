import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { dayLabel } from '../lib/month.js';
import LeaveStatus from './LeaveStatus.jsx';
import QuickButton from './QuickButton.jsx';

const DATE_OPTS = { year: 'numeric', month: 'numeric', day: 'numeric' };
const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return keyOf(d); };
// "2026-11-10" - 2 days -> "2026-11-08"
const back = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

const REPORT_LATE_DAYS = 2; // same as the server: the proof can be sent for this many days back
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

// The employee's remote work: a button on top of the home page that opens a panel
// (ask for a day, follow the requests, send the proof of the day: text + file).
// sel = which panel is open now (undefined = nobody touched yet), onSelect changes it.
export default function RemoteWorkBox({ sel, onSelect }) {
  const { t, locale, lang } = useI18n();
  const ar = lang === 'ar';
  const [items, setItems] = useState(null);
  const [today, setToday] = useState(addDays(0));
  const [date, setDate] = useState(addDays(1));
  const [reason, setReason] = useState('');
  const [drafts, setDrafts] = useState({});
  const [files, setFiles] = useState({}); // request id -> { name, data }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => (
    api.get('/remote/mine')
      .then((d) => { setItems(d.items); setToday(d.today); })
      .catch(() => setItems([]))
  ), []);

  useEffect(() => { load(); }, [load]);

  async function run(action) {
    setError('');
    setBusy(true);
    try {
      await action();
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const sendRequest = () => run(async () => {
    await api.post('/remote', { date, reason });
    setReason('');
  });

  const sendReport = (r) => run(async () => {
    await api.post('/remote/report', { date: r.date, report: drafts[r.id] || '', file: files[r.id] || undefined });
    setDrafts((d) => ({ ...d, [r.id]: '' }));
    setFiles((f) => { const n = { ...f }; delete n[r.id]; return n; });
  });

  const cancel = (r) => run(() => api.post(`/remote/${r.id}/cancel`, {}));

  function pickFile(r, e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const mime = TYPES[ext];
    if (!mime) { setError(ar ? 'النوع ده مش مسموح. ارفع PDF أو صورة أو Word أو Excel أو نص' : 'This type is not allowed. Use PDF, image, Word, Excel or text'); return; }
    if (file.size > MAX_FILE) { setError(ar ? 'الملف لازم يكون 2 ميجا أو أقل' : 'The file must be 2 MB or less'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = String(reader.result).split(',')[1] || '';
      setFiles((f) => ({ ...f, [r.id]: { name: file.name, data: `data:${mime};base64,${base64}` } }));
    };
    reader.onerror = () => setError(ar ? 'مقدرتش أقرأ الملف' : 'Could not read the file');
    reader.readAsDataURL(file);
  }

  async function download(r) {
    setError('');
    try {
      const res = await fetch(`/api/remote/${r.id}/file`, { headers: { Authorization: `Bearer ${token()}` } });
      if (!res.ok) throw new Error(ar ? 'تعذر تحميل الملف' : 'Could not download the file');
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url; a.download = r.fileName;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) { setError(err.message); }
  }

  if (!items) return null;

  const limit = back(today, REPORT_LATE_DAYS);
  const needReport = items.filter((r) => r.status === 'approved' && r.date <= today && r.date >= limit && !r.report);
  const day = (key) => dayLabel(key, locale, DATE_OPTS);
  const open = sel === undefined ? needReport.length > 0 : sel === 'rw';

  // What happened to the proof of an approved day
  function proofLine(r) {
    if (r.status !== 'approved' || r.date > today) return null;
    if (!r.report) {
      return r.date < limit
        ? <div className="bad-text small">{ar ? 'فات ميعاد تسليم الإثبات، اليوم ده اتحسب غياب وهيتعرض على المالك.' : 'The time for the proof ended. This day counts as an absence and goes to the owner.'}</div>
        : null;
    }
    if (r.reviewStatus === 'approved') {
      return <div className="ok-text small">{ar ? 'الإثبات اتقبل ✓' : 'Proof accepted ✓'}{r.reviewNote ? ` · ${r.reviewNote}` : ''}</div>;
    }
    if (r.reviewStatus === 'rejected') {
      return <div className="bad-text small">{ar ? 'الإثبات اترفض، اليوم ده اتحسب غياب وهيتعرض على المالك.' : 'The proof was rejected. This day counts as an absence and goes to the owner.'}{r.reviewNote ? ` · ${r.reviewNote}` : ''}</div>;
    }
    return <div className="muted small">{ar ? 'الإثبات اتبعت ومستني مراجعة المدير.' : 'Proof sent, waiting for the manager’s review.'}</div>;
  }

  return (
    <>
      <QuickButton
        title={t('rw.title')}
        badge={needReport.length}
        open={open}
        onClick={() => onSelect(open ? null : 'rw')}
      />

      {open && (
        <section className="card quick-panel">
          <h2>{t('rw.title')}</h2>
          {error && <div className="error" role="alert">{error}</div>}

          {needReport.map((r) => (
            <div className="fb-item fb-new" key={r.id}>
              <strong>{t('rw.reportTitle', { date: day(r.date) })}</strong>
              <p className="muted small">
                {ar
                  ? 'اكتب إنت عملت إيه في اليوم ده (10 حروف على الأقل). لو عندك ملف يثبت الشغل (مشروع، تسليم، صورة...) ارفعه. المدير هيراجع الإثبات، ولو اترفض أو ماتبعتش في الميعاد اليوم بيتحسب غياب.'
                  : 'Write what you did that day (10 characters at least). If you have a file that proves the work (a project, a delivery, a picture...) attach it. Your manager reviews the proof; if it is rejected or not sent in time the day counts as an absence.'}
              </p>
              <textarea
                className="fb-text"
                rows={4}
                maxLength={2000}
                value={drafts[r.id] || ''}
                onChange={(e) => setDrafts((d) => ({ ...d, [r.id]: e.target.value }))}
              />
              <label className="btn small secondary" style={{ display: 'inline-block', cursor: 'pointer' }}>
                {ar ? 'إرفاق ملف (اختياري)' : 'Attach a file (optional)'}
                <input type="file" hidden disabled={busy} onChange={(e) => pickFile(r, e)} accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.txt" />
              </label>
              {files[r.id] && (
                <div className="muted small">
                  <bdi>{files[r.id].name}</bdi>{' '}
                  <button className="btn small secondary" type="button" onClick={() => setFiles((f) => { const n = { ...f }; delete n[r.id]; return n; })}>{ar ? 'شيل' : 'Remove'}</button>
                </div>
              )}
              <div>
                <button className="btn" type="button" disabled={busy || (drafts[r.id] || '').trim().length < 10} onClick={() => sendReport(r)}>{t('rw.reportSend')}</button>
              </div>
            </div>
          ))}

          <p className="muted small">{t('rw.hint')}</p>
          <label htmlFor="rw-date">{t('rw.date')}</label>
          <input id="rw-date" type="date" value={date} min={addDays(1)} max={addDays(14)} onChange={(e) => setDate(e.target.value)} />
          <label htmlFor="rw-reason">{t('rw.reason')}</label>
          <textarea id="rw-reason" className="fb-text" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          <button className="btn" type="button" disabled={busy || !date || reason.trim().length < 3} onClick={sendRequest}>{t('rw.send')}</button>

          {items.length === 0 && <p className="muted small">{t('rw.none')}</p>}
          {items.map((r) => (
            <div className="line" key={r.id}>
              <div>
                <strong>{day(r.date)}</strong> <LeaveStatus status={r.status} />
                <div className="muted small">{r.reason}</div>
                {r.decisionNote && <div className="muted small">{t('rw.note', { note: r.decisionNote })}</div>}
                {r.status === 'approved' && r.report && r.hasFile && (
                  <div className="small">
                    <button className="btn small secondary" type="button" onClick={() => download(r)}>{ar ? 'تحميل الملف' : 'Download file'}: <bdi>{r.fileName}</bdi></button>
                  </div>
                )}
                {proofLine(r)}
              </div>
              {(r.status === 'pending' || (r.status === 'approved' && r.date > today)) && (
                <button className="btn small secondary" type="button" disabled={busy} onClick={() => cancel(r)}>{t('rw.cancel')}</button>
              )}
            </div>
          ))}
        </section>
      )}
    </>
  );
}