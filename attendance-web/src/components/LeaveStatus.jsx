import { useI18n } from '../i18n.jsx';

// A small colored label for a leave / permission request status.
const CLS = { pending: 'warn', approved: 'ok', rejected: 'bad', cancelled: 'grey' };

export default function LeaveStatus({ status }) {
  const { t } = useI18n();
  return <span className={`pill ${CLS[status] || 'grey'}`}>{CLS[status] ? t(`my.status.${status}`) : status}</span>;
}

// "2026-10-23" or "2026-10-23 → 2026-10-25"
export function formatRange(l) {
  return l.startDate === l.endDate ? l.startDate : `${l.startDate} → ${l.endDate}`;
}