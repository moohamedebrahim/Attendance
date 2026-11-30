const mongoose = require('mongoose');

// A notice (notice) or a warning (warning) sent by the owner to an employee about his absence in one month.
// One of each level per employee per month: the unique index below is the last line of defence.
const warningSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: String, required: true }, // "YYYY-MM"
    level: { type: String, enum: ['notice', 'warning'], required: true },
    percent: { type: Number, default: 0 }, // the absence ratio when it was sent
    absentDays: { type: Number, default: 0 },
    workDays: { type: Number, default: 0 },
    text: { type: String, required: true, trim: true, maxlength: 500 },
    sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    seenAt: { type: Date, default: null }, // when the employee opened it
  },
  { timestamps: true }
);

warningSchema.index({ user: 1, month: 1, level: 1 }, { unique: true });

module.exports = mongoose.model('Warning', warningSchema);