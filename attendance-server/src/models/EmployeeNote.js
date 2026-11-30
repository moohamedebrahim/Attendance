const mongoose = require('mongoose');

// A private note about an employee, written by the owner or by the manager of his department.
// The employee himself never sees it.
const schema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ['note', 'warning', 'praise'], default: 'note' },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('EmployeeNote', schema);