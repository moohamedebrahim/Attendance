// Runs the whole attendance scenario against a RUNNING server and prints PASS / FAIL for each step.
// Usage (server must be running):   node scripts/smoke.mjs
// It creates 4 test accounts ("Smoke ...") and one test department, then disables the accounts at the end.
// Your real data is not touched. You can disable the department later by renaming it, or ignore it.

import readline from 'node:readline';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const API = `${BASE}/api`;
const TZ = process.env.TIMEZONE || 'Africa/Cairo';
const PASSWORD = 'Smoke-123456';
const stamp = Date.now().toString(36);

// ---------- small helpers ----------
let pass = 0;
let fail = 0;
const failures = [];
function check(ok, label, extra = '') {
  if (ok) { pass++; console.log(`  PASS  ${label}`); }
  else { fail++; failures.push(label); console.log(`  FAIL  ${label}${extra ? '  -> ' + extra : ''}`); }
}

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.stdoutMuted = false;
    // while muted, every typed character is shown as "*" instead of the real character
    rl._writeToOutput = (text) => { rl.output.write(rl.stdoutMuted ? '*' : text); };
    rl.question(question, (answer) => { rl.close(); if (hidden) console.log(''); resolve(answer.trim()); });
    rl.stdoutMuted = hidden; // the question itself is already printed, so mute from here on
  });
}

