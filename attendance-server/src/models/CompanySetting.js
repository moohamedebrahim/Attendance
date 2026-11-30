const mongoose = require('mongoose');

// One row only (key "company"): the company-wide settings the owner can change
const schema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    networkEnabled: { type: Boolean, default: false },
    allowedIps: { type: [String], default: [] },
    // The attendance rules the owner edited. null = the defaults of config/rules.js
    rules: { type: mongoose.Schema.Types.Mixed, default: null },
    // Optional features
    requirePhoto: { type: Boolean, default: false }, // a check-in without a photo is refused
    autoCheckout: { type: Boolean, default: false }, // close the day of someone who forgot to check out
    overtime: { type: Boolean, default: false }, // employees can ask to stay after the shift and be paid for it
    // What department managers may do (the owner can always do everything)
    managerCanCorrect: { type: Boolean, default: true }, // fix the attendance of his team by hand
    managerCanAskBonus: { type: Boolean, default: true }, // ask for a bonus inside a rating
    managerCanDecideLeaves: { type: Boolean, default: true }, // approve or reject leaves of his team
    managerCanDecidePermissions: { type: Boolean, default: true }, // approve or reject permissions of his team
    managerCanAdjust: { type: Boolean, default: true }, // add a manual bonus or deduction for his team
    // Absence ratio (percent of the working days of the month so far) that suggests a notice / a warning. 0 = that level is off.
    warnNoticePercent: { type: Number, default: 15 },
    warnWarningPercent: { type: Number, default: 25 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CompanySetting', schema);