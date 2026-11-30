const jwt = require('jsonwebtoken');
const { jwtSecret, jwtExpiresIn } = require('../config/env');

// The algorithm is pinned so a token can never choose a weaker one
const ALGORITHM = 'HS256';

function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, jwtSecret, { algorithm: ALGORITHM, expiresIn: jwtExpiresIn });
}

function verifyToken(token) {
  return jwt.verify(token, jwtSecret, { algorithms: [ALGORITHM] });
}

module.exports = { signToken, verifyToken };