const mongoose = require('mongoose');

// A permission = a few hours away on one day (arrive late, leave early, or go out in the middle)
const permissionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD"
    from: { type: String, required: true }, // "HH:MM"
    to: { type: String, required: true },   // "HH:MM"
    minutes: { type: Number, required: true },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'cancelled'],
      default: 'pending',
    },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

permissionSchema.index({ user: 1, date: 1 });

module.exports = mongoose.model('Permission', permissionSchema);