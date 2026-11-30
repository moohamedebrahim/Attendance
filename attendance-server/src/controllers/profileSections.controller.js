const ProfileSection = require('../models/ProfileSection');
const User = require('../models/User');
const Department = require('../models/Department');

const isId = (x) => typeof x === 'string' && /^[a-f\d]{24}$/i.test(x);
const MAX_SECTIONS = 10;

// Who may read the sections of this person: he himself, the owner, or the manager of his department.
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

const shape = (s) => ({ id: s._id, title: s.title, body: s.body, at: s.updatedAt || s.createdAt });

// Reads and checks { title, body } from the request. Returns { title, body } or { error }.
function read(req) {
  const b = req.body || {};
  const title = typeof b.title === 'string' ? b.title.trim() : '';
  const body = typeof b.body === 'string' ? b.body.trim() : '';
  if (title.length < 2 || title.length > 40) return { error: 'The section title must be 2 to 40 characters' };
  if (body.length < 1) return { error: 'Please write the section text' };
  if (body.length > 1000) return { error: 'The section text is too long (1000 characters max)' };
  return { title, body };
}

// GET /api/profile-sections/:userId
async function list(req, res, next) {
  try {
    const c = await canSee(req, req.params.userId);
    if (c.error) return res.status(c.status).json({ error: c.error });
    const items = await ProfileSection.find({ user: c.person._id }).sort({ createdAt: 1 });
    res.json({ items: items.map(shape) });
  } catch (err) {
    next(err);
  }
}

// POST /api/profile-sections   { title, body }   (only for himself)
async function add(req, res, next) {
  try {
    const r = read(req);
    if (r.error) return res.status(400).json({ error: r.error });
    if ((await ProfileSection.countDocuments({ user: req.user._id })) >= MAX_SECTIONS) {
      return res.status(400).json({ error: `You can add up to ${MAX_SECTIONS} sections` });
    }
    const s = await ProfileSection.create({ user: req.user._id, title: r.title, body: r.body });
    res.status(201).json({ item: shape(s) });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/profile-sections/:id   { title, body }   (only his own)
async function update(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const r = read(req);
    if (r.error) return res.status(400).json({ error: r.error });
    const s = await ProfileSection.findOne({ _id: req.params.id, user: req.user._id });
    if (!s) return res.status(404).json({ error: 'Section not found' });
    s.title = r.title;
    s.body = r.body;
    await s.save();
    res.json({ item: shape(s) });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/profile-sections/:id   (only his own)
async function remove(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const result = await ProfileSection.deleteOne({ _id: req.params.id, user: req.user._id });
    if (!result.deletedCount) return res.status(404).json({ error: 'Section not found' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, add, update, remove };