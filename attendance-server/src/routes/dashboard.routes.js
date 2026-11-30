const router = require('express').Router();
const { department, company, team } = require('../controllers/dashboard.controller');
const { requireAuth, requireRole, requireManager } = require('../middleware/auth');

router.use(requireAuth);
router.get('/department', requireManager, department);
router.get('/company', requireRole('owner'), company);
router.get('/team', requireRole('owner'), team);

module.exports = router;