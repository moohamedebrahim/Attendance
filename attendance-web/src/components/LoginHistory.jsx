import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';

// Owner only: when this person last signed in, from which device, and the failed attempts
export default function LoginHistory({ userId }) {
  const { locale, lang } = useI18n();
  const ar = lang === 'ar';
  const [data, setData] = useState(null);

  useEffect(() => {
    setData(null);
    api.get(`/auth/logins/${userId}`).then(setData).catch(() => setData({ lastLogin: null, items: [] }));
  }, [userId]);

  if (!data) return null;
  const when = (v) => `\u2066${new Date(v).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}\u2069`;
  const failed = data.items.filter((x) => !x.ok).length;

  return (
    <section className="card">
      <h2>{ar ? 'سجل الدخول' : 'Sign-in history'}</h2>
      {data.items.length === 0 && <p className="muted small">{ar ? 'مفيش دخول متسجّل لسه.' : 'No sign-ins recorded yet.'}</p>}
      {data.lastLogin && (
        <p className="small">
          {ar ? 'آخر دخول: ' : 'Last sign-in: '}<strong>{when(data.lastLogin.at)}</strong>
          {data.lastLogin.device ? <> · <bdi>{data.lastLogin.device}</bdi></> : null}
        </p>
      )}
      {failed > 0 && <p className="bad-text small">{ar ? `محاولات دخول فاشلة في القايمة: ${failed}` : `Failed attempts in the list: ${failed}`}</p>}
      {data.items.length > 0 && (
        <details>
          <summary>{ar ? 'آخر 30 محاولة' : 'Last 30 attempts'}</summary>
          {data.items.map((x, i) => (
            <div className="line" key={i}>
              <div>
                <div className="small">{when(x.at)}</div>
                <div className="muted small"><bdi>{x.device || '-'}</bdi>{x.ip ? <> · <bdi>{x.ip}</bdi></> : null}</div>
              </div>
              <span className={`pill ${x.ok ? 'ok' : 'bad'}`}>{x.ok ? (ar ? 'نجح' : 'OK') : (ar ? 'فشل' : 'Failed')}</span>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}