const router = require('express').Router();
const { create, list, cancel, decide } = require('../controllers/adjustments.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth);

// Managers and the owner (the controller checks who may touch whom)
router.post('/', create);
router.get('/', list);
router.post('/:id/cancel', cancel);

// Owner only
router.post('/:id/decision', requireRole('owner'), decide);

module.exports = router;