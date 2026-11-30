const EmployeeNote = require('../models/EmployeeNote');
const User = require('../models/User');
const Department = require('../models/Department');

const isId = (x) => typeof x === 'string' && /^[a-f\d]{24}$/i.test(x);
const KINDS = ['note', 'warning', 'praise'];

// Who may see and write the notes about this employee: the owner (anybody), or the manager of his department
// (never about himself). Returns { employee } or { status, error }.
async function check(req, employeeId) {
  if (!isId(employeeId)) return { status: 400, error: 'Invalid user id' };
  const employee = await User.findById(employeeId).select('name role department');
  if (!employee || employee.role !== 'employee') return { status: 404, error: 'User not found' };
  if (req.user.role === 'owner') return { employee };

  if (String(employee._id) === String(req.user._id)) return { status: 403, error: 'You do not have permission to do this' };
  const department = await Department.findOne({ manager: req.user._id });
  if (!department || String(employee.department || '') !== String(department._id)) {
    return { status: 403, error: 'You can only see the notes of your own team' };
  }
  return { employee };
}

// Can the person see / delete this note? He may delete what he wrote; the owner may delete any.
function shape(n, me, names) {
  return {
    id: n._id,
    kind: n.kind,
    text: n.text,
    at: n.createdAt,
    by: names.get(String(n.author)) || '',
    mine: String(n.author) === String(me._id),
    canDelete: me.role === 'owner' || String(n.author) === String(me._id),
  };
}

// GET /api/notes/:userId
async function list(req, res, next) {
  try {
    const c = await check(req, req.params.userId);
    if (c.error) return res.status(c.status).json({ error: c.error });
    const notes = await EmployeeNote.find({ employee: c.employee._id }).sort({ createdAt: -1 }).limit(100);
    const authors = await User.find({ _id: { $in: notes.map((n) => n.author) } }).select('name');
    const names = new Map(authors.map((a) => [String(a._id), a.name]));
    res.json({ items: notes.map((n) => shape(n, req.user, names)) });
  } catch (err) {
    next(err);
  }
}

// POST /api/notes/:userId   { kind, text }
async function add(req, res, next) {
  try {
    const c = await check(req, req.params.userId);
    if (c.error) return res.status(c.status).json({ error: c.error });
    const b = req.body || {};
    const kind = b.kind === undefined ? 'note' : b.kind;
    const text = typeof b.text === 'string' ? b.text.trim() : '';
    if (!KINDS.includes(kind)) return res.status(400).json({ error: 'kind must be note, warning or praise' });
    if (text.length < 3) return res.status(400).json({ error: 'Please write the note' });
    if (text.length > 1000) return res.status(400).json({ error: 'The note is too long (1000 characters max)' });

    const n = await EmployeeNote.create({ employee: c.employee._id, author: req.user._id, kind, text });
    res.status(201).json({ item: shape(n, req.user, new Map([[String(req.user._id), req.user.name]])) });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/notes/:id   (the writer of the note, or the owner)
async function remove(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid note id' });
    const n = await EmployeeNote.findById(req.params.id);
    if (!n) return res.status(404).json({ error: 'Note not found' });
    const c = await check(req, String(n.employee));
    if (c.error) return res.status(c.status).json({ error: c.error });
    if (req.user.role !== 'owner' && String(n.author) !== String(req.user._id)) {
      return res.status(403).json({ error: 'You can only delete your own notes' });
    }
    await n.deleteOne();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, add, remove };