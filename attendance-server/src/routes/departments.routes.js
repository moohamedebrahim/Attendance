const router = require('express').Router();
const { list, create, update, remove } = require('../controllers/departments.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth, requireRole('owner')); // only the owner manages departments
router.get('/', list);
router.post('/', create);
router.patch('/:id', update);
router.delete('/:id', remove);

module.exports = router;