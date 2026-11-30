const User = require('../models/User');
const Department = require('../models/Department');
const Attendance = require('../models/Attendance');
const Permission = require('../models/Permission');
const CorrectionRequest = require('../models/CorrectionRequest');
const v = require('../utils/validate');
const { dateKey, hhmmToMinutes, zonedDate, minutesOfDay } = require('../utils/time');
const { isValidDateKey } = require('../utils/leaves');
const { evaluateCheckIn, workedMinutes } = require('../utils/attendanceRules');
const { audit } = require('../utils/audit');
const { getFeatures } = require('../utils/features');
const { isClosed, CLOSED_MESSAGE } = require('../utils/monthLock');

const isId = (x) => typeof x === 'string' && /^[a-f\d]{24}$/i.test(x);
const clean = (x) => (typeof x === 'string' ? x.trim() : '');

const MAX_WAITING = 5; // waiting requests one employee can have
const MAX_DAYS_BACK = 14; // how old a day can be for a request
const FORGOT_BACK_DAYS = 30; // how far back the "forgot to check out" list looks
const FORGOT_GRACE_MINUTES = 60; // today's missing check-out counts as forgotten this long after the shift ends

// Whole days from one date key to another
function daysBetween(fromKey, toKey) {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86400000);
}

// Who can this person correct? Owner: every active employee. Manager: his own team (never himself),
// unless the owner turned that permission off. Anyone else: nobody (null).
async function allowedPeople(user) {
  if (user.role === 'owner') {
    return User.find({ role: 'employee', isActive: true }).sort({ name: 1 });
  }
  if (!(await getFeatures()).managerCanCorrect) return null;
  const department = await Department.findOne({ manager: user._id });
  if (!department) return null;
  const team = await User.find({ department: department._id, isActive: true }).sort({ name: 1 });
  return team.filter((u) => String(u._id) !== String(user._id));
}

// What is recorded for a day, in the short form the pages show
const currentOf = (r) => (r ? { checkIn: r.checkIn, checkOut: r.checkOut, status: r.status, lateMinutes: r.lateMinutes } : null);

// GET /api/corrections/people  -> the people I can correct
// Optional ?userId=...&date=2026-10-25 also answers "current": what is already recorded for that person on that day
async function people(req, res, next) {
  try {
    const list = await allowedPeople(req.user);
    if (!list) return res.status(403).json({ error: 'You do not have permission to do this' });
    const out = { people: list.map((u) => ({ id: u._id, name: u.name, email: u.email, shiftStart: u.shiftStart })) };

    if (req.query.userId !== undefined || req.query.date !== undefined) {
      const { userId, date } = req.query;
      if (!isId(userId)) return res.status(400).json({ error: 'Choose an employee' });
      if (!isValidDateKey(date)) return res.status(400).json({ error: 'Date must look like 2026-10-25' });
      if (!list.some((u) => String(u._id) === userId)) {
        return res.status(403).json({ error: 'You can only correct your own team' });
      }
      out.current = currentOf(await Attendance.findOne({ user: userId, date }));
    }

    res.json(out);
  } catch (err) {
    next(err);
  }
}

function publicRecord(r) {
  return {
    date: r.date,
    checkIn: r.checkIn,
    checkOut: r.checkOut,
    status: r.status,
    lateMinutes: r.lateMinutes,
    workedMinutes: r.workedMinutes,
    correctionReason: r.correctionReason,
  };
}

// Checks the date, the two times and the reason. Returns { error } or { input }.
function checkInput(b) {
  if (!isValidDateKey(b.date)) return { error: 'Date must look like 2026-10-25' };
  if (b.date > dateKey()) return { error: 'The date cannot be in the future' };

  const inError = v.checkTime(b.checkIn, 'checkIn');
  if (inError) return { error: inError };
  const hasOut = b.checkOut !== undefined && b.checkOut !== null && b.checkOut !== '';
  if (hasOut) {
    const outError = v.checkTime(b.checkOut, 'checkOut');
    if (outError) return { error: outError };
    if (hhmmToMinutes(b.checkOut) <= hhmmToMinutes(b.checkIn)) {
      return { error: 'Check-out must be after check-in' };
    }
  }
  const reason = clean(b.reason);
  if (reason.length < 3) return { error: 'Please write the reason for the correction' };
  if (reason.length > 300) return { error: 'Reason is too long (300 characters max)' };

  return { input: { date: b.date, checkIn: b.checkIn, checkOut: hasOut ? b.checkOut : '', reason } };
}

