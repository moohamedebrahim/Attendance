const mongoose = require('mongoose');

// "I know and I agree" - one record per employee, written once and never changed or deleted.
const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, immutable: true },
  version: { type: Number, required: true, immutable: true },
  lang: { type: String, enum: ['ar', 'en'], required: true, immutable: true },
  text: { type: String, required: true, immutable: true }, // the exact words he accepted
  acceptedAt: { type: Date, default: Date.now, immutable: true },
  ip: { type: String, default: '', immutable: true },
  userAgent: { type: String, default: '', maxlength: 300, immutable: true },
});

const LOCKED = 'Photo consent records cannot be changed';

// Any attempt to change or remove a record is refused
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndReplace', 'replaceOne', 'findOneAndDelete', 'deleteMany']) {
  schema.pre(op, async function refuse() { throw new Error(LOCKED); });
}
schema.pre('deleteOne', { document: true, query: true }, async function refuse() { throw new Error(LOCKED); });
schema.pre('save', async function guard() { if (!this.isNew) throw new Error(LOCKED); });

module.exports = mongoose.model('PhotoConsent', schema);