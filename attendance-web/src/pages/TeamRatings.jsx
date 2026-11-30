import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import Stars from '../components/Stars.jsx';
import RatingForm from '../components/RatingForm.jsx';
import '../styles-rt.css';

const BONUS_CLS = { pending: 'warn', approved: 'ok', rejected: 'bad' };
const LRI = '\u2066';
const FSI = '\u2068';
const PDI = '\u2069';

function monthLabel(key, locale) {
  const m = /^(\d{4})-(\d{2})$/.exec(key || '');
  if (!m) return key || '';
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function shiftMonth(key, delta) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const initial = (name) => (name || '?').trim().charAt(0).toUpperCase();

// Manager: rate the people in my department for this month
export default function TeamRatings() {
  const { t, locale, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [members, setMembers] = useState([]);
  const [ratings, setRatings] = useState([]);
  const [month, setMonth] = useState('');
  const [current, setCurrent] = useState('');
  const [department, setDepartment] = useState('');
  const [open, setOpen] = useState(null); // id of the employee whose form is open
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (m) => {
    try {
      const [tm, r] = await Promise.all([api.get('/team'), api.get(m ? `/ratings/team?month=${m}` : '/ratings/team')]);
      setMembers(tm.members);
      setDepartment(tm.department.name);
      setRatings(r.ratings);
      setMonth(r.month);
      setCurrent((c) => c || r.month);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(''); }, [load]);

  function go(delta) {
    const next = shiftMonth(month, delta);
    setOpen(null);
    setLoading(true);
    load(next);
  }

  const ratingOf = (id) => ratings.find((r) => r.employee && String(r.employee.id) === String(id));
  const isCurrent = month === current;
  const ratedCount = useMemo(() => members.filter((m) => ratingOf(m.id)).length, [members, ratings]); // eslint-disable-line react-hooks/exhaustive-deps
  const pct = members.length ? Math.round((ratedCount / members.length) * 100) : 0;

  function bonusPill(r) {
    if (!r || r.bonusStatus === 'none' || !BONUS_CLS[r.bonusStatus]) return null;
    const text =
      r.bonusStatus === 'pending'
        ? L(`بونص ${r.bonusAmount} ج · مستني موافقة المالك`, `Bonus ${r.bonusAmount} · waiting for the owner`)
        : r.bonusStatus === 'approved'
          ? L(`بونص ${r.bonusAmount} ج · اتوافق عليه`, `Bonus ${r.bonusAmount} · approved`)
          : L(`بونص ${r.bonusAmount} ج · اترفض`, `Bonus ${r.bonusAmount} · rejected`);
    return <span className={`pill ${BONUS_CLS[r.bonusStatus]}`}>{text}</span>;
  }

  return (
    <div className="stack">
      {error && <div className="error" role="alert">{error}</div>}

      <section className="card">
        <div className="rt-head">
          <div>
            <h2 className="rt-title">{t('rt.teamTitle')}</h2>
            {department && <span className="rt-dept"><bdi>{department}</bdi></span>}
          </div>
          <div className="rt-month" role="group" aria-label={L('الشهر', 'Month')}>
            <button type="button" className="iconbtn" aria-label={L('الشهر اللي فات', 'Previous month')} disabled={!month} onClick={() => go(-1)}>{lang === 'ar' ? '›' : '‹'}</button>
            <strong>{monthLabel(month, locale)}</strong>
            <button type="button" className="iconbtn" aria-label={L('الشهر الجاي', 'Next month')} disabled={!month || isCurrent} onClick={() => go(1)}>{lang === 'ar' ? '‹' : '›'}</button>
          </div>
        </div>

        {members.length > 0 && (
          <div className="rt-progress">
            <div className="rt-progress-text">
              {L(`${LRI}${ratedCount}${PDI} من ${LRI}${members.length}${PDI} اتقيّموا`, `${ratedCount} of ${members.length} rated`)}
              {ratedCount < members.length && isCurrent && <span className="muted small"> · {L('لسه فيه ناس ناقصة', 'some are missing')}</span>}
            </div>
            <div className="rt-bar" aria-hidden="true"><div className="rt-bar-fill" style={{ width: `${pct}%` }} /></div>
          </div>
        )}

        {!isCurrent && month && <div className="notice rt-readonly">{L('ده شهر فات، بتشوفه للقراءة بس.', 'A past month, view only.')}</div>}

        {loading && <p className="muted">{t('common.loading')}</p>}
        {!loading && members.length === 0 && <p className="muted">{t('rt.nobody')}</p>}

        {members.map((m) => {
          const r = ratingOf(m.id);
          const locked = r && ['approved', 'rejected'].includes(r.bonusStatus);
          const canEdit = isCurrent && !locked;
          return (
            <div className={`rt-item${r ? '' : ' missing'}`} key={m.id}>
              <div className="rt-row">
                <div className="rt-av" aria-hidden="true">{initial(m.name)}</div>
                <div className="rt-body">
                  <strong><bdi>{m.name}</bdi></strong>
                  {r ? (
                    <div className="rt-stars"><Stars value={r.stars} /> {bonusPill(r)}</div>
                  ) : (
                    <div className="muted small">{isCurrent ? t('rt.notRated') : L('مفيش تقييم للشهر ده', 'No rating this month')}</div>
                  )}
                </div>
                {open !== m.id && canEdit && (
                  <button type="button" className={`btn small ${r ? 'secondary' : ''}`} onClick={() => setOpen(m.id)}>{r ? t('rt.edit') : t('rt.rate')}</button>
                )}
              </div>

              {r && (
                <div className="rt-reason">
                  <div className="rt-label">{L('سبب التقييم', 'Reason')}</div>
                  <p>{FSI}{r.reason}{PDI}</p>
                </div>
              )}
              {r && r.bonusNote && (
                <div className="rt-reason alt">
                  <div className="rt-label">{L('رد المالك على البونص', "Owner's note on the bonus")}</div>
                  <p>{FSI}{r.bonusNote}{PDI}</p>
                </div>
              )}
              {locked && isCurrent && <p className="muted small rt-lock">{L('المالك قرر في البونص، فالتقييم اتقفل ومينفعش يتعدل.', 'The owner decided on the bonus, so this rating is locked.')}</p>}

              {open === m.id && (
                <RatingForm
                  employeeId={m.id}
                  month={month}
                  needsApproval
                  existing={r}
                  onCancel={() => setOpen(null)}
                  onSaved={() => { setOpen(null); load(month); }}
                />
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}