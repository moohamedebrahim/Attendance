const User = require('../models/User');
const Department = require('../models/Department');
const { verifyToken } = require('../utils/token');

// While a temporary password is in use, only these two calls are allowed
const ALLOWED_WHEN_MUST_CHANGE = new Set(['/api/auth/me', '/api/auth/change-password']);

// Protects a route: the request must carry a valid token
async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please log in first' });

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    return res.status(401).json({ error: 'Session expired, please log in again' });
  }

  try {
    const user = await User.findById(payload.sub);
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Account not found or disabled' });
    }
    // A token issued before the last password change is no longer valid
    if (user.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
      return res.status(401).json({ error: 'Session expired, please log in again' });
    }
    // After a reset the person must choose a new password before anything else
    if (user.mustChangePassword && !ALLOWED_WHEN_MUST_CHANGE.has(req.originalUrl.split('?')[0])) {
      return res.status(403).json({ error: 'You must change your password first' });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

// Use after requireAuth: requireRole('owner') or requireRole('owner', 'employee')
function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to do this' });
    }
    next();
  };
}

// Use after requireAuth: only a department manager gets through.
// "Manager" is not a stored role: it simply means a department points at this user.
// So the moment the owner changes a manager, it applies on the very next request.
async function requireManager(req, res, next) {
  try {
    const department = await Department.findOne({ manager: req.user._id });
    if (!department) {
      return res.status(403).json({ error: 'Only a department manager can do this' });
    }
    req.department = department;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { requireAuth, requireRole, requireManager };