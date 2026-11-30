const mongoose = require('mongoose');

// One decision about one "very late" or "absent" day.
// The owner writes the final amount. The department manager can write an opinion first (optional),
// and after the decision he can ask for a change (the owner accepts or rejects it).
const personNote = {
  amount: { type: Number, min: 0 },
  note: { type: String, default: '', trim: true, maxlength: 300 },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  at: { type: Date },
};

const dayDecisionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD"
    kind: { type: String, enum: ['very_late', 'absent'], required: true },
    // The manager's opinion before the decision (optional)
    opinion: { type: new mongoose.Schema(personNote, { _id: false }), default: null },
    // The owner's final decision: the deduction in money (0 = forgiven)
    decision: {
      type: new mongoose.Schema(
        { ...personNote, forced: { type: Boolean, default: false } }, // forced: old decisions made without the manager opinion
        { _id: false }
      ),
      default: null,
    },
    // The manager asks the owner to change the decision (the decision stays valid until the owner answers)
    review: {
      type: new mongoose.Schema(
        {
          ...personNote, // amount = the amount the manager suggests, note = his reason, by = the manager
          status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
          ownerNote: { type: String, default: '', trim: true, maxlength: 300 },
          answeredAt: { type: Date },
        },
        { _id: false }
      ),
      default: null,
    },
  },
  { timestamps: true }
);

dayDecisionSchema.index({ user: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('DayDecision', dayDecisionSchema);