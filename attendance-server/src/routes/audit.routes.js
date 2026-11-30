const router = require('express').Router();
const { list } = require('../controllers/audit.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth, requireRole('owner')); // only the owner reads the log
router.get('/', list);

module.exports = router;