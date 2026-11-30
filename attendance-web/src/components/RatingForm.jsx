import { useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import { StarPicker } from './Stars.jsx';
import '../styles-rt.css';
import '../styles-bn.css';

const QUICK = [0, 250, 500, 1000];

// Rate one employee for a month (the current one unless `month` is given). Used by managers and by the owner.
// `existing` is the rating already given this month (or undefined) so it can be edited.
// `needsApproval` (optional) tells a manager that the owner decides on the bonus.
// `confirmBonus` (optional, the owner) shows a summary to confirm before a bonus is granted.
export default function RatingForm({ employeeId, existing, onSaved, onCancel, month, needsApproval, confirmBonus }) {
  const { t, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [stars, setStars] = useState(existing ? existing.stars : 0);
  const [reason, setReason] = useState(existing ? existing.reason : '');
  const [bonus, setBonus] = useState(existing && existing.bonusAmount ? String(existing.bonusAmount) : '');
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const valid = stars > 0 && reason.trim().length >= 3;
  // changing anything closes the summary
  const touch = (setter) => (v) => { setter(v); setReview(false); };

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!stars) return setError(t('rf.chooseStars'));
    if (reason.trim().length < 3) return setError(L('اكتب سبب التقييم (3 حروف على الأقل).', 'Write the reason (3 characters at least).'));
    const body = { employeeId, stars, reason: reason.trim() };
    if (month) body.month = month;
    if (bonus.trim() !== '') {
      const n = Number(bonus);
      if (!Number.isFinite(n) || n < 0) return setError(t('rf.bonusInvalid'));
      body.bonusAmount = n;
    }
    if (confirmBonus && body.bonusAmount > 0 && !review) {
      setReview(true);
      return undefined;
    }
    setBusy(true);
    try {
      await api.post('/ratings', body);
      onSaved();
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  const bonusNum = bonus.trim() === '' ? 0 : Number(bonus);

  return (
    <form className="edit rf" onSubmit={handleSubmit}>
      <label>{t('rf.stars')}</label>
      <StarPicker value={stars} onChange={touch(setStars)} />

      <label htmlFor={`reason-${employeeId}`}>{t('rf.reason')}</label>
      <input
        id={`reason-${employeeId}`}
        value={reason}
        maxLength={300}
        onChange={(e) => touch(setReason)(e.target.value)}
      />
      <div className="muted small rf-count">{'\u2066'}{reason.length}/300{'\u2069'}</div>

      <label htmlFor={`bonus-${employeeId}`}>{t('rf.bonus')} ({L('اختياري', 'optional')})</label>
      <div className="rf-quick">
        {QUICK.map((n) => (
          <button
            type="button"
            key={n}
            className={`rf-chip${bonusNum === n ? ' on' : ''}`}
            onClick={() => touch(setBonus)(n === 0 ? '' : String(n))}
          >
            {n === 0 ? L('من غير بونص', 'No bonus') : n}
          </button>
        ))}
      </div>
      <input
        id={`bonus-${employeeId}`}
        type="number"
        min="0"
        step="1"
        inputMode="numeric"
        placeholder={L('أو اكتب مبلغ تاني', 'Or type another amount')}
        value={bonus}
        onChange={(e) => touch(setBonus)(e.target.value)}
      />
      {needsApproval && bonusNum > 0 && (
        <p className="muted small rf-help">{L('البونص بيتبعت للمالك وهو اللي بيوافق عليه. التقييم نفسه بيتسجل على طول.', 'The bonus goes to the owner for approval. The rating itself is saved right away.')}</p>
      )}

      {review && (
        <div className="rf-review" role="alertdialog" aria-label={L('تأكيد البونص', 'Confirm the bonus')}>
          <strong>{L('راجع قبل الحفظ', 'Check before saving')}</strong>
          <p>{'★'.repeat(stars)}{'☆'.repeat(5 - stars)} · {L('بونص', 'Bonus')} <b><bdi>{bonusNum} {L('ج', 'EGP')}</bdi></b></p>
          <p className="muted small">{L('البونص بيتسجل ويتوافق عليه على طول من غير موافقة تانية.', 'The bonus is granted at once, with no second approval.')}</p>
        </div>
      )}

      {error && <div className="error" role="alert">{error}</div>}
      <div className="actions">
        <button className={`btn small${review ? ' ok' : ''}`} type="submit" disabled={busy || !valid}>
          {review ? L('تأكيد وحفظ', 'Confirm and save') : t('rf.save')}
        </button>
        {review && <button className="btn small secondary" type="button" disabled={busy} onClick={() => setReview(false)}>{L('رجوع', 'Back')}</button>}
        {!review && onCancel && <button className="btn small secondary" type="button" onClick={onCancel}>{t('adj.cancel')}</button>}
      </div>
    </form>
  );
}