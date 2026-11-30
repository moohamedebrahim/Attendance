import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import { currentMonth, shiftMonth, monthLabel } from '../lib/month.js';
import Payslip from './Payslip.jsx';
import '../styles-or.css';
import '../styles-co.css';

function Tile({ label, value, tone }) {
  return (
    <div className={`card tile${tone ? ` co-tile-${tone}` : ''}`}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

// One CSV cell. Text that starts with = + - @ is prefixed so a spreadsheet never runs it as a formula.
function cell(value) {
  if (typeof value === 'number') return String(value);
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Owner: the payroll of one month (summary + every employee), close / reopen the month, export, edit a salary
export default function OwnerCost() {
  const { t, locale, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [month, setMonth] = useState(currentMonth());
  const [tab, setTab] = useState('summary');
  const [data, setData] = useState(null);
  const [values, setValues] = useState({});
  const [editing, setEditing] = useState(''); // id of the employee whose salary box is open
  const [warnId, setWarnId] = useState(''); // id of the employee whose odd salary waits for a second click
  const [savedId, setSavedId] = useState('');
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState(''); // '' | 'close' | 'reopen'
  const [slipFor, setSlipFor] = useState(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('name');
  const [team, setTeam] = useState('');
  const thisMonth = currentMonth();
  const cur = t('ot.cur');

  const load = useCallback((m) => {
    setFailed(false);
    return api.get(`/finance/cost?month=${m}`)
      .then((d) => {
        setData(d);
        setValues(Object.fromEntries(d.rows.map((r) => [r.id, String(r.fullBase ?? r.base)])));
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    setPanel('');
    setEditing('');
    setWarnId('');
    load(month);
  }, [month, load]);

  async function saveSalary(r) {
    setError('');
    setSavedId('');
    const n = Number(values[r.id]);
    if (values[r.id] === '' || !Number.isFinite(n) || n < 0) return setError(L('اكتب مرتب صحيح (رقم من صفر وأكتر).', 'Write a valid salary (a number, zero or more).'));
    const old = Number(r.fullBase || 0);
    const odd = n === 0 || (old > 0 && n > old * 2);
    if (odd && warnId !== r.id) {
      setWarnId(r.id);
      return undefined;
    }
    try {
      await api.patch(`/users/${r.id}`, { baseSalary: n });
      setEditing('');
      setWarnId('');
      await load(month);
      setSavedId(r.id);
    } catch (err) {
      setError(localizeError(err.message));
    }
    return undefined;
  }

  function cancelEdit(r) {
    setEditing('');
    setWarnId('');
    setValues({ ...values, [r.id]: String(r.fullBase ?? r.base) });
  }

  async function run(path) {
    setError('');
    setBusy(true);
    try {
      await api.post(path, { month });
      setPanel('');
      await load(month);
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setBusy(false);
    }
  }

  // Downloads the payroll table of the shown month as a CSV file that Excel opens
  function exportCsv() {
    const head = [t('ot.colEmployee'), t('co.colTeam'), t('co.base'), t('co.bonuses'), t('co.deductions'), t('co.installments'), t('co.net')];
    const body = data.rows.map((r) => [r.name, r.department || t('co.noTeam'), r.base, r.bonuses, r.deductions, r.installments, r.net]);
    const tot = data.totals;
    const total = [t('co.total'), '', tot.base, tot.bonuses, tot.deductions, tot.installments, tot.net];
    const text = [head, ...body, total].map((line) => line.map(cell).join(',')).join('\r\n');

    const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `payroll-${month}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  if (slipFor) return <Payslip userId={slipFor} startMonth={month} onBack={() => setSlipFor(null)} />;
  if (failed) return <p className="error">{t('co.error')}</p>;
  if (!data) return <p className="muted">{t('common.loading')}</p>;

  const tot = data.totals;
  const b = data.breakdown;
  const money = (n) => `${n} ${cur}`;
  const waiting = data.pendingDecisions || 0;
  const canClose = data.canClose && waiting === 0;

  const needle = q.trim().toLowerCase();
  const rows = data.rows
    .filter((r) => (!needle || String(r.name || '').toLowerCase().includes(needle)) && (!team || (r.departmentId || 'none') === team))
    .sort((a, c) => {
      if (sort === 'net') return c.net - a.net;
      if (sort === 'ded') return c.deductions - a.deductions;
      return String(a.name || '').localeCompare(String(c.name || ''), locale === 'ar' ? 'ar' : 'en');
    });
  const shownNet = rows.reduce((s, r) => s + r.net, 0);

  const topTabs = [['summary', L('الملخص', 'Summary')], ['staff', `${L('الموظفين', 'Employees')} (${data.rows.length})`]];

  return (
    <div className="stack">
      <div className="or-kinds" role="tablist">
        {topTabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`or-kind${tab === key ? ' on' : ''}`} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {error && <div className="error" role="alert">{error}</div>}

      <section className="card">
        <div className="co-nav">
          <button type="button" aria-label={t('dash.prev')} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <strong>{monthLabel(month, locale)}</strong>
          <button type="button" aria-label={t('dash.next')} disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>

        <div className="co-bar">
          {data.closed ? (
            <>
              <span className="pill ok">{t('co.closed')}</span>
              <span className="muted small">{t('co.closedBy', { name: data.closed.by })}</span>
              <button className="btn small secondary" type="button" disabled={busy} onClick={() => setPanel(panel === 'reopen' ? '' : 'reopen')}>{t('co.reopen')}</button>
            </>
          ) : (
            <>
              <span className="pill warn">{L('الشهر مفتوح', 'Month is open')}</span>
              <button className="btn small" type="button" disabled={busy || !canClose} onClick={() => setPanel(panel === 'close' ? '' : 'close')}>{t('co.close')}</button>
            </>
          )}
          <button className="btn small secondary co-export" type="button" disabled={data.rows.length === 0} onClick={exportCsv}>{t('co.export')}</button>
        </div>

        {!data.closed && (
          <p className="muted small co-hint">
            {waiting > 0
              ? L(`فيه ${waiting} يوم مستني قرارك في "القرارات". خد قرارهم الأول وبعدها اقفل الشهر.`, `${waiting} day(s) wait for your decision in "Decisions". Decide them first, then close the month.`)
              : data.canClose ? t('co.closeHint') : t('co.notEnded')}
          </p>
        )}

        {panel === 'close' && !data.closed && (
          <div className="co-confirm" role="alertdialog" aria-label={L('تأكيد قفل الشهر', 'Confirm closing the month')}>
            <strong>{L(`قفل شهر ${monthLabel(month, locale)}`, `Close ${monthLabel(month, locale)}`)}</strong>
            <p>{L('عدد الموظفين', 'Employees')} <bdi>{data.rows.length}</bdi> · {L('إجمالي الصافي', 'Total net')} <b><bdi>{money(tot.net)}</bdi></b></p>
            <p className="muted small">{L('بعد القفل الأرقام بتتحفظ ومش بتتغير، ومش هتقدر تعدّل مرتبات أو تسويات الشهر ده. تقدر تفتحه تاني لو احتجت.', 'After closing the numbers are saved and no salary or adjustment of this month can change. You can reopen it if needed.')}</p>
            <div className="actions">
              <button className="btn small ok" type="button" disabled={busy} onClick={() => run('/finance/close')}>{L('تأكيد القفل', 'Confirm closing')}</button>
              <button className="btn small secondary" type="button" disabled={busy} onClick={() => setPanel('')}>{L('رجوع', 'Back')}</button>
            </div>
          </div>
        )}

        {panel === 'reopen' && data.closed && (
          <div className="co-confirm" role="alertdialog" aria-label={L('تأكيد فتح الشهر', 'Confirm reopening the month')}>
            <strong>{L(`إعادة فتح شهر ${monthLabel(month, locale)}`, `Reopen ${monthLabel(month, locale)}`)}</strong>
            <p className="muted small">{L('اللقطة المحفوظة هتتمسح والأرقام هتتحسب من جديد حسب البيانات الحالية. بعد ما تخلّص لازم تقفله تاني.', 'The saved snapshot is removed and the numbers are calculated again from the current data. Close it again when you finish.')}</p>
            <div className="actions">
              <button className="btn small danger" type="button" disabled={busy} onClick={() => run('/finance/reopen')}>{L('افتح الشهر', 'Reopen')}</button>
              <button className="btn small secondary" type="button" disabled={busy} onClick={() => setPanel('')}>{L('رجوع', 'Back')}</button>
            </div>
          </div>
        )}
      </section>

      {tab === 'summary' && (
        <>
          <div className="tiles">
            <Tile label={t('co.base')} value={money(tot.base)} />
            <Tile label={t('co.bonuses')} value={money(tot.bonuses)} />
            <Tile label={t('co.deductions')} value={money(tot.deductions)} />
            <Tile label={t('co.installments')} value={money(tot.installments)} />
            <Tile label={t('co.net')} value={money(tot.net)} tone="net" />
            {(tot.unpaid || 0) > 0 && <Tile label={L('خصومات المرتب ماغطّاهاش', 'Deductions the salary could not cover')} value={money(tot.unpaid)} />}
          </div>

          <section className="card">
            <h2>{t('co.teams')}</h2>
            {data.teams.length === 0 ? <p className="muted">{t('ot.noPeople')}</p> : data.teams.map((x) => {
              const pct = tot.net > 0 ? Math.round((x.net / tot.net) * 100) : 0;
              return (
                <div key={x.id} className="co-team">
                  <div className="co-team-top">
                    <strong><bdi>{x.name || t('co.noTeam')}</bdi></strong>
                    <span className="muted small">{x.count} {L('موظف', 'staff')}</span>
                    <strong className="co-team-net"><bdi>{money(x.net)}</bdi></strong>
                  </div>
                  <div className="co-meter" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
                  <div className="muted small">{t('co.base')} <bdi>{money(x.base)}</bdi> · <bdi>{pct}%</bdi> {L('من الإجمالي', 'of the total')}</div>
                </div>
              );
            })}
          </section>

          <div className="dash-mid">
            <section className="card">
              <h2>{t('co.dedDetails')}</h2>
              <div className="line"><span>{t('co.late')}</span><span className="bad-text">{money(b.late)}</span></div>
              <div className="line"><span>{t('co.veryLate')}</span><span className="bad-text">{money(b.veryLate)}</span></div>
              <div className="line"><span>{t('co.absent')}</span><span className="bad-text">{money(b.absent)}</span></div>
              <div className="line"><span>{t('co.manualDed')}</span><span className="bad-text">{money(b.manualDeduction)}</span></div>
              {(b.carryOver || 0) > 0 && (
                <div className="line"><span>{L('مرحّل من الشهر اللي فات', 'Carried from last month')}</span><span className="bad-text">{money(b.carryOver)}</span></div>
              )}
            </section>
            <section className="card">
              <h2>{t('co.bonusDetails')}</h2>
              <div className="line"><span>{t('co.early')}</span><span className="ok-text">{money(b.early)}</span></div>
              <div className="line"><span>{t('co.manualBonus')}</span><span className="ok-text">{money(b.manualBonus)}</span></div>
              <div className="line"><span>{t('co.ratingBonus')}</span><span className="ok-text">{money(b.ratingBonus)}</span></div>
            </section>
          </div>
        </>
      )}

      {tab === 'staff' && (
        <section className="card">
          <p className="muted small">{data.locked ? t('co.lockedHint') : t('co.salaryHint')}</p>

          <div className="co-filters">
            <input type="search" aria-label={L('بحث بالاسم', 'Search by name')} placeholder={L('بحث بالاسم', 'Search by name')} value={q} onChange={(e) => setQ(e.target.value)} />
            <select aria-label={t('co.colTeam')} value={team} onChange={(e) => setTeam(e.target.value)}>
              <option value="">{L('كل الفرق', 'All teams')}</option>
              {data.teams.map((x) => <option key={x.id} value={x.id}>{x.name || t('co.noTeam')}</option>)}
            </select>
            <select aria-label={L('الترتيب', 'Sort')} value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="name">{L('ترتيب: بالاسم', 'Sort: name')}</option>
              <option value="net">{L('ترتيب: الأعلى صافي', 'Sort: highest net')}</option>
              <option value="ded">{L('ترتيب: الأكتر خصم', 'Sort: most deductions')}</option>
            </select>
          </div>

          {data.rows.length === 0 && <p className="muted">{t('ot.noPeople')}</p>}
          {data.rows.length > 0 && rows.length === 0 && <p className="muted">{L('مفيش نتايج.', 'No results.')}</p>}
          {rows.length > 0 && (
            <div className="co-count muted small">{rows.length} {L('موظف', 'staff')} · {t('co.net')} <bdi>{money(shownNet)}</bdi></div>
          )}

          {rows.map((r) => {
            const open = editing === r.id;
            return (
              <div key={r.id} className="co-emp">
                <div className="co-emp-head">
                  <div>
                    <strong><bdi>{r.name}</bdi></strong>
                    {r.department && <div className="muted small"><bdi>{r.department}</bdi></div>}
                  </div>
                  <div className="co-emp-net">
                    <strong><bdi>{money(r.net)}</bdi></strong>
                    <span className="muted small">{t('co.net')}</span>
                  </div>
                </div>

                <div className="co-grid">
                  <div><span className="muted small">{t('co.base')}</span><b><bdi>{r.base}</bdi></b></div>
                  <div><span className="muted small">{t('co.bonuses')}</span><b className={r.bonuses > 0 ? 'ok-text' : ''}><bdi>{r.bonuses > 0 ? `+${r.bonuses}` : '—'}</bdi></b></div>
                  <div><span className="muted small">{t('co.deductions')}</span><b className={r.deductions > 0 ? 'bad-text' : ''}><bdi>{r.deductions > 0 ? `−${r.deductions}` : '—'}</bdi></b></div>
                  <div><span className="muted small">{t('co.installments')}</span><b className={r.installments > 0 ? 'bad-text' : ''}><bdi>{r.installments > 0 ? `−${r.installments}` : '—'}</bdi></b></div>
                </div>

                {r.daysPaid != null && (
                  <div className="muted small">{L(`بيتحسب له ${r.base} (${r.daysPaid} يوم من الشهر)`, `Paid ${r.base} (${r.daysPaid} days of the month)`)}</div>
                )}
                {(r.carryIn || 0) > 0 && <div className="muted small">{L(`في الخصومات مرحّل ${r.carryIn}`, `Deductions include carried ${r.carryIn}`)}</div>}
                {(r.unpaid || 0) > 0 && <div className="bad-text small">{L(`ماغطّاش ${r.unpaid} (هيترحّل للشهر الجاي)`, `${r.unpaid} not covered (carried on)`)}</div>}

                {open && !data.locked && (
                  <div className="co-edit">
                    <label htmlFor={`co-s-${r.id}`}>{t('sl.salary')} ({L('الشهري كامل', 'full monthly')})</label>
                    <input
                      id={`co-s-${r.id}`}
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={values[r.id] ?? ''}
                      onChange={(e) => { setWarnId(''); setValues({ ...values, [r.id]: e.target.value }); }}
                    />
                    {warnId === r.id && (
                      <p className="co-warn small">
                        {Number(values[r.id]) === 0
                          ? L('المرتب صفر. متأكد؟ اضغط حفظ تاني للتأكيد.', 'The salary is zero. Sure? Press save again to confirm.')
                          : L(`المرتب الجديد أكتر من ضعف القديم (${r.fullBase}). متأكد؟ اضغط حفظ تاني للتأكيد.`, `The new salary is more than double the old one (${r.fullBase}). Sure? Press save again to confirm.`)}
                      </p>
                    )}
                    <div className="actions">
                      <button className="btn small" type="button" onClick={() => saveSalary(r)}>{warnId === r.id ? L('تأكيد وحفظ', 'Confirm and save') : t('sl.save')}</button>
                      <button className="btn small secondary" type="button" onClick={() => cancelEdit(r)}>{L('إلغاء', 'Cancel')}</button>
                    </div>
                  </div>
                )}

                <div className="actions">
                  <button className="btn small secondary" type="button" onClick={() => setSlipFor(r.id)}>{t('ps.open')}</button>
                  {!data.locked && !open && (
                    <button className="btn small secondary" type="button" onClick={() => { setEditing(r.id); setSavedId(''); setError(''); }}>{L('تعديل المرتب', 'Edit salary')}</button>
                  )}
                  {savedId === r.id && <span className="ok-text small">{t('sl.saved')}</span>}
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}