const AuditLog = require('../models/AuditLog');
const User = require('../models/User');

// Writes one line to the audit log. It must never break the real action,
// so any problem here is only printed to the server console.
async function audit(req, action, text) {
  try {
    await AuditLog.create({
      actor: req.user._id,
      actorName: req.user.name,
      action,
      text: String(text).slice(0, 400),
    });
  } catch (err) {
    console.error('Audit log failed:', err.message);
  }
}

// A person's name from an id (or from a populated user). "someone" if we cannot find it.
async function nameOf(userOrId) {
  try {
    if (userOrId && userOrId.name) return userOrId.name;
    const id = userOrId && userOrId._id ? userOrId._id : userOrId;
    const u = await User.findById(id);
    return u ? u.name : 'someone';
  } catch (err) {
    return 'someone';
  }
}

module.exports = { audit, nameOf };