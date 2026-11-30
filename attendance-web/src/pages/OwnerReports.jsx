import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import { dayLabel, currentMonth, shiftMonth, monthLabel } from '../lib/month.js';
import Report from './Report.jsx';
import '../styles-or.css';
import '../styles-rpt.css';
import '../styles-rx.css';

const LEVEL_CLS = { good: 'ok', average: 'warn', poor: 'bad' };

// The ways the commitment list can be ordered
const SORTERS = {
  name: (a, b) => a.name.localeCompare(b.name),
  commitHigh: (a, b) => b.commitment - a.commitment || a.name.localeCompare(b.name),
  commitLow: (a, b) => a.commitment - b.commitment || a.name.localeCompare(b.name),
  absent: (a, b) => b.absent - a.absent || a.name.localeCompare(b.name),
};

function Tile({ label, value }) {
  return (
    <div className="card tile">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

// Owner: commitment, salaries and late/absent events of one month
export default function OwnerReports() {
  const { t, locale, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const thisMonth = currentMonth();
  const [month, setMonth] = useState(thisMonth);
  const [tab, setTab] = useState('commit');
  const [data, setData] = useState(null);
  const [prev, setPrev] = useState(null); // the month before, to compare with
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [sort, setSort] = useState('name');
  const [level, setLevel] = useState('');
  const [evState, setEvState] = useState('');
  const cur = t('ot.cur');

  useEffect(() => {
    setError('');
    setData(null);
    api.get(`/reports/overview?month=${month}`).then(setData).catch((e) => setError(localizeError(e.message)));
  }, [month]);

  // The comparison is a bonus: if the old month cannot be loaded the report still works
  useEffect(() => {
    setPrev(null);
    api.get(`/reports/overview?month=${shiftMonth(month, -1)}&salaries=0`).then(setPrev).catch(() => {});
  }, [month]);

  // How much the commitment moved since last month (null = no figure for last month)
  const prevOf = new Map(((prev && prev.commitment) || []).map((r) => [String(r.id), r]));
  const deltaOf = (r) => {
    const p = prevOf.get(String(r.id));
    return p && p.workDays > 0 && r.workDays > 0 ? r.commitment - p.commitment : null;
  };
  const deltaText = (d) => (d === null ? '—' : d > 0 ? `▲ +${d}%` : d < 0 ? `▼ −${-d}%` : '＝ 0%');
  const money = (n) => `${n} ${cur}`;

  const eventText = (e) => {
    if (e.status === 'very_late') return t('ded.veryLate', { n: e.lateMinutes });
    if (e.status === 'late') return t('ded.late', { n: e.lateMinutes });
    return t('mv.absent');
  };
  const stateText = (e) => (e.state === 'deducted' ? t('rp.deducted') : e.reason === 'points' ? t('rp.cancelledPoints') : t('rp.cancelled'));

  const shown = data ? data.commitment.filter((r) => !level || r.level === level).sort(SORTERS[sort]) : [];
  const events = data ? data.events.filter((e) => !evState || e.state === evState) : [];
  const counted = data ? data.commitment.filter((r) => r.workDays > 0) : [];
  const average = counted.length ? Math.round(counted.reduce((s, r) => s + r.commitment, 0) / counted.length) : null;
  const absentDays = data ? data.commitment.reduce((s, r) => s + r.absent, 0) : 0;
  const deductedSum = data ? data.events.filter((e) => e.state === 'deducted').reduce((s, e) => s + e.amount, 0) : 0;

  // The full report as three plain tables. The Excel file and the printed PDF both use it,
  // whatever filter or tab is open on the screen. Numbers stay numbers; `pct` lists the percent columns.
  function tables() {
    const who = t('ot.colEmployee');
    const list = [
      {
        key: 'commit',
        name: L('الالتزام', 'Commitment'),
        title: t('rp.commitTitle'),
        pct: [5, 6],
        widths: [26, 12, 12, 12, 12, 12, 12, 14, 18],
        head: [who, t('rp.colWorkDays'), t('rp.colOnTime'), t('rp.colLate'), t('rp.colAbsent'), t('rp.colAbsentRate'), t('rp.colCommit'), t('rp.colLevel'), L('عن الشهر اللي فات', 'vs last month')],
        rows: data.commitment.map((r) => [r.name, r.workDays, r.onTime, r.late, r.absent, r.absentRate, r.commitment, t(`rp.level.${r.level}`), deltaText(deltaOf(r))]),
        total: null,
      },
      {
        key: 'salary',
        name: L('المرتبات', 'Salaries'),
        title: t('rp.salaryTitle'),
        pct: [],
        widths: [26, 18, 14, 14, 14, 14, 16],
        head: [who, t('emps.department'), t('rp.colBase'), t('rp.colAdditions'), t('rp.colDeductions'), t('rp.colInstallments'), t('rp.colNet')],
        rows: data.salaries.map((r) => [r.name, r.department || '', r.base, r.additions, r.deductions, r.installments, r.net]),
        total: data.salaries.length ? [t('rp.totalSalaries'), '', '', '', '', '', data.totalNet] : null,
      },
      {
        key: 'events',
        name: L('الأحداث', 'Events'),
        title: t('rp.eventsTitle'),
        pct: [],
        widths: [26, 14, 26, 14, 18],
        head: [who, t('rp.colDate'), t('rp.colEvent'), t('rp.colAmount'), t('rp.colState')],
        rows: data.events.map((e) => [e.name, e.date, eventText(e), e.amount, stateText(e)]),
        total: null,
      },
    ];
    return list;
  }

  // A real .xlsx file, built here in the browser (the library loads only when the button is pressed)
  async function exportExcel() {
    if (!data || exporting) return;
    setExporting(true);
    setError('');
    try {
      const mod = await import('exceljs/dist/exceljs.min.js');
      const ExcelJS = mod.default || mod;
      const wb = new ExcelJS.Workbook();
      const line = { style: 'thin', color: { argb: 'FFD1D5DB' } };
      const box = { top: line, left: line, bottom: line, right: line };

      tables().forEach((tb) => {
        const cols = tb.head.length;
        const ws = wb.addWorksheet(tb.name, { views: [{ rightToLeft: lang === 'ar', state: 'frozen', ySplit: 2 }] });
        ws.columns = tb.widths.map((width) => ({ width }));

        const title = ws.addRow([`${tb.title} - ${monthLabel(month, locale)}`]);
        ws.mergeCells(1, 1, 1, cols);
        title.height = 26;
        title.getCell(1).font = { bold: true, size: 14 };
        title.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

        const head = ws.addRow(tb.head);
        head.height = 24;
        head.eachCell((c) => {
          c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4B6BEA' } };
          c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
          c.border = box;
        });

        tb.rows.forEach((r) => {
          const row = ws.addRow(r);
          row.eachCell({ includeEmpty: true }, (c, i) => {
            c.border = box;
            c.alignment = { vertical: 'middle' };
            if (tb.pct.includes(i - 1)) c.numFmt = '0"%"';
          });
        });

        if (tb.total) {
          const last = 2 + tb.rows.length;
          const netCol = String.fromCharCode(64 + cols);
          const values = tb.total.slice(0, cols - 1);
          values.push({ formula: `SUM(${netCol}3:${netCol}${last})`, result: tb.total[cols - 1] });
          const row = ws.addRow(values);
          row.eachCell({ includeEmpty: true }, (c) => {
            c.font = { bold: true };
            c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } };
            c.border = box;
          });
        }

        if (tb.rows.length) ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2 + tb.rows.length, column: cols } };
      });

      const buf = await wb.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `attendance-${month}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError(L('معرفناش نجهّز ملف الإكسل. جرّب تاني.', 'Could not build the Excel file. Try again.'));
    } finally {
      setExporting(false);
    }
  }

  const topTabs = [['commit', t('rp.commitTitle')], ['salary', t('rp.salaryTitle')], ['events', t('rp.eventsTitle')]];

  return (
    <div className="stack">
      <section className="card">
        <div className="rpt-nav no-print">
          <button type="button" aria-label={L('الشهر اللي قبله', 'Previous month')} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <strong>{monthLabel(month, locale)}</strong>
          <button type="button" aria-label={L('الشهر اللي بعده', 'Next month')} disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        <h2 className="rpt-print-title">{monthLabel(month, locale)}</h2>
        <div className="rpt-actions no-print">
          <button className="btn small secondary" type="button" disabled={!data || exporting} onClick={exportExcel}>
            {exporting ? L('جاري التجهيز…', 'Preparing…') : t('rp.exportExcel')}
          </button>
          <button className="btn small secondary" type="button" disabled={!data} onClick={() => window.print()}>{t('rp.exportPdf')}</button>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        {!data && !error && <p className="muted">{t('common.loading')}</p>}
      </section>

      {data && (
        <>
          <div className="rpt-screen stack">
            <div className="tiles">
              <Tile label={L('موظفين', 'Employees')} value={data.commitment.length} />
              <Tile label={L('متوسط الالتزام', 'Average commitment')} value={average === null ? '—' : `${average}%`} />
              <Tile label={L('أيام غياب', 'Absent days')} value={absentDays} />
              <Tile label={L('إجمالي المخصوم من الغياب والتأخير', 'Deducted for late and absence')} value={money(deductedSum)} />
            </div>

            <div className="or-kinds no-print" role="tablist">
              {topTabs.map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={tab === key} className={`or-kind${tab === key ? ' on' : ''}`} onClick={() => setTab(key)}>
                  {label}
                </button>
              ))}
            </div>

            {tab === 'commit' && (
              <section className="card">
                <h2>{t('rp.commitTitle')}</h2>
                <div className="rpt-filters no-print">
                  <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={L('ترتيب', 'Sort')}>
                    <option value="name">{L('ترتيب: الاسم', 'Sort: name')}</option>
                    <option value="commitHigh">{L('ترتيب: الأعلى التزامًا', 'Sort: most committed')}</option>
                    <option value="commitLow">{L('ترتيب: الأقل التزامًا', 'Sort: least committed')}</option>
                    <option value="absent">{L('ترتيب: الأكتر غيابًا', 'Sort: most absent')}</option>
                  </select>
                  <select value={level} onChange={(e) => setLevel(e.target.value)} aria-label={L('المستوى', 'Level')}>
                    <option value="">{L('كل المستويات', 'All levels')}</option>
                    <option value="good">{t('rp.level.good')}</option>
                    <option value="average">{t('rp.level.average')}</option>
                    <option value="poor">{t('rp.level.poor')}</option>
                  </select>
                </div>
                {shown.length === 0 && <p className="muted">{t('ot.noPeople')}</p>}
                {shown.map((r) => {
                  const d = deltaOf(r);
                  return (
                    <div key={r.id} className="rpt-row">
                      <div className="rpt-head">
                        <strong><bdi>{r.name}</bdi></strong>
                        <span className={`pill ${LEVEL_CLS[r.level]}`}>{t(`rp.level.${r.level}`)}</span>
                      </div>
                      <div className="rpt-commit">
                        <div className="rpt-meter" aria-hidden="true"><i className={`lv-${r.level}`} style={{ width: `${Math.max(0, Math.min(100, r.commitment))}%` }} /></div>
                        <strong><bdi>{r.commitment}%</bdi></strong>
                        <span className={`small ${d > 0 ? 'ok-text' : d < 0 ? 'bad-text' : 'muted'}`} title={L('عن الشهر اللي فات', 'vs last month')}><bdi>{deltaText(d)}</bdi></span>
                      </div>
                      <div className="muted small rpt-counts">
                        {t('rp.colWorkDays')} <bdi>{r.workDays}</bdi> · {t('rp.colOnTime')} <bdi>{r.onTime}</bdi> · {t('rp.colLate')} <bdi>{r.late}</bdi> · {t('rp.colAbsent')} <bdi>{r.absent}</bdi> (<bdi>{r.absentRate}%</bdi>)
                      </div>
                    </div>
                  );
                })}
              </section>
            )}

            {tab === 'salary' && (
              <section className="card">
                <h2>{t('rp.salaryTitle')}</h2>
                <p className="muted small">
                  {data.closed
                    ? L('الأرقام من لقطة الشهر المقفول.', 'The numbers come from the saved snapshot of the closed month.')
                    : L('نفس أرقام "المرتبات والتكلفة"، والشهر لسه مفتوح فممكن تتغير.', 'The same numbers as "Payroll and cost". The month is still open, so they can change.')}
                </p>
                {data.salaries.length === 0 && <p className="muted">{t('ot.noPeople')}</p>}
                {data.salaries.map((r) => (
                  <div key={r.id} className="rpt-row">
                    <div className="rpt-head">
                      <div>
                        <strong><bdi>{r.name}</bdi></strong>
                        {r.department && <div className="muted small"><bdi>{r.department}</bdi></div>}
                      </div>
                      <div className="rpt-net">
                        <strong><bdi>{money(r.net)}</bdi></strong>
                        <span className="muted small">{t('rp.colNet')}</span>
                      </div>
                    </div>
                    <div className="rpt-grid">
                      <div><span className="muted small">{t('rp.colBase')}</span><b><bdi>{r.base}</bdi></b></div>
                      <div><span className="muted small">{t('rp.colAdditions')}</span><b className={r.additions ? 'ok-text' : ''}><bdi>{r.additions ? `+${r.additions}` : '—'}</bdi></b></div>
                      <div><span className="muted small">{t('rp.colDeductions')}</span><b className={r.deductions ? 'bad-text' : ''}><bdi>{r.deductions ? `−${r.deductions}` : '—'}</bdi></b></div>
                      <div><span className="muted small">{t('rp.colInstallments')}</span><b className={r.installments ? 'bad-text' : ''}><bdi>{r.installments ? `−${r.installments}` : '—'}</bdi></b></div>
                    </div>
                    {r.carryIn > 0 && <div className="muted small">{L(`في الخصومات مرحّل ${r.carryIn}`, `Deductions include carried ${r.carryIn}`)}</div>}
                    {r.unpaid > 0 && <div className="bad-text small">{L(`ماغطّاش ${r.unpaid} (هيترحّل للشهر الجاي)`, `${r.unpaid} not covered (carried on)`)}</div>}
                  </div>
                ))}
                {data.salaries.length > 0 && (
                  <div className="rpt-total"><strong>{t('rp.totalSalaries')}</strong><strong><bdi>{money(data.totalNet)}</bdi></strong></div>
                )}
              </section>
            )}

            {tab === 'events' && (
              <section className="card">
                <h2>{t('rp.eventsTitle')}</h2>
                <div className="rpt-filters no-print">
                  <select value={evState} onChange={(e) => setEvState(e.target.value)} aria-label={t('rp.colState')}>
                    <option value="">{L('الكل', 'All')}</option>
                    <option value="deducted">{t('rp.deducted')}</option>
                    <option value="cancelled">{L('اتلغى', 'Cancelled')}</option>
                  </select>
                </div>
                {data.events.length === 0 && <p className="muted">{t('rp.noEvents')}</p>}
                {data.events.length > 0 && events.length === 0 && <p className="muted">{L('مفيش نتايج.', 'No results.')}</p>}
                {events.map((e) => (
                  <div key={`${e.userId}-${e.date}`} className="rpt-row rpt-event">
                    <div>
                      <strong><bdi>{e.name}</bdi></strong>
                      <div className="muted small"><bdi>{dayLabel(e.date, locale)}</bdi> · {eventText(e)}</div>
                    </div>
                    <div className="rpt-net">
                      <strong><bdi>{money(e.amount)}</bdi></strong>
                      <span className={`pill ${e.state === 'deducted' ? 'bad' : 'ok'}`}>{stateText(e)}</span>
                    </div>
                  </div>
                ))}
              </section>
            )}
          </div>

          {/* The full report for printing / saving as PDF: all three tables, whatever tab is open */}
          <div className="rpt-sheet">
            {tables().map((tb) => (
              <section className="rpx-block" key={tb.key}>
                <h2>{tb.title}</h2>
                {tb.rows.length === 0 ? <p>{tb.key === 'events' ? t('rp.noEvents') : t('ot.noPeople')}</p> : (
                  <table className="rpx-table">
                    <thead>
                      <tr>{tb.head.map((h) => <th key={h}>{h}</th>)}</tr>
                    </thead>
                    <tbody>
                      {tb.rows.map((r, ri) => (
                        <tr key={`${tb.key}-${ri}`}>
                          {r.map((v, ci) => <td key={ci}><bdi>{tb.pct.includes(ci) ? `${v}%` : v}</bdi></td>)}
                        </tr>
                      ))}
                    </tbody>
                    {tb.total && (
                      <tfoot>
                        <tr>{tb.total.map((v, ci) => <td key={ci}><bdi>{v}</bdi></td>)}</tr>
                      </tfoot>
                    )}
                  </table>
                )}
              </section>
            ))}
          </div>
        </>
      )}

      <details className="card no-print">
        <summary><strong>{t('rp.details')}</strong></summary>
        <Report />
      </details>
    </div>
  );
}