const AttendancePhoto = require('../models/AttendancePhoto');
const User = require('../models/User');
const Department = require('../models/Department');

// GET /api/photos/:attendanceId -> the check-in photo (the person himself, his department manager, or the owner)
async function get(req, res, next) {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const photo = await AttendancePhoto.findOne({ attendance: req.params.id });
    if (!photo) return res.status(404).json({ error: 'No photo' });

    let allowed = req.user.role === 'owner' || String(photo.user) === String(req.user._id);
    if (!allowed) {
      const dep = await Department.findOne({ manager: req.user._id });
      if (dep) {
        const owner = await User.findById(photo.user).select('department');
        allowed = Boolean(owner && owner.department && String(owner.department) === String(dep._id));
      }
    }
    if (!allowed) return res.status(403).json({ error: 'You do not have permission to do this' });

    res.set('Content-Type', 'image/jpeg');
    res.set('Cache-Control', 'private, max-age=86400');
    res.send(photo.data);
  } catch (err) {
    next(err);
  }
}

// POST /api/photos/:attendanceId/review  (owner) -> "I looked at it and it is the employee"
async function review(req, res, next) {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(400).json({ error: 'Invalid id' });
    const result = await AttendancePhoto.updateOne(
      { attendance: req.params.id },
      { $set: { reviewedAt: new Date(), reviewedBy: req.user._id } }
    );
    if (!result.matchedCount) return res.status(404).json({ error: 'No photo' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { get, review };