const mongoose = require('mongoose');

// A saved picture of the payroll of one month, taken when the owner closes it.
const rowSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: String,
    department: String,
    departmentId: String,
    base: Number, // the part of the salary that month pays (less than the full salary for a part month)
    fullBase: Number, // the full monthly salary at the time of closing
    bonuses: Number,
    deductions: Number, // already includes carryIn
    carryIn: Number, // what he still owed from the month before
    installments: Number,
    unpaid: Number, // deductions the salary could not cover: carried to the next month
    net: Number,
  },
  { _id: false }
);

const monthCloseSchema = new mongoose.Schema(
  {
    month: { type: String, required: true, unique: true }, // "YYYY-MM"
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    closedAt: { type: Date, default: Date.now },
    rows: [rowSchema],
    totals: {
      base: Number,
      bonuses: Number,
      deductions: Number,
      installments: Number,
      unpaid: Number,
      net: Number,
    },
    // The deduction and bonus details of that month (null in snapshots taken before this field existed)
    breakdown: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('MonthClose', monthCloseSchema);