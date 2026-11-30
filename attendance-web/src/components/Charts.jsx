// Two tiny SVG charts: a donut with a number in the middle and a progress ring.
// Colours come from CSS variables (defined in styles-dark.css) so they follow light/dark mode.
const TRACK = { stroke: 'var(--chart-track, #eef0f4)' };
const TEXT = { fill: 'var(--chart-text, #1f2937)' };
const TEXT_SOFT = { fill: 'var(--chart-text-soft, #6b7280)' };

export function Donut({ segments, big, small }) {
  const R = 40;
  const C = 2 * Math.PI * R;
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  let offset = 0;
  return (
    <svg className="donut" viewBox="0 0 120 120" role="img" aria-label={`${big} ${small}`}>
      <circle cx="60" cy="60" r={R} fill="none" style={TRACK} strokeWidth="16" />
      {segments.filter((s) => s.value > 0).map((s, i) => {
        const len = (s.value / total) * C;
        const el = (
          <circle key={i} cx="60" cy="60" r={R} fill="none" stroke={s.color} strokeWidth="16"
            strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)" />
        );
        offset += len;
        return el;
      })}
      <text x="60" y="62" textAnchor="middle" fontSize="22" fontWeight="700" style={TEXT}>{big}</text>
      <text x="60" y="78" textAnchor="middle" fontSize="10" style={TEXT_SOFT}>{small}</text>
    </svg>
  );
}

export function Ring({ percent, label }) {
  const R = 28;
  const C = 2 * Math.PI * R;
  const d = (C * percent) / 100;
  return (
    <div className="ring">
      <svg viewBox="0 0 72 72" role="img" aria-label={`${label} ${percent}%`}>
        <circle cx="36" cy="36" r={R} fill="none" style={TRACK} strokeWidth="8" />
        <circle cx="36" cy="36" r={R} fill="none" stroke={percent < 80 ? '#e0525a' : '#4f6bed'} strokeWidth="8"
          strokeLinecap="round" strokeDasharray={`${d} ${C - d}`} transform="rotate(-90 36 36)" />
        <text x="36" y="40" textAnchor="middle" fontSize="14" fontWeight="700" style={TEXT}>{percent}%</text>
      </svg>
      <span>{label}</span>
    </div>
  );
}