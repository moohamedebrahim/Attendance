const router = require('express').Router();
const { login, me, changePassword, resetPassword, logins, otpSend, otpVerify, setPassword } = require('../controllers/auth.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.post('/login', login);
// The owner locked out by wrong passwords: a code is sent to his email and typed here
router.post('/otp/send', otpSend);
router.post('/otp/verify', otpVerify);
router.get('/me', requireAuth, me);
router.post('/change-password', requireAuth, changePassword);
// Right after a correct emailed code: choose a new password without the old one
router.post('/set-password', requireAuth, setPassword);
// The owner (anybody) or a department manager (his own employees) - checked inside the controller
router.post('/reset-password/:id', requireAuth, resetPassword);
// The sign-in history of a person: owner only
router.get('/logins/:id', requireAuth, requireRole('owner'), logins);

module.exports = router;