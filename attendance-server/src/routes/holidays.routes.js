const router = require('express').Router();
const { list, create, createMany, remove } = require('../controllers/holidays.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth);

router.get('/', list);                                   // everyone
router.post('/', requireRole('owner'), create);          // owner only
router.post('/bulk', requireRole('owner'), createMany);  // owner only (a few days at once)
router.delete('/:id', requireRole('owner'), remove);

module.exports = router;