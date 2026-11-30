import { useState } from 'react';
import { useI18n } from '../i18n.jsx';
import { dayLabel, weekdayNames, weekdayOf } from '../lib/month.js';
import PointDots from './PointDots.jsx';
import '../styles-mv.css';

// Shows the totals and the day-by-day table of one employee's month.
// Each attended day has a camera button that loads the check-in photo when pressed.

const CLS = {
  on_time: 'ok',
  late: 'warn',
  very_late: 'bad',
  absent: 'bad',
  off: 'grey',
  leave: 'ok',
  holiday: 'grey',
  pending: 'grey',
};

function money(n) {
  return n === 0 ? '—' : String(n);
}

function isAr() {
  try { return localStorage.getItem('attendance_lang') !== 'en'; } catch { return true; }
}

export function Totals({ totals, pendingCount = 0 }) {
  const { t, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const net = totals.net;
  const chips = [
    { key: 'on_time', n: totals.onTime, cls: 'ok' },
    { key: 'late', n: totals.late, cls: 'warn', extra: totals.forgiven > 0 ? `(${totals.forgiven} ${t('mv.forgiven')})` : '' },
    { key: 'very_late', n: totals.veryLate, cls: 'warn' },
    { key: 'absent', n: totals.absent, cls: 'bad' },
  ];
  return (
    <div className="totals">
      <div><span>{t('mv.deductions')}</span><strong className="bad-text">{totals.deductions}</strong></div>
      <div><span>{t('mv.bonuses')}</span><strong className="ok-text">{totals.bonuses}</strong></div>
      <div><span>{t('mv.net')}</span><strong className={net < 0 ? 'bad-text' : 'ok-text'}><bdi>{net > 0 ? `+${net}` : net}</bdi></strong></div>
      <div><span>{t('mv.points')}</span><strong><PointDots points={totals.points} /></strong></div>
      <div className="small-stats mv-chips">
        {chips.map((c) => (
          <span key={c.key} className={`mv-chip ${c.n > 0 ? c.cls : 'zero'}`}>
            {t(`mv.${c.key}`)} <bdi>{c.n}</bdi>{c.extra ? <> <bdi>{c.extra}</bdi></> : null}
          </span>
        ))}
        {pendingCount > 0 && (
          <span className="mv-chip warn">{L('مستني قرار', 'Waiting for a decision')} <bdi>{pendingCount}</bdi></span>
        )}
      </div>
    </div>
  );
}

const overlay = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 1000,
  display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
};

function PhotoViewer({ view, onClose }) {
  const ar = isAr();
  return (
    <div style={overlay} onClick={onClose} role="dialog">
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ background: '#fff', borderRadius: 12, padding: 12, maxWidth: 420, width: '100%', textAlign: 'center' }}
      >
        <div style={{ marginBottom: 8, fontWeight: 600 }}>{view.label}</div>
        {view.loading && <p className="muted">{ar ? 'جاري التحميل...' : 'Loading...'}</p>}
        {view.error && <p className="muted">{ar ? 'لا توجد صورة لهذا اليوم' : 'No photo for this day'}</p>}
        {view.url && <img src={view.url} alt="" style={{ width: '100%', borderRadius: 8 }} />}
        <button className="btn small secondary" style={{ marginTop: 10 }} onClick={onClose}>
          {ar ? 'إغلاق' : 'Close'}
        </button>
      </div>
    </div>
  );
}

export default function MonthView({ days, totals }) {
  const { t, locale, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [view, setView] = useState(null); // { label, loading, url, error }
  const today = new Date().toLocaleDateString('en-CA'); // 2026-11-10 in the local time zone
  const names = weekdayNames(locale);
  const pendingCount = days.filter((d) => d.pending).length;

  // "Sunday 01/11" with the numbers kept left-to-right
  const dayText = (key) => {
    const [, m, d] = key.split('-');
    return <>{names[weekdayOf(key)]} <bdi>{d}/{m}</bdi></>;
  };

  async function openPhoto(d) {
    setView({ label: dayLabel(d.date, locale), loading: true });
    try {
      const token = localStorage.getItem('attendance_token');
      const res = await fetch(`/api/photos/${d.id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('no photo');
      const blob = await res.blob();
      setView({ label: dayLabel(d.date, locale), url: URL.createObjectURL(blob) });
    } catch {
      setView({ label: dayLabel(d.date, locale), error: true });
    }
  }

  function closePhoto() {
    if (view && view.url) URL.revokeObjectURL(view.url);
    setView(null);
  }

  return (
    <>
      <Totals totals={totals} pendingCount={pendingCount} />
      {days.length === 0 && <p className="muted">{t('mv.noDays')}</p>}
      {days.length > 0 && (
        <table className="days-table">
          <thead>
            <tr><th>{t('mv.day')}</th><th>{t('mv.status')}</th><th>{t('mv.deduction')}</th><th>{t('mv.bonus')}</th><th></th></tr>
          </thead>
          <tbody>
            {days.map((d) => {
              const cls = CLS[d.status] || 'grey';
              const rowCls = `${d.date === today ? 'is-today' : ''} ${d.status === 'off' || d.status === 'holiday' ? 'dim' : ''}`.trim();
              return (
                <tr key={d.date} className={rowCls || undefined}>
                  <td>{dayText(d.date)}</td>
                  <td>
                    <span className={`pill ${cls}`}>{CLS[d.status] ? t(`mv.${d.status}`) : d.status}</span>
                    {d.lateMinutes > 0 && <span className="muted small"> {t('mv.minutes', { n: d.lateMinutes })}</span>}
                    {d.pending && <span className="pill warn"> {L('مستني قرار', 'Waiting for a decision')}</span>}
                    {d.forgiven && <span className="pill ok"> {t('mv.forgiven')}</span>}
                    {d.corrected && <span className="muted small"> {t('mv.corrected')}</span>}
                    {d.pointsCancelled && <span className="pill ok"> {t('mv.pointsCancelled')}</span>}
                  </td>
                  <td>{money(d.deduction)}</td>
                  <td>{money(d.bonus)}</td>
                  <td>
                    {d.id && (
                      <button
                        className="btn small secondary"
                        type="button"
                        title={isAr() ? 'صورة الحضور' : 'Check-in photo'}
                        onClick={() => openPhoto(d)}
                      >
                        📷
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {view && <PhotoViewer view={view} onClose={closePhoto} />}
    </>
  );
}