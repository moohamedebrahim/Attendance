// Creates demo accounts. WARNING: it deletes all existing users first.
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');

const PASSWORD = '123456';

async function seed() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED !== 'yes') {
    throw new Error('Seed deletes every user, so it is blocked in production. Use create-owner instead.');
  }
  await connectDB();
  await User.init(); // make sure the unique email index exists
  await User.deleteMany({});

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  await User.insertMany([
    { name: 'Owner', email: 'owner@company.com', passwordHash, role: 'owner' },
    { name: 'Ahmed Ali', email: 'ahmed@company.com', passwordHash, role: 'employee' },
    { name: 'Sara Mahmoud', email: 'sara@company.com', passwordHash, role: 'employee' },
  ]);

  console.log(`Users created. Password for all of them is ${PASSWORD}`);
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});