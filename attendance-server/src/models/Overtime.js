const mongoose = require('mongoose');

// One overtime session of one employee on one day
const overtimeSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD"
    until: { type: String, required: true }, // "HH:MM" the time he said he will stay until
    // active = running, ended = finished normally, timeout = cancelled because he did not confirm, cancelled = by management
    status: { type: String, enum: ['active', 'ended', 'timeout', 'cancelled'], default: 'active' },
    startAt: { type: Date, required: true }, // the end of his shift: overtime is counted from here
    lastConfirmedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    payableUntil: { type: Date, default: null }, // the overtime is paid until this moment
    minutes: { type: Number, default: 0 }, // the paid minutes (after rounding and the minimum)
    amount: { type: Number, default: 0 },
    adjustment: { type: mongoose.Schema.Types.ObjectId, ref: 'Adjustment', default: null }, // the bonus created for it
    warningSeenAt: { type: Date, default: null }, // the employee read the warning of a cancelled overtime
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

overtimeSchema.index({ user: 1, date: 1 }, { unique: true });
overtimeSchema.index({ status: 1 });

module.exports = mongoose.model('Overtime', overtimeSchema);