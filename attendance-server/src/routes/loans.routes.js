const router = require('express').Router();
const { create, mine, cancel, list, decide } = require('../controllers/loans.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth);

router.post('/', create);
router.get('/mine', mine);
router.post('/:id/cancel', cancel);

// Owner only
router.get('/', requireRole('owner'), list);
router.post('/:id/decision', requireRole('owner'), decide);

module.exports = router;