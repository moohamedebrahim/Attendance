// Removes the test data left behind by scripts/smoke.mjs.
// Usage (from attendance-server):
//   node --env-file-if-exists=.env scripts/cleanup-smoke.js          -> only SHOWS what it would delete
//   node --env-file-if-exists=.env scripts/cleanup-smoke.js --yes    -> really deletes it
// It only touches: users with email smoke-*@example.com, departments named "Smoke Dept ...",
// holidays named "Smoke holiday ..." and the records that belong to those users.
// The audit log is never touched.
const mongoose = require('mongoose');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Holiday = require('../src/models/Holiday');
const Attendance = require('../src/models/Attendance');
const Leave = require('../src/models/Leave');
const Permission = require('../src/models/Permission');
const Rating = require('../src/models/Rating');

async function main() {
  const really = process.argv.includes('--yes');
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  console.log('Database:', mongoose.connection.name);

  const users = await User.find({ email: /^smoke-.+@example\.com$/i }).select('_id name email');
  const ids = users.map((u) => u._id);
  const depts = await Department.find({ name: /^Smoke Dept /i }).select('_id name');
  const holidays = await Holiday.find({ name: /^Smoke holiday /i }).select('_id date name');

  const counts = {
    attendance: await Attendance.countDocuments({ user: { $in: ids } }),
    leaves: await Leave.countDocuments({ user: { $in: ids } }),
    permissions: await Permission.countDocuments({ user: { $in: ids } }),
    ratings: await Rating.countDocuments({ $or: [{ employee: { $in: ids } }, { ratedBy: { $in: ids } }] }),
  };

  console.log(`\nUsers (${users.length}):`);
  users.forEach((u) => console.log('  -', u.name, '<' + u.email + '>'));
  console.log(`Departments (${depts.length}):`);
  depts.forEach((d) => console.log('  -', d.name));
  console.log(`Holidays (${holidays.length}):`);
  holidays.forEach((h) => console.log('  -', h.date, h.name));
  console.log('Related records:', JSON.stringify(counts));

  if (!really) {
    console.log('\nDry run only. Nothing was deleted. Run again with --yes to delete.');
  } else {
    await Attendance.deleteMany({ user: { $in: ids } });
    await Leave.deleteMany({ user: { $in: ids } });
    await Permission.deleteMany({ user: { $in: ids } });
    await Rating.deleteMany({ $or: [{ employee: { $in: ids } }, { ratedBy: { $in: ids } }] });
    await User.deleteMany({ _id: { $in: ids } });
    await Department.deleteMany({ _id: { $in: depts.map((d) => d._id) } });
    await Holiday.deleteMany({ _id: { $in: holidays.map((h) => h._id) } });
    console.log('\nDeleted.');
  }
  await mongoose.disconnect();
}

main().catch((e) => { console.error('Failed:', e.message); process.exit(1); });