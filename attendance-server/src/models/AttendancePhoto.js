const mongoose = require('mongoose');

// The photo taken when someone checks in. Kept apart from the attendance record
// so that lists of attendance stay light; the picture is only read when someone opens it.
const photoSchema = new mongoose.Schema(
  {
    attendance: { type: mongoose.Schema.Types.ObjectId, ref: 'Attendance', required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    data: { type: Buffer, required: true }, // a small JPEG
    reviewedAt: { type: Date, default: null }, // the owner looked at it and confirmed it is the employee
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AttendancePhoto', photoSchema);