// Writes the day's record (creates it, or replaces the times of the existing one).
// Returns { error, status } or { created, record }.
async function applyCorrection(req, target, input, via = '') {
  if (await isClosed(input.date.slice(0, 7))) return { status: 409, error: CLOSED_MESSAGE };

  const checkIn = zonedDate(input.date, input.checkIn);
  const checkOut = input.checkOut ? zonedDate(input.date, input.checkOut) : null;
  const now = new Date();
  if (checkIn > now || (checkOut && checkOut > now)) {
    return { status: 400, error: 'The time cannot be in the future' };
  }

  // Same rule as a real check-in: an approved permission covering the start of the shift excuses lateness
  const permissions = await Permission.find({ user: target._id, date: input.date, status: 'approved' });
  const covering = permissions
    .filter((p) => hhmmToMinutes(p.from) <= hhmmToMinutes(target.shiftStart))
    .map((p) => p.to)
    .sort()
    .pop();
  const { lateMinutes, earlyMinutes, status } = evaluateCheckIn(target.shiftStart, checkIn, covering || null);

  const fields = {
    checkIn,
    checkOut,
    status,
    lateMinutes,
    earlyMinutes,
    workedMinutes: checkOut ? workedMinutes(checkIn, checkOut) : 0,
    correctedBy: req.user._id,
    correctedAt: now,
    correctionReason: input.reason,
  };

  let record = await Attendance.findOne({ user: target._id, date: input.date });
  const created = !record;
  if (record) {
    Object.assign(record, fields);
    await record.save();
  } else {
    record = await Attendance.create({ user: target._id, date: input.date, ...fields });
  }
  await audit(
    req,
    'attendance.correct',
    `${created ? 'Added' : 'Changed'} attendance of ${target.name} on ${input.date}: in ${input.checkIn}${input.checkOut ? `, out ${input.checkOut}` : ''}, ${status} (${input.reason})${via}`
  );
  return { created, record };
}

// POST /api/corrections  { userId, date, checkIn: "09:00", checkOut: "17:00" (optional), reason }
// The owner or a manager fixes a day directly.
async function create(req, res, next) {
  try {
    const list = await allowedPeople(req.user);
    if (!list) return res.status(403).json({ error: 'You do not have permission to do this' });

    const b = req.body || {};
    if (!isId(b.userId)) return res.status(400).json({ error: 'Choose an employee' });
    const target = list.find((u) => String(u._id) === b.userId);
    if (!target) return res.status(403).json({ error: 'You can only correct your own team' });

    const checked = checkInput(b);
    if (checked.error) return res.status(400).json({ error: checked.error });

    const result = await applyCorrection(req, target, checked.input);
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(result.created ? 201 : 200).json({ created: result.created, attendance: publicRecord(result.record) });
  } catch (err) {
    next(err);
  }
}

// ---------- Forgotten check-outs ----------

// The days of these people that have a check-in but no check-out (and were not closed by the system).
// Today only counts after the shift ended + a grace time. Days of a closed month are left out.
// "canFix" says whether "end of the shift" is a valid check-out for that day.
async function forgottenItems(list) {
  const today = dateKey();
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - FORGOT_BACK_DAYS * 86400000).toISOString().slice(0, 10);
  const byId = new Map(list.map((u) => [String(u._id), u]));
  if (byId.size === 0) return [];

  const records = await Attendance.find({
    user: { $in: [...byId.keys()] },
    checkOut: null,
    autoCheckout: false,
    date: { $gte: from, $lte: today },
  }).sort({ date: -1 });

  const now = Date.now();
  const closed = new Map();
  const out = [];
  for (const r of records) {
    const u = byId.get(String(r.user));
    if (!u) continue;
    const month = r.date.slice(0, 7);
    if (!closed.has(month)) closed.set(month, await isClosed(month));
    if (closed.get(month)) continue;

    if (r.date === today) {
      if (!u.shiftEnd) continue;
      if (now < zonedDate(today, u.shiftEnd).getTime() + FORGOT_GRACE_MINUTES * 60000) continue;
    }
    const sensible = Boolean(u.shiftEnd) && Boolean(u.shiftStart) && hhmmToMinutes(u.shiftEnd) > hhmmToMinutes(u.shiftStart);
    out.push({
      userId: u._id,
      name: u.name,
      date: r.date,
      checkIn: r.checkIn,
      shiftEnd: u.shiftEnd || '',
      canFix: sensible && hhmmToMinutes(u.shiftEnd) > minutesOfDay(r.checkIn),
    });
  }
  return out;
}

// GET /api/corrections/forgotten  -> who forgot to check out
async function forgotten(req, res, next) {
  try {
    const list = await allowedPeople(req.user);
    if (!list) return res.status(403).json({ error: 'You do not have permission to do this' });
    res.json({ items: await forgottenItems(list) });
  } catch (err) {
    next(err);
  }
}

