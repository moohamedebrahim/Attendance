const RemoteWork = require('../models/RemoteWork');
const Leave = require('../models/Leave');
const Holiday = require('../models/Holiday');
const User = require('../models/User');
const Department = require('../models/Department');
const { dateKey, weekdayOfKey } = require('../utils/time');
const { isValidDateKey } = require('../utils/leaves');
const MonthClose = require('../models/MonthClose');
const { audit, nameOf } = require('../utils/audit');
const remoteFails = require('../utils/remoteFails');

const MAX_AHEAD_DAYS = 14; // how far ahead a day can be asked for
const REPORT_LATE_DAYS = remoteFails.REPORT_LATE_DAYS; // a forgotten report can still be written for this many days back
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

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

// { name, data: "data:<type>;base64,..." } -> { name, mime, buf } or { error }
function parseFile(f) {
  if (!f || typeof f.name !== 'string' || !f.name.trim()) return { error: 'File name is required' };
  const m = typeof f.data === 'string' ? /^data:([\w.+\-/]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(f.data) : null;
  if (!m) return { error: 'The file is not valid' };
  const check = FILE_TYPES[m[1]];
  if (!check) return { error: 'This file type is not allowed. Use PDF, image, Word, Excel or text' };
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length === 0 || buf.length > MAX_FILE_BYTES) return { error: 'The file must be up to 2 MB' };
  if (!check(buf)) return { error: 'The file does not match its type' };
  return { name: f.name.trim().split(/[\\/]/).pop().slice(0, 100), mime: m[1], buf };
}

const isId = (x) => typeof x === 'string' && /^[a-f\d]{24}$/i.test(x);

// "2026-11-03" + 5 days -> "2026-11-08"
function shiftKey(key, days) {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function view(r) {
  return {
    id: r._id,
    date: r.date,
    reason: r.reason,
    status: r.status,
    decisionNote: r.decisionNote,
    report: r.report,
    reportAt: r.reportAt,
    fileName: r.fileName || '',
    hasFile: Boolean(r.fileName),
    reviewStatus: r.reviewStatus || 'pending',
    reviewNote: r.reviewNote || '',
  };
}

// POST /api/remote   { date, reason }
async function create(req, res, next) {
  try {
    if (req.user.role !== 'employee') return res.status(403).json({ error: 'You do not have permission to do this' });
    const b = req.body || {};
    const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
    const today = dateKey();

    if (!isValidDateKey(b.date)) return res.status(400).json({ error: 'Date must look like 2026-10-25' });
    if (b.date <= today) return res.status(400).json({ error: 'Ask for remote work at least one day ahead' });
    if (b.date > shiftKey(today, MAX_AHEAD_DAYS)) return res.status(400).json({ error: 'Remote work can be requested up to 14 days ahead' });
    if (reason.length < 3) return res.status(400).json({ error: 'Please write a reason' });
    if (reason.length > 300) return res.status(400).json({ error: 'Reason is too long (300 characters max)' });

    if (req.user.weeklyOff.includes(weekdayOfKey(b.date))) {
      return res.status(400).json({ error: 'That day is your weekly day off' });
    }
    if (await Holiday.exists({ date: b.date })) {
      return res.status(400).json({ error: 'That day is a company holiday' });
    }
    const onLeave = await Leave.exists({
      user: req.user._id,
      status: 'approved',
      startDate: { $lte: b.date },
      endDate: { $gte: b.date },
    });
    if (onLeave) return res.status(400).json({ error: 'You are on an approved leave that day' });

    let item = await RemoteWork.findOne({ user: req.user._id, date: b.date });
    if (item && ['pending', 'approved'].includes(item.status)) {
      return res.status(409).json({ error: 'You already have a remote work request for that day' });
    }
    if (item) {
      // a rejected or cancelled request of that day is asked again
      item.reason = reason;
      item.status = 'pending';
      item.decidedBy = null;
      item.decidedAt = null;
      item.decisionNote = '';
      item.report = '';
      item.reportAt = null;
      item.fileName = '';
      item.fileMime = '';
      item.fileSize = 0;
      item.fileData = undefined;
      item.reviewStatus = 'pending';
      item.reviewedBy = null;
      item.reviewedAt = null;
      item.reviewNote = '';
      await item.save();
    } else {
      item = await RemoteWork.create({ user: req.user._id, date: b.date, reason });
    }
    remoteFails.put(item);
    await audit(req, 'remote.request', `Asked to work remotely on ${b.date}`);
    res.status(201).json({ item: view(item) });
  } catch (err) {
    next(err);
  }
}

// GET /api/remote/mine -> my requests of the last 14 days and the coming ones
async function mine(req, res, next) {
  try {
    const today = dateKey();
    const items = await RemoteWork.find({ user: req.user._id, date: { $gte: shiftKey(today, -14) } }).sort({ date: -1 });
    res.json({ today, items: items.map(view) });
  } catch (err) {
    next(err);
  }
}

// POST /api/remote/cancel is /:id/cancel -> a waiting request, or an approved one that did not start yet
async function cancel(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid request id' });
    const item = await RemoteWork.findById(req.params.id);
    if (!item || String(item.user) !== String(req.user._id)) {
      return res.status(404).json({ error: 'Remote work request not found' });
    }
    const allowed = item.status === 'pending' || (item.status === 'approved' && item.date > dateKey());
    if (!allowed) return res.status(409).json({ error: 'This request can no longer be cancelled' });
    item.status = 'cancelled';
    await item.save();
    remoteFails.put(item);
    res.json({ item: view(item) });
  } catch (err) {
    next(err);
  }
}

