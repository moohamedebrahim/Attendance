import { fmtMin } from './duration.js';

const toMin = (t) => {
  const [h, m] = String(t).split(':').map(Number);
  return h * 60 + m;
};

// Minutes between the start and the end of a shift. An end that is not after the start means
// the shift passes midnight (22:00 to 06:00 = 8 hours).
export function shiftMinutes(start, end) {
  const a = toMin(start);
  const b = toMin(end);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return b > a ? b - a : b + 1440 - a;
}

const SHORT = 4 * 60; // less than 4 hours looks like a mistake
const LONG = 14 * 60; // more than 14 hours looks like a mistake

// '' when the shift looks fine, otherwise the sentence that asks the owner to confirm it
export function shiftWarning(start, end, lang) {
  const m = shiftMinutes(start, end);
  if (m === null || (m >= SHORT && m <= LONG)) return '';
  const ar = lang === 'ar';
  const dur = fmtMin(m, lang);
  const s = `\u2066${start}\u2069`;
  const e = `\u2066${end}\u2069`;
  if (m < SHORT) {
    return ar
      ? `الدوام ده ${dur} بس، من ${s} لحد ${e}. لو ده مقصود اضغط حفظ تاني للتأكيد.`
      : `This shift is only ${dur} (${s} to ${e}). If that is right, press save again to confirm.`;
  }
  return ar
    ? `الدوام ده ${dur}، من ${s} لحد ${e}. لو ده مقصود اضغط حفظ تاني للتأكيد.`
    : `This shift is ${dur} long (${s} to ${e}). If that is right, press save again to confirm.`;
}