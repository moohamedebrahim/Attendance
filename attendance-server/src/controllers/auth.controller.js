const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Department = require('../models/Department');
const { signToken } = require('../utils/token');
const { checkPassword } = require('../utils/validate');
const { audit } = require('../utils/audit');
const limiter = require('../utils/loginLimiter');
const LoginLog = require('../models/LoginLog');
const { deviceOf } = require('../utils/device');
const ownerOtp = require('../utils/ownerOtp');
const mailer = require('../utils/mailer');

// Same message for "no such email" and "wrong password" so nobody can probe which emails exist
const INVALID = 'Invalid email or password';

// After the owner typed a wrong password this many times, a code is sent to his email
const OTP_AFTER = limiter.MAX_FAILURES;
// How long the owner may choose a new password without the old one after a correct code
const OTP_RESET_MS = 15 * 60 * 1000;

// When the email does not exist we still run bcrypt against this, so the answer takes the same time
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

// Writes one line in the sign-in history. It must never break the sign-in itself.
async function logLogin(req, user, ok) {
  try {
    await LoginLog.create({ user: user._id, ok, ip: String(req.ip || '').slice(0, 60), device: deviceOf(req.get('user-agent')).slice(0, 80) });
  } catch (err) {
    console.error('Could not save the sign-in history:', err.message);
  }
}

const isId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);

// isManager is worked out from the departments every time, so it is always up to date
async function publicUser(u) {
  const managed = await Department.findOne({ manager: u._id });
  return {
    id: u._id,
    name: u.name,
    email: u.email,
    role: u.role,
    isManager: Boolean(managed),
    managedDepartment: managed ? { id: managed._id, name: managed.name } : null,
    mustChangePassword: Boolean(u.mustChangePassword),
    // true while he may choose a new password without the old one (after an emailed code)
    otpReset: Boolean(u.otpResetUntil && new Date(u.otpResetUntil).getTime() > Date.now()),
  };
}

// Makes a new code and emails it. { ok: true } | { ok: false, wait } (too soon) | { ok: false } (could not send)
async function sendOwnerOtp(user) {
  const issued = ownerOtp.issue(user.email);
  if (!issued.ok) return { ok: false, wait: issued.wait };
  try {
    await mailer.sendOtp(user.email, issued.code);
    return { ok: true };
  } catch (err) {
    ownerOtp.cancel(user.email);
    console.error('Could not send the sign-in code:', err.message);
    return { ok: false };
  }
}

