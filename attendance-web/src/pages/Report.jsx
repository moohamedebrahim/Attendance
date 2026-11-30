import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import MonthView from '../components/MonthView.jsx';
import Stars from '../components/Stars.jsx';
import { currentMonth, shiftMonth, monthLabel } from '../lib/month.js';
import '../styles-mgr.css'; // the month switch (.mg-month)
import '../styles-report.css';

const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const tone = (n) => (n < 0 ? 'bad-text' : n > 0 ? 'ok-text' : '');

// scope "dept" = a manager looking at his own department; anything else = the owner looking at everyone
export default function Report({ scope = 'owner' }) {
  const { t, locale, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const base = scope === 'dept' ? '/reports/department' : '/reports';
  const thisMonth = currentMonth();
  const [month, setMonth] = useState(thisMonth);
  const [list, setList] = useState(null);   // summary of all employees
  const [detail, setDetail] = useState(null); // one employee's days, or null
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const detailRef = useRef(null);

  useEffect(() => {
    setLoading(true);
    setError('');
    setDetail(null);
    api.get(`${base}/month?month=${month}`)
      .then((d) => setList(d.employees))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [month, base]);

  // When a person is opened, bring his page into view (it sits above the list)
  useEffect(() => {
    if (detail && detailRef.current) detailRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [detail]);

  function openEmployee(id) {
    setError('');
    api.get(`${base}/users/${id}/month?month=${month}`)
      .then(setDetail)
      .catch((err) => setError(err.message));
  }

  // What the managers added or took on top of the attendance (finalNet minus the other parts)
  const adjOf = (e) => e.finalNet - e.totals.net - e.ratingBonus;
  const sum = (f) => (list || []).reduce((s, e) => s + f(e), 0);
  const team = list && list.length > 0 && {
    net: sum((e) => e.finalNet),
    ded: sum((e) => e.totals.deductions),
    add: sum((e) => e.totals.bonuses + e.ratingBonus),
    adj: sum(adjOf),
  };

  const detailRating = detail ? (detail.rating.bonus || 0) : 0;
  const detailAdj = detail ? detail.finalNet - detail.totals.net - detailRating : 0;

  return (
    <div className="stack">
      <section className="card">
        <div className="mg-head">
          <h2>{t('rep.title')}</h2>
          <div className="mg-month">
            <button type="button" aria-label={L('الشهر اللي قبله', 'Previous month')} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
            <span>{monthLabel(month, locale)}</span>
            <button type="button" aria-label={L('الشهر اللي بعده', 'Next month')} disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
          </div>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        {loading && <p className="muted">{t('common.loading')}</p>}

        {team && !loading && (
          <div className="rp-team">
            <div className="rp-box"><small>{L('صافي القسم', 'Net')}</small><strong className={tone(team.net)}><bdi>{signed(team.net)}</bdi></strong></div>
            <div className="rp-box"><small>{L('خصومات الحضور', 'Attendance deductions')}</small><strong className={tone(-team.ded)}><bdi>{signed(-team.ded)}</bdi></strong></div>
            <div className="rp-box"><small>{L('بونص الحضور والتقييم', 'Bonus and rating')}</small><strong className={tone(team.add)}><bdi>{signed(team.add)}</bdi></strong></div>
            <div className="rp-box"><small>{L('تعديلات الإدارة', 'Management')}</small><strong className={tone(team.adj)}><bdi>{signed(team.adj)}</bdi></strong></div>
          </div>
        )}
      </section>

      {detail && (
        <section className="card" ref={detailRef}>
          <div className="mg-head">
            <h2><bdi>{detail.user.name}</bdi></h2>
            <button className="btn small secondary" type="button" onClick={() => setDetail(null)}>{t('rep.close')}</button>
          </div>

          <MonthView days={detail.days} totals={detail.totals} />

          <div className="rp-block">
            <h2>{t('rep.rating')}</h2>
            {detail.rating.stars === null ? (
              <p className="muted">{t('rep.notRated')}</p>
            ) : (
              <div className="rp-rating">
                <Stars value={detail.rating.stars} />
                {detail.rating.reason && <bdi className="muted">{detail.rating.reason}</bdi>}
                {detail.rating.bonus > 0 && <span className="pill ok">{L('بونص التقييم', 'Rating bonus')} <bdi>{detail.rating.bonus}</bdi></span>}
              </div>
            )}
          </div>

          <div className="rp-block">
            <div className="rp-final">
              <div><span>{L('صافي الحضور', 'Attendance net')}</span><bdi className={tone(detail.totals.net)}>{signed(detail.totals.net)}</bdi></div>
              <div><span>{L('بونص التقييم', 'Rating bonus')}</span><bdi className={tone(detailRating)}>{signed(detailRating)}</bdi></div>
              <div><span>{L('بونص وخصم الإدارة', 'Management bonus and deductions')}</span><bdi className={tone(detailAdj)}>{signed(detailAdj)}</bdi></div>
              <div className="rp-total"><span>{L('الصافي النهائي', 'Final net')}</span><strong className={tone(detail.finalNet)}><bdi>{signed(detail.finalNet)}</bdi></strong></div>
            </div>
            <p className="muted small">{t('rep.finalHint')}</p>
          </div>
        </section>
      )}

      {list && !loading && (
        <section className="card">
          <h2>{t('rep.employees')}</h2>
          {list.length === 0 && <p className="muted">{t('rep.noEmployees')}</p>}
          {list.map((e) => {
            const lateN = e.totals.late;
            const veryN = e.totals.veryLate;
            const absN = e.totals.absent;
            const parts = [
              { k: 'ded', label: L('خصم الحضور', 'Attendance deductions'), v: -e.totals.deductions },
              { k: 'bon', label: L('بونص الحضور', 'Attendance bonus'), v: e.totals.bonuses },
              { k: 'rat', label: L('بونص التقييم', 'Rating bonus'), v: e.ratingBonus },
              { k: 'adj', label: L('تعديلات الإدارة', 'Management'), v: adjOf(e) },
            ].filter((p) => p.v !== 0);
            return (
              <button key={e.id} type="button" className="rp-row" onClick={() => openEmployee(e.id)}>
                <span className="rp-avatar" aria-hidden="true">{Array.from(e.name || '?')[0]}</span>
                <span className="rp-main">
                  <span className="rp-name">
                    <strong><bdi>{e.name}</bdi></strong>
                    {e.stars !== null && <Stars value={e.stars} />}
                  </span>
                  <span className="rp-chips">
                    {lateN + veryN + absN === 0 ? (
                      <span className="rp-chip ok">{L('✓ من غير تأخير أو غياب', '✓ No late days or absences')}</span>
                    ) : (
                      <>
                        {lateN > 0 && <span className="rp-chip warn">{L('تأخير', 'Late')} <bdi>{lateN}</bdi></span>}
                        {veryN > 0 && <span className="rp-chip warn">{L('تأخير كبير', 'Very late')} <bdi>{veryN}</bdi></span>}
                        {absN > 0 && <span className="rp-chip bad">{L('غياب', 'Absent')} <bdi>{absN}</bdi></span>}
                      </>
                    )}
                  </span>
                  {parts.length > 0 && (
                    <span className="rp-parts">
                      {parts.map((p) => (
                        <span key={p.k} className={tone(p.v)}>{p.label} <bdi>{signed(p.v)}</bdi></span>
                      ))}
                    </span>
                  )}
                </span>
                <span className="rp-net">
                  <small>{L('الصافي', 'Net')}</small>
                  <strong className={tone(e.finalNet)}><bdi>{signed(e.finalNet)}</bdi></strong>
                </span>
              </button>
            );
          })}
        </section>
      )}
    </div>
  );
}