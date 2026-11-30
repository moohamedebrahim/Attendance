const mongoose = require('mongoose');

// A project the employee worked on. He writes his own projects; the owner and his department manager only read them.
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    role: { type: String, default: '', trim: true, maxlength: 60 }, // what he did in the project
    status: { type: String, enum: ['ongoing', 'done'], default: 'ongoing' },
    startDate: { type: String, default: '' }, // YYYY-MM-DD, optional
    endDate: { type: String, default: '' }, // YYYY-MM-DD, only for a finished project
  },
  { timestamps: true }
);

module.exports = mongoose.model('Project', schema);