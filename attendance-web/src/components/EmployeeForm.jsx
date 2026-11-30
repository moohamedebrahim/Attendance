import { useState } from 'react';
import { useI18n } from '../i18n.jsx';
import { shiftWarning } from '../lib/shift.js';
import '../styles-ot.css';

const DAYS = [0, 1, 2, 3, 4, 5, 6];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; // 24 hour time like 09:40

// A 24 hour time box: the colon comes by itself (0940 becomes 09:40)
function Time24({ id, value, onChange }) {
  return (
    <input
      id={id}
      className="ot-time"
      dir="ltr"
      inputMode="numeric"
      autoComplete="off"
      placeholder="09:00"
      maxLength={5}
      value={value}
      onChange={(e) => {
        const d = e.target.value.replace(/\D/g, '').slice(0, 4);
        onChange(d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d);
      }}
    />
  );
}

// Days off the owner can toggle
function DayPicker({ value, onChange }) {
  const { t } = useI18n();
  const toggle = (day) => onChange(value.includes(day) ? value.filter((d) => d !== day) : [...value, day].sort());
  return (
    <div className="days">
      {DAYS.map((day) => (
        <button type="button" key={day} className={`day ${value.includes(day) ? 'on' : ''}`} onClick={() => toggle(day)} aria-pressed={value.includes(day)}>
          {t(`emps.d${day}`)}
        </button>
      ))}
    </div>
  );
}

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghjkmnpqrstuvwxyz';
const DIGITS = '23456789';

