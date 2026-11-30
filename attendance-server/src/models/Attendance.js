const mongoose = require('mongoose');
const Adjustment = require('../models/Adjustment');
const Rating = require('../models/Rating');

const attendanceSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD" in the company time zone
    checkIn: { type: Date, required: true },
    checkOut: { type: Date, default: null },
    status: { type: String, enum: ['on_time', 'late', 'very_late'], required: true },
    lateMinutes: { type: Number, default: 0 },
    earlyMinutes: { type: Number, default: 0 },
    workedMinutes: { type: Number, default: 0 },
    // True when the system closed the day because the employee did not check out
    autoCheckout: { type: Boolean, default: false },
    // Filled only when the owner or a manager fixed this day by hand
    correctedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    correctedAt: { type: Date, default: null },
    correctionReason: { type: String, default: '', trim: true, maxlength: 300 },
    // Set when the owner accepted an objection: the deduction of this day is cancelled
    deductionCancelled: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// One record per employee per day. The database itself blocks a second check-in.
attendanceSchema.index({ user: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('Attendance', attendanceSchema);