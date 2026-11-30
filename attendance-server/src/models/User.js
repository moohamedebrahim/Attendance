const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^\S+@\S+\.\S+$/,
    },
    // select: false -> the hash is never returned unless we ask for it explicitly
    passwordHash: { type: String, required: true, select: false },
    // Tokens issued before this moment are rejected (set when the password changes or is reset)
    passwordChangedAt: { type: Date, default: null },
    // True after a reset: the person must choose a new password before using anything else
    mustChangePassword: { type: Boolean, default: false },
    // After the owner signed in with an emailed code he may choose a new password without the old one until this moment
    otpResetUntil: { type: Date, default: null },
    role: { type: String, enum: ['owner', 'employee'], default: 'employee' },
    shiftStart: { type: String, default: '09:00' },
    shiftEnd: { type: String, default: '17:00' },
    weeklyOff: { type: [Number], default: [5, 6] }, // 0 = Sunday ... 6 = Saturday
    department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
    annualLeaveDays: { type: Number, default: null, min: 0, max: 365 }, // null = the company default in rules.js
    phone: { type: String, default: '', trim: true, maxlength: 20 },
    baseSalary: { type: Number, default: 0, min: 0, max: 10000000 }, // set by the owner
    notificationsSeenAt: { type: Date, default: null }, // decisions older than this were already seen
    isActive: { type: Boolean, default: true },
    deactivatedAt: { type: Date, default: null }, // when the account was switched off (used to pay a part of the last month)
  },
  { timestamps: true }
);

// Remember the moment an account is switched off (and clear it when it is switched on again)
userSchema.pre('save', async function stamp() {
  if (!this.isNew && this.isModified('isActive')) this.deactivatedAt = this.isActive ? null : new Date();
});
function stampUpdate() {
  const u = this.getUpdate() || {};
  const set = u.$set || u;
  if (set.isActive === false) this.set({ deactivatedAt: new Date() });
  else if (set.isActive === true) this.set({ deactivatedAt: null });
}
userSchema.pre('findOneAndUpdate', stampUpdate);
userSchema.pre('updateOne', stampUpdate);

// The salaries are also kept in memory (utils/salaries.js) because the month calculation is not async.
// Every way of saving a user refreshes that memory. It is required here, not at the top, to avoid a loop.
const salaries = () => require('../utils/salaries');
userSchema.post('save', (doc) => salaries().put(doc._id, doc.baseSalary));
userSchema.post('findOneAndUpdate', (doc) => { if (doc) salaries().put(doc._id, doc.baseSalary); });
userSchema.post('updateOne', async function refresh() {
  const doc = await this.model.findOne(this.getFilter()).select('baseSalary');
  if (doc) salaries().put(doc._id, doc.baseSalary);
});

module.exports = mongoose.model('User', userSchema);