import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import { currentMonth, shiftMonth, monthLabel } from '../lib/month.js';
import Stars from '../components/Stars.jsx';
import RatingForm from '../components/RatingForm.jsx';
import '../styles-or.css';
import '../styles-bn.css';

const BONUS_PILL = { pending: 'warn', approved: 'ok', rejected: 'grey' };
const initial = (name) => (name || '?').trim().charAt(0).toUpperCase();

// Owner: look back at the ratings of a month and rate anyone. The decision on the bonuses managers ask for lives in Requests.
export default function Bonuses({ onNavigate }) {
  const { locale, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const thisMonth = currentMonth();
  const [month, setMonth] = useState(thisMonth);
  const [tab, setTab] = useState('ratings');
  const [ratings, setRatings] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [pending, setPending] = useState(0); // bonus requests waiting for the owner
  const [who, setWho] = useState('');
  const [fEmp, setFEmp] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const load = useCallback((m) => api.get(`/ratings?month=${m}`)
    .then((d) => { setRatings(d.ratings); setError(''); })
    .catch((e) => setError(localizeError(e.message))), []);
  const loadPending = useCallback(() => api.get('/ratings?bonus=pending')
    .then((d) => setPending(d.ratings.length))
    .catch(() => {}), []);

  useEffect(() => { setRatings(null); load(month); }, [month, load]);
  useEffect(() => {
    loadPending();
    api.get('/users')
      .then((d) => setEmployees(d.users.filter((u) => u.role === 'employee' && u.isActive)))
      .catch(() => {});
  }, [loadPending]);

  const list = ratings || [];
  const shown = list.filter((r) => !fEmp || (r.employee && r.employee.id === fEmp));
  const average = list.length ? (list.reduce((s, r) => s + r.stars, 0) / list.length).toFixed(1) : null;
  const approvedSum = list.filter((r) => r.bonusStatus === 'approved').reduce((s, r) => s + (r.bonusAmount || 0), 0);
  const unrated = ratings ? employees.filter((u) => !list.some((r) => r.employee && r.employee.id === u.id)) : [];
  const existing = who ? list.find((r) => r.employee && r.employee.id === who) : undefined;
  const cur = L('ج', 'EGP');

  const bonusText = (r) => {
    if (!r.bonusAmount || r.bonusStatus === 'none') return null;
    const label = r.bonusStatus === 'pending' ? L('بونص مستني', 'Bonus waiting')
      : r.bonusStatus === 'approved' ? L('بونص اتمنح', 'Bonus granted')
        : L('بونص اترفض', 'Bonus refused');
    return <span className={`pill ${BONUS_PILL[r.bonusStatus] || 'grey'}`}>{label} <bdi>{r.bonusAmount} {cur}</bdi></span>;
  };

  const topTabs = [['ratings', L('التقييمات', 'Ratings')], ['new', L('تقييم جديد', 'New rating')]];

  return (
    <div className="stack">
      <div className="or-kinds" role="tablist">
        {topTabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`or-kind${tab === key ? ' on' : ''}`} onClick={() => { setTab(key); setOk(''); }}>
            {label}
          </button>
        ))}
      </div>

      {error && <div className="error" role="alert">{error}</div>}
      {ok && <div className="notice" role="status">{ok}</div>}

      {pending > 0 && (
        <div className="bn-pending" role="status">
          <span>{L(`فيه ${pending} طلب بونص مستني قرارك في "الطلبات".`, `${pending} bonus request(s) wait for your decision in "Requests".`)}</span>
          {onNavigate && <button type="button" className="btn small" onClick={() => onNavigate('approvals')}>{L('افتح الطلبات', 'Open requests')}</button>}
        </div>
      )}

      <section className="card">
        <div className="bn-nav">
          <button type="button" aria-label={L('الشهر اللي قبله', 'Previous month')} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <strong>{monthLabel(month, locale)}</strong>
          <button type="button" aria-label={L('الشهر اللي بعده', 'Next month')} disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>

        {tab === 'ratings' && (
          <>
            {ratings === null && !error && <p className="muted">...</p>}

            {ratings !== null && (
              <>
                <div className="bn-summary">
                  <span>{L('تقييمات', 'Ratings')} <bdi>{list.length}</bdi></span>
                  {average && <span>{L('المتوسط', 'Average')} <bdi>{average} ★</bdi></span>}
                  <span>{L('بونص اتمنح', 'Bonuses granted')} <bdi>{approvedSum} {cur}</bdi></span>
                </div>

                <select className="bn-filter" aria-label={L('الموظف', 'Employee')} value={fEmp} onChange={(e) => setFEmp(e.target.value)}>
                  <option value="">{L('كل الموظفين', 'All employees')}</option>
                  {employees.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>

                {shown.length === 0 && <p className="muted bn-empty">{L('مفيش تقييمات للشهر ده.', 'No ratings for this month.')}</p>}
                {shown.map((r) => (
                  <div key={r.id} className="bn-row">
                    <div className="bn-av" aria-hidden="true">{initial(r.employee && r.employee.name)}</div>
                    <div className="bn-body">
                      <div className="bn-top">
                        <strong><bdi>{r.employee ? r.employee.name : '—'}</bdi></strong>
                        <Stars value={r.stars} />
                      </div>
                      <p className="bn-reason"><bdi>{r.reason}</bdi></p>
                      <div className="muted small">
                        {L('قيّمه', 'Rated by')} <bdi>{r.ratedBy ? r.ratedBy.name : '—'}</bdi>
                        {r.bonusNote ? <> · {L('ملاحظتك', 'Your note')}: <bdi>{r.bonusNote}</bdi></> : null}
                      </div>
                      <div className="bn-pills">{bonusText(r)}</div>
                    </div>
                    <button type="button" className="btn small secondary" onClick={() => { setWho(r.employee.id); setTab('new'); setOk(''); }}>
                      {L('تعديل', 'Edit')}
                    </button>
                  </div>
                ))}

                {unrated.length > 0 && (
                  <div className="bn-unrated">
                    <strong>{L('لسه متقيّمش الشهر ده', 'Not rated yet this month')} <bdi>({unrated.length})</bdi></strong>
                    <div className="bn-chips">
                      {unrated.map((u) => (
                        <button key={u.id} type="button" className="bn-chip" onClick={() => { setWho(u.id); setTab('new'); setOk(''); }}>{u.name}</button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {tab === 'new' && (
          <>
            <h2>{existing ? L('تعديل تقييم', 'Edit the rating') : L('تقييم جديد', 'New rating')}</h2>
            <label htmlFor="bn-who">{L('الموظف', 'Employee')}</label>
            <select id="bn-who" value={who} onChange={(e) => { setWho(e.target.value); setOk(''); }}>
              <option value="">{L('اختار موظف', 'Choose an employee')}</option>
              {employees.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            {existing && <p className="muted small">{L('الموظف ده متقيّم الشهر ده. الحفظ بيستبدل التقييم القديم.', 'He is already rated this month. Saving replaces the old rating.')}</p>}
            {who && (
              <RatingForm
                key={`${who}|${month}|${existing ? existing.id : 'new'}`}
                employeeId={who}
                existing={existing}
                month={month}
                confirmBonus
                onSaved={() => {
                  setOk(L('اتسجّل التقييم.', 'The rating was saved.'));
                  setWho('');
                  setTab('ratings');
                  load(month);
                  loadPending();
                }}
                onCancel={() => setWho('')}
              />
            )}
            <p className="muted small">{L('بونص من عندك بيتسجل ويتوافق عليه على طول، ومحسوب في الراتب.', 'A bonus from you is granted at once and counted in the pay.')}</p>
          </>
        )}
      </section>
    </div>
  );
}