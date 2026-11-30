// A tiny message bus: api.js says "this worked / this failed", and the dialog on screen listens.
const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify(evt) {
  listeners.forEach((fn) => fn(evt));
}

// Background calls that must never open a dialog (login, "mark as read", pings, consent)
const QUIET = /^\/auth\/|\/(seen|read|mark-read|ping|heartbeat)\b|^\/consent\//;
export const isQuiet = (path) => QUIET.test(path);

const approved = (b) => Boolean(b) && (b.decision === 'approved' || b.status === 'approved' || b.approve === true || b.approved === true);
const rejected = (b) => Boolean(b) && (b.decision === 'rejected' || b.status === 'rejected' || b.approve === false || b.approved === false);

// What to say after a successful call. The path and the body tell what the person just did.
export function describe(method, path, body) {
  if (path === '/attendance/check-in') return { ar: 'اتسجّل حضورك', en: 'Your check-in was saved' };
  if (path === '/attendance/check-out') return { ar: 'اتسجّل انصرافك', en: 'Your check-out was saved' };
  if (path === '/decisions/review/answer') {
    return body && body.accept
      ? { ar: 'اتقبل التعديل واتغيّر القرار', en: 'Accepted: the decision was changed' }
      : { ar: 'اترفض التعديل وقرارك زي ما هو', en: 'Rejected: your decision stays' };
  }
  if (path === '/decisions/review') return { ar: 'طلب التعديل اتبعت للمالك', en: 'Your change request was sent to the owner' };
  if (path === '/decisions/opinion') return { ar: 'رأيك اتبعت للمالك', en: 'Your opinion was sent to the owner' };
  if (path === '/decisions/decide') return { ar: 'القرار اتسجّل', en: 'The decision was saved' };
  if (approved(body)) return { ar: 'تمت الموافقة', en: 'Approved' };
  if (rejected(body)) return { ar: 'تم الرفض', en: 'Rejected' };
  if (method === 'PATCH') return { ar: 'اتحفظت التعديلات', en: 'Your changes were saved' };
  if (method === 'DELETE') return { ar: 'اتمسح', en: 'Deleted' };
  return { ar: 'العملية اتنفذت', en: 'Done' };
}