async function login(req, res, next) {
  try {
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    const password = String((req.body && req.body.password) || '');
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Two counters: this address + this email, and this email from anywhere (a higher limit)
    const ipKey = `${req.ip}|${email}`;
    const emailKey = `email|${email}`;
    const wait = Math.max(
      limiter.blockedMinutes(ipKey, limiter.MAX_FAILURES),
      limiter.blockedMinutes(emailKey, limiter.MAX_FAILURES_PER_EMAIL)
    );
    if (wait > 0) {
      // "otp" tells the screen to ask for the emailed code (only true while a code is waiting)
      return res.status(429).json({
        error: `Too many failed attempts. Try again in ${wait} minute${wait === 1 ? '' : 's'}`,
        otp: ownerOtp.pending(email),
      });
    }

    const user = await User.findOne({ email }).select('+passwordHash');
    const match = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
    const ok = Boolean(user) && user.isActive && match;
    if (!ok) {
      limiter.recordFailure(ipKey);
      limiter.recordFailure(emailKey);
      if (user) await logLogin(req, user, false);

      // The owner typed a wrong password too many times: send the code to his email
      if (user && user.role === 'owner' && user.isActive && limiter.failureCount(emailKey) === OTP_AFTER) {
        const sent = await sendOwnerOtp(user);
        const code = sent.ok || ownerOtp.pending(email) ? 'otp_sent' : 'otp_unavailable';
        return res.status(401).json({ error: INVALID, otp: code === 'otp_sent', code });
      }
      return res.status(401).json({ error: INVALID });
    }
    limiter.reset(ipKey);
    limiter.reset(emailKey);
    await logLogin(req, user, true);

    res.json({ token: signToken(user._id), user: await publicUser(user) });
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/otp/send  { email }  -> a new code for the owner ("send the code again")
// It answers the same for every email, and sends only after the owner was locked out by wrong passwords.
async function otpSend(req, res, next) {
  try {
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    const user = email ? await User.findOne({ email }) : null;
    const allowed = user && user.role === 'owner' && user.isActive
      && (ownerOtp.pending(email) || limiter.failureCount(`email|${email}`) >= OTP_AFTER);
    if (!allowed) return res.json({ ok: true });

    const sent = await sendOwnerOtp(user);
    if (sent.ok) return res.json({ ok: true });
    if (sent.wait) return res.status(429).json({ error: 'Wait a little before asking for a new code', code: 'otp_wait', wait: sent.wait });
    return res.status(502).json({ error: 'Could not send the code', code: 'otp_unavailable' });
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/otp/verify  { email, code }  -> signs the owner in; he must choose a new password right after
async function otpVerify(req, res, next) {
  try {
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    const code = String((req.body && req.body.code) || '').replace(/\D/g, '');
    const user = email ? await User.findOne({ email }) : null;
    const result = user && user.role === 'owner' && user.isActive && code.length > 0
      ? ownerOtp.check(email, code)
      : 'expired';
    if (result !== 'ok') {
      return res.status(401).json({ error: 'The code is wrong or expired', code: `otp_${result}` });
    }

    limiter.reset(`${req.ip}|${email}`);
    limiter.reset(`email|${email}`);
    await User.updateOne(
      { _id: user._id },
      { $set: { mustChangePassword: true, otpResetUntil: new Date(Date.now() + OTP_RESET_MS) } }
    );
    const fresh = await User.findById(user._id);
    await logLogin(req, fresh, true);
    res.json({ token: signToken(fresh._id), user: await publicUser(fresh) });
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/set-password  { newPassword }
// Only right after a correct emailed code (the old password is not asked). Every other session is signed out.
async function setPassword(req, res, next) {
  try {
    const newPassword = (req.body && req.body.newPassword) || '';
    if (!newPassword) return res.status(400).json({ error: 'Current and new password are required' });
    const invalid = checkPassword(newPassword);
    if (invalid) return res.status(400).json({ error: invalid });

    const user = await User.findById(req.user._id);
    if (!user || !user.mustChangePassword || !user.otpResetUntil || user.otpResetUntil.getTime() < Date.now()) {
      return res.status(403).json({ error: 'You do not have permission to do this' });
    }

    await User.updateOne(
      { _id: user._id },
      { $set: { passwordHash: await bcrypt.hash(newPassword, 10), passwordChangedAt: new Date(), mustChangePassword: false, otpResetUntil: null } }
    );
    await audit(req, 'user.otp-password', 'The owner chose a new password after signing in with an emailed code');
    res.json({ ok: true, token: signToken(user._id) });
  } catch (err) {
    next(err);
  }
}

async function me(req, res, next) {
  try {
    res.json({ user: await publicUser(req.user) });
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/change-password  { currentPassword, newPassword }
// Every other session is signed out; this one gets a fresh token in the answer.
async function changePassword(req, res, next) {
  try {
    const currentPassword = String((req.body && req.body.currentPassword) || '');
    const newPassword = (req.body && req.body.newPassword) || '';
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current and new password are required' });
    }
    const invalid = checkPassword(newPassword);
    if (invalid) return res.status(400).json({ error: invalid });
    if (newPassword === currentPassword) {
      return res.status(400).json({ error: 'New password must be different from the current one' });
    }

    // req.user does not carry the hash, so load it again
    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      return res.status(401).json({ error: 'Current password is wrong' });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.passwordChangedAt = new Date();
    user.mustChangePassword = false;
    user.otpResetUntil = null;
    await user.save();
    res.json({ ok: true, token: signToken(user._id) });
  } catch (err) {
    next(err);
  }
}

// A random temporary password: 10 characters, no look-alike letters (no 0/O, 1/l/I)
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const pick = (set) => set[crypto.randomInt(set.length)];

function makeTempPassword() {
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS)];
  const all = UPPER + LOWER + DIGITS;
  while (chars.length < 10) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

// POST /api/auth/reset-password/:id
//  - the owner can do it for anybody
//  - a department manager can do it for the plain employees of his own department only
//    (never for himself, another manager or the owner)
async function resetPassword(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid user id' });
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });

    const isSelf = String(target._id) === String(req.user._id);

    if (req.user.role !== 'owner') {
      if (isSelf) return res.status(403).json({ error: 'You cannot reset your own password' });
      const department = await Department.findOne({ manager: req.user._id });
      if (!department) return res.status(403).json({ error: 'You do not have permission to do this' });
      if (target.role === 'owner' || String(target.department || '') !== String(department._id)) {
        return res.status(403).json({ error: 'You can only do this for people in your own department' });
      }
      if (await Department.findOne({ manager: target._id })) {
        return res.status(403).json({ error: 'You can only do this for employees, not managers' });
      }
    }

    const temporary = makeTempPassword();
    const invalid = checkPassword(temporary);
    if (invalid) throw new Error(`Generated password was rejected: ${invalid}`);

    target.passwordHash = await bcrypt.hash(temporary, 10);
    target.passwordChangedAt = new Date(); // signs out every session that was open before
    target.mustChangePassword = true;
    target.otpResetUntil = null;
    await target.save();

    // The password itself is never written to the log
    await audit(req, 'user.reset-password', `Reset the password of ${target.name} (a temporary one was issued)`);

    const answer = { temporaryPassword: temporary };
    if (isSelf) answer.token = signToken(target._id); // the owner resetting himself stays signed in
    res.json(answer);
  } catch (err) {
    next(err);
  }
}

// GET /api/auth/logins/:id  (owner) -> the last sign-ins of one person, newest first
async function logins(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid user id' });
    const list = await LoginLog.find({ user: req.params.id }).sort({ at: -1 }).limit(30);
    const lastOk = list.find((x) => x.ok);
    res.json({
      lastLogin: lastOk ? { at: lastOk.at, device: lastOk.device, ip: lastOk.ip } : null,
      items: list.map((x) => ({ at: x.at, ok: x.ok, device: x.device, ip: x.ip })),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { login, me, changePassword, resetPassword, logins, otpSend, otpVerify, setPassword };