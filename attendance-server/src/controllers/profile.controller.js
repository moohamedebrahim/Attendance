const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Department = require('../models/Department');
const EmployeeProfile = require('../models/EmployeeProfile');
const ProfileFile = require('../models/ProfileFile');
const v = require('../utils/validate');
const { audit } = require('../utils/audit');
const limiter = require('../utils/loginLimiter');
const { parsePhoto } = require('../utils/photo');
const { isValidDateKey } = require('../utils/leaves');
const { dateKey } = require('../utils/time');

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB per file
const MAX_FILES = 10;

// type -> how the first bytes of the file must look (a cheap check that the file is what it says)
const FILE_TYPES = {
  'application/pdf': (b) => b.slice(0, 4).toString() === '%PDF',
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8,
  'image/png': (b) => b.slice(1, 4).toString() === 'PNG',
  'application/msword': (b) => b[0] === 0xd0 && b[1] === 0xcf,
  'application/vnd.ms-excel': (b) => b[0] === 0xd0 && b[1] === 0xcf,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': (b) => b[0] === 0x50 && b[1] === 0x4b,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': (b) => b[0] === 0x50 && b[1] === 0x4b,
  'text/plain': () => true,
};

// How long he has been in the company, from the hire date to today (years, months, days)
function tenureOf(hireDate) {
  if (!hireDate || !isValidDateKey(hireDate)) return null;
  const today = dateKey(new Date());
  if (hireDate > today) return null;
  const [y1, m1, d1] = hireDate.split('-').map(Number);
  const [y2, m2, d2] = today.split('-').map(Number);
  let months = (y2 - y1) * 12 + (m2 - m1);
  let days = d2 - d1;
  if (days < 0) {
    months -= 1;
    days += new Date(Date.UTC(y2, m2 - 1, 0)).getUTCDate(); // days of the previous month
  }
  return { years: Math.floor(months / 12), months: months % 12, days };
}

async function shape(u) {
  const dep = u.department ? await Department.findById(u.department) : null;
  const p = (await EmployeeProfile.findOne({ user: u._id })) || {};
  return {
    id: String(u._id),
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    role: u.role,
    shiftStart: u.shiftStart,
    shiftEnd: u.shiftEnd,
    weeklyOff: u.weeklyOff,
    department: dep ? dep.name : null,
    baseSalary: u.baseSalary || 0,
    specialty: p.specialty || '',
    address: p.address || '',
    workDept: p.workDept || '',
    companyId: p.companyId || '',
    hireDate: p.hireDate || '',
    tenure: tenureOf(p.hireDate),
    hasAvatar: Boolean(p.hasAvatar),
  };
}

// Who may look at this person's profile and files: himself, the owner, or the manager of his department
async function canSee(req, targetId) {
  if (req.user.role === 'owner' || String(req.user._id) === String(targetId)) return true;
  const dep = await Department.findOne({ manager: req.user._id });
  if (!dep) return false;
  const target = await User.findById(targetId).select('department');
  return Boolean(target && target.department && String(target.department) === String(dep._id));
}

const validId = (id) => /^[a-f\d]{24}$/i.test(String(id));
const fileInfo = (f) => ({ id: String(f._id), name: f.name, mime: f.mime, size: f.size, at: f.createdAt });

