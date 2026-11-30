const mongoose = require('mongoose');

// An employee disagrees with a late deduction on one day.
//   pending_manager -> the department manager looks first (reject = final, accept = goes to the owner)
//   pending_owner   -> the owner decides (people without a manager, managers themselves, or after the manager accepted)
const objectionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true }, // the attendance day, "YYYY-MM-DD"
    attendanceStatus: { type: String, default: '' }, // late | very_late, as it was when asked
    lateMinutes: { type: Number, default: 0 },
    deduction: { type: Number, default: 0 },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    status: {
      type: String,
      enum: ['pending_manager', 'pending_owner', 'approved', 'rejected', 'cancelled'],
      default: 'pending_manager',
    },
    managerNote: { type: String, default: '', trim: true, maxlength: 300 },
    managerDecidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Objection', objectionSchema);