// POST /api/remote/report   { date?, report, file?: { name, data } }
// The proof of a remote day: a text about what he did, and a file if he has one (a project, a delivery...).
// It waits for the review of his manager (or the owner). Sending again is allowed until it is reviewed.
async function report(req, res, next) {
  try {
    const b = req.body || {};
    const today = dateKey();
    const date = b.date === undefined ? today : b.date;
    if (!isValidDateKey(date)) return res.status(400).json({ error: 'Date must look like 2026-10-25' });

    const text = typeof b.report === 'string' ? b.report.trim() : '';
    if (text.length < 10) return res.status(400).json({ error: 'Please write your report (at least 10 characters)' });
    if (text.length > 2000) return res.status(400).json({ error: 'Report is too long (2000 characters max)' });
    if (date > today || date < shiftKey(today, -REPORT_LATE_DAYS)) {
      return res.status(400).json({ error: 'This day is outside the time allowed for the report' });
    }

    let file = null;
    if (b.file !== undefined && b.file !== null) {
      file = parseFile(b.file);
      if (file.error) return res.status(400).json({ error: file.error });
    }

    const item = await RemoteWork.findOne({ user: req.user._id, date, status: 'approved' });
    if (!item) return res.status(404).json({ error: 'No approved remote work on that day' });
    if (item.report && item.reviewStatus !== 'pending') {
      return res.status(409).json({ error: 'Your proof for that day was already reviewed' });
    }

    item.report = text;
    item.reportAt = new Date();
    item.reviewStatus = 'pending';
    item.reviewedBy = null;
    item.reviewedAt = null;
    item.reviewNote = '';
    if (file) {
      item.fileName = file.name;
      item.fileMime = file.mime;
      item.fileSize = file.buf.length;
      item.fileData = file.buf;
    }
    await item.save();
    remoteFails.put(item);
    await audit(req, 'remote.report', `Sent the remote work report of ${date}`);
    res.json({ item: view(item) });
  } catch (err) {
    next(err);
  }
}

// The people this person may manage: the owner sees everyone, a manager only his own team (never himself)
async function allowedPeople(req, res) {
  if (req.user.role === 'owner') {
    const all = await User.find({ role: 'employee', isActive: true }).select('_id');
    return all.map((u) => u._id);
  }
  const department = await Department.findOne({ manager: req.user._id });
  if (!department) {
    res.status(403).json({ error: 'You do not have permission to do this' });
    return null;
  }
  const people = await User.find({ department: department._id, isActive: true }).select('_id');
  return people.filter((u) => String(u._id) !== String(req.user._id)).map((u) => u._id);
}

