const mongoose = require('mongoose');

// One sign-in attempt on a real account: when, from where, with what device, and did it work.
// Old entries are deleted by the database itself after 180 days.
const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  ok: { type: Boolean, required: true },
  ip: { type: String, default: '' },
  device: { type: String, default: '' }, // e.g. "Chrome on Windows" or "Safari on iPhone"
  at: { type: Date, default: Date.now, index: { expires: 180 * 24 * 60 * 60 } },
});

module.exports = mongoose.model('LoginLog', schema);