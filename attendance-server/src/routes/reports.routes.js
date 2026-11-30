const router = require('express').Router();
const { monthSummary, userMonth, overview } = require('../controllers/reports.controller');
const { requireAuth, requireRole, requireManager } = require('../middleware/auth');

router.use(requireAuth);

// The department manager: the same reports, but only for his own department
router.get('/department/month', requireManager, monthSummary);
router.get('/department/users/:id/month', requireManager, userMonth);

// The owner: everyone
router.get('/overview', requireRole('owner'), overview);
router.get('/month', requireRole('owner'), monthSummary);
router.get('/users/:id/month', requireRole('owner'), userMonth);

module.exports = router;