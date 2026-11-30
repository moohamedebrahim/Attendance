const router = require('express').Router();
const { list, create, update } = require('../controllers/users.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth, requireRole('owner')); // only the owner manages accounts
router.get('/', list);
router.post('/', create);
router.patch('/:id', update);

module.exports = router;