import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';

// For the owner: did this employee accept the photo notice, when, and what exactly he accepted.
export default function ConsentStatus({ userId }) {
  const { locale, lang } = useI18n();
  const ar = lang === 'ar';
  const [data, setData] = useState(undefined); // undefined = loading, null = not accepted
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setData(undefined);
    setFailed(false);
    api.get(`/consent/of/${userId}`).then((d) => setData(d.consent)).catch(() => setFailed(true));
  }, [userId]);

  if (failed || data === undefined) return null;

  return (
    <section className="card">
      <h2>{ar ? 'إقرار الصورة (أعلم وأوافق)' : 'Photo notice (I know and I agree)'}</h2>
      {data === null ? (
        <p><span className="pill warn">{ar ? 'لسه ما وافقش' : 'Not accepted yet'}</span></p>
      ) : (
        <>
          <p>
            <span className="pill ok">{ar ? 'وافق ومتسجّل' : 'Accepted and saved'}</span>{' '}
            <bdi>{new Date(data.acceptedAt).toLocaleString(locale, { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' })}</bdi>
          </p>
          <p className="muted small">{ar ? 'النص اللي وافق عليه:' : 'The text he accepted:'}</p>
          <p className="small" style={{ lineHeight: 1.8 }}>{data.text}</p>
          <p className="muted small">
            {ar ? 'النسخة' : 'Version'} {data.version} · IP <bdi>{data.ip || '—'}</bdi>
          </p>
          <p className="muted small">{ar ? 'السجل ده مينفعش يتعدّل ولا يتمسح.' : 'This record cannot be changed or deleted.'}</p>
        </>
      )}
    </section>
  );
}