// GET /api/remote/team -> waiting requests, and the reports of the last 7 days (owner: everyone, manager: his team)
async function team(req, res, next) {
  try {
    const ids = await allowedPeople(req, res);
    if (!ids) return;
    const today = dateKey();

    const pending = await RemoteWork.find({ user: { $in: ids }, status: 'pending', date: { $gte: today } })
      .sort({ date: 1 })
      .populate('user', 'name');
    const recent = await RemoteWork.find({ user: { $in: ids }, status: 'approved', date: { $gte: shiftKey(today, -7), $lte: today } })
      .sort({ date: -1 })
      .populate('user', 'name');

    // How many remote days are already approved for each person in the month of each waiting request
    const approvedDays = new Map();
    const askers = [...new Set(pending.filter((r) => r.user).map((r) => r.user._id))];
    for (const m of new Set(pending.map((r) => r.date.slice(0, 7)))) {
      const rows = await RemoteWork.find({ user: { $in: askers }, status: 'approved', date: { $gte: `${m}-01`, $lte: `${m}-31` } }).select('user');
      for (const x of rows) approvedDays.set(`${x.user}|${m}`, (approvedDays.get(`${x.user}|${m}`) || 0) + 1);
    }

    res.json({
      pending: pending.map((r) => ({
        ...view(r),
        name: r.user ? r.user.name : '',
        monthDays: r.user ? approvedDays.get(`${r.user._id}|${r.date.slice(0, 7)}`) || 0 : 0,
      })),
      reports: recent.map((r) => ({
        id: r._id,
        name: r.user ? r.user.name : '',
        date: r.date,
        report: r.report,
        reportAt: r.reportAt,
        hasFile: Boolean(r.fileName),
        fileName: r.fileName || '',
        reviewStatus: r.reviewStatus || 'pending',
        reviewNote: r.reviewNote || '',
        missing: !r.report && r.date < today,
      })),
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/remote/:id/decision   { decision: "approved" | "rejected", note? }  (a rejection needs a reason)
async function decide(req, res, next) {
  try {
    const b = req.body || {};
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid request id' });
    if (!['approved', 'rejected'].includes(b.decision)) {
      return res.status(400).json({ error: 'decision must be "approved" or "rejected"' });
    }
    const note = typeof b.note === 'string' ? b.note.trim() : '';
    if (note.length > 300) return res.status(400).json({ error: 'Note is too long (300 characters max)' });
    if (b.decision === 'rejected' && note.length < 3) return res.status(400).json({ error: 'Please write why the request is rejected' });

    const ids = await allowedPeople(req, res);
    if (!ids) return;

    const item = await RemoteWork.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Remote work request not found' });
    if (!ids.some((id) => String(id) === String(item.user))) {
      return res.status(403).json({ error: 'You can only decide requests from your own team' });
    }
    if (item.status !== 'pending') return res.status(409).json({ error: 'This request was already handled' });
    if (item.date < dateKey()) return res.status(400).json({ error: 'This day has passed' });

    item.status = b.decision;
    item.decidedBy = req.user._id;
    item.decidedAt = new Date();
    item.decisionNote = note;
    await item.save();
    remoteFails.put(item);
    await audit(req, 'remote.decide', `${b.decision === 'approved' ? 'Approved' : 'Rejected'} remote work of ${await nameOf(item.user)} (${item.date})`);
    res.json({ item: view(item) });
  } catch (err) {
    next(err);
  }
}

// POST /api/remote/:id/review   { decision: "approved" | "rejected", note? }
// The manager (or the owner) accepts or rejects the proof of the work. A rejected proof makes the day an absence,
// and the owner decides the deduction like for any other absence.
async function review(req, res, next) {
  try {
    const b = req.body || {};
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid request id' });
    if (!['approved', 'rejected'].includes(b.decision)) {
      return res.status(400).json({ error: 'decision must be "approved" or "rejected"' });
    }
    const note = typeof b.note === 'string' ? b.note.trim() : '';
    if (note.length > 300) return res.status(400).json({ error: 'Note is too long (300 characters max)' });
    if (b.decision === 'rejected' && note.length < 3) return res.status(400).json({ error: 'Please write why the proof is rejected' });

    const ids = await allowedPeople(req, res);
    if (!ids) return;

    const item = await RemoteWork.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Remote work request not found' });
    if (!ids.some((id) => String(id) === String(item.user))) {
      return res.status(403).json({ error: 'You can only review the proof of your own team' });
    }
    if (item.status !== 'approved' || !item.report) return res.status(409).json({ error: 'There is no proof to review' });
    if (item.reviewStatus !== 'pending') return res.status(409).json({ error: 'This proof was already reviewed' });
    if (await MonthClose.exists({ month: item.date.slice(0, 7) })) return res.status(409).json({ error: 'This month is closed' });

    item.reviewStatus = b.decision;
    item.reviewedBy = req.user._id;
    item.reviewedAt = new Date();
    item.reviewNote = note;
    await item.save();
    remoteFails.put(item);
    await audit(req, 'remote.review', `${b.decision === 'approved' ? 'Accepted' : 'Rejected'} the remote work proof of ${await nameOf(item.user)} (${item.date})`);
    res.json({ item: view(item) });
  } catch (err) {
    next(err);
  }
}

// GET /api/remote/:id/file -> download the file of a proof (the employee, his manager, or the owner)
async function file(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid request id' });
    const item = await RemoteWork.findById(req.params.id).select('+fileData');
    if (!item || !item.fileName || !item.fileData) return res.status(404).json({ error: 'File not found' });

    let allowed = String(item.user) === String(req.user._id) || req.user.role === 'owner';
    if (!allowed) {
      const department = await Department.findOne({ manager: req.user._id });
      const person = await User.findById(item.user).select('department');
      allowed = Boolean(department && person && person.department && String(person.department) === String(department._id));
    }
    if (!allowed) return res.status(403).json({ error: 'You do not have permission to do this' });

    res.set('Content-Type', item.fileMime);
    res.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(item.fileName)}`);
    res.set('Cache-Control', 'private, no-store');
    res.send(item.fileData);
  } catch (err) {
    next(err);
  }
}

module.exports = { create, mine, cancel, report, team, decide, review, file };