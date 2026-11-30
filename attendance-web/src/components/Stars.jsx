import { useState } from 'react';
import { useI18n } from '../i18n.jsx';
import '../styles-rt.css';

// Read-only stars: <Stars value={4} /> shows ★★★★☆
export default function Stars({ value }) {
  const { t } = useI18n();
  return (
    <span className="stars" aria-label={t('mv.stars', { n: value })}>
      {'★'.repeat(value)}{'☆'.repeat(5 - value)}
    </span>
  );
}

// Clickable stars for a form
export function StarPicker({ value, onChange }) {
  const { lang } = useI18n();
  const [hover, setHover] = useState(0);
  const labels =
    lang === 'ar'
      ? ['ضعيف', 'مقبول', 'كويس', 'كويس جدًا', 'ممتاز']
      : ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
  const shown = hover || value;
  return (
    <div className="sp">
      <div className="sp-row" role="group" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            type="button"
            key={n}
            className={`sp-star${n <= shown ? ' on' : ''}`}
            onClick={() => onChange(n)}
            onMouseEnter={() => setHover(n)}
            onFocus={() => setHover(n)}
            onBlur={() => setHover(0)}
            aria-pressed={value === n}
            aria-label={`${n} / 5 · ${labels[n - 1]}`}
          >
            ★
          </button>
        ))}
      </div>
      <span className="sp-label">{shown ? labels[shown - 1] : ''}</span>
    </div>
  );
}