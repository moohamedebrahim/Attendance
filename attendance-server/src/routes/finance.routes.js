const router = require('express').Router();
const { me, cost, close, reopen, payslip } = require('../controllers/finance.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth);
router.get('/me', me);
router.get('/payslip', payslip);
router.get('/cost', requireRole('owner'), cost);
router.post('/close', requireRole('owner'), close);
router.post('/reopen', requireRole('owner'), reopen);

module.exports = router;