const User = require('../models/User');
const Department = require('../models/Department');
const MonthClose = require('../models/MonthClose');
const DayDecision = require('../models/DayDecision');
const Permission = require('../models/Permission');
const rules = require('../config/rules');
const { dateKey } = require('../utils/time');
const { isValidDateKey } = require('../utils/leaves');
const { audit } = require('../utils/audit');
const decisions = require('../utils/decisions');
const salaries = require('../utils/salaries');
const { fullHeavy } = require('../utils/payroll');
const { buildTeamMonth } = require('./dashboard.controller');

const isId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);
// The most that day can cost: the flat amount, but never more than one day of that person's pay
const fullFor = (status, userId) => fullHeavy(status, salaries.baseOf(userId));

// Every month from the month the feature started until now
function monthsUntilNow(today) {
  const out = [];
  let [y, m] = rules.decisionsFrom.slice(0, 7).split('-').map(Number);
  const last = today.slice(0, 7);
  for (let i = 0; i < 60; i++) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > last) break;
    out.push(key);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

// The day of that person, as the month calculation sees it
async function findDay(user, date) {
  const [built] = await buildTeamMonth([user], date.slice(0, 7), dateKey());
  return built.days.find((d) => d.date === date) || null;
}

// Names of some users: Map(id -> name)
async function namesOf(ids) {
  const uniq = [...new Set(ids.filter(Boolean).map(String))];
  if (!uniq.length) return new Map();
  const list = await User.find({ _id: { $in: uniq } }).select('name');
  return new Map(list.map((p) => [String(p._id), p.name]));
}

function readBody(req) {
  const b = req.body || {};
  const amount = b.amount;
  const note = typeof b.note === 'string' ? b.note.trim() : '';
  return { userId: b.userId, date: b.date, amount, note };
}

// Shared checks of the actions. Returns { error, status } or { user, day, amount, note, date }
async function check(req) {
  const { userId, date, amount, note } = readBody(req);
  if (!isId(userId)) return { status: 400, error: 'Invalid user id' };
  if (!isValidDateKey(date)) return { status: 400, error: 'Date must look like 2026-10-25' };
  if (date < rules.decisionsFrom) return { status: 400, error: 'That day does not need a decision' };
  if (note.length > 300) return { status: 400, error: 'Note is too long (300 characters max)' };
  const user = await User.findById(userId);
  if (!user || user.role !== 'employee') return { status: 404, error: 'User not found' };
  const day = await findDay(user, date);
  if (!day || !['very_late', 'absent'].includes(day.status)) return { status: 400, error: 'That day does not need a decision' };
  const full = fullFor(day.status, user._id);
  if (!Number.isInteger(amount) || amount < 0 || amount > full) {
    return { status: 400, error: `Amount must be a whole number from 0 to ${full}` };
  }
  if (await MonthClose.exists({ month: date.slice(0, 7) })) return { status: 409, error: 'This month is closed' };
  return { user, day, amount, note, date };
}

// The undecided days that this person can see: the owner every employee, a department manager his own team.
// Returns null when the person is neither. The owner decides at once; the manager may give an opinion (optional).
async function collect(user) {
  const isOwner = user.role === 'owner';
  let members;
  if (isOwner) {
    members = await User.find({ role: 'employee', isActive: true }).sort({ name: 1 });
  } else {
    const dep = await Department.findOne({ manager: user._id });
    if (!dep) return null;
    members = await User.find({ department: dep._id, isActive: true, role: 'employee', _id: { $ne: user._id } }).sort({ name: 1 });
  }

  const depts = await Department.find();
  const deptById = new Map(depts.map((d) => [String(d._id), d]));
  const today = dateKey();
  const raw = [];
  for (const m of monthsUntilNow(today)) {
    const built = await buildTeamMonth(members, m, today);
    for (const b of built) {
      // how that person's month looks: helps to judge the day
      const lates = b.days.filter((d) => d.status === 'late' || d.status === 'very_late').length;
      const absent = b.days.filter((d) => d.status === 'absent').length;
      for (const d of b.days) {
        if (d.pending) raw.push({ user: b.user, day: d, lates, absent });
      }
    }
  }

  // names of managers and of the people who wrote an opinion
  const ids = [];
  for (const r of raw) {
    const dep = r.user.department ? deptById.get(String(r.user.department)) : null;
    if (dep && dep.manager) ids.push(dep.manager);
    const op = (decisions.get(r.user._id, r.day.date) || {}).opinion;
    if (op && op.by) ids.push(op.by);
  }
  const nameOf = await namesOf(ids);

  // A permission on that same day helps to understand it (whatever its answer was)
  const permissionOf = new Map();
  if (raw.length) {
    const perms = await Permission.find({
      user: { $in: [...new Set(raw.map((r) => String(r.user._id)))] },
      date: { $in: [...new Set(raw.map((r) => r.day.date))] },
      status: { $in: ['pending', 'approved', 'rejected'] },
    });
    for (const p of perms) permissionOf.set(`${p.user}|${p.date}`, { from: p.from, to: p.to, status: p.status });
  }

  const items = raw.map(({ user: u, day, lates, absent }) => {
    const dep = u.department ? deptById.get(String(u.department)) : null;
    const mgrId = dep && dep.manager && String(dep.manager) !== String(u._id) ? String(dep.manager) : null;
    const op = (decisions.get(u._id, day.date) || {}).opinion || null;
    return {
      userId: u._id,
      name: u.name,
      department: dep ? dep.name : '',
      date: day.date,
      status: day.status,
      lateMinutes: day.lateMinutes || 0,
      remoteFailed: Boolean(day.remoteFailed),
      full: fullFor(day.status, u._id),
      shiftStart: u.shiftStart || '',
      shiftEnd: u.shiftEnd || '',
      checkIn: day.checkIn || null,
      permission: permissionOf.get(`${u._id}|${day.date}`) || null,
      monthLates: lates,
      monthAbsent: absent,
      managerName: mgrId ? nameOf.get(mgrId) || '' : '',
      opinion: op ? { amount: op.amount, note: op.note || '', byName: op.by ? nameOf.get(String(op.by)) || '' : '' } : null,
      canOpinion: !isOwner,
      canDecide: isOwner,
    };
  }).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.name.localeCompare(b.name)));

  return { isOwner, items, members };
}

