const mongoose = require('mongoose');

// A company holiday: nobody works that day, so nobody is marked absent
const holidaySchema = new mongoose.Schema(
  {
    date: { type: String, required: true, unique: true }, // "YYYY-MM-DD"
    name: { type: String, required: true, trim: true, maxlength: 100 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Holiday', holidaySchema);