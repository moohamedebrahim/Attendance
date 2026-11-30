// The points of a month: { green, red, black }. One colored dot and its number for each color that has points.
const COLORS = [['green', '#2fa36b'], ['red', '#e0525a'], ['black', '#374151']];

export default function PointDots({ points }) {
  if (!points || points.green + points.red + points.black === 0) return <span className="muted">—</span>;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      {COLORS.map(([key, color]) => {
        const n = points[key];
        if (!n) return null;
        return (
          <span key={key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <i style={{ width: 12, height: 12, borderRadius: '50%', background: color, display: 'inline-block' }} />
            <bdi>{n}</bdi>
          </span>
        );
      })}
    </span>
  );
}