// How many things wait for THIS person: the owner counts every undecided day plus the change requests.
// A manager has nothing that blocks anything (his opinion is optional). Never throws (it feeds the home page counters).
async function countWaiting(user) {
  try {
    if (user.role !== 'owner') return 0;
    const c = await collect(user);
    if (!c) return 0;
    const reviews = await DayDecision.countDocuments({ 'review.status': 'pending' });
    return c.items.length + reviews;
  } catch (err) {
    console.error('Could not count the waiting decisions:', err.message);
    return 0;
  }
}

// GET /api/decisions/pending
// items: days without a decision. recent: the latest decisions (the owner: everyone's, a manager: his team's).
// reviews: change requests that wait for the owner.
async function pending(req, res, next) {
  try {
    const c = await collect(req.user);
    if (!c) return res.status(403).json({ error: 'You do not have permission to do this' });

    const filter = { decision: { $ne: null } };
    if (!c.isOwner) filter.user = { $in: c.members.map((m) => m._id) };
    const list = (await DayDecision.find(filter).sort({ updatedAt: -1 }).limit(c.isOwner ? 10 : 20).populate('user', 'name')).filter((x) => x.user);
    const reviewList = c.isOwner
      ? (await DayDecision.find({ 'review.status': 'pending' }).sort({ 'review.at': 1 }).populate('user', 'name')).filter((x) => x.user)
      : [];

    const nameOf = await namesOf([
      ...list.map((x) => x.decision.by),
      ...list.map((x) => x.review && x.review.by),
      ...reviewList.map((x) => x.review.by),
    ]);

    const recent = list.map((x) => ({
      userId: x.user._id,
      name: x.user.name,
      date: x.date,
      status: x.kind,
      amount: x.decision.amount,
      full: fullFor(x.kind, x.user._id),
      note: x.decision.note || '',
      forced: Boolean(x.decision.forced),
      at: x.decision.at || null,
      byName: x.decision.by ? nameOf.get(String(x.decision.by)) || '' : '',
      review: x.review
        ? {
          status: x.review.status,
          amount: x.review.amount,
          note: x.review.note || '',
          byName: x.review.by ? nameOf.get(String(x.review.by)) || '' : '',
          ownerNote: x.review.ownerNote || '',
        }
        : null,
      canRequest: !c.isOwner && !(x.review && x.review.status === 'pending'),
    }));

    const reviews = reviewList.map((x) => ({
      userId: x.user._id,
      name: x.user.name,
      date: x.date,
      status: x.kind,
      amount: x.decision.amount,
      full: fullFor(x.kind, x.user._id),
      note: x.decision.note || '',
      reqAmount: x.review.amount,
      reqNote: x.review.note || '',
      managerName: x.review.by ? nameOf.get(String(x.review.by)) || '' : '',
      at: x.review.at || null,
    }));

    res.json({ items: c.items, recent, reviews, isOwner: c.isOwner });
  } catch (err) {
    next(err);
  }
}

