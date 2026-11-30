const mongoose = require('mongoose');

// A manual bonus or deduction for one employee in one month.
// A manager proposes it (pending) and the owner decides; the owner's own entries are approved at once.
const adjustmentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: String, required: true }, // "YYYY-MM"
    type: { type: String, enum: ['bonus', 'deduction'], required: true },
    amount: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    point: { type: String, enum: ['green', 'red', 'black'], default: null }, // optional colored point that goes with it
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { timestamps: true }
);
adjustmentSchema.index({ user: 1, month: 1 });

module.exports = mongoose.model('Adjustment', adjustmentSchema);