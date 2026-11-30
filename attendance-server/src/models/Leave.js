const mongoose = require('mongoose');

const leaveSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    startDate: { type: String, required: true }, // "YYYY-MM-DD"
    endDate: { type: String, required: true },   // "YYYY-MM-DD" (same as startDate for one day)
    days: { type: Number, required: true },      // working days only (weekly days off are not counted)
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'cancelled'],
      default: 'pending',
    },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

leaveSchema.index({ user: 1, startDate: 1 });

module.exports = mongoose.model('Leave', leaveSchema);