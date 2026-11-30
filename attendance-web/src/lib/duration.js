// 164 -> "2 س 44 د" / "2h 44m". Less than an hour stays in minutes: "20 دقيقة" / "20 min".
export function fmtMin(n, lang) {
  const total = Math.max(0, Math.round(Number(n) || 0));
  const ar = lang === 'ar';
  if (total < 60) return ar ? `${total} دقيقة` : `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (ar) return m ? `${h} س ${m} د` : `${h} س`;
  return m ? `${h}h ${m}m` : `${h}h`;
}