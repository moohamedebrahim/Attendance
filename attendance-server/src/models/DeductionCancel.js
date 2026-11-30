const mongoose = require('mongoose');

// One row for every deduction the owner cancelled: who, which day, how much, and why.
// The cancelled deduction stays listed on the owner's screen with this reason.
const schema = new mongoose.Schema(
  {
    attendance: { type: mongoose.Schema.Types.ObjectId, ref: 'Attendance', required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true }, // the attendance day, "YYYY-MM-DD"
    status: { type: String, default: '' }, // late | very_late, as it was
    lateMinutes: { type: Number, default: 0 },
    amount: { type: Number, default: 0 }, // what the deduction was
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

schema.index({ date: 1 });

module.exports = mongoose.model('DeductionCancel', schema);