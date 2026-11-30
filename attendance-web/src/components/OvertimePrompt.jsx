import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { dayLabel, formatTime } from '../lib/month.js';

// Shows over every page of an employee: "still working?" while an overtime needs a confirmation,
// and the warning after an overtime was cancelled because he did not confirm.
export default function OvertimePrompt() {
  const { t, locale } = useI18n();
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get('/overtime/mine').then(setInfo).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60 * 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('overtime-changed', load);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('overtime-changed', load);
    };
  }, [load]);

  async function send(path) {
    setBusy(true);
    try {
      await api.post(path, {});
      window.dispatchEvent(new Event('overtime-changed'));
    } catch {
      /* the next refresh shows the real state */
    } finally {
      setBusy(false);
    }
  }

  if (!info) return null;
  const o = info.overtime;

  if (o && o.needsConfirm) {
    return (
      <div className="ot-banner" role="alert">
        <p>{t('ot.needConfirm', { time: formatTime(o.deadline) })}</p>
        <button className="btn" type="button" disabled={busy} onClick={() => send('/overtime/confirm')}>{t('ot.confirm')}</button>
      </div>
    );
  }

  if (info.warning) {
    return (
      <div className="ot-banner" role="alert">
        <p>{t('ot.warning', { date: dayLabel(info.warning.date, locale, { year: 'numeric', month: 'numeric', day: 'numeric' }) })}</p>
        <button className="btn secondary" type="button" disabled={busy} onClick={() => send('/overtime/warning-seen')}>{t('ot.seen')}</button>
      </div>
    );
  }

  return null;
}