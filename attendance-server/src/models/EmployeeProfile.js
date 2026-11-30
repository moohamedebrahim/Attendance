const mongoose = require('mongoose');

// Extra details about an employee. The employee writes most of them himself;
// companyId and hireDate are written by the owner only.
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    specialty: { type: String, default: '', trim: true, maxlength: 60 },
    address: { type: String, default: '', trim: true, maxlength: 120 },
    workDept: { type: String, default: '', trim: true, maxlength: 60 }, // the department he says he works in (free text)
    companyId: { type: String, default: '', trim: true, maxlength: 30 }, // set by the owner
    hireDate: { type: String, default: '' }, // YYYY-MM-DD, set by the owner
    hasAvatar: { type: Boolean, default: false },
    avatar: { type: Buffer, select: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('EmployeeProfile', schema);