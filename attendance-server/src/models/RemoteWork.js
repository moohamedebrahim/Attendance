const mongoose = require('mongoose');

// A day the employee works outside the office: asked for in advance, approved by his manager or the owner,
// and closed with a proof of the work (a text, and a file if he has one) that the manager or the owner accepts.
const remoteWorkSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD"
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, default: '', trim: true, maxlength: 300 },

    // The proof of the work
    report: { type: String, default: '', trim: true, maxlength: 2000 }, // what he did that day
    reportAt: { type: Date, default: null },
    fileName: { type: String, default: '', maxlength: 100 },
    fileMime: { type: String, default: '' },
    fileSize: { type: Number, default: 0 },
    fileData: { type: Buffer, select: false },

    // The review of the proof: pending -> approved / rejected. A rejected proof makes the day an absence.
    reviewStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

remoteWorkSchema.index({ user: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('RemoteWork', remoteWorkSchema);