// POST /api/decisions/opinion { userId, date, amount, note }  (the manager of that person's department)
// Optional: the owner does not wait for it.
async function opinion(req, res, next) {
  try {
    const dep = await Department.findOne({ manager: req.user._id });
    if (!dep) return res.status(403).json({ error: 'You do not have permission to do this' });

    const c = await check(req);
    if (c.error) return res.status(c.status).json({ error: c.error });
    if (String(c.user.department) !== String(dep._id) || String(c.user._id) === String(req.user._id)) {
      return res.status(403).json({ error: 'You can only give an opinion about your own team' });
    }
    if (!c.day.pending) return res.status(409).json({ error: 'That day was already decided' });

    const doc = await DayDecision.findOneAndUpdate(
      { user: c.user._id, date: c.date },
      { $set: { kind: c.day.status, opinion: { amount: c.amount, note: c.note, by: req.user._id, at: new Date() } } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    decisions.put(doc);
    await audit(req, 'decision.opinion', `Opinion about ${c.user.name} on ${c.date}: deduct ${c.amount} of ${fullFor(c.day.status, c.user._id)}`);
    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

// POST /api/decisions/decide { userId, date, amount, note }  (owner)
// The decision is final at once. The manager can then ask for a change.
async function decide(req, res, next) {
  try {
    const c = await check(req);
    if (c.error) return res.status(c.status).json({ error: c.error });

    let doc = await DayDecision.findOneAndUpdate(
      { user: c.user._id, date: c.date },
      { $set: { kind: c.day.status, decision: { amount: c.amount, note: c.note, by: req.user._id, at: new Date(), forced: false } } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // The owner changed the decision himself while a change request was waiting: the request is answered by that
    if (doc.review && doc.review.status === 'pending') {
      doc.review.status = doc.decision.amount === doc.review.amount ? 'accepted' : 'rejected';
      doc.review.answeredAt = new Date();
      doc = await doc.save();
    }

    decisions.put(doc);
    await audit(req, 'decision.decide', `Decision about ${c.user.name} on ${c.date}: deduct ${c.amount} of ${fullFor(c.day.status, c.user._id)}`);
    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

// POST /api/decisions/review { userId, date, amount, note }  (the manager of that person's department)
// "I ask to change the owner's decision to this amount, because ..."
async function review(req, res, next) {
  try {
    const dep = await Department.findOne({ manager: req.user._id });
    if (!dep) return res.status(403).json({ error: 'You do not have permission to do this' });

    const c = await check(req);
    if (c.error) return res.status(c.status).json({ error: c.error });
    if (String(c.user.department) !== String(dep._id) || String(c.user._id) === String(req.user._id)) {
      return res.status(403).json({ error: 'You can only ask for a change about your own team' });
    }
    if (!c.note) return res.status(400).json({ error: 'Write the reason for the change' });

    const doc = await DayDecision.findOne({ user: c.user._id, date: c.date });
    if (!doc || !doc.decision) return res.status(409).json({ error: 'The owner has not decided this day yet' });
    if (doc.review && doc.review.status === 'pending') return res.status(409).json({ error: 'A change request is already waiting for the owner' });
    if (c.amount === doc.decision.amount) return res.status(400).json({ error: 'That is the same amount as the decision' });

    doc.review = { amount: c.amount, note: c.note, by: req.user._id, at: new Date(), status: 'pending', ownerNote: '' };
    await doc.save();
    decisions.put(doc);
    await audit(req, 'decision.review', `Change request about ${c.user.name} on ${c.date}: from ${doc.decision.amount} to ${c.amount}`);
    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

// POST /api/decisions/review/answer { userId, date, accept, note }  (owner)
async function answerReview(req, res, next) {
  try {
    const b = req.body || {};
    if (!isId(b.userId)) return res.status(400).json({ error: 'Invalid user id' });
    if (!isValidDateKey(b.date)) return res.status(400).json({ error: 'Date must look like 2026-10-25' });
    const note = typeof b.note === 'string' ? b.note.trim() : '';
    if (note.length > 300) return res.status(400).json({ error: 'Note is too long (300 characters max)' });

    const doc = await DayDecision.findOne({ user: b.userId, date: b.date });
    if (!doc || !doc.decision || !doc.review || doc.review.status !== 'pending') {
      return res.status(409).json({ error: 'There is no change request waiting for this day' });
    }
    if (await MonthClose.exists({ month: b.date.slice(0, 7) })) return res.status(409).json({ error: 'This month is closed' });
    const user = await User.findById(doc.user).select('name');

    const accept = b.accept === true;
    if (accept) {
      if (doc.review.amount > fullFor(doc.kind, doc.user)) return res.status(409).json({ error: 'That amount is more than the full deduction' });
      doc.decision.amount = doc.review.amount;
      doc.decision.by = req.user._id;
      doc.decision.at = new Date();
      doc.decision.forced = false;
    }
    doc.review.status = accept ? 'accepted' : 'rejected';
    doc.review.ownerNote = note;
    doc.review.answeredAt = new Date();
    await doc.save();
    decisions.put(doc);
    await audit(req, 'decision.reviewAnswer', `${accept ? 'Accepted' : 'Rejected'} the change request about ${user ? user.name : ''} on ${b.date}${accept ? `: now ${doc.decision.amount}` : ''}`);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { pending, opinion, decide, review, answerReview, countWaiting };