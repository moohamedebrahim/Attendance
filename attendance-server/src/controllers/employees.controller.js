const User = require('../models/User');
const Department = require('../models/Department');
const Attendance = require('../models/Attendance');
const AttendancePhoto = require('../models/AttendancePhoto');
const Rating = require('../models/Rating');
const Leave = require('../models/Leave');
const Permission = require('../models/Permission');
const Objection = require('../models/Objection');
const Loan = require('../models/Loan');
const Adjustment = require('../models/Adjustment');
const DayDecision = require('../models/DayDecision');
const CorrectionRequest = require('../models/CorrectionRequest');
const RemoteWork = require('../models/RemoteWork');
const Overtime = require('../models/Overtime');
const EmployeeNote = require('../models/EmployeeNote');
const EmployeeProfile = require('../models/EmployeeProfile');
const ProfileFile = require('../models/ProfileFile');
const ProfileSection = require('../models/ProfileSection');
const Project = require('../models/Project');
const PhotoConsent = require('../models/PhotoConsent');
const LoginLog = require('../models/LoginLog');
const Feedback = require('../models/Feedback');
const AuditLog = require('../models/AuditLog');
const MonthClose = require('../models/MonthClose');
const rules = require('../config/rules');
const { dateKey, monthKey, isValidMonth } = require('../utils/time');
const { addMonths } = require('../utils/loans');
const { sumTotals, commitmentOf } = require('../utils/teamSummary');
const { audit } = require('../utils/audit');
const decisions = require('../utils/decisions');
const { buildTeamMonth } = require('./dashboard.controller');

const isId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);

// GET /api/employees/:id/profile?month=2026-10  (owner) -> everything the employee page needs
async function profile(req, res, next) {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(400).json({ error: 'Invalid user id' });
    const user = await User.findById(req.params.id);
    if (!user || user.role !== 'employee') return res.status(404).json({ error: 'User not found' });

    const nowMonth = monthKey();
    const month = req.query.month === undefined ? nowMonth : req.query.month;
    if (!isValidMonth(month)) return res.status(400).json({ error: 'Month must look like 2026-10' });
    const today = dateKey();

    // The chosen month
    const built = (await buildTeamMonth([user], month, today))[0];
    const tot = built.totals;
    const present = tot.onTime + tot.late + tot.veryLate;
    const working = present + tot.absent;
    const commitment = commitmentOf(sumTotals([built]));
    const levels = rules.commitmentLevels || { good: 90, average: 85 };
    const level = commitment >= levels.good ? 'good' : commitment >= levels.average ? 'average' : 'poor';

    // The last five months for the rings
    const months = [];
    for (let i = -4; i <= 0; i++) {
      const m = addMonths(nowMonth, i);
      const b = m === month ? built : (await buildTeamMonth([user], m, today))[0];
      months.push({ month: m, commitment: commitmentOf(sumTotals([b])) });
    }

    // Check-in photos of the chosen month, newest first, with the review state
    const records = await Attendance.find({ user: user._id, date: { $gte: `${month}-01`, $lte: `${month}-31` } }).sort({ date: -1 });
    const photoRows = await AttendancePhoto.find({ attendance: { $in: records.map((r) => r._id) } }).select('attendance reviewedAt');
    const photoOf = new Map(photoRows.map((p) => [String(p.attendance), p]));
    const photos = records
      .filter((r) => photoOf.has(String(r._id)))
      .map((r) => ({ id: r._id, date: r.date, checkIn: r.checkIn, status: r.status, reviewed: Boolean(photoOf.get(String(r._id)).reviewedAt) }));

    const ratings = (await Rating.find({ employee: user._id }).sort({ month: -1 }).limit(6).populate('ratedBy', 'name')).map((r) => ({
      id: r._id,
      month: r.month,
      stars: r.stars,
      reason: r.reason,
      by: r.ratedBy ? r.ratedBy.name : '',
      bonusAmount: r.bonusAmount,
      bonusStatus: r.bonusStatus,
    }));

    const dept = user.department ? await Department.findById(user.department) : null;
    const events = built.days
      .filter((d) => d.id)
      .slice(-10)
      .reverse()
      .map((d) => ({ id: d.id, date: d.date, status: d.status, lateMinutes: d.lateMinutes || 0, checkIn: d.checkIn }));

    res.json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        shiftStart: user.shiftStart,
        shiftEnd: user.shiftEnd,
        weeklyOff: user.weeklyOff,
        department: user.department ? String(user.department) : null,
        departmentName: dept ? dept.name : '',
        baseSalary: user.baseSalary || 0,
        annualLeaveDays: typeof user.annualLeaveDays === 'number' ? user.annualLeaveDays : null,
        isActive: user.isActive,
      },
      month,
      level,
      stats: {
        attendance: working ? Math.round((present / working) * 100) : 100,
        commitment,
        lates: tot.late + tot.veryLate,
        absents: tot.absent,
        workDays: working,
        presentDays: present,
      },
      totals: tot,
      calendar: built.days.map((d) => ({ date: d.date, status: d.status })),
      months,
      photos,
      ratings,
      events,
    });
  } catch (err) {
    next(err);
  }
}

// ---------------------------------------------------------------------------------------------
// Deleting everything about an employee who left
// ---------------------------------------------------------------------------------------------

