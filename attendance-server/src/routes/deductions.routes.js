const router = require('express').Router();
const { list, cancel } = require('../controllers/deductions.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth, requireRole('owner'));
router.get('/', list);
router.post('/:id/cancel', cancel);

module.exports = router;