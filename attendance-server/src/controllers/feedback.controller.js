const Feedback = require('../models/Feedback');
const Department = require('../models/Department');
const User = require('../models/User');
const { audit } = require('../utils/audit');

const DAILY_LIMIT = 5;
const isId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);
const clean = (v) => (typeof v === 'string' ? v.trim() : '');

// The manager of this person's department (null when there is none, or when the person is the manager)
async function myManager(user) {
  if (!user.department) return null;
  const department = await Department.findById(user.department);
  if (!department || !department.manager) return null;
  if (String(department.manager) === String(user._id)) return null;
  const manager = await User.findById(department.manager).select('name isActive');
  if (!manager || !manager.isActive) return null;
  return manager;
}

// Which messages this person receives: the owner gets the ones sent to the owner,
// a manager gets only the ones sent to him. Anybody else gets nothing.
async function inboxFilter(user) {
  if (user.role === 'owner') return { to: 'owner' };
  const department = await Department.findOne({ manager: user._id });
  if (!department) return null;
  return { recipient: user._id };
}

const shapeMine = (f) => ({
  id: f._id,
  kind: f.kind,
  subject: f.subject,
  message: f.message,
  to: f.to,
  status: f.status,
  reply: f.reply || '',
  repliedAt: f.repliedAt,
  createdAt: f.createdAt,
});

// POST /api/feedback  { kind, subject, message, to }
async function create(req, res, next) {
  try {
    if (req.user.role === 'owner') {
      return res.status(403).json({ error: 'The owner does not send messages' });
    }
    const b = req.body || {};
    const subject = clean(b.subject);
    const message = clean(b.message);

    if (!Feedback.KINDS.includes(b.kind)) return res.status(400).json({ error: 'Choose what kind of message this is' });
    if (subject.length < 3 || subject.length > 80) return res.status(400).json({ error: 'Subject must be 3 to 80 characters' });
    if (message.length < 5 || message.length > 1000) return res.status(400).json({ error: 'Message must be 5 to 1000 characters' });
    if (b.to !== 'manager' && b.to !== 'owner') return res.status(400).json({ error: 'Choose who to send it to' });

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const sentToday = await Feedback.countDocuments({ sender: req.user._id, createdAt: { $gte: since } });
    if (sentToday >= DAILY_LIMIT) {
      return res.status(429).json({ error: `You can send up to ${DAILY_LIMIT} messages every 24 hours` });
    }

    let recipient = null;
    if (b.to === 'manager') {
      const manager = await myManager(req.user);
      if (!manager) return res.status(400).json({ error: 'You have no department manager to send to. Send it to the owner' });
      recipient = manager._id;
    }

    const item = await Feedback.create({
      sender: req.user._id,
      department: req.user.department || null,
      kind: b.kind,
      subject,
      message,
      to: b.to,
      recipient,
    });
    // The text of the message is never written to the log
    await audit(req, 'feedback.send', `${req.user.name} sent a message to the ${b.to}`);
    res.status(201).json({ item: shapeMine(item) });
  } catch (err) {
    next(err);
  }
}

// GET /api/feedback/mine  -> what I sent, and whether I can send to my manager
async function mine(req, res, next) {
  try {
    const [items, manager] = await Promise.all([
      Feedback.find({ sender: req.user._id }).sort({ createdAt: -1 }).limit(50),
      myManager(req.user),
    ]);
    res.json({
      canSendToManager: Boolean(manager),
      managerName: manager ? manager.name : '',
      limit: DAILY_LIMIT,
      items: items.map(shapeMine),
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/feedback/seen  -> I looked at the replies
async function seen(req, res, next) {
  try {
    await Feedback.updateMany(
      { sender: req.user._id, status: 'replied', senderSeenAt: null },
      { $set: { senderSeenAt: new Date() } }
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

// GET /api/feedback/inbox  -> messages sent to me (owner or department manager)
async function inbox(req, res, next) {
  try {
    const filter = await inboxFilter(req.user);
    if (!filter) return res.status(403).json({ error: 'You do not have permission to do this' });

    const rows = await Feedback.find(filter).sort({ createdAt: -1 }).limit(100).populate('sender', 'name');
    const ids = [...new Set(rows.map((r) => String(r.department || '')).filter(Boolean))];
    const departments = await Department.find({ _id: { $in: ids } }).select('name');
    const names = new Map(departments.map((d) => [String(d._id), d.name]));

    res.json({
      items: rows.map((r) => ({
        id: r._id,
        senderName: r.sender ? r.sender.name : '—',
        department: names.get(String(r.department || '')) || '',
        kind: r.kind,
        subject: r.subject,
        message: r.message,
        status: r.status,
        reply: r.reply || '',
        repliedAt: r.repliedAt,
        createdAt: r.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/feedback/counts  -> numbers for the little badges
async function counts(req, res, next) {
  try {
    const filter = await inboxFilter(req.user);
    const [inboxNew, replies] = await Promise.all([
      filter ? Feedback.countDocuments({ ...filter, status: 'new' }) : 0,
      Feedback.countDocuments({ sender: req.user._id, status: 'replied', senderSeenAt: null }),
    ]);
    res.json({ inbox: inboxNew, replies });
  } catch (err) {
    next(err);
  }
}

async function findMine(req, res) {
  if (!isId(req.params.id)) {
    res.status(400).json({ error: 'Invalid id' });
    return null;
  }
  const filter = await inboxFilter(req.user);
  if (!filter) {
    res.status(403).json({ error: 'You do not have permission to do this' });
    return null;
  }
  const item = await Feedback.findOne({ _id: req.params.id, ...filter });
  if (!item) {
    res.status(404).json({ error: 'Message not found' });
    return null;
  }
  return item;
}

// POST /api/feedback/:id/read
async function read(req, res, next) {
  try {
    const item = await findMine(req, res);
    if (!item) return;
    if (item.status === 'new') {
      item.status = 'read';
      item.readAt = new Date();
      await item.save();
    }
    res.json({ ok: true, status: item.status });
  } catch (err) {
    next(err);
  }
}

// POST /api/feedback/:id/reply  { reply }
async function reply(req, res, next) {
  try {
    const item = await findMine(req, res);
    if (!item) return;
    const text = clean(req.body && req.body.reply);
    if (text.length < 1 || text.length > 500) return res.status(400).json({ error: 'Reply must be 1 to 500 characters' });
    if (item.status === 'replied') return res.status(400).json({ error: 'This message already has a reply' });

    item.reply = text;
    item.status = 'replied';
    item.repliedAt = new Date();
    item.repliedBy = req.user._id;
    item.senderSeenAt = null;
    if (!item.readAt) item.readAt = new Date();
    await item.save();
    await audit(req, 'feedback.reply', `${req.user.name} replied to a message`);
    res.json({ ok: true, status: item.status, reply: item.reply, repliedAt: item.repliedAt });
  } catch (err) {
    next(err);
  }
}

module.exports = { create, mine, seen, inbox, counts, read, reply };