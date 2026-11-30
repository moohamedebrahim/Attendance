const Project = require('../models/Project');
const User = require('../models/User');
const Department = require('../models/Department');
const { isValidDateKey } = require('../utils/leaves');
const { dateKey } = require('../utils/time');

const isId = (x) => typeof x === 'string' && /^[a-f\d]{24}$/i.test(x);
const MAX_PROJECTS = 20;

// Who may read the projects of this person: he himself, the owner, or the manager of his department.
// Returns { person } or { status, error }.
async function canSee(req, userId) {
  if (!isId(userId)) return { status: 400, error: 'Invalid user id' };
  const person = await User.findById(userId).select('role department');
  if (!person) return { status: 404, error: 'User not found' };
  if (String(person._id) === String(req.user._id)) return { person };
  if (req.user.role === 'owner') return { person };

  const department = await Department.findOne({ manager: req.user._id });
  if (!department || String(person.department || '') !== String(department._id)) {
    return { status: 403, error: 'You do not have permission to do this' };
  }
  return { person };
}

const shape = (p) => ({
  id: p._id,
  name: p.name,
  description: p.description || '',
  role: p.role || '',
  status: p.status,
  startDate: p.startDate || '',
  endDate: p.endDate || '',
  at: p.updatedAt || p.createdAt,
});

// Reads and checks { name, description, role, status, startDate, endDate } from the request.
// Returns the clean values or { error }.
function read(req) {
  const b = req.body || {};
  const text = (v) => (typeof v === 'string' ? v.trim() : v === undefined || v === null ? '' : null);

  const name = text(b.name);
  const description = text(b.description);
  const role = text(b.role);
  if (name === null || name.length < 2 || name.length > 60) return { error: 'The project name must be 2 to 60 characters' };
  if (description === null || description.length > 500) return { error: 'The description is too long (500 characters max)' };
  if (role === null || role.length > 60) return { error: 'The role must be up to 60 characters' };

  const status = b.status === undefined ? 'ongoing' : b.status;
  if (status !== 'ongoing' && status !== 'done') return { error: 'The status must be ongoing or done' };

  const today = dateKey(new Date());
  const startDate = text(b.startDate);
  if (startDate === null || (startDate !== '' && !isValidDateKey(startDate))) return { error: 'The start date is not valid' };
  if (startDate > today) return { error: 'The start date cannot be in the future' };

  // A project that is still running has no end date
  let endDate = status === 'done' ? text(b.endDate) : '';
  if (endDate === null || (endDate !== '' && !isValidDateKey(endDate))) return { error: 'The end date is not valid' };
  if (endDate > today) return { error: 'The end date cannot be in the future' };
  if (startDate && endDate && endDate < startDate) return { error: 'The end date cannot be before the start date' };

  return { name, description, role, status, startDate, endDate };
}

// Running projects first, then the newest start date
function order(items) {
  return items.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'ongoing' ? -1 : 1;
    if ((a.startDate || '') !== (b.startDate || '')) return (a.startDate || '') < (b.startDate || '') ? 1 : -1;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });
}

// GET /api/projects/:userId
async function list(req, res, next) {
  try {
    const c = await canSee(req, req.params.userId);
    if (c.error) return res.status(c.status).json({ error: c.error });
    const items = await Project.find({ user: c.person._id });
    res.json({ items: order(items).map(shape), max: MAX_PROJECTS });
  } catch (err) {
    next(err);
  }
}

// POST /api/projects   { name, description, role, status, startDate, endDate }   (only for himself)
async function add(req, res, next) {
  try {
    const r = read(req);
    if (r.error) return res.status(400).json({ error: r.error });
    if ((await Project.countDocuments({ user: req.user._id })) >= MAX_PROJECTS) {
      return res.status(400).json({ error: `You can add up to ${MAX_PROJECTS} projects` });
    }
    const p = await Project.create({ user: req.user._id, ...r });
    res.status(201).json({ item: shape(p) });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/projects/:id   (only his own)
async function update(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const r = read(req);
    if (r.error) return res.status(400).json({ error: r.error });
    const p = await Project.findOne({ _id: req.params.id, user: req.user._id });
    if (!p) return res.status(404).json({ error: 'Project not found' });
    Object.assign(p, r);
    await p.save();
    res.json({ item: shape(p) });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/projects/:id   (only his own)
async function remove(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const result = await Project.deleteOne({ _id: req.params.id, user: req.user._id });
    if (!result.deletedCount) return res.status(404).json({ error: 'Project not found' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, add, update, remove };