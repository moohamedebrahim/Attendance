import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import { currentMonth, shiftMonth, monthLabel, monthName, summarize } from '../lib/month.js';
import Stars from '../components/Stars.jsx';
import Payslip from './Payslip.jsx';

// "2026-11-02" -> "02/11/2026" (kept in one piece inside Arabic text)
const fmt = (key) => {
  const [y, m, d] = String(key).slice(0, 10).split('-');
  return `\u2066${d}/${m}/${y}\u2069`;
};

function Money({ n, sign }) {
  const { t } = useI18n();
  return <span className={n === 0 ? '' : sign > 0 ? 'ok-text' : 'bad-text'}>{n === 0 ? '—' : `${sign > 0 ? '+' : '−'}${Math.abs(n)}`} {t('sal.currency')}</span>;
}

export default function EmpSalary() {
  const { t, locale, lang } = useI18n();
  const ar = lang === 'ar';
  const thisMonth = useMemo(() => currentMonth(), []);
  const oldest = useMemo(() => shiftMonth(thisMonth, -24), [thisMonth]);
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState(null);
  const [fin, setFin] = useState(null);
  const [slipData, setSlipData] = useState(null); // the payslip numbers: the one place that knows the prorated salary, the carried debt and the final net
  const [ratings, setRatings] = useState(null); // all my ratings (the page picks the one of the open month)
  const [error, setError] = useState('');
  const [slip, setSlip] = useState(false);

  // The ratings do not depend on the month: they are loaded once
  useEffect(() => {
    api.get('/ratings/mine').then((d) => setRatings(d.ratings)).catch(() => setRatings([]));
  }, []);

  useEffect(() => {
    let alive = true;
    setData(null);
    setFin(null);
    setSlipData(null);
    setError('');
    Promise.all([api.get(`/attendance/month?month=${month}`), api.get(`/finance/me?month=${month}`), api.get(`/finance/payslip?month=${month}`)])
      .then(([d, f, p]) => { if (alive) { setData(d); setFin(f); setSlipData(p); } })
      .catch((e) => { if (alive) setError(localizeError(e.message)); });
    return () => { alive = false; };
  }, [month]);

  if (slip) return <Payslip startMonth={month} onBack={() => setSlip(false)} />;

  // The month switch stays on screen while the month loads or fails
  const header = (
    <section className="card">
      <div className="log-head">
        <h2>{t('tab.salary')}</h2>
        <div className="log-nav" role="group" aria-label={monthLabel(month, locale)}>
          <button type="button" aria-label={t('dash.prev')} disabled={month <= oldest} onClick={() => setMonth(shiftMonth(month, -1))}>{ar ? '›' : '‹'}</button>
          <strong>{monthLabel(month, locale)}</strong>
          <button type="button" aria-label={t('dash.next')} disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>{ar ? '‹' : '›'}</button>
        </div>
      </div>
    </section>
  );

  if (error) return <div className="stack">{header}<div className="error" role="alert">{error}</div></div>;
  if (!data || !fin || !slipData) return <div className="stack">{header}<p className="muted">{t('common.loading')}</p></div>;

  const s = summarize(data);
  const deductionRows = data.days.filter((d) => d.deduction > 0 || d.forgiven || d.cancelled);
  const bonusRows = data.days.filter((d) => d.bonus > 0);
  const earlyTotal = bonusRows.reduce((sum, d) => sum + d.bonus, 0);
  const adjNet = fin.adjustmentsNet || 0;
  const rate = fin.ratingBonus || 0;
  const bonusTotal = data.totals.bonuses + rate;
  const sp = slipData.totals;
  const carryIn = slipData.carryIn || 0;
  const cur = t('sal.currency');
  const rating = (ratings || []).find((r) => r.month === month) || null;

  const reason = (d) => {
    if (d.status === 'absent') return t('sal.reasonAbsent');
    if (d.status === 'very_late') return t('sal.reasonVeryLate', { n: d.lateMinutes });
    return t('sal.reasonLate', { n: d.lateMinutes });
  };

  return (
    <div className="stack">
      {header}

      <section className="card sal-sum">
        <div className="sal-net-label">{t('sal.net')}</div>
        <div className="sal-net"><bdi>{sp.net}</bdi> {cur}</div>
        {(sp.unpaid || 0) > 0 && (
          <p className="bad-text small">
            {ar ? `المرتب ماغطّاش كل الخصومات. المتبقي ${sp.unpaid} هيتخصم من الشهر اللي بعده.` : `The salary could not cover everything. The remaining ${sp.unpaid} will be taken from next month.`}
          </p>
        )}
        <div className="sal-grid">
          <div><span>{t('sal.base')}</span><strong><bdi>{sp.base}</bdi> {cur}</strong></div>
          <div><span>{t('sal.bonus')}</span><strong className="ok-text"><bdi>+{sp.bonuses}</bdi> {cur}</strong></div>
          <div><span>{t('sal.deductions')}</span><strong className="bad-text"><bdi>−{sp.deductions}</bdi> {cur}</strong></div>
          {sp.installments > 0 && <div><span>{t('sal.installments')}</span><strong className="bad-text"><bdi>−{sp.installments}</bdi> {cur}</strong></div>}
        </div>
        {sp.base <= 0 && <p className="muted small">{t('sal.noBase')}</p>}
        {slipData.daysPaid != null && sp.base > 0 && (
          <p className="muted small">
            {ar ? `مرتب جزئي: ${slipData.daysPaid} يوم من الشهر (المرتب الكامل ${fin.baseSalary} ÷ 30 × ${slipData.daysPaid}).` : `Part of the month: ${slipData.daysPaid} days (full salary ${fin.baseSalary} ÷ 30 × ${slipData.daysPaid}).`}
          </p>
        )}
        <p className="muted small">{t('sal.commit')} <bdi>{s.commitment}%</bdi> · {t('sal.absentRate')} <bdi>{s.absentRate}%</bdi></p>
      </section>

      <section className="card">
        <h2>{t('sal.deductions')}</h2>
        {slipData.pendingDays.length > 0 && (
          <div className="sal-warn" role="status">
            {ar ? `${slipData.pendingDays.length} يوم مستنيين قرار المالك، ومش محسوب عليهم خصم لسه.` : `${slipData.pendingDays.length} day(s) wait for the owner's decision and have no deduction yet.`}
          </div>
        )}
        {deductionRows.length === 0 && <p className="muted">{t('sal.none')}</p>}
        {deductionRows.map((d) => {
          const struck = d.forgiven || d.cancelled;
          return (
            <div key={d.date} className={`line${struck ? ' struck' : ''}`}>
              <div>
                <div>{reason(d)}</div>
                <div className="muted small">{fmt(d.date)}{struck ? ` · ${t('sal.forgiven')}` : ''}</div>
              </div>
              <span>{struck ? '—' : `${d.deduction} ${cur}`}</span>
            </div>
          );
        })}
        <div className="line total"><strong>{t('sal.totalDed')}</strong><Money n={data.totals.deductions} sign={-1} /></div>
      </section>

      {carryIn > 0 && (
        <section className="card">
          <h2>{ar ? 'مرحّل من الشهر اللي فات' : 'Carried from last month'}</h2>
          <div className="line">
            <span>{ar ? 'خصومات الشهر اللي فات اللي المرتب ماغطّاهاش' : "Last month's deductions the salary could not cover"}</span>
            <Money n={carryIn} sign={-1} />
          </div>
        </section>
      )}

      <section className="card">
        <h2>{t('sal.bonus')}</h2>
        {bonusRows.length === 0 && rate === 0 && <p className="muted">{t('sal.none')}</p>}
        {bonusRows.length > 0 && (
          <details className="sal-group">
            <summary className="line">
              <div>
                <div>{t('sal.reasonEarly')} <bdi>× {bonusRows.length}</bdi></div>
                <div className="muted small">{ar ? 'دوس لعرض التواريخ' : 'Tap to see the dates'}</div>
              </div>
              <span><bdi>{earlyTotal}</bdi> {cur}</span>
            </summary>
            {bonusRows.map((d) => (
              <div key={d.date} className="line sal-sub">
                <span className="muted small">{fmt(d.date)}</span>
                <span className="muted small"><bdi>{d.bonus}</bdi> {cur}</span>
              </div>
            ))}
          </details>
        )}
        {rate > 0 && <div className="line"><div>{t('ps.rating')}</div><span>{rate} {cur}</span></div>}
        <div className="line total"><strong>{t('sal.totalBonus')}</strong><Money n={bonusTotal} sign={1} /></div>
      </section>

      <section className="card">
        <h2>{ar ? `تقييم ${monthName(month, locale)}` : `Rating for ${monthName(month, locale)}`}</h2>
        {ratings === null && <p className="muted">{t('common.loading')}</p>}
        {ratings !== null && !rating && <p className="muted">{ar ? 'لسه مفيش تقييم للشهر ده.' : 'No rating for this month yet.'}</p>}
        {rating && (
          <>
            <div className="line">
              <div><Stars value={rating.stars} /></div>
              {rating.bonus > 0 && <span className="pill ok">{ar ? 'مكافأة' : 'Bonus'} <bdi>{rating.bonus}</bdi> {cur}</span>}
            </div>
            {rating.reason && <p dir="auto">{rating.reason}</p>}
            {rating.ratedBy && <p className="muted small">{ar ? 'قيّمك: ' : 'Rated by: '}<bdi>{rating.ratedBy}</bdi></p>}
          </>
        )}
      </section>

      {(fin.adjustments || []).length > 0 && (
        <section className="card">
          <h2>{t('sal.adjustments')}</h2>
          {fin.adjustments.map((a) => (
            <div key={a.id} className="line">
              <div>{a.reason}</div>
              <span className={a.type === 'bonus' ? 'ok-text' : 'bad-text'}><bdi>{a.type === 'bonus' ? '+' : '−'}{a.amount}</bdi> {cur}</span>
            </div>
          ))}
          <div className="line total"><strong>{ar ? 'إجمالي بونص وخصم الإدارة' : 'Management bonus & deduction total'}</strong><Money n={Math.abs(adjNet)} sign={adjNet >= 0 ? 1 : -1} /></div>
        </section>
      )}

      {fin.installments.length > 0 && (
        <section className="card">
          <h2>{t('sal.installments')}</h2>
          {fin.installments.map((i) => (
            <div key={i.loanId} className="line"><span>{t('sal.installLine', { n: i.number, of: i.of })}</span><span>{i.amount} {cur}</span></div>
          ))}
          <div className="line total"><strong>{t('sal.totalInstall')}</strong><Money n={fin.installmentsTotal} sign={-1} /></div>
        </section>
      )}

      <section className="card sal-slip">
        <span className="fold-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="9" rx="2" /><path d="M6 14h12v7H6z" />
          </svg>
        </span>
        <div className="sal-slip-text">
          <strong>{ar ? `كشف مرتب ${monthName(month, locale)}` : `Payslip - ${monthName(month, locale)}`}</strong>
          <span className="muted small">{ar ? 'اطبعه أو احفظه PDF' : 'Print it or save it as PDF'}</span>
        </div>
        <button className="btn" type="button" onClick={() => setSlip(true)}>{ar ? 'فتح الكشف' : 'Open'}</button>
      </section>
    </div>
  );
}