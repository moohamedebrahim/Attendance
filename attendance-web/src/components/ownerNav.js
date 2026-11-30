// The owner's tabs. Every tab groups a few pages; the pages of the open tab show as a small switch under the bar.
export const OWNER_GROUPS = [
  { label: 'tab.home', icon: 'home', main: true, pages: [{ page: 'home', text: ['الرئيسية', 'Home'] }] },
  {
    text: ['الفريق', 'Team'], icon: 'users', main: true,
    pages: [
      { page: 'employees', text: ['الموظفين', 'Employees'] },
      { page: 'managers', text: ['المدراء', 'Managers'] },
      { page: 'departments', text: ['الأقسام', 'Departments'] },
    ],
  },
  {
    // One page for everything waiting for a decision: leaves, permissions, advances, remote work, bonuses
    text: ['الطلبات', 'Requests'], icon: 'calendar', main: true,
    pages: [
      { page: 'requests', text: ['الطلبات', 'Requests'] },
    ],
  },
  {
    text: ['القرارات', 'Decisions'], icon: 'check', main: true,
    pages: [
      { page: 'decisions', text: ['قرارات الأيام', 'Day decisions'] },
      { page: 'objections', text: ['الاعتراضات والخصومات', 'Objections and deductions'] },
      { page: 'corrections', text: ['التصحيحات', 'Corrections'] },
    ],
  },
  {
    text: ['المال', 'Money'], icon: 'wallet',
    pages: [
      { page: 'adjustments', text: ['بونص وخصم', 'Bonus and deduction'] },
      { page: 'bonuses', text: ['التقييمات والمكافآت', 'Ratings and bonuses'] },
      { page: 'salaries', text: ['المرتبات والتكلفة', 'Salaries and cost'] },
    ],
  },
  {
    text: ['التقارير', 'Reports'], icon: 'chart',
    pages: [
      { page: 'report', text: ['التقارير', 'Reports'] },
      { page: 'analytics', text: ['التحليلات', 'Analytics'] },
    ],
  },
  { label: 'tab.feedback', icon: 'list', pages: [{ page: 'feedback', text: ['الرسائل', 'Messages'] }] },
  {
    text: ['الإعدادات', 'Settings'], icon: 'gear',
    pages: [
      { page: 'settings', text: ['الإعدادات العامة', 'General settings'] },
      { page: 'password', text: ['حسابي', 'My account'] },
      { page: 'holidays', text: ['الإجازات الرسمية', 'Public holidays'] },
      { page: 'audit', text: ['سجل المراجعة', 'Audit log'] },
    ],
  },
];

// Pages that live inside another page's place
export function ownerCanon(page, fromManager) {
  if (page === 'employee') return fromManager ? 'managers' : 'employees';
  if (page === 'manager') return 'managers';
  if (page === 'permissions' || page === 'loans' || page === 'approvals') return 'requests';
  if (page === 'forgotten') return 'corrections';
  return page;
}

export function ownerGroupOf(page, fromManager) {
  const p = ownerCanon(page, fromManager);
  return OWNER_GROUPS.find((g) => g.pages.some((x) => x.page === p)) || null;
}

// How many things wait for the owner on a page (a number only where he has to act)
export function ownerBadge(page, pending, corr, fb) {
  switch (page) {
    case 'requests': return (pending.leaves || 0) + (pending.permissions || 0) + (pending.loans || 0) + (pending.adjustments || 0);
    case 'decisions': return pending.decisions || 0;
    case 'objections': return pending.objections || 0;
    case 'corrections': return ((corr && corr.pending) || 0) + ((corr && corr.forgotten) || 0);
    case 'feedback': return (fb && fb.inbox) || 0;
    default: return 0;
  }
}