// POST /api/corrections/forgotten/fix  { userId, date, time: "17:00" (optional, default: the end of his shift) }
async function fixForgotten(req, res, next) {
  try {
    const list = await allowedPeople(req.user);
    if (!list) return res.status(403).json({ error: 'You do not have permission to do this' });

    const b = req.body || {};
    if (!isId(b.userId)) return res.status(400).json({ error: 'Choose an employee' });
    const target = list.find((u) => String(u._id) === b.userId);
    if (!target) return res.status(403).json({ error: 'You can only correct your own team' });
    if (!isValidDateKey(b.date) || b.date > dateKey()) return res.status(400).json({ error: 'Date must look like 2026-10-25' });

    const time = b.time === undefined || b.time === null || b.time === '' ? target.shiftEnd : b.time;
    const timeError = v.checkTime(time, 'time');
    if (timeError) return res.status(400).json({ error: timeError });
    if (await isClosed(b.date.slice(0, 7))) return res.status(409).json({ error: CLOSED_MESSAGE });

    const record = await Attendance.findOne({ user: target._id, date: b.date });
    if (!record) return res.status(404).json({ error: 'There is no attendance on that day' });
    if (record.checkOut) return res.status(409).json({ error: 'This day already has a check-out' });
    if (hhmmToMinutes(time) <= minutesOfDay(record.checkIn)) {
      return res.status(400).json({ error: 'Check-out must be after check-in' });
    }
    const out = zonedDate(b.date, time);
    if (out > new Date()) return res.status(400).json({ error: 'The time cannot be in the future' });

    // Only the check-out changes: the check-in and the status stay exactly as they were
    record.checkOut = out;
    record.workedMinutes = workedMinutes(record.checkIn, out);
    record.correctedBy = req.user._id;
    record.correctedAt = new Date();
    record.correctionReason = 'نسي الانصراف';
    await record.save();
    await audit(req, 'attendance.correct', `Set the check-out of ${target.name} on ${b.date} to ${time} (forgot to check out)`);
    res.json({ ok: true, checkOut: time });
  } catch (err) {
    next(err);
  }
}

// ---------- Requests sent by the employee ----------

const shapeMine = (r) => ({
  id: r._id,
  date: r.date,
  checkIn: r.checkIn,
  checkOut: r.checkOut,
  reason: r.reason,
  status: r.status,
  decisionNote: r.decisionNote || '',
  createdAt: r.createdAt,
});

// POST /api/corrections/requests  { date, checkIn, checkOut (optional), reason }
async function createRequest(req, res, next) {
  try {
    if (req.user.role === 'owner') return res.status(403).json({ error: 'The owner does not send requests' });

    const checked = checkInput(req.body || {});
    if (checked.error) return res.status(400).json({ error: checked.error });
    const { input } = checked;

    if (daysBetween(input.date, dateKey()) > MAX_DAYS_BACK) {
      return res.status(400).json({ error: `You can only ask to correct the last ${MAX_DAYS_BACK} days` });
    }
    if (await isClosed(input.date.slice(0, 7))) return res.status(409).json({ error: CLOSED_MESSAGE });

    const now = new Date();
    if (zonedDate(input.date, input.checkIn) > now || (input.checkOut && zonedDate(input.date, input.checkOut) > now)) {
      return res.status(400).json({ error: 'The time cannot be in the future' });
    }

    const waiting = await CorrectionRequest.find({ user: req.user._id, status: 'pending' });
    if (waiting.some((r) => r.date === input.date)) {
      return res.status(409).json({ error: 'You already have a waiting request for this day' });
    }
    if (waiting.length >= MAX_WAITING) {
      return res.status(429).json({ error: `You already have ${MAX_WAITING} waiting requests` });
    }

    const item = await CorrectionRequest.create({ user: req.user._id, ...input });
    await audit(req, 'correction.request', `${req.user.name} asked to correct ${input.date}`);
    res.status(201).json({ request: shapeMine(item) });
  } catch (err) {
    next(err);
  }
}

// GET /api/corrections/requests/mine
async function mineRequests(req, res, next) {
  try {
    const items = await CorrectionRequest.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(30);
    res.json({ requests: items.map(shapeMine) });
  } catch (err) {
    next(err);
  }
}

