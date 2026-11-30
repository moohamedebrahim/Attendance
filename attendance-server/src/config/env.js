const required = ['MONGO_URI', 'JWT_SECRET'];

for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing environment variable ${key}. Add it to the .env file.`);
  }
}

const isProd = process.env.NODE_ENV === 'production';

// A guessable secret lets anybody forge a login token, so production refuses a weak one
if (isProd && process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET is too short for production. Use at least 32 random characters.');
}

module.exports = {
  port: Number(process.env.PORT) || 3000,
  mongoUri: process.env.MONGO_URI,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  timezone: process.env.TIMEZONE || 'Africa/Cairo',
  isProd,
};