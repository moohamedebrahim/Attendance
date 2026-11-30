import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { currentMonth, shiftMonth, monthLabel, formatTime } from '../lib/month.js';
import { localizeError } from '../lib/errors.js';

const PILL = { on_time: 'ok', late: 'warn', very_late: 'bad', absent: 'dark', leave: 'grey', holiday: 'grey' };

// "2026-11-08" -> "08/11/2026" (kept in one piece inside Arabic text)
const dmy = (key) => {
  const [y, m, d] = String(key).slice(0, 10).split('-');
  return `\u2066${d}/${m}/${y}\u2069`;
};

export default function EmpLog() {
  const { t, locale, lang } = useI18n();
  const ar = lang === 'ar';
  const thisMonth = useMemo(() => currentMonth(), []);
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    setError('');
    api.get(`/attendance/month?month=${month}`).then(setData).catch((e) => setError(localizeError(e.message)));
  }, [month]);

  // 506 minutes -> "8 h 26 m"
  const minutes = (total) => {
    const h = Math.floor(total / 60);
    const m = total % 60;
    return h ? t('fmt.hm', { h, m }) : t('fmt.m', { m });
  };

  const event = (d) => {
    if (d.status === 'on_time') return d.bonus > 0 ? t('log.early') : t('status.on_time');
    if (d.status === 'late' || d.status === 'very_late') return `${t(`status.${d.status}`)} · ${minutes(d.lateMinutes)}`;
    if (d.status === 'absent') return t('dash.absent');
    if (d.status === 'leave') return t('log.leave');
    if (d.status === 'holiday') return t('log.holiday');
    return t('dash.holiday');
  };

  const weekday = (key) => new Date(`${key}T12:00:00`).toLocaleDateString(locale, { weekday: 'long' });
  const amountOf = (d) => (d.bonus > 0 ? d.bonus : d.deduction > 0 ? -d.deduction : 0);

  const rows = data ? data.days.filter((d) => d.status !== 'off' && d.status !== 'pending').slice().reverse() : [];
  const showTimes = rows.some((d) => d.checkIn);

  // A short summary of the month above the table
  const count = (fn) => rows.filter(fn).length;
  const sum = {
    on: count((d) => d.status === 'on_time'),
    late: count((d) => d.status === 'late' || d.status === 'very_late'),
    absent: count((d) => d.status === 'absent'),
    leave: count((d) => d.status === 'leave'),
    net: rows.reduce((total, d) => total + amountOf(d), 0),
  };

  return (
    <section className="card">
      <div className="log-head">
        <h2>{t('log.title')}</h2>
        <div className="log-nav" role="group" aria-label={monthLabel(month, locale)}>
          <button type="button" aria-label={t('dash.prev')} onClick={() => setMonth(shiftMonth(month, -1))}>{ar ? '›' : '‹'}</button>
          <strong>{monthLabel(month, locale)}</strong>
          <button type="button" aria-label={t('dash.next')} disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))}>{ar ? '‹' : '›'}</button>
        </div>
      </div>

      {error && <div className="error" role="alert">{error}</div>}
      {!data && !error && <p className="muted">{t('common.loading')}</p>}
      {data && rows.length === 0 && <p className="muted">{t('log.empty')}</p>}

      {data && rows.length > 0 && (
        <>
          <div className="log-sum">
            <span className="pill ok">{t('dash.onTime')} <bdi>{sum.on}</bdi></span>
            <span className="pill warn">{t('dash.late')} <bdi>{sum.late}</bdi></span>
            <span className="pill dark">{t('dash.absent')} <bdi>{sum.absent}</bdi></span>
            <span className="pill grey">{t('dash.leave')} <bdi>{sum.leave}</bdi></span>
            <span className={sum.net >= 0 ? 'ok-text' : 'bad-text'}>
              {ar ? 'صافي الحركات' : 'Net'}: <bdi>{sum.net > 0 ? '+' : sum.net < 0 ? '−' : ''}{Math.abs(sum.net)}</bdi> {t('sal.currency')}
            </span>
          </div>

          <table className="days-table">
            <thead>
              <tr>
                <th>{t('log.date')}</th>
                <th>{t('log.event')}</th>
                {showTimes && <th>{ar ? 'الحضور' : 'In'}</th>}
                {showTimes && <th>{ar ? 'الانصراف' : 'Out'}</th>}
                <th>{t('log.amount')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const amount = amountOf(d);
                return (
                  <tr key={d.date}>
                    <td>
                      <div>{dmy(d.date)}</div>
                      <div className="muted small">{weekday(d.date)}</div>
                    </td>
                    <td>
                      <span className={`pill ${PILL[d.status] || 'grey'}`}>{event(d)}</span>
                      {d.forgiven && <span className="pill ok"> {t('sal.forgiven')}</span>}
                      {d.corrected && <div className="muted small">{t('log.corrected')}</div>}
                    </td>
                    {showTimes && <td>{d.checkIn ? <bdi>{formatTime(d.checkIn)}</bdi> : '—'}</td>}
                    {showTimes && <td>{d.checkOut ? <bdi>{formatTime(d.checkOut)}</bdi> : '—'}</td>}
                    <td>
                      {d.pending
                        ? <span className="pill warn">{ar ? 'مستني قرار' : 'Awaiting decision'}</span>
                        : amount === 0
                          ? '—'
                          : <span className={amount > 0 ? 'ok-text' : 'bad-text'}><bdi>{amount > 0 ? '+' : '−'}{Math.abs(amount)}</bdi> {t('sal.currency')}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}