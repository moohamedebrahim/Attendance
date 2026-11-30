const mongoose = require('mongoose');

// One rating per employee per month. The manager can change it until the owner decides on the bonus.
const ratingSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    ratedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: String, required: true }, // "YYYY-MM"
    stars: { type: Number, required: true, min: 1, max: 5 },
    reason: { type: String, required: true, trim: true, maxlength: 300 },

    // Bonus: 0 = none asked. The owner decides on every request.
    bonusAmount: { type: Number, default: 0, min: 0 },
    bonusStatus: { type: String, enum: ['none', 'pending', 'approved', 'rejected'], default: 'none' },
    bonusDecidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    bonusDecidedAt: { type: Date, default: null },
    bonusNote: { type: String, default: '', maxlength: 300 },
  },
  { timestamps: true }
);

ratingSchema.index({ employee: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('Rating', ratingSchema);