// GET /api/profile
async function get(req, res, next) {
  try {
    res.json({ profile: await shape(req.user) });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/profile  { name, email, currentPassword, phone, specialty, address, workDept } -> the person edits his own details
// Changing the email needs the current password (so a stolen open session cannot take the account over)
async function update(req, res, next) {
  try {
    const b = req.body || {};
    const text = (key, max) => b[key] !== undefined && (typeof b[key] !== 'string' || b[key].trim().length > max) && `${key} must be text of up to ${max} characters`;
    const error =
      (b.name !== undefined && v.checkName(b.name)) ||
      (b.email !== undefined && v.checkEmail(b.email)) ||
      (b.phone !== undefined && (typeof b.phone !== 'string' || !/^[0-9+\-\s]{0,20}$/.test(b.phone.trim())) && 'Phone number can only have digits, spaces, + and -') ||
      text('specialty', 60) || text('address', 120) || text('workDept', 60) ||
      null;
    if (error) return res.status(400).json({ error });

    const user = await User.findById(req.user._id).select('+passwordHash');
    const changes = [];
    const newEmail = b.email !== undefined ? v.normalizeEmail(b.email) : null;
    const emailChanges = newEmail !== null && newEmail !== user.email;

    if (emailChanges) {
      if (typeof b.currentPassword !== 'string' || !b.currentPassword) {
        return res.status(400).json({ error: 'Current password is required to change the email' });
      }
      const key = `pw|${user._id}`;
      const wait = limiter.blockedMinutes(key, limiter.MAX_FAILURES_PER_EMAIL);
      if (wait > 0) return res.status(429).json({ error: `Too many failed attempts. Try again in ${wait} minute${wait === 1 ? '' : 's'}` });
      if (!(await bcrypt.compare(b.currentPassword, user.passwordHash))) {
        limiter.recordFailure(key);
        return res.status(401).json({ error: 'Current password is wrong' });
      }
      limiter.reset(key);
      if (await User.exists({ email: newEmail, _id: { $ne: user._id } })) {
        return res.status(409).json({ error: 'This email is already used' });
      }
    }

    if (b.name !== undefined && b.name.trim() !== user.name) { changes.push('name'); user.name = b.name.trim(); }
    if (emailChanges) { changes.push('email'); user.email = newEmail; }
    if (b.phone !== undefined && b.phone.trim() !== (user.phone || '')) { changes.push('phone'); user.phone = b.phone.trim(); }

    try {
      await user.save();
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'This email is already used' });
      throw err;
    }

    const set = {};
    for (const key of ['specialty', 'address', 'workDept']) {
      if (b[key] !== undefined) set[key] = b[key].trim();
    }
    if (Object.keys(set).length > 0) {
      await EmployeeProfile.findOneAndUpdate({ user: user._id }, { $set: set }, { upsert: true });
      changes.push(...Object.keys(set));
    }

    if (changes.length > 0) await audit(req, 'profile.update', `${user.name} changed own ${changes.join(', ')}`);
    res.json({ profile: await shape(user) });
  } catch (err) {
    next(err);
  }
}

