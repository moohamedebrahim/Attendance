import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { currentMonth, shiftMonth } from '../lib/month.js';
import '../styles-payslip.css';
import '../styles-payslip-extra.css';

const fmt = (n) => Number(n).toLocaleString('en-US');
// "2026-11-02" -> "02/11/2026" (kept in one piece inside Arabic text)
const dmy = (key) => {
  const [y, m, d] = String(key).slice(0, 10).split('-');
  return `\u2066${d}/${m}/${y}\u2069`;
};

function Amount({ n }) {
  const { t } = useI18n();
  return <span><bdi>{fmt(n)}</bdi> {t('sal.currency')}</span>;
}

// An amount with its sign next to the number: +25 / −500
function SignedAmount({ sign, n }) {
  const { t } = useI18n();
  return <span><bdi>{sign}{fmt(n)}</bdi> {t('sal.currency')}</span>;
}

// One table of the payslip: its lines, and the total under them
function Section({ tone, title, lines, totalLabel, total, sign }) {
  const { t } = useI18n();
  return (
    <section className={`slip-sec ${tone}`}>
      <h3>{title}</h3>
      <div className="slip-lines">
        {lines.length === 0 && <div className="slip-empty">{t('sal.none')}</div>}
        {lines.map((l) => (
          <div key={l.key} className={`slip-line${l.waived ? ' struck' : ''}`}>
            <div className="slip-label">
              {l.label}
              {l.sub && <small>{l.sub}</small>}
            </div>
            <div className="slip-amt">{l.waived ? '—' : <SignedAmount sign={sign} n={l.amount} />}</div>
          </div>
        ))}
      </div>
      <div className="slip-subtotal">
        <span>{totalLabel}</span>
        <SignedAmount sign={sign} n={total} />
      </div>
    </section>
  );
}

// A summary box: a zero amount is shown calm and grey, not red or green
function Box({ tone, label, value }) {
  return (
    <div className={`slip-box ${value === 0 ? 'zero' : tone || ''}`}>
      <span>{label}</span>
      <strong><Amount n={value} /></strong>
    </div>
  );
}

