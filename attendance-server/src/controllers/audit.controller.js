const AuditLog = require('../models/AuditLog');

const GROUPS = ['user', 'department', 'leave', 'permission', 'rating', 'attendance', 'holiday', 'loan', 'settings', 'month', 'profile'];

// GET /api/audit?group=leave&limit=50&before=<ISO date>  (owner only) -> newest first
// "before" gives the next, older page. "hasMore" says whether there is one.
async function list(req, res, next) {
  try {
    const filter = {};
    if (req.query.group !== undefined) {
      if (!GROUPS.includes(req.query.group)) return res.status(400).json({ error: 'Unknown group' });
      filter.action = { $regex: `^${req.query.group}\\.` };
    }
    if (req.query.before !== undefined) {
      const d = new Date(req.query.before);
      if (Number.isNaN(d.getTime())) return res.status(400).json({ error: 'before must be a date' });
      filter.createdAt = { $lt: d };
    }
    let limit = req.query.limit === undefined ? 100 : Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1) return res.status(400).json({ error: 'limit must be a positive number' });
    limit = Math.min(limit, 200);

    const items = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit + 1);
    res.json({
      hasMore: items.length > limit,
      entries: items.slice(0, limit).map((e) => ({
        id: e._id,
        actorName: e.actorName,
        action: e.action,
        text: e.text,
        createdAt: e.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, GROUPS };