// GET /api/profile/of/:userId -> the profile and file list of one person (himself, his manager, or the owner)
async function getOf(req, res, next) {
  try {
    if (!validId(req.params.userId)) return res.status(400).json({ error: 'Invalid id' });
    if (!(await canSee(req, req.params.userId))) return res.status(403).json({ error: 'You do not have permission to do this' });
    const user = await User.findById(req.params.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const files = await ProfileFile.find({ user: user._id }).sort({ createdAt: -1 });
    res.json({ profile: await shape(user), files: files.map(fileInfo) });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/profile/of/:userId  { companyId, hireDate } -> only the owner
async function ownerSet(req, res, next) {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ error: 'You do not have permission to do this' });
    if (!validId(req.params.userId)) return res.status(400).json({ error: 'Invalid id' });
    const user = await User.findById(req.params.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const b = req.body || {};
    const set = {};
    if (b.companyId !== undefined) {
      if (typeof b.companyId !== 'string' || b.companyId.trim().length > 30) return res.status(400).json({ error: 'Company ID must be up to 30 characters' });
      set.companyId = b.companyId.trim();
      if (set.companyId) {
        const taken = await EmployeeProfile.findOne({ companyId: set.companyId, user: { $ne: user._id } });
        if (taken) return res.status(409).json({ error: 'This company ID is already used' });
      }
    }
    if (b.hireDate !== undefined) {
      if (b.hireDate !== '' && !(typeof b.hireDate === 'string' && isValidDateKey(b.hireDate))) return res.status(400).json({ error: 'Hire date must be a valid date' });
      if (b.hireDate > dateKey(new Date())) return res.status(400).json({ error: 'Hire date cannot be in the future' });
      set.hireDate = b.hireDate;
    }
    if (Object.keys(set).length === 0) return res.status(400).json({ error: 'Nothing to change' });

    await EmployeeProfile.findOneAndUpdate({ user: user._id }, { $set: set }, { upsert: true });
    await audit(req, 'profile.owner', `Owner set ${Object.keys(set).join(' and ')} of ${user.name}`);
    res.json({ profile: await shape(user) });
  } catch (err) {
    next(err);
  }
}

// POST /api/profile/avatar  { photo: "data:image/jpeg;base64,..." } -> his own picture
async function setAvatar(req, res, next) {
  try {
    const buf = parsePhoto((req.body || {}).photo);
    if (!buf) return res.status(400).json({ error: 'The picture must be a small JPEG' });
    await EmployeeProfile.findOneAndUpdate({ user: req.user._id }, { $set: { avatar: buf, hasAvatar: true } }, { upsert: true });
    res.json({ profile: await shape(req.user) });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/profile/avatar
async function removeAvatar(req, res, next) {
  try {
    await EmployeeProfile.findOneAndUpdate({ user: req.user._id }, { $set: { hasAvatar: false }, $unset: { avatar: 1 } });
    res.json({ profile: await shape(req.user) });
  } catch (err) {
    next(err);
  }
}

// GET /api/profile/avatar/:userId
async function getAvatar(req, res, next) {
  try {
    if (!validId(req.params.userId)) return res.status(400).json({ error: 'Invalid id' });
    if (!(await canSee(req, req.params.userId))) return res.status(403).json({ error: 'You do not have permission to do this' });
    const p = await EmployeeProfile.findOne({ user: req.params.userId }).select('+avatar');
    if (!p || !p.hasAvatar || !p.avatar) return res.status(404).json({ error: 'No picture' });
    res.set('Content-Type', 'image/jpeg');
    res.set('Cache-Control', 'private, no-cache');
    res.send(p.avatar);
  } catch (err) {
    next(err);
  }
}

// POST /api/profile/files  { name, data: "data:<type>;base64,..." } -> he adds a file to his own profile
async function addFile(req, res, next) {
  try {
    const b = req.body || {};
    if (typeof b.name !== 'string' || !b.name.trim()) return res.status(400).json({ error: 'File name is required' });
    const m = typeof b.data === 'string' ? /^data:([\w.+\-/]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(b.data) : null;
    if (!m) return res.status(400).json({ error: 'The file is not valid' });
    const check = FILE_TYPES[m[1]];
    if (!check) return res.status(400).json({ error: 'This file type is not allowed. Use PDF, image, Word, Excel or text' });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length === 0 || buf.length > MAX_FILE_BYTES) return res.status(400).json({ error: 'The file must be up to 2 MB' });
    if (!check(buf)) return res.status(400).json({ error: 'The file does not match its type' });
    if ((await ProfileFile.countDocuments({ user: req.user._id })) >= MAX_FILES) {
      return res.status(400).json({ error: `You can keep up to ${MAX_FILES} files. Delete one first` });
    }
    const name = b.name.trim().split(/[\\/]/).pop().slice(0, 100);
    const f = await ProfileFile.create({ user: req.user._id, name, mime: m[1], size: buf.length, data: buf });
    res.status(201).json({ file: fileInfo(f) });
  } catch (err) {
    next(err);
  }
}

// GET /api/profile/files/:id -> download (the owner of the file, his manager, or the owner)
async function getFile(req, res, next) {
  try {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const f = await ProfileFile.findById(req.params.id).select('+data');
    if (!f) return res.status(404).json({ error: 'File not found' });
    if (!(await canSee(req, f.user))) return res.status(403).json({ error: 'You do not have permission to do this' });
    res.set('Content-Type', f.mime);
    res.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    res.set('Cache-Control', 'private, no-store');
    res.send(f.data);
  } catch (err) {
    next(err);
  }
}

// DELETE /api/profile/files/:id -> only the person who uploaded it
async function removeFile(req, res, next) {
  try {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const f = await ProfileFile.findOne({ _id: req.params.id, user: req.user._id });
    if (!f) return res.status(404).json({ error: 'File not found' });
    await f.deleteOne();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

// GET /api/profile/files -> my own list
async function listFiles(req, res, next) {
  try {
    const files = await ProfileFile.find({ user: req.user._id }).sort({ createdAt: -1 });
    res.json({ files: files.map(fileInfo) });
  } catch (err) {
    next(err);
  }
}

module.exports = { get, update, getOf, ownerSet, setAvatar, removeAvatar, getAvatar, addFile, getFile, removeFile, listFiles };