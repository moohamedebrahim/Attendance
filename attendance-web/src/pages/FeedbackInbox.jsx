import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import '../styles-fbx.css';

const KIND_DOT = { complaint: 'bad', problem: 'warn', suggestion: 'ok', other: 'grey' };
const STATUS_CLS = { new: 'warn', read: 'grey', replied: 'ok' };
const LRI = '\u2066';
const FSI = '\u2068';
const PDI = '\u2069';

const initial = (name) => (name || '?').trim().charAt(0).toUpperCase();

// The owner or a department manager reads and answers the messages sent to him
export default function FeedbackInbox() {
  const { t, locale, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [open, setOpen] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('needs');

  useEffect(() => {
    api.get('/feedback/inbox').then((d) => setItems(d.items)).catch((err) => setError(err.message));
  }, []);

  const stamp = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const date = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    return `${LRI}${date}${PDI} · ${d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`;
  };

  const patch = (id, changes) => setItems((list) => list.map((m) => (m.id === id ? { ...m, ...changes } : m)));

  function toggle(m) {
    setOpen(open === m.id ? null : m.id);
    if (open !== m.id && m.status === 'new') {
      api.post(`/feedback/${m.id}/read`).then(() => patch(m.id, { status: 'read' })).catch(() => {});
    }
  }

  async function sendReply(m) {
    setError('');
    setOk('');
    setBusy(true);
    try {
      const d = await api.post(`/feedback/${m.id}/reply`, { reply: (drafts[m.id] || '').trim() });
      patch(m.id, { status: 'replied', reply: d.reply, repliedAt: d.repliedAt });
      setDrafts((x) => ({ ...x, [m.id]: '' }));
      setOpen(null);
      setOk(L('الرد اتبعت، والموظف هيشوفه في صفحته.', 'Reply sent. The employee will see it on his page.'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const all = items || [];
  const needs = useMemo(
    () => all.filter((m) => m.status !== 'replied').sort((a, b) => (a.status === 'new' ? 0 : 1) - (b.status === 'new' ? 0 : 1)),
    [all]
  );
  const replied = useMemo(() => all.filter((m) => m.status === 'replied'), [all]);
  const tabs = [
    ['needs', L('محتاجة رد', 'Needs a reply'), needs],
    ['replied', L('اتردّ عليها', 'Answered'), replied],
    ['all', L('الكل', 'All'), all],
  ];
  const shown = (tabs.find((x) => x[0] === tab) || tabs[0])[2];

  if (!items && !error) return <p className="muted">{t('common.loading')}</p>;

  function empty() {
    if (!items) return null;
    if (tab === 'needs') {
      return (
        <div className="fbx-empty">
          <div className="fbx-empty-icon">✓</div>
          <strong>{L('مفيش رسائل مستنية رد', 'No messages are waiting for a reply')}</strong>
          <p className="muted small">{L('لما موظف يبعتلك رسالة هتظهر هنا ويوصلك إشعار.', 'When an employee writes to you it shows up here.')}</p>
        </div>
      );
    }
    return <p className="muted fbx-empty">{tab === 'replied' ? L('لسه مفيش رسائل اتردّ عليها.', 'Nothing answered yet.') : t('fb.inboxNone')}</p>;
  }

  return (
    <div className="stack">
      {error && <div className="error" role="alert">{error}</div>}
      {ok && <div className="notice" role="status">{ok}</div>}

      <section className="card">
        <h2>{t('fb.inbox')}</h2>
        <div className="fbx-tabs" role="tablist">
          {tabs.map(([key, label, list]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={`fbx-tab${tab === key ? ' on' : ''}`} onClick={() => setTab(key)}>
              {label}<span className="fbx-count">{list.length}</span>
            </button>
          ))}
        </div>

        {shown.length === 0 && empty()}

        {shown.map((m) => {
          const isOpen = open === m.id;
          const unread = m.status === 'new';
          return (
            <div className={`fbx-item${unread ? ' unread' : ''}`} key={m.id}>
              <div
                className="fbx-head"
                role="button"
                tabIndex={0}
                aria-expanded={isOpen}
                onClick={() => toggle(m)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(m); } }}
              >
                <div className="fbx-av" aria-hidden="true">{initial(m.senderName)}</div>
                <div className="fbx-main">
                  <div className="fbx-who">
                    <strong><bdi>{m.senderName}</bdi></strong>
                    {m.department && <span className="fbx-dept"><bdi>{m.department}</bdi></span>}
                    <span className="muted small fbx-when">{stamp(m.createdAt)}</span>
                  </div>
                  <div className="fbx-subject">
                    <span className={`fbx-dot ${KIND_DOT[m.kind] || 'grey'}`} aria-hidden="true" />
                    <span className={unread ? 'fb-new' : ''}>{FSI}{m.subject}{PDI}</span>
                    <span className="fbx-kind">{t(`fb.kind.${m.kind}`)}</span>
                  </div>
                  {!isOpen && <p className="fbx-preview">{FSI}{m.message}{PDI}</p>}
                </div>
                <div className="fbx-side">
                  <span className={`pill ${STATUS_CLS[m.status] || 'grey'}`}>{t(m.status === 'new' ? 'fb.new' : `fb.status.${m.status}`)}</span>
                  <span className="fbx-arrow" aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
                </div>
              </div>

              {isOpen && (
                <div className="fbx-open">
                  <div className="fbx-box">
                    <div className="fbx-label">{L('الرسالة', 'Message')}</div>
                    <p className="fb-body">{FSI}{m.message}{PDI}</p>
                  </div>

                  {m.status === 'replied' ? (
                    <div className="fbx-box reply">
                      <div className="fbx-label">{L('ردك', 'Your reply')} · {stamp(m.repliedAt)}</div>
                      <p className="fb-body">{FSI}{m.reply}{PDI}</p>
                    </div>
                  ) : (
                    <div className="fbx-reply">
                      <label htmlFor={`fb-r-${m.id}`}>{t('fb.writeReply')}</label>
                      <textarea
                        id={`fb-r-${m.id}`}
                        className="fb-text short"
                        maxLength={500}
                        value={drafts[m.id] || ''}
                        onChange={(e) => setDrafts({ ...drafts, [m.id]: e.target.value })}
                      />
                      <div className="fbx-foot">
                        <span className="muted small">{LRI}{(drafts[m.id] || '').length}/500{PDI} · {L('الرد مش بيتعدل بعد الإرسال.', 'A reply cannot be edited after sending.')}</span>
                        <button type="button" className="btn small" disabled={busy || !(drafts[m.id] || '').trim()} onClick={() => sendReply(m)}>{t('fb.sendReply')}</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}