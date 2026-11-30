const mongoose = require('mongoose');

// A salary advance. After the owner approves it, an equal part is taken from the salary each month.
const loanSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true, min: 1 },
    months: { type: Number, required: true, min: 1, max: 24 },
    monthlyAmount: { type: Number, required: true, min: 1 }, // rounded up; the last month takes the rest
    reason: { type: String, default: '', trim: true, maxlength: 300 },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
    startMonth: { type: String, default: null }, // first month the installment is taken, "YYYY-MM"
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Loan', loanSchema);