// Every collection that holds data about one person: [key, model, filter, native]
// native = true: the model refuses changes on purpose (the photo consent record), so it is deleted straight in the database.
const specsOf = (id) => [
  ['attendance', Attendance, { user: id }],
  ['photos', AttendancePhoto, { user: id }],
  ['leaves', Leave, { user: id }],
  ['permissions', Permission, { user: id }],
  ['objections', Objection, { user: id }],
  ['loans', Loan, { user: id }],
  ['adjustments', Adjustment, { user: id }],
  ['ratings', Rating, { employee: id }],
  ['decisions', DayDecision, { user: id }],
  ['corrections', CorrectionRequest, { user: id }],
  ['remote', RemoteWork, { user: id }],
  ['overtime', Overtime, { user: id }],
  ['notes', EmployeeNote, { employee: id }],
  ['profile', EmployeeProfile, { user: id }],
  ['profileFiles', ProfileFile, { user: id }],
  ['profileSections', ProfileSection, { user: id }],
  ['projects', Project, { user: id }],
  ['consent', PhotoConsent, { user: id }, true],
  ['logins', LoginLog, { user: id }],
  ['messages', Feedback, { $or: [{ sender: id }, { recipient: id }] }],
  ['audit', AuditLog, { actor: id }], // what he did himself (the lines the owner wrote about him stay)
];

// Makes a database document safe to put in a file: no secrets, no pictures, plain text and dates
const SECRET = /^(password|passwordhash|hash|salt|token|__v)$/i;
function clean(v) {
  if (v === null || v === undefined) return v;
  if (Buffer.isBuffer(v)) return `[binary data, ${v.length} bytes]`;
  if (typeof v === 'object' && v._bsontype === 'Binary') return '[binary data]';
  if (typeof v === 'object' && (v._bsontype === 'ObjectId' || v._bsontype === 'ObjectID')) return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string') return v.length > 2000 ? `[text of ${v.length} characters left out]` : v;
  if (Array.isArray(v)) return v.map(clean);
  if (typeof v === 'object') {
    const out = {};
    for (const [k, val] of Object.entries(v)) {
      if (!SECRET.test(k)) out[k] = clean(val);
    }
    return out;
  }
  return v;
}

// The employee of that request: an employee only (never the owner or a manager account)
async function targetOf(req, res) {
  if (!isId(req.params.id)) { res.status(400).json({ error: 'Invalid user id' }); return null; }
  const user = await User.findById(req.params.id);
  if (!user || user.role !== 'employee') { res.status(404).json({ error: 'User not found' }); return null; }
  return user;
}

// What stops the deletion (empty when nothing does)
async function blockersOf(user) {
  const isManager = Boolean(await Department.exists({ manager: user._id }));
  const closed = await MonthClose.find({ 'rows.user': user._id }).select('month').sort({ month: 1 });
  return { active: user.isActive, isManager, closedMonths: closed.map((c) => c.month) };
}

// GET /api/employees/:id/purge-check -> how much data there is and whether it can be deleted
async function purgeCheck(req, res, next) {
  try {
    const user = await targetOf(req, res);
    if (!user) return;
    const counts = {};
    for (const [key, model, filter] of specsOf(user._id)) counts[key] = await model.countDocuments(filter);
    const b = await blockersOf(user);
    res.json({ name: user.name, counts, ...b, canDelete: !b.active && !b.isManager && b.closedMonths.length === 0 });
  } catch (err) {
    next(err);
  }
}

// GET /api/employees/:id/export -> a copy of everything about him (pictures and long files are left out)
async function exportData(req, res, next) {
  try {
    const user = await targetOf(req, res);
    if (!user) return;
    const data = {};
    for (const [key, model, filter] of specsOf(user._id)) {
      if (key === 'audit') continue;
      data[key] = (await model.find(filter).lean()).map(clean);
    }
    res.json({
      exportedAt: new Date().toISOString(),
      note: 'Check-in pictures and long files are not inside this file (they are too big).',
      employee: clean(user.toObject()),
      data,
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/employees/:id/purge { confirmName }  -> deletes everything about him, for good
async function purge(req, res, next) {
  try {
    const user = await targetOf(req, res);
    if (!user) return;

    const typed = typeof (req.body || {}).confirmName === 'string' ? req.body.confirmName.trim() : '';
    if (typed !== String(user.name).trim()) return res.status(400).json({ error: 'Type the employee name exactly' });

    const b = await blockersOf(user);
    if (b.active) return res.status(409).json({ error: 'Disable the employee first' });
    if (b.isManager) return res.status(409).json({ error: 'He is the manager of a department. Change the manager first' });
    if (b.closedMonths.length) return res.status(409).json({ error: `He is in closed months (${b.closedMonths.join(', ')}). The data of a closed month cannot be deleted` });

    const name = user.name;
    let deleted = 0;
    for (const [, model, filter, native] of specsOf(user._id)) {
      const r = native ? await model.collection.deleteMany(filter) : await model.deleteMany(filter);
      deleted += r.deletedCount || 0;
    }
    await User.deleteOne({ _id: user._id });

    // From here the data is already gone: a problem in these two steps must not look like a failure
    try {
      decisions.drop(user._id);
    } catch (err) {
      console.error('Could not clear the decisions memory:', err.message);
    }
    try {
      await audit(req, 'employee.purge', `Deleted all the data of ${name} (${deleted} records)`);
    } catch (err) {
      console.error('Could not write the audit line:', err.message);
    }
    res.json({ ok: true, deleted });
  } catch (err) {
    next(err);
  }
}

module.exports = { profile, purgeCheck, exportData, purge };