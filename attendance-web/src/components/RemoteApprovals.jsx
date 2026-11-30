import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import { dayLabel } from '../lib/month.js';
import '../styles-or.css';
import '../styles-rw.css';

const DATE_OPTS = { year: 'numeric', month: 'numeric', day: 'numeric' };
const token = () => { try { return localStorage.getItem('attendance_token'); } catch { return null; } };
const LRI = '\u2066';
const PDI = '\u2069';
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// How many whole days ago something was sent (0 when it is today)
const daysAgo = (iso) => {
  const n = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

// Owner (everyone) and department manager (his team): remote work requests to decide, and the proofs of the work to review
export default function RemoteApprovals({ onChanged }) {
  const { locale, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [data, setData] = useState({ pending: [], reports: [] });
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState(null); // null = the first tab that has something
  const [panel, setPanel] = useState(null); // { id, kind: 'decision' | 'review' } the rejection panel that is open
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => (
    api.get('/remote/team').then(setData).catch(() => {}).finally(() => setLoaded(true))
  ), []);

  useEffect(() => { load(); }, [load]);

  async function send(path, id, decision, note) {
    setError('');
    setBusy(true);
    try {
      await api.post(`/remote/${id}/${path}`, { decision, note });
      setPanel(null);
      setReason('');
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  async function download(r) {
    setError('');
    try {
      const res = await fetch(`/api/remote/${r.id}/file`, { headers: { Authorization: `Bearer ${token()}` } });
      if (!res.ok) throw new Error(L('تعذر تحميل الملف', 'Could not download the file'));
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url; a.download = r.fileName;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) { setError(err.message); }
  }

  const openPanel = (id, kind) => { setPanel({ id, kind }); setReason(''); setError(''); };
  const closePanel = () => { setPanel(null); setReason(''); };

  if (!loaded) return null;
  if (data.pending.length === 0 && data.reports.length === 0) return null;

  const day = (key) => dayLabel(key, locale, DATE_OPTS);
  const now = new Date();
  const todayKey = keyOf(now);
  const tomorrowKey = keyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));

  const toReview = data.reports.filter((r) => r.report && r.reviewStatus === 'pending');
  const others = data.reports.filter((r) => !(r.report && r.reviewStatus === 'pending'));

  // The state of one day of the last week: the ones that need a look come first
  const stateOf = (r) => {
    if (!r.report) return r.missing
      ? { rank: 0, cls: 'bad', text: L('ما بعتش إثبات', 'No proof sent') }
      : { rank: 4, cls: 'grey', text: L('لسه النهارده', 'Still today') };
    if (r.reviewStatus === 'pending') return { rank: 1, cls: 'warn', text: L('مستني مراجعة', 'Waiting for review') };
    if (r.reviewStatus === 'rejected') return { rank: 2, cls: 'bad', text: L('الإثبات اترفض', 'Proof rejected') };
    return { rank: 3, cls: 'ok', text: L('الإثبات اتقبل', 'Proof accepted') };
  };
  const week = others
    .map((r) => ({ r, s: stateOf(r) }))
    .sort((x, y) => x.s.rank - y.s.rank || (x.r.date < y.r.date ? 1 : x.r.date > y.r.date ? -1 : 0));
  const problems = week.filter((x) => x.s.rank <= 2).length;

  const cur = tab || (data.pending.length ? 'req' : toReview.length ? 'proof' : 'week');
  const tabs = [
    ['req', L('طلبات', 'Requests'), data.pending.length, false],
    ['proof', L('إثباتات للمراجعة', 'Proofs to review'), toReview.length, false],
    ['week', L('آخر 7 أيام', 'Last 7 days'), problems, true],
  ];

  const fileButton = (r) => r.hasFile && (
    <div className="rw-file">
      <button className="btn small secondary" type="button" onClick={() => download(r)}>{L('تحميل الملف', 'Download file')}: <bdi>{r.fileName}</bdi></button>
    </div>
  );

  // The panel that opens under a card when the owner / manager presses "reject"
  const rejectPanel = (r, kind) => {
    if (!panel || panel.id !== r.id || panel.kind !== kind) return null;
    const path = kind === 'review' ? 'review' : 'decision';
    const ok = reason.trim().length >= 3;
    return (
      <div className="rw-panel">
        <p className="small">
          {kind === 'review'
            ? L('لو رفضت الإثبات، اليوم بيتحسب غياب ويروح للمالك يحدد الخصم.', 'If you reject the proof the day counts as an absence and the owner decides the deduction.')
            : L('الموظف هيشوف سبب الرفض.', 'The employee will see the reason.')}
        </p>
        <label htmlFor={`rw-r-${r.id}`}>{L('سبب الرفض (مطلوب)', 'Reason (required)')}</label>
        <textarea id={`rw-r-${r.id}`} dir="auto" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        <div className="actions">
          <button className="btn small danger" type="button" disabled={busy || !ok} onClick={() => send(path, r.id, 'rejected', reason.trim())}>{L('تأكيد الرفض', 'Confirm the rejection')}</button>
          <button className="btn small secondary" type="button" disabled={busy} onClick={closePanel}>{L('رجوع', 'Back')}</button>
        </div>
      </div>
    );
  };

  return (
    <div className="stack rw">
      <div className="or-kinds" role="tablist">
        {tabs.map(([key, label, n, grey]) => (
          <button key={key} type="button" role="tab" aria-selected={cur === key} className={`or-kind${cur === key ? ' on' : ''}`} onClick={() => { setTab(key); closePanel(); setError(''); }}>
            {label}
            {n > 0 && <span className={`or-n${grey ? ' grey' : ''}`}>{n}</span>}
          </button>
        ))}
      </div>

      {error && <div className="error" role="alert">{error}</div>}

      {cur === 'req' && (
        <section className="card">
          <h2>{L('طلبات شغل من بره', 'Remote work requests')}</h2>
          {data.pending.length === 0 && <p className="muted">{L('مفيش طلبات مستنية.', 'No requests are waiting.')}</p>}
          {data.pending.map((r) => (
            <div className="rw-item" key={r.id}>
              <div className="rw-top">
                <div className="rw-who">
                  <strong><bdi>{r.name}</bdi></strong>
                  <span className="muted small"><bdi>{day(r.date)}</bdi></span>
                </div>
                <div className="rw-tags">
                  {r.date === todayKey && <span className="pill bad">{L('النهارده', 'Today')}</span>}
                  {r.date === tomorrowKey && <span className="pill warn">{L('بكرة', 'Tomorrow')}</span>}
                </div>
              </div>
              <p className="rw-text" dir="auto">{r.reason}</p>
              {typeof r.monthDays === 'number' && (
                <p className="muted small">
                  {r.monthDays === 0
                    ? L('أول يوم شغل من بره اتوافق عليه في الشهر ده.', 'No remote day has been approved for him that month yet.')
                    : L(`اتوافق له على ${r.monthDays} يوم شغل من بره في الشهر ده.`, `${r.monthDays} remote day(s) already approved for him that month.`)}
                </p>
              )}
              {!(panel && panel.id === r.id) && (
                <div className="actions">
                  <button className="btn small" type="button" disabled={busy} onClick={() => send('decision', r.id, 'approved', '')}>{L('موافقة', 'Approve')}</button>
                  <button className="btn small secondary" type="button" disabled={busy} onClick={() => openPanel(r.id, 'decision')}>{L('رفض', 'Reject')}</button>
                </div>
              )}
              {rejectPanel(r, 'decision')}
            </div>
          ))}
        </section>
      )}

      {cur === 'proof' && (
        <section className="card">
          <h2>{L('إثباتات شغل مستنية مراجعتك', 'Work proofs waiting for your review')}</h2>
          {toReview.length === 0 && <p className="muted">{L('مفيش إثباتات مستنية.', 'No proofs are waiting.')}</p>}
          {toReview.map((r) => {
            const wait = r.reportAt ? daysAgo(r.reportAt) : 0;
            return (
              <div className="rw-item" key={r.id}>
                <div className="rw-top">
                  <div className="rw-who">
                    <strong><bdi>{r.name}</bdi></strong>
                    <span className="muted small"><bdi>{day(r.date)}</bdi></span>
                  </div>
                  <div className="rw-tags">
                    {wait > 0 && <span className={`pill ${wait >= 3 ? 'bad' : 'warn'}`}>{L(`مستني من ${LRI}${wait}${PDI} يوم`, `Waiting ${wait} day(s)`)}</span>}
                  </div>
                </div>
                <p className="rw-text" dir="auto">{r.report}</p>
                {fileButton(r)}
                {!(panel && panel.id === r.id) && (
                  <div className="actions">
                    <button className="btn small" type="button" disabled={busy} onClick={() => send('review', r.id, 'approved', '')}>{L('قبول الإثبات', 'Accept proof')}</button>
                    <button className="btn small secondary" type="button" disabled={busy} onClick={() => openPanel(r.id, 'review')}>{L('رفض الإثبات', 'Reject proof')}</button>
                  </div>
                )}
                {rejectPanel(r, 'review')}
              </div>
            );
          })}
        </section>
      )}

      {cur === 'week' && (
        <section className="card">
          <h2>{L('الشغل من بره في آخر 7 أيام', 'Remote work in the last 7 days')}</h2>
          {week.length === 0 && <p className="muted">{L('مفيش أيام شغل من بره في آخر 7 أيام.', 'No remote days in the last 7 days.')}</p>}
          {week.map(({ r, s }) => (
            <div className="rw-item" key={r.id}>
              <div className="rw-top">
                <div className="rw-who">
                  <strong><bdi>{r.name}</bdi></strong>
                  <span className="muted small"><bdi>{day(r.date)}</bdi></span>
                </div>
                <div className="rw-tags"><span className={`pill ${s.cls}`}>{s.text}</span></div>
              </div>
              {r.report && <p className="rw-text" dir="auto">{r.report}</p>}
              {fileButton(r)}
              {r.reviewStatus === 'rejected' && r.reviewNote && <p className="bad-text small">{L('سبب الرفض', 'Reason')}: {r.reviewNote}</p>}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}