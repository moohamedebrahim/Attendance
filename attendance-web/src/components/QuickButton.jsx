// The small button on top of the employee home (overtime / remote work). The panel it opens is drawn by its own box.
export default function QuickButton({ title, hint, badge, open, onClick }) {
  return (
    <button type="button" className="quick-btn" aria-expanded={open} onClick={onClick}>
      <span className="quick-text">
        <strong>{title}</strong>
        {badge > 0 && <span className="badge" style={{ marginInlineStart: 8 }}>{badge}</span>}
        {hint && <span className="fold-sub">{hint}</span>}
      </span>
      <span className="fold-icon" aria-hidden="true">+</span>
    </button>
  );
}