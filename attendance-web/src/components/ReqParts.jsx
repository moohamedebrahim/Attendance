import { useState } from 'react';
import { useI18n } from '../i18n.jsx';
import LeaveStatus from './LeaveStatus.jsx';

// 2026-11-09 -> 09/11/2026
export const dmy = (k) => {
  const [y, m, d] = String(k).split('-');
  return `${d}/${m}/${y}`;
};
const dm = (k) => {
  const [, m, d] = String(k).split('-');
  return `${d}/${m}`;
};

const FILTERS = ['pending', 'approved', 'rejected'];

// The three tabs, each with how many requests it holds
export function StatusTabs({ value, onChange, counts }) {
  const { t } = useI18n();
  return (
    <div className="rq-tabs" role="tablist">
      {FILTERS.map((f) => (
        <button
          key={f}
          type="button"
          role="tab"
          aria-selected={value === f}
          className={`rq-tab ${f === 'pending' && counts[f] ? 'hot' : ''}`}
          onClick={() => onChange(f)}
        >
          {t(`my.status.${f}`)}
          <span className="rq-count">{counts[f]}</span>
        </button>
      ))}
    </div>
  );
}

export function Empty({ status }) {
  const { lang } = useI18n();
  const ar = lang === 'ar';
  const text = {
    pending: ar ? '✓ مفيش طلبات مستنية قرارك' : '✓ Nothing is waiting for your decision',
    approved: ar ? 'لسه مفيش طلبات اتوافق عليها.' : 'No approved requests yet.',
    rejected: ar ? 'مفيش طلبات مرفوضة.' : 'No rejected requests.',
  }[status];
  return <p className="muted rq-empty">{text}</p>;
}

// Note + approve / reject. Rejecting needs a reason.
export function DecideBox({ busy, onDecide }) {
  const { t, lang } = useI18n();
  const [note, setNote] = useState('');
  const [hint, setHint] = useState(false);

  function reject() {
    if (!note.trim()) {
      setHint(true);
      return;
    }
    onDecide('rejected', note.trim());
  }

  return (
    <div className="rq-decide">
      <input
        placeholder={t('adj.note')}
        value={note}
        maxLength={300}
        aria-invalid={hint}
        onChange={(e) => { setNote(e.target.value); setHint(false); }}
      />
      {hint && <small className="rq-hint" role="alert">{lang === 'ar' ? 'اكتب سبب الرفض الأول.' : 'Write the reason for rejecting first.'}</small>}
      <div className="actions">
        <button type="button" className="btn small" disabled={busy} onClick={() => onDecide('approved', note.trim())}>{t('adj.approve')}</button>
        <button type="button" className="btn small secondary" disabled={busy} onClick={reject}>{t('adj.reject')}</button>
      </div>
    </div>
  );
}

// One request: who, what status, when, why, and who else is away
export function RequestRow({ name, status, meta, reason, decisionNote, overlaps, children }) {
  const { lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const first = Array.from(name || '?')[0];

  return (
    <div className="rq-row">
      <div className="rq-head">
        <span className="rq-avatar" aria-hidden="true">{first}</span>
        <div className="rq-main">
          <div className="rq-name">
            <strong><bdi>{name}</bdi></strong>
            <LeaveStatus status={status} />
          </div>
          <div className="rq-meta">{meta}</div>
        </div>
      </div>

      {reason && (
        <div className="rq-reason">
          <small>{L('السبب', 'Reason')}</small>
          <bdi>{reason}</bdi>
        </div>
      )}
      {decisionNote && (
        <div className="rq-reason">
          <small>{L('ملاحظة القرار', 'Decision note')}</small>
          <bdi>{decisionNote}</bdi>
        </div>
      )}

      {overlaps && overlaps.length > 0 && (
        <div className="rq-warn" role="note">
          <strong>⚠ {L('زملاء غايبين في نفس الوقت:', 'Teammates away at the same time:')}</strong>
          <ul>
            {overlaps.map((o, i) => (
              <li key={i}>
                <bdi>{o.name}</bdi>
                {' · '}
                {o.kind === 'permission'
                  ? <>{L('إذن', 'permission')} <bdi>{o.from}–{o.to}</bdi></>
                  : <>{L('إجازة', 'leave')} <bdi>{o.startDate === o.endDate ? dm(o.startDate) : `${dm(o.startDate)} – ${dm(o.endDate)}`}</bdi></>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {children}
    </div>
  );
}