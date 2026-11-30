// Installment maths for salary advances.

function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthIndex(month) {
  const [y, m] = month.split('-').map(Number);
  return y * 12 + (m - 1);
}

// What this approved loan takes from the salary of `month`, or null when nothing is due.
function installmentFor(loan, month) {
  if (loan.status !== 'approved' || !loan.startMonth) return null;
  const idx = monthIndex(month) - monthIndex(loan.startMonth);
  if (idx < 0 || idx >= loan.months) return null;
  const last = idx === loan.months - 1;
  const amount = last ? loan.amount - loan.monthlyAmount * (loan.months - 1) : loan.monthlyAmount;
  return { number: idx + 1, of: loan.months, amount, remaining: Math.max(0, loan.amount - loan.monthlyAmount * (idx + 1)) };
}

module.exports = { addMonths, installmentFor };