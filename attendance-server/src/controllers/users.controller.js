const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Department = require('../models/Department');
const v = require('../utils/validate');
const { audit } = require('../utils/audit');

function publicUser(u) {
  return {
    id: u._id,
    name: u.name,
    email: u.email,
    role: u.role,
    shiftStart: u.shiftStart,
    shiftEnd: u.shiftEnd,
    weeklyOff: u.weeklyOff,
    annualLeaveDays: typeof u.annualLeaveDays === 'number' ? u.annualLeaveDays : null,
    department: u.department ? String(u.department) : null,
    isActive: u.isActive,
    phone: u.phone || '',
    baseSalary: u.baseSalary || 0,
  };
}

const isId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);

// null = use the company default
const checkAnnualDays = (n) =>
  n === undefined || n === null || (Number.isInteger(n) && n >= 0 && n <= 365)
    ? null
    : 'Annual leave days must be a whole number from 0 to 365';

const checkSalary = (n) =>
  n === undefined || (Number.isInteger(n) && n >= 0 && n <= 10000000)
    ? null
    : 'Base salary must be a whole number from 0 to 10,000,000';

// First error found, or null
const firstError = (...errors) => errors.find(Boolean) || null;

// GET /api/users  -> list everyone (managerOf = the name of the department he manages, or null)
async function list(req, res, next) {
  try {
    const [users, managed] = await Promise.all([
      User.find().sort({ createdAt: 1 }),
      Department.find({ manager: { $ne: null } }).select('name manager'),
    ]);
    const managerOf = new Map(managed.map((d) => [String(d.manager), d.name]));
    res.json({
      users: users.map((u) => ({ ...publicUser(u), managerOf: managerOf.get(String(u._id)) || null })),
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/users  -> create an employee account
async function create(req, res, next) {
  try {
    const b = req.body || {};
    const shiftStart = b.shiftStart === undefined ? '09:00' : b.shiftStart;
    const shiftEnd = b.shiftEnd === undefined ? '17:00' : b.shiftEnd;
    const weeklyOff = b.weeklyOff === undefined ? [5, 6] : b.weeklyOff;

    const error = firstError(
      v.checkName(b.name),
      v.checkEmail(b.email),
      v.checkPassword(b.password),
      v.checkTime(shiftStart, 'shiftStart'),
      v.checkTime(shiftEnd, 'shiftEnd'),
      v.checkWeeklyOff(weeklyOff),
      checkAnnualDays(b.annualLeaveDays),
      checkSalary(b.baseSalary)
    );
    if (error) return res.status(400).json({ error });

    if (b.department !== undefined && b.department !== null) {
      if (!isId(b.department) || !(await Department.findById(b.department))) {
        return res.status(400).json({ error: 'Department not found' });
      }
    }

    // One email = one account (compared in small letters, so A@x.com and a@x.com are the same)
    const email = v.normalizeEmail(b.email);
    if (await User.exists({ email })) return res.status(409).json({ error: 'This email is already used' });

    try {
      const user = await User.create({
        name: b.name.trim(),
        email,
        passwordHash: await bcrypt.hash(b.password, 10),
        role: 'employee', // accounts created here are always employees
        shiftStart,
        shiftEnd,
        weeklyOff,
        department: b.department || null,
        annualLeaveDays: b.annualLeaveDays === undefined ? null : b.annualLeaveDays,
        baseSalary: b.baseSalary === undefined ? 0 : b.baseSalary,
      });
      await audit(req, 'user.create', `Created account for ${user.name} (${user.email})`);
      res.status(201).json({ user: publicUser(user) });
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'This email is already used' });
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

// PATCH /api/users/:id  -> change shift, days off, name, active state, base salary or password
async function update(req, res, next) {
  try {
    const b = req.body || {};
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user id' });
    }
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const error = firstError(
      b.name !== undefined && v.checkName(b.name),
      b.password !== undefined && v.checkPassword(b.password),
      b.shiftStart !== undefined && v.checkTime(b.shiftStart, 'shiftStart'),
      b.shiftEnd !== undefined && v.checkTime(b.shiftEnd, 'shiftEnd'),
      b.weeklyOff !== undefined && v.checkWeeklyOff(b.weeklyOff),
      checkAnnualDays(b.annualLeaveDays),
      checkSalary(b.baseSalary),
      b.isActive !== undefined && typeof b.isActive !== 'boolean' && 'isActive must be true or false'
    );
    if (error) return res.status(400).json({ error });

    if (b.department !== undefined && b.department !== null) {
      if (!isId(b.department) || !(await Department.findById(b.department))) {
        return res.status(400).json({ error: 'Department not found' });
      }
    }
    if (b.department !== undefined && String(b.department || '') !== String(user.department || '')) {
      const managed = await Department.findOne({ manager: user._id });
      if (managed) {
        return res.status(400).json({ error: `${user.name} manages ${managed.name}. Change that department's manager first` });
      }
    }

    // The owner must not lock himself out
    if (b.isActive === false && String(user._id) === String(req.user._id)) {
      return res.status(400).json({ error: 'You cannot disable your own account' });
    }

    // Remember what changes, for the audit log
    const changes = [];
    if (b.name !== undefined && b.name.trim() !== user.name) changes.push(`name -> ${b.name.trim()}`);
    if (b.shiftStart !== undefined && b.shiftStart !== user.shiftStart) changes.push(`shift start ${user.shiftStart} -> ${b.shiftStart}`);
    if (b.shiftEnd !== undefined && b.shiftEnd !== user.shiftEnd) changes.push(`shift end ${user.shiftEnd} -> ${b.shiftEnd}`);
    if (b.weeklyOff !== undefined && JSON.stringify(b.weeklyOff) !== JSON.stringify(user.weeklyOff)) changes.push(`weekly days off ${JSON.stringify(user.weeklyOff)} -> ${JSON.stringify(b.weeklyOff)}`);
    if (b.department !== undefined && String(b.department || '') !== String(user.department || '')) changes.push('department changed');
    if (b.annualLeaveDays !== undefined && b.annualLeaveDays !== (user.annualLeaveDays === undefined ? null : user.annualLeaveDays)) changes.push(`annual leave days -> ${b.annualLeaveDays === null ? 'company default' : b.annualLeaveDays}`);
    if (b.isActive !== undefined && b.isActive !== user.isActive) changes.push(b.isActive ? 'account enabled' : 'account disabled');
    if (b.baseSalary !== undefined && b.baseSalary !== (user.baseSalary || 0)) changes.push(`base salary -> ${b.baseSalary}`);
    if (b.password !== undefined) changes.push('password reset');

    if (b.name !== undefined) user.name = b.name.trim();
    if (b.shiftStart !== undefined) user.shiftStart = b.shiftStart;
    if (b.shiftEnd !== undefined) user.shiftEnd = b.shiftEnd;
    if (b.weeklyOff !== undefined) user.weeklyOff = b.weeklyOff;
    if (b.department !== undefined) user.department = b.department;
    if (b.annualLeaveDays !== undefined) user.annualLeaveDays = b.annualLeaveDays;
    if (b.isActive !== undefined) user.isActive = b.isActive;
    if (b.baseSalary !== undefined) user.baseSalary = b.baseSalary;
    if (b.password !== undefined) {
      user.passwordHash = await bcrypt.hash(b.password, 10);
      user.passwordChangedAt = new Date(); // signs out every session that was opened before the reset
    }

    await user.save();
    if (changes.length > 0) await audit(req, 'user.update', `Updated ${user.name}: ${changes.join(', ')}`);
    res.json({ user: publicUser(user) });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, create, update };