// POST /api/corrections/requests/seen  -> I saw the decisions
async function seen(req, res, next) {
  try {
    await CorrectionRequest.updateMany(
      { user: req.user._id, status: { $in: ['approved', 'rejected'] }, userSeenAt: null },
      { $set: { userSeenAt: new Date() } }
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

// POST /api/corrections/requests/:id/cancel
async function cancel(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const item = await CorrectionRequest.findOne({ _id: req.params.id, user: req.user._id });
    if (!item) return res.status(404).json({ error: 'Request not found' });
    if (item.status !== 'pending') return res.status(400).json({ error: 'Only a pending request can be cancelled' });
    item.status = 'cancelled';
    await item.save();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

// ---------- Requests seen by the owner or the manager ----------

// GET /api/corrections/requests  -> waiting requests and the latest decisions of the people I can correct
// Every waiting request also carries "current": what is recorded for that person on that day right now
async function listRequests(req, res, next) {
  try {
    const list = await allowedPeople(req.user);
    if (!list) return res.status(403).json({ error: 'You do not have permission to do this' });
    const ids = list.map((u) => u._id);

    const shape = (r) => ({
      id: r._id,
      userName: r.user ? r.user.name : '—',
      date: r.date,
      checkIn: r.checkIn,
      checkOut: r.checkOut,
      reason: r.reason,
      status: r.status,
      decisionNote: r.decisionNote || '',
      decidedByName: r.decidedBy ? r.decidedBy.name : '',
      decidedAt: r.decidedAt,
      createdAt: r.createdAt,
    });

    const [pending, recent] = await Promise.all([
      CorrectionRequest.find({ user: { $in: ids }, status: 'pending' }).sort({ createdAt: 1 }).limit(100).populate('user', 'name'),
      CorrectionRequest.find({ user: { $in: ids }, status: { $in: ['approved', 'rejected'] } })
        .sort({ decidedAt: -1 }).limit(20).populate('user', 'name').populate('decidedBy', 'name'),
    ]);

    const pairs = pending.filter((r) => r.user).map((r) => ({ user: r.user._id, date: r.date }));
    const records = pairs.length ? await Attendance.find({ $or: pairs }) : [];
    const recordOf = new Map(records.map((r) => [`${r.user}|${r.date}`, r]));

    res.json({
      pending: pending.map((r) => ({ ...shape(r), current: currentOf(r.user ? recordOf.get(`${r.user._id}|${r.date}`) : null) })),
      recent: recent.map(shape),
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/corrections/requests/:id/decide  { decision: 'approved' | 'rejected', note }
async function decide(req, res, next) {
  try {
    const list = await allowedPeople(req.user);
    if (!list) return res.status(403).json({ error: 'You do not have permission to do this' });
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });

    const request = await CorrectionRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ error: 'Request not found' });
    const target = list.find((u) => String(u._id) === String(request.user));
    if (!target) return res.status(403).json({ error: 'You can only correct your own team' });

    const b = req.body || {};
    if (b.decision !== 'approved' && b.decision !== 'rejected') {
      return res.status(400).json({ error: 'decision must be "approved" or "rejected"' });
    }
    const note = clean(b.note);
    if (note.length > 300) return res.status(400).json({ error: 'Note is too long (300 characters max)' });
    if (b.decision === 'rejected' && !note) return res.status(400).json({ error: 'Please write the reason' });
    if (request.status !== 'pending') return res.status(409).json({ error: 'This request was already decided' });

    if (b.decision === 'approved') {
      const result = await applyCorrection(
        req,
        target,
        { date: request.date, checkIn: request.checkIn, checkOut: request.checkOut, reason: request.reason },
        ' [employee request]'
      );
      if (result.error) return res.status(result.status).json({ error: result.error });
    }

    const done = await CorrectionRequest.findOneAndUpdate(
      { _id: request._id, status: 'pending' },
      { $set: { status: b.decision, decidedBy: req.user._id, decidedAt: new Date(), decisionNote: note, userSeenAt: null } },
      { new: true }
    );
    if (!done) return res.status(409).json({ error: 'This request was already decided' });

    await audit(req, 'correction.decide', `${req.user.name} ${b.decision} the correction request of ${target.name} for ${request.date}`);
    res.json({ ok: true, status: done.status });
  } catch (err) {
    next(err);
  }
}

// GET /api/corrections/requests/counts  -> numbers for the small badges
// pending = requests waiting for me, forgotten = days with a missing check-out, decided = my own answered requests
async function counts(req, res, next) {
  try {
    const list = await allowedPeople(req.user);
    const [pending, decided, missing] = await Promise.all([
      list ? CorrectionRequest.countDocuments({ user: { $in: list.map((u) => u._id) }, status: 'pending' }) : 0,
      CorrectionRequest.countDocuments({ user: req.user._id, status: { $in: ['approved', 'rejected'] }, userSeenAt: null }),
      list ? forgottenItems(list).then((x) => x.length).catch(() => 0) : 0,
    ]);
    res.json({ pending, decided, forgotten: missing });
  } catch (err) {
    next(err);
  }
}

module.exports = { people, create, forgotten, fixForgotten, createRequest, mineRequests, seen, cancel, listRequests, decide, counts, forgottenItems };