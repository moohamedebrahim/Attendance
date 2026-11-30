import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { formatTime } from '../lib/month.js';
import QuickButton from './QuickButton.jsx';

// The employee's overtime: a button on top of the home page that opens a panel.
// sel = which panel is open now (undefined = nobody touched yet), onSelect changes it.
export default function OvertimeBox({ sel, onSelect }) {
  const { t } = useI18n();
  const [info, setInfo] = useState(null);
  const [until, setUntil] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get('/overtime/mine')
      .then((d) => { setInfo(d); setUntil((cur) => cur || d.minUntil || ''); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60 * 1000);
    window.addEventListener('overtime-changed', load);
    return () => {
      clearInterval(timer);
      window.removeEventListener('overtime-changed', load);
    };
  }, [load]);

  async function send(path, body) {
    setError('');
    setBusy(true);
    try {
      await api.post(path, body);
      window.dispatchEvent(new Event('overtime-changed'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!info) return null;
  const o = info.overtime;
  if (!info.enabled && !o) return null;

  const running = Boolean(o && o.status === 'active');
  const open = sel === undefined ? running : sel === 'ot';

  return (
    <>
      <QuickButton
        title={t('ot.title')}
        hint={running ? t('ot.active', { until: o.until }) : undefined}
        badge={running && o.needsConfirm ? 1 : 0}
        open={open}
        onClick={() => onSelect(open ? null : 'ot')}
      />

      {open && (
        <section className="card ot-box quick-panel">
          <h2>{t('ot.title')}</h2>
          {error && <div className="error" role="alert">{error}</div>}

          {info.canRequest && (
            <>
              <p className="muted small">{t('ot.hint')}</p>
              <label htmlFor="ot-until">{t('ot.until')}</label>
              <input id="ot-until" type="time" value={until} min={info.minUntil} max={info.maxUntil} onChange={(e) => setUntil(e.target.value)} />
              <p className="muted small">{t('ot.range', { from: info.minUntil, to: info.maxUntil })}</p>
              <button className="btn" type="button" disabled={busy || !until} onClick={() => send('/overtime', { until })}>{t('ot.request')}</button>
            </>
          )}

          {!info.canRequest && !o && <p className="muted small">{t('ot.notNow')}</p>}

          {running && (
            <>
              <p>{t('ot.active', { until: o.until })}</p>
              <p className="muted small">{o.lastConfirmedAt ? t('ot.lastConfirm', { time: formatTime(o.lastConfirmedAt) }) : t('ot.noConfirmYet')}</p>
              {o.needsConfirm && (
                <button className="btn" type="button" disabled={busy} onClick={() => send('/overtime/confirm', {})}>{t('ot.confirm')}</button>
              )}
            </>
          )}

          {o && o.status === 'ended' && (
            <p className="ok-text">
              {o.minutes > 0 ? t('ot.ended', { minutes: o.minutes, amount: o.amount, cur: t('sal.currency') }) : t('ot.endedNone')}
            </p>
          )}
          {o && o.status === 'timeout' && <p className="bad-text">{t('ot.timeout')}</p>}
          {o && o.status === 'cancelled' && <p className="bad-text">{t('ot.cancelled')}</p>}
        </section>
      )}
    </>
  );
}