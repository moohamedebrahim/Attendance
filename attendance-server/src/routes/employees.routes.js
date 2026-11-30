const router = require('express').Router();
const { profile, purgeCheck, exportData, purge } = require('../controllers/employees.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth, requireRole('owner'));
router.get('/:id/profile', profile);
// Deleting everything about an employee who left
router.get('/:id/purge-check', purgeCheck);
router.get('/:id/export', exportData);
router.post('/:id/purge', purge);

module.exports = router;