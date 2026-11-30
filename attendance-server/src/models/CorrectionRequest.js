const mongoose = require('mongoose');

// An employee asks to fix one of his days (forgot to check in, was away from the office...).
// Nothing changes in the attendance until the owner or his manager approves.
const correctionRequestSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD"
    checkIn: { type: String, required: true }, // "HH:mm"
    checkOut: { type: String, default: '' }, // "HH:mm" or empty
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, default: '', trim: true, maxlength: 300 },
    userSeenAt: { type: Date, default: null }, // when the employee saw the decision
  },
  { timestamps: true }
);

correctionRequestSchema.index({ user: 1, status: 1, createdAt: -1 });
correctionRequestSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('CorrectionRequest', correctionRequestSchema);