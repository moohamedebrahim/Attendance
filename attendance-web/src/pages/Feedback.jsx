import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import FeedbackInbox from './FeedbackInbox.jsx';

const KINDS = ['complaint', 'problem', 'suggestion', 'other'];
const KIND_CLS = { complaint: 'bad', problem: 'warn', suggestion: 'ok', other: 'grey' };
const STATUS_CLS = { new: 'warn', read: 'grey', replied: 'ok' };

function useWhen() {
  const { locale } = useI18n();
  return (iso) => {
    try { return new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; }
  };
}

// view="send": the employee writes a message and sees what he sent
// view="inbox": the owner or a department manager reads and answers the messages sent to him
export default function Feedback({ view }) {
  return view === 'inbox' ? <FeedbackInbox /> : <Send />;
}

function Send() {
  const { t, lang } = useI18n();
  const ar = lang === 'ar';
  const when = useWhen();
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ kind: 'suggestion', subject: '', message: '', to: 'owner' });
  const [tab, setTab] = useState('new'); // 'new' = write a message, 'mine' = what I sent
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/feedback/mine')
      .then((d) => {
        setData(d);
        setForm((f) => ({ ...f, to: d.canSendToManager ? 'manager' : 'owner' }));
        api.post('/feedback/seen').catch(() => {});
      })
      .catch((err) => setError(localizeError(err.message)));
  }, []);

  const setField = (key) => (e) => { setSent(false); setForm({ ...form, [key]: e.target.value }); };

  async function submit(e) {
    e.preventDefault();
    setError('');
    setSent(false);
    setBusy(true);
    try {
      await api.post('/feedback', form);
      setForm((f) => ({ ...f, subject: '', message: '' }));
      setSent(true);
      setData(await api.get('/feedback/mine'));
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  if (!data && !error) return <p className="muted">{t('common.loading')}</p>;

  // How many messages are left today (counted from what he sent in the last 24 hours; the server keeps the real limit)
  const limit = data ? data.limit : 5;
  const usedToday = data ? data.items.filter((m) => Date.now() - new Date(m.createdAt).getTime() < 24 * 60 * 60 * 1000).length : 0;
  const left = Math.max(0, limit - usedToday);
  const count = data ? data.items.length : 0;
  const managerName = data && data.managerName ? ` (\u2068${data.managerName}\u2069)` : '';

  return (
    <section className="card wide">
      <div className="req-tabs" role="tablist">
        <button type="button" role="tab" className="req-tab" aria-selected={tab === 'new'} onClick={() => setTab('new')}>
          {ar ? 'رسالة جديدة' : 'New message'}
        </button>
        <button type="button" role="tab" className="req-tab" aria-selected={tab === 'mine'} onClick={() => setTab('mine')}>
          {t('fb.mine')} <bdi>({count})</bdi>
        </button>
      </div>

      {error && <div className="error" role="alert">{error}</div>}

      {tab === 'new' && (
        <form className="req-form" onSubmit={submit}>
          <h2>{t('fb.title')}</h2>
          <p className="muted small">
            {ar ? `باقي لك ${left} من ${limit} رسائل النهارده.` : `${left} of ${limit} messages left today.`}
          </p>

          <label>{t('fb.kind')}</label>
          <div className="req-tabs" role="group" aria-label={t('fb.kind')}>
            {KINDS.map((k) => (
              <button key={k} type="button" className="req-tab" aria-selected={form.kind === k}
                onClick={() => { setSent(false); setForm({ ...form, kind: k }); }}>
                {t(`fb.kind.${k}`)}
              </button>
            ))}
          </div>

          <label htmlFor="fb-subject">{t('fb.subject')}</label>
          <input
            id="fb-subject"
            value={form.subject}
            onChange={setField('subject')}
            maxLength={80}
            placeholder={ar ? 'مثال: اقتراح لتنظيم الاجتماعات' : 'Example: A suggestion to organize meetings'}
            required
          />

          <label htmlFor="fb-message">{t('fb.message')}</label>
          <textarea id="fb-message" className="fb-text" rows={6} value={form.message} onChange={setField('message')} maxLength={1000} required />
          <p className="muted small"><bdi dir="ltr">{form.message.length} / 1000</bdi></p>

          <label>{t('fb.to')}</label>
          <div className="req-tabs" role="group" aria-label={t('fb.to')}>
            <button type="button" className="req-tab" disabled={!data || !data.canSendToManager}
              aria-selected={form.to === 'manager'} onClick={() => setForm({ ...form, to: 'manager' })}>
              {form.to === 'manager' && '✓ '}{t('fb.toManager')}{managerName}
            </button>
            <button type="button" className="req-tab"
              aria-selected={form.to === 'owner'} onClick={() => setForm({ ...form, to: 'owner' })}>
              {form.to === 'owner' && '✓ '}{t('fb.toOwner')}
            </button>
          </div>
          {data && !data.canSendToManager && <p className="muted small">{t('fb.noManager')}</p>}
          <p className="muted small">{t('fb.privacy')}</p>

          {sent && <div className="notice" role="status">{t('fb.sent')}</div>}
          <button className="btn" type="submit" disabled={busy}>{t('fb.send')}</button>
        </form>
      )}

      {tab === 'mine' && (
        <div>
          {data && data.items.length === 0 && <p className="muted">{t('fb.none')}</p>}
          {data && data.items.map((m) => (
            <div className="fb-item" key={m.id}>
              <div className="fb-top">
                <span className={`pill ${KIND_CLS[m.kind] || 'grey'}`}>{t(`fb.kind.${m.kind}`)}</span>
                <span className={`pill ${STATUS_CLS[m.status] || 'grey'}`}>{t(`fb.status.${m.status}`)}</span>
              </div>
              <strong>{m.subject}</strong>
              <div className="muted small">{t('fb.sentTo')}: {m.to === 'manager' ? t('fb.toManager') : t('fb.toOwner')} · {when(m.createdAt)}</div>
              <p className="fb-body">{m.message}</p>
              {m.reply && (
                <div className="notice">
                  <strong>{t('fb.reply')}</strong>
                  <p className="fb-body">{m.reply}</p>
                  <span className="muted small">{when(m.repliedAt)}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}