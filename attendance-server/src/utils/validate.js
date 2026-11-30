// Small input checks used by the user-management endpoints.
// Each function returns an error message (string) or null when the value is fine.

function checkName(v) {
  if (typeof v !== 'string' || v.trim().length < 2) return 'Name must be at least 2 characters';
  return null;
}

function checkEmail(v) {
  if (typeof v !== 'string' || !/^\S+@\S+\.\S+$/.test(v.trim())) return 'Email is not valid';
  return null;
}

// The form every email is stored and compared in: no spaces, small letters
const normalizeEmail = (v) => String(v || '').trim().toLowerCase();

// Passwords everybody tries first. They would pass the length and letter+number rules, so they are listed here.
const COMMON_PASSWORDS = new Set([
  'password1', 'password12', 'password123', 'password1234', 'passw0rd', 'p@ssw0rd', 'qwerty123', 'qwerty1234',
  'abc12345', 'abcd1234', 'abc123456', 'a1234567', 'a12345678', 'aa123456', 'aaa12345', 'admin123', 'admin1234',
  'welcome1', 'welcome123', 'iloveyou1', 'letmein123', 'test1234', 'user1234', 'monkey123', 'dragon123',
  'football1', 'master123', 'login1234', 'changeme1', 'company123', 'attendance1', 'attendance123',
]);

// At least 8 characters (72 bytes at most: bcrypt ignores everything after that), with a letter and a number,
// and not one of the passwords everybody tries first.
function checkPassword(v) {
  if (typeof v !== 'string' || v.length < 8) return 'Password must be at least 8 characters';
  if (Buffer.byteLength(v, 'utf8') > 72) return 'Password is too long (72 bytes max)';
  if (!/\p{L}/u.test(v) || !/\p{Nd}/u.test(v)) return 'Password must include at least one letter and one number';
  if (COMMON_PASSWORDS.has(v.toLowerCase())) return 'This password is too common. Choose another one';
  return null;
}

function checkTime(v, label) {
  if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) {
    return `${label} must look like 09:00`;
  }
  return null;
}

function checkWeeklyOff(v) {
  const ok =
    Array.isArray(v) &&
    v.length <= 7 &&
    v.every((n) => Number.isInteger(n) && n >= 0 && n <= 6) &&
    new Set(v).size === v.length;
  return ok ? null : 'weeklyOff must be a list of day numbers 0-6 (0 = Sunday), no repeats';
}

module.exports = { checkName, checkEmail, normalizeEmail, checkPassword, checkTime, checkWeeklyOff };