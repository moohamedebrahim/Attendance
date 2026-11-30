const router = require('express').Router();
const { get, review } = require('../controllers/photos.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth);
router.get('/:id', get);
router.post('/:id/review', requireRole('owner'), review);

module.exports = router;