// A printable payslip. The employee opens his own; the owner passes userId to open someone else's.
// startMonth ("2026-10") is the month it opens on; the default is the current month.
export default function Payslip({ userId, startMonth, onBack }) {
  const { t, locale, lang } = useI18n();
  const ar = lang === 'ar';
  const [month, setMonth] = useState(startMonth || currentMonth());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const paperRef = useRef(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    setError('');
    const who = userId ? `&user=${userId}` : '';
    api.get(`/finance/payslip?month=${month}${who}`)
      .then((d) => { if (alive) setData(d); })
      .catch((e) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [month, userId]);

  const reason = (d) => {
    if (d.status === 'absent') return t('sal.reasonAbsent');
    if (d.status === 'very_late') return t('sal.reasonVeryLate', { n: d.lateMinutes });
    return t('sal.reasonLate', { n: d.lateMinutes });
  };

  const labelOf = (m) => new Date(`${m}-15T12:00:00`).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const oldest = shiftMonth(currentMonth(), -24);
  const step = (n) => setMonth((cur) => shiftMonth(cur, n));

  // Save: the sheet is drawn to a picture and put in an A4 PDF (long sheets go on more pages)
  async function savePdf() {
    if (!paperRef.current || !data) return;
    setError('');
    setSaving(true);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
      const canvas = await html2canvas(paperRef.current, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const margin = 10;
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const maxW = pageW - margin * 2;
      const maxH = pageH - margin * 2;
      const fullH = (canvas.height * maxW) / canvas.width; // the whole sheet at full width, in mm

      if (fullH <= maxH * 1.15) {
        // One page: shrink a little when it is only slightly taller than the page
        const scale = Math.min(1, maxH / fullH);
        const w = maxW * scale;
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', (pageW - w) / 2, margin, w, fullH * scale);
      } else {
        // More pages: cut the picture in page-high slices
        const pxPerMm = canvas.width / maxW;
        const sliceH = Math.floor(maxH * pxPerMm);
        let y = 0;
        let first = true;
        while (y < canvas.height) {
          const h = Math.min(sliceH, canvas.height - y);
          const part = document.createElement('canvas');
          part.width = canvas.width;
          part.height = h;
          part.getContext('2d').drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
          if (!first) pdf.addPage();
          pdf.addImage(part.toDataURL('image/png'), 'PNG', margin, margin, maxW, h / pxPerMm);
          first = false;
          y += h;
        }
      }
      pdf.save(`payslip-${data.month}.pdf`);
    } catch {
      setError(ar ? 'مقدرتش أحفظ الملف. جرّب تاني أو استخدم الطباعة.' : 'Could not save the file. Try again or use print.');
    } finally {
      setSaving(false);
    }
  }

  let paper = null;
  if (data) {
    const [y, m] = data.month.split('-').map(Number);
    const last = String(new Date(y, m, 0).getDate()).padStart(2, '0');
    const monthLabel = labelOf(data.month);
    const day = dmy;
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const isDraft = Boolean(data.provisional && !data.closed);

    const additions = [
      ...data.bonusDays.map((d) => ({ key: `e${d.date}`, label: t('sal.reasonEarly'), sub: day(d.date), amount: d.amount })),
      ...data.adjustments.filter((a) => a.type === 'bonus').map((a, i) => ({ key: `b${i}`, label: a.reason, amount: a.amount })),
      ...(data.ratingBonus > 0 ? [{ key: 'rating', label: t('ps.rating'), amount: data.ratingBonus }] : []),
    ];
    const deductions = [
      ...data.deductionDays.map((d) => ({
        key: `d${d.date}`,
        label: reason(d),
        sub: `${day(d.date)}${d.waived ? ` · ${t('sal.forgiven')}` : ''}`,
        amount: d.amount,
        waived: d.waived,
      })),
      ...data.adjustments.filter((a) => a.type === 'deduction').map((a, i) => ({ key: `m${i}`, label: a.reason, amount: a.amount })),
      ...(data.carryIn > 0 ? [{
        key: 'carry',
        label: ar ? 'مرحّل من الشهر اللي فات' : 'Carried from last month',
        sub: ar ? 'خصومات الشهر اللي فات اللي المرتب ماغطّاهاش' : "Last month's deductions the salary could not cover",
        amount: data.carryIn,
      }] : []),
    ];
    const installments = data.installments.map((i) => ({
      key: `i${i.number}-${i.of}-${i.amount}`,
      label: t('sal.installLine', { n: i.number, of: i.of }),
      amount: i.amount,
    }));
    const tot = data.totals;

    paper = (
      <div className="payslip slip" ref={paperRef}>
        {isDraft && <div className="slip-mark" aria-hidden="true">{t('ps.draft')}</div>}

        <header className="slip-top">
          <div className="slip-brand">{t('ps.brand')}</div>
          <div className="slip-titlebox">
            <h2>{t('ps.title')}</h2>
            <div className="slip-month">
              {monthLabel}
              {isDraft && <span className="slip-badge">{t('ps.draft')}</span>}
            </div>
          </div>
        </header>

        <div className="slip-body">
          <div className="slip-who">
            <div className="slip-avatar" aria-hidden="true">{data.employee.name.trim().charAt(0)}</div>
            <div className="slip-whotext">
              <strong>{data.employee.name}</strong>
              {data.employee.department && <span>{data.employee.department}</span>}
            </div>
            <div className="slip-period">
              <span>{t('ps.period')}</span>
              <span>{day(`${data.month}-01`)} – {day(`${data.month}-${last}`)}</span>
            </div>
          </div>

          <div className="slip-summary">
            <Box label={t('sal.base')} value={tot.base} />
            <Box tone="good" label={t('sal.bonus')} value={tot.bonuses} />
            <Box tone="bad" label={t('sal.deductions')} value={tot.deductions} />
            <Box tone="bad" label={t('sal.installments')} value={tot.installments} />
          </div>

          {data.daysPaid != null && (
            <p className="muted small">
              {ar ? `مرتب جزئي: ${data.daysPaid} يوم من الشهر (المرتب الكامل ÷ 30 × ${data.daysPaid}).` : `Part of the month: ${data.daysPaid} days (full salary ÷ 30 × ${data.daysPaid}).`}
            </p>
          )}

          <Section tone="good" title={t('sal.bonus')} lines={additions} totalLabel={t('sal.totalBonus')} total={tot.bonuses} sign="+" />
          <Section tone="bad" title={t('sal.deductions')} lines={deductions} totalLabel={t('sal.totalDed')} total={tot.deductions} sign="−" />
          {installments.length > 0 && (
            <Section tone="bad" title={t('sal.installments')} lines={installments} totalLabel={t('sal.totalInstall')} total={tot.installments} sign="−" />
          )}

          {data.pendingDays.length > 0 && (
            <div className="slip-warn" role="status">
              {ar ? `${data.pendingDays.length} يوم مستنيين قرار المالك، ومش محسوب عليهم خصم لسه.` : `${data.pendingDays.length} day(s) wait for the owner's decision and have no deduction yet.`}
            </div>
          )}

          <div className={`slip-net${tot.net < 0 ? ' neg' : ''}`}>
            <span>{data.closed ? (ar ? 'الصافي' : 'Net pay') : t('sal.net')}</span>
            <strong><Amount n={tot.net} /></strong>
          </div>
          {(tot.unpaid || 0) > 0 && (
            <p className="muted small">
              {ar ? `المرتب ماغطّاش كل الخصومات. المتبقي ${fmt(tot.unpaid)} هيتخصم من الشهر اللي بعده.` : `The salary could not cover everything. The remaining ${fmt(tot.unpaid)} will be taken from next month.`}
            </p>
          )}

          <div className="slip-sign">
            <div>
              {t('ps.signEmployee')}
              <small>{data.employee.name}</small>
            </div>
            <div>{t('ps.signMgmt')}</div>
          </div>

          <div className="slip-foot">
            <span>{data.closed ? t('ps.closed') : data.provisional ? t('ps.provisional') : ''}</span>
            <span>{t('ps.generated')} {dmy(todayKey)}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="stack ps-wrap">
      <section className="card ps-actions">
        <div className="ps-bar">
          <button className="btn small secondary" type="button" onClick={onBack}>{t('ps.back')}</button>
          <div className="ps-month" role="group" aria-label={t('ps.month')}>
            <button type="button" aria-label={ar ? 'الشهر اللي قبله' : 'Previous month'} disabled={month <= oldest} onClick={() => step(-1)}>{ar ? '›' : '‹'}</button>
            <strong>{labelOf(month)}</strong>
            <button type="button" aria-label={ar ? 'الشهر اللي بعده' : 'Next month'} disabled={month >= currentMonth()} onClick={() => step(1)}>{ar ? '‹' : '›'}</button>
          </div>
          <div className="ps-buttons">
            <button className="btn small secondary ps-print" type="button" onClick={savePdf} disabled={!data || saving}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3v12" /><path d="M7 11l5 5 5-5" /><path d="M5 21h14" />
              </svg>
              {saving ? (ar ? 'بيتحفظ...' : 'Saving...') : (ar ? 'حفظ PDF' : 'Save PDF')}
            </button>
            <button className="btn small ps-print" type="button" onClick={() => window.print()} disabled={!data}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="9" rx="2" /><path d="M6 14h12v7H6z" />
              </svg>
              {ar ? 'طباعة' : 'Print'}
            </button>
          </div>
        </div>
      </section>

      {error && <div className="error" role="alert">{error}</div>}
      {!data && !error && <p className="muted">{t('common.loading')}</p>}
      {paper}
    </div>
  );
}