async function call(method, url, token, body) {
  let res;
  try {
    res = await fetch(API + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    console.log(`\nCannot reach ${BASE}. Is the server running? (${err.message})`);
    process.exit(1);
  }
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  return { status: res.status, data };
}

async function login(email, password) {
  const r = await call('POST', '/auth/login', null, { email, password });
  return r.status === 200 ? r.data.token : null;
}

// "YYYY-MM-DD" in the company time zone, shifted by some days
function dayKey(offsetDays = 0) {
  const t = new Date(Date.now() + offsetDays * 86400000);
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  return p; // en-CA gives 2026-10-21
}

function section(title) { console.log(`\n${title}`); }

// ---------- the scenario ----------
async function main() {
  console.log(`Smoke test against ${BASE}`);
  const health = await fetch(`${API}/health`).catch(() => null);
  if (!health || !health.ok) { console.log('The server does not answer. Start it first (npm.cmd run dev), then run this again.'); process.exit(1); }

  const email = process.env.SMOKE_EMAIL || (await ask('Owner email: '));
  const password = process.env.SMOKE_PASSWORD || (await ask('Owner password (hidden): ', true));
  const O = await login(email, password);
  if (!O) { console.log('Owner login failed. Check the email and password.'); process.exit(1); }

  section('1. Setup: department, manager, employees');
  let r = await call('POST', '/departments', O, { name: `Smoke Dept ${stamp}` });
  check(r.status === 201, 'owner creates a department', JSON.stringify(r.data));
  const dept = r.data.department;

  const mkUser = async (name) => {
    const x = await call('POST', '/users', O, { name: `Smoke ${name} ${stamp}`, email: `smoke-${name}-${stamp}@example.com`, password: PASSWORD, weeklyOff: [], shiftStart: '00:00', shiftEnd: '23:59', department: name === 'Outsider' ? undefined : dept.id });
    return x;
  };
  const mUser = await mkUser('Manager'); check(mUser.status === 201, 'owner creates the manager account', JSON.stringify(mUser.data));
  const e1User = await mkUser('Emp1'); check(e1User.status === 201, 'owner creates employee 1');
  const e2User = await mkUser('Emp2'); check(e2User.status === 201, 'owner creates employee 2');
  const outUser = await mkUser('Outsider'); check(outUser.status === 201, 'owner creates an employee outside the department');
  const ids = { m: mUser.data.user.id, e1: e1User.data.user.id, e2: e2User.data.user.id, out: outUser.data.user.id };
  r = await call('PATCH', `/departments/${dept.id}`, O, { managerId: ids.m });
  check(r.status === 200 && r.data.department.manager && r.data.department.manager.id === ids.m, 'owner makes him the department manager', JSON.stringify(r.data));

  const M = await login(mUser.data.user.email, PASSWORD);
  const E1 = await login(e1User.data.user.email, PASSWORD);
  const E2 = await login(e2User.data.user.email, PASSWORD);
  const OUT = await login(outUser.data.user.email, PASSWORD);
  check(M && E1 && E2 && OUT, 'all four test accounts can log in');
  if (!(M && E1 && E2 && OUT)) { console.log('Cannot continue without the test logins.'); return finish(O, ids); }

  r = await call('GET', '/auth/me', M);
  check(r.data.user && r.data.user.isManager === true, 'the manager is recognised as manager');

  section('2. Attendance');
  r = await call('POST', '/attendance/check-in', E1);
  check(r.status === 201 && r.data.attendance && r.data.attendance.status, 'employee 1 checks in', JSON.stringify(r.data));
  r = await call('POST', '/attendance/check-in', E1);
  check(r.status === 409, 'a second check-in the same day is refused');
  r = await call('POST', '/attendance/check-out', E1);
  check(r.status === 200 && r.data.attendance.checkOut, 'employee 1 checks out');

  section('3. Leave: employee asks, manager decides, employee is told');
  const leaveDay = dayKey(3);
  r = await call('POST', '/leaves', E1, { startDate: leaveDay, endDate: leaveDay, reason: 'Smoke test leave' });
  check(r.status === 201, 'employee asks for a leave', JSON.stringify(r.data));
  const leaveId = r.data.leave && r.data.leave.id;
  r = await call('GET', '/leaves/balance', E1);
  check(r.status === 200 && r.data.pending >= 1, 'the leave shows in the balance as pending', JSON.stringify(r.data));
  r = await call('GET', '/inbox', M);
  check(r.status === 200 && r.data.pending.leaves >= 1, 'manager inbox counts the waiting leave', JSON.stringify(r.data));
  r = await call('GET', '/leaves/team?status=pending', M);
  check(r.status === 200 && r.data.leaves.some((l) => l.id === leaveId), 'manager sees it in team requests');
  r = await call('POST', `/leaves/${leaveId}/decision`, OUT, { decision: 'approved' });
  check(r.status === 403, 'an employee outside the team cannot decide it');
  r = await call('POST', `/leaves/${leaveId}/decision`, M, { decision: 'approved', note: 'Enjoy' });
  check(r.status === 200 && r.data.leave.status === 'approved', 'manager approves it', JSON.stringify(r.data));
  r = await call('POST', `/leaves/${leaveId}/decision`, M, { decision: 'rejected' });
  check(r.status === 409, 'a decided request cannot be decided again');
  r = await call('GET', '/inbox', E1);
  check(r.status === 200 && r.data.updates.some((u) => u.type === 'leave' && u.status === 'approved'), 'employee sees the decision in Updates', JSON.stringify(r.data));
  await call('POST', '/inbox/seen', E1);
  r = await call('GET', '/inbox', E1);
  check(r.status === 200 && r.data.updates.length === 0, 'after "mark as read" the Updates are gone', JSON.stringify(r.data));

  section('4. Permission: employee asks, manager rejects');
  const permDay = dayKey(4);
  r = await call('POST', '/permissions', E1, { date: permDay, from: '10:00', to: '12:00', reason: 'Smoke test permission' });
  check(r.status === 201, 'employee asks for a 2-hour permission', JSON.stringify(r.data));
  const permId = r.data.permission && r.data.permission.id;
  r = await call('POST', '/permissions', E1, { date: permDay, from: '11:00', to: '13:00', reason: 'Overlapping one' });
  check(r.status === 409, 'an overlapping permission is refused');
  r = await call('POST', '/permissions', E1, { date: permDay, from: '08:00', to: '14:00', reason: 'Too long one' });
  check(r.status === 400, 'a permission longer than 4 hours is refused');
  r = await call('POST', `/permissions/${permId}/decision`, M, { decision: 'rejected', note: 'Busy day' });
  check(r.status === 200 && r.data.permission.status === 'rejected', 'manager rejects it with a note');
  r = await call('GET', '/permissions/mine', E1);
  check(r.status === 200 && r.data.permissions.some((p) => p.id === permId && p.status === 'rejected'), 'employee sees it as rejected');

  section('5. Company holiday');
  const today = dayKey(0);
  r = await call('POST', '/holidays', M, { date: today, name: 'Not allowed' });
  check(r.status === 403, 'a manager cannot add a holiday');
  r = await call('POST', '/holidays', O, { date: today, name: `Smoke holiday ${stamp}` });
  check(r.status === 201, 'owner adds a holiday for today', JSON.stringify(r.data));
  const holidayId = r.data.holiday && r.data.holiday.id;
  r = await call('POST', '/holidays', O, { date: today, name: 'Same day again' });
  check(r.status === 409, 'a second holiday on the same date is refused');
  r = await call('POST', '/attendance/check-in', E2);
  check(r.status === 400 && /holiday/i.test(r.data.error || ''), 'check-in is refused on a holiday', JSON.stringify(r.data));
  r = await call('POST', '/permissions', E2, { date: today, from: '10:00', to: '11:00', reason: 'On a holiday' });
  check(r.status === 400 && /holiday/i.test(r.data.error || ''), 'a permission on a holiday is refused', JSON.stringify(r.data));
  r = await call('GET', `/holidays?year=${today.slice(0, 4)}`, E2);
  check(r.status === 200 && r.data.holidays.some((h) => h.id === holidayId), 'employees can see the holiday list');
  r = await call('DELETE', `/holidays/${holidayId}`, O);
  check(r.status === 200, 'owner removes the holiday');
  r = await call('POST', '/attendance/check-in', E2);
  check(r.status === 201, 'employee 2 can check in once the holiday is removed', JSON.stringify(r.data));

  section('6. Manual correction');
  const past = dayKey(-1);
  r = await call('GET', '/corrections/people', M);
  check(r.status === 200 && r.data.people.some((p) => p.id === ids.e1) && !r.data.people.some((p) => p.id === ids.m || p.id === ids.out), 'manager can correct his team only, not himself or outsiders', JSON.stringify(r.data));
  r = await call('POST', '/corrections', E1, { userId: ids.e1, date: past, checkIn: '09:00', reason: 'Not allowed' });
  check(r.status === 403, 'a plain employee cannot correct');
  r = await call('POST', '/corrections', M, { userId: ids.out, date: past, checkIn: '09:00', reason: 'Wrong team' });
  check(r.status === 403, 'manager cannot correct someone outside his team');
  r = await call('POST', '/corrections', M, { userId: ids.e1, date: dayKey(1), checkIn: '09:00', reason: 'Future' });
  check(r.status === 400, 'a future date is refused');
  r = await call('POST', '/corrections', M, { userId: ids.e1, date: past, checkIn: '09:00', checkOut: '17:00', reason: 'Forgot to check in' });
  check(r.status === 201 && r.data.created === true, 'manager adds a forgotten day', JSON.stringify(r.data));
  r = await call('POST', '/corrections', O, { userId: ids.e1, date: past, checkIn: '09:30', checkOut: '17:00', reason: 'Wrong time' });
  check(r.status === 200 && r.data.created === false, 'owner changes the same day (replaced, not duplicated)', JSON.stringify(r.data));
  r = await call('GET', `/attendance/month?month=${past.slice(0, 7)}`, E1);
  const row = r.status === 200 && r.data.days.find((d) => d.date === past);
  check(row && row.corrected === true, 'the day shows as corrected in the employee log', JSON.stringify(row));

  section('7. Report');
  r = await call('GET', `/reports/month?month=${today.slice(0, 7)}`, O);
  check(r.status === 200 && r.data.employees.some((e) => e.id === ids.e1), 'monthly report lists the test employee');
  r = await call('GET', `/reports/month?month=${today.slice(0, 7)}`, M);
  check(r.status === 403, 'a manager cannot open the owner report');

  section('8. Audit log');
  r = await call('GET', '/audit', E1);
  check(r.status === 403, 'an employee cannot read the audit log');
  r = await call('GET', '/audit?limit=200', O);
  const texts = (r.data.entries || []).map((e) => e.text);
  const has = (re) => texts.some((t) => re.test(t));
  check(r.status === 200, 'owner reads the audit log');
  check(has(new RegExp(`Created account for Smoke Emp1 ${stamp}`)), 'it recorded the account creation');
  check(has(new RegExp(`Department Smoke Dept ${stamp}: manager is now Smoke Manager`)), 'it recorded the manager change');
  check(has(/Approved leave of Smoke Emp1/), 'it recorded the leave decision');
  check(has(/Rejected permission of Smoke Emp1/), 'it recorded the permission decision');
  check(has(/Added holiday Smoke holiday/) && has(/Removed holiday Smoke holiday/), 'it recorded the holiday add and remove');
  check(has(/attendance of Smoke Emp1/), 'it recorded the attendance correction');
  r = await call('GET', '/audit?group=leave', O);
  check(r.status === 200 && r.data.entries.length >= 1 && r.data.entries.every((e) => e.action.startsWith('leave.')), 'filtering by group works', JSON.stringify(r.data).slice(0, 200));
  r = await call('GET', '/audit?group=%2E%2A', O);
  check(r.status === 400, 'a strange group value is refused');

  section('9. Security basics');
  r = await call('GET', '/users', E1);
  check(r.status === 403, 'an employee cannot list users');
  r = await call('GET', '/users', null);
  check(r.status === 401, 'no token -> 401');
  r = await call('GET', '/users', 'not-a-real-token');
  check(r.status === 401, 'a fake token -> 401');

  return finish(O, ids);
}

async function finish(O, ids) {
  section('Cleanup');
  let disabled = 0;
  for (const id of Object.values(ids)) {
    const r = await call('PATCH', `/users/${id}`, O, { isActive: false });
    if (r.status === 200) disabled++;
  }
  console.log(`  Disabled ${disabled} of ${Object.keys(ids).length} test accounts (they stay in the database as disabled, named "Smoke ... ${stamp}").`);

  console.log(`\nResult: ${pass} passed, ${fail} failed.`);
  if (fail) { console.log('Failed steps:'); failures.forEach((f) => console.log('  - ' + f)); }
  process.exit(fail ? 1 : 0);
}

main().catch((err) => { console.log('Unexpected error:', err); process.exit(1); });