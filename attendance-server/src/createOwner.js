// Creates the first owner account on a real server. It never deletes anything.
// Usage:  npm run create-owner -- "Full Name" owner@company.com "a-strong-password"
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const v = require('./utils/validate');

async function run() {
  const [name, email, password] = process.argv.slice(2);
  const error = v.checkName(name) || v.checkEmail(email) || v.checkPassword(password);
  if (error) {
    console.error(error);
    console.error('Usage: npm run create-owner -- "Full Name" owner@company.com "a-strong-password"');
    process.exit(1);
  }

  await connectDB();
  await User.init();
  if (await User.findOne({ email: email.trim().toLowerCase() })) {
    console.error('This email already has an account. Nothing was changed.');
    await mongoose.disconnect();
    process.exit(1);
  }

  await User.create({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    passwordHash: await bcrypt.hash(password, 10),
    role: 'owner',
    weeklyOff: [],
  });
  console.log(`Owner created: ${email.trim().toLowerCase()}`);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Failed:', err.message);
  process.exit(1);
});