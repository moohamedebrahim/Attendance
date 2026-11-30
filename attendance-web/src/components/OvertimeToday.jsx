import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';

// Owner (everyone) and department manager (his team): today's overtime, with a cancel button while it runs
export default function OvertimeToday() {
  const { t } = useI18n();
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get('/overtime/team').then((d) => setItems(d.items)).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60 * 1000);
    return () => clearInterval(timer);
  }, [load]);

  async function cancel(o) {
    if (!window.confirm(t('ot.cancelConfirm', { name: o.name }))) return;
    setError('');
    setBusy(true);
    try {
      await api.post(`/overtime/${o.id}/cancel`, {});
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (items.length === 0 && !error) return null;

  return (
    <section className="card">
      <h2>{t('ot.todayTitle')}</h2>
      {error && <div className="error" role="alert">{error}</div>}
      {items.map((o) => (
        <div className="line" key={o.id}>
          <div>
            <strong>{o.name}</strong>
            <div className="muted small">
              {t('ot.untilShort', { until: o.until })} · {t(`ot.status.${o.status}`)}
              {o.status === 'ended' && o.minutes > 0 ? ` · ${t('ot.paid', { minutes: o.minutes, amount: o.amount, cur: t('sal.currency') })}` : ''}
            </div>
          </div>
          {o.status === 'active' && (
            <button className="btn small secondary" type="button" disabled={busy} onClick={() => cancel(o)}>{t('ot.cancel')}</button>
          )}
        </div>
      ))}
    </section>
  );
}