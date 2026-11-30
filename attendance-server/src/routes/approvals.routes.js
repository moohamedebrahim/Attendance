const router = require('express').Router();
const { overview } = require('../controllers/approvals.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth, requireRole('owner'));
router.get('/', overview);

module.exports = router;