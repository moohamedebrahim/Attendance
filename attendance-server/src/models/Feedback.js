const mongoose = require('mongoose');

const KINDS = ['complaint', 'problem', 'suggestion', 'other'];

const feedbackSchema = new mongoose.Schema(
  {
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
    kind: { type: String, enum: KINDS, required: true },
    subject: { type: String, required: true, trim: true, maxlength: 80 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    // 'manager' = the sender's department manager at the time he sent it; 'owner' = the owner
    to: { type: String, enum: ['manager', 'owner'], required: true },
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // the manager, when to = 'manager'
    status: { type: String, enum: ['new', 'read', 'replied'], default: 'new' },
    readAt: { type: Date, default: null },
    reply: { type: String, default: '', maxlength: 500 },
    repliedAt: { type: Date, default: null },
    repliedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    senderSeenAt: { type: Date, default: null }, // when the sender saw the reply
  },
  { timestamps: true }
);

feedbackSchema.index({ to: 1, status: 1, createdAt: -1 });
feedbackSchema.index({ recipient: 1, status: 1, createdAt: -1 });

const Feedback = mongoose.model('Feedback', feedbackSchema);
Feedback.KINDS = KINDS;
module.exports = Feedback;