const mongoose = require('mongoose');
const { mongoUri } = require('./env');

async function connectDB() {
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
  console.log('Connected to database:', mongoose.connection.name);
}

module.exports = connectDB;