// A random password of 10 characters that always has a capital letter, a small letter and a number
function makePassword() {
  const rnd = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  const pick = (s) => s[rnd(s.length)];
  const all = UPPER + LOWER + DIGITS;
  const out = [pick(UPPER), pick(LOWER), pick(DIGITS)];
  while (out.length < 10) out.push(pick(all));
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = rnd(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join('');
}

// The same rules the server checks (the server decides at the end): '' = fine
function passwordProblem(p, L) {
  if (p.length < 8) return L('كلمة السر لازم تكون 8 حروف أو أرقام على الأقل.', 'The password needs at least 8 characters.');
  if (new TextEncoder().encode(p).length > 72) return L('كلمة السر طويلة قوي.', 'The password is too long.');
  if (!/\p{L}/u.test(p) || !/\p{Nd}/u.test(p)) return L('كلمة السر لازم فيها حرف ورقم على الأقل.', 'The password needs a letter and a number.');
  return '';
}

// mode="create": a new employee. mode="edit": change the shift, department, salary and days off of `initial`.
export default function EmployeeForm({ mode, initial, departments, busy, onSubmit, onCancel }) {
  const { t, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const edit = mode === 'edit';
  const u = initial || {};
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shiftStart, setShiftStart] = useState(u.shiftStart || '09:00');
  const [shiftEnd, setShiftEnd] = useState(u.shiftEnd || '17:00');
  const [department, setDepartment] = useState(u.department || '');
  const [salary, setSalary] = useState(edit ? String(u.baseSalary || 0) : '');
  const [annual, setAnnual] = useState(edit && u.annualLeaveDays !== null && u.annualLeaveDays !== undefined ? String(u.annualLeaveDays) : '');
  const [weeklyOff, setWeeklyOff] = useState(u.weeklyOff || [5, 6]);
  const [copied, setCopied] = useState(false);
  const [shiftAsked, setShiftAsked] = useState(''); // the shift (start|end) the owner was already warned about

  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim());

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch { /* the owner can still select it by hand */ }
  }

  const timesOk = TIME.test(shiftStart) && TIME.test(shiftEnd);
  const pwProblem = passwordProblem(password, L);
  const valid = edit
    ? timesOk
    : name.trim().length >= 2 && emailOk && !pwProblem && timesOk;

  // A shift that looks like a mistake (very short or very long) asks for a second press on save.
  // An old shift that was not touched is not questioned.
  const shiftKey = `${shiftStart}|${shiftEnd}`;
  const shiftChanged = !edit || shiftStart !== u.shiftStart || shiftEnd !== u.shiftEnd;
  const shiftWarn = timesOk && shiftChanged ? shiftWarning(shiftStart, shiftEnd, lang) : '';
  const confirming = Boolean(shiftWarn) && shiftAsked === shiftKey;

  function submit(e) {
    e.preventDefault();
    if (!valid) return;
    if (shiftWarn && shiftAsked !== shiftKey) {
      setShiftAsked(shiftKey);
      return;
    }
    if (!edit) {
      const body = { name: name.trim(), email: email.trim(), password, shiftStart, shiftEnd, weeklyOff };
      if (department) body.department = department;
      if (annual !== '') body.annualLeaveDays = Number(annual);
      if (salary !== '') body.baseSalary = Number(salary);
      onSubmit(body);
      return;
    }
    const changes = { shiftStart, shiftEnd, weeklyOff };
    if (department !== (u.department || '')) changes.department = department || null;
    const before = u.annualLeaveDays === null || u.annualLeaveDays === undefined ? '' : String(u.annualLeaveDays);
    if (annual !== before) changes.annualLeaveDays = annual === '' ? null : Number(annual);
    if (salary !== String(u.baseSalary || 0) && salary !== '') changes.baseSalary = Number(salary);
    onSubmit(changes);
  }

  return (
    <form className="ot-form" onSubmit={submit}>
      {!edit && (
        <fieldset>
          <legend>{L('بيانات الدخول', 'Login details')}</legend>
          <label htmlFor="ef-n">{t('emps.name')}</label>
          <input id="ef-n" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          <label htmlFor="ef-e">{t('emps.email')}</label>
          <input id="ef-e" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          {email && !emailOk && <p className="small ot-bad">{L('الإيميل مش مكتوب صح. مثال: name@company.com', 'The email is not valid. Example: name@company.com')}</p>}
          <label htmlFor="ef-p">{t('emps.password')}</label>
          <div className="ot-pass">
            <input id="ef-p" type="text" dir="ltr" value={password} onChange={(e) => { setCopied(false); setPassword(e.target.value); }} autoComplete="off" />
            <button type="button" className="btn small secondary" onClick={() => { setCopied(false); setPassword(makePassword()); }}>{L('توليد كلمة سر', 'Generate')}</button>
            <button type="button" className="btn small secondary" disabled={!password} onClick={copyPassword}>{copied ? `✓ ${L('اتنسخت', 'Copied')}` : L('نسخ', 'Copy')}</button>
          </div>
          {password && pwProblem
            ? <p className="small ot-bad">{pwProblem}</p>
            : <p className="muted small">{L('اكتبها وادّيها للموظف. 8 حروف أو أرقام على الأقل، وفيها حرف ورقم.', 'Hand it to the employee. At least 8 characters, with a letter and a number.')}</p>}
        </fieldset>
      )}

      <fieldset>
        <legend>{L('الدوام', 'Shift')}</legend>
        <div className="row">
          <div>
            <label htmlFor="ef-s">{t('emps.shiftStart')} <span className="muted small">(24h)</span></label>
            <Time24 id="ef-s" value={shiftStart} onChange={setShiftStart} />
          </div>
          <div>
            <label htmlFor="ef-f">{t('emps.shiftEnd')} <span className="muted small">(24h)</span></label>
            <Time24 id="ef-f" value={shiftEnd} onChange={setShiftEnd} />
          </div>
        </div>
        {!timesOk && <p className="muted small ot-bad">{L('اكتب الوقت بنظام 24 ساعة، مثلًا 09:00 أو 17:30.', 'Use 24 hours, like 09:00 or 17:30.')}</p>}
        {shiftWarn && <p className="small ot-bad" role="alert">{shiftWarn}</p>}
        <label>{t('emps.weeklyOff')}</label>
        <DayPicker value={weeklyOff} onChange={setWeeklyOff} />
      </fieldset>

      <fieldset>
        <legend>{L('القسم والمرتب', 'Department and pay')}</legend>
        <label htmlFor="ef-d">{t('emps.department')}</label>
        <select id="ef-d" value={department} onChange={(e) => setDepartment(e.target.value)}>
          <option value="">{t('emps.noDepartment')}</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <div className="row">
          <div>
            <label htmlFor="ef-sal">{t('emps.salary')}</label>
            <input id="ef-sal" type="number" min="0" max="10000000" inputMode="numeric" value={salary} onChange={(e) => setSalary(e.target.value)} />
          </div>
          <div>
            <label htmlFor="ef-al">{L('أيام الإجازة السنوية', 'Annual leave days')}</label>
            <input id="ef-al" type="number" min="0" max="365" inputMode="numeric" placeholder={L('الافتراضي للشركة', 'Company default')} value={annual} onChange={(e) => setAnnual(e.target.value)} />
          </div>
        </div>
      </fieldset>

      <div className="actions">
        <button className="btn small" type="submit" disabled={busy || !valid}>
          {confirming ? L('تأكيد وحفظ', 'Confirm and save') : (edit ? t('emps.save') : t('emps.create'))}
        </button>
        <button className="btn small secondary" type="button" onClick={onCancel}>{t('emps.cancel')}</button>
      </div>
    </form>
  );
}