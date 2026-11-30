const router = require('express').Router();
const { list, add, remove } = require('../controllers/notes.controller');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

// The owner and the manager of the employee's department: the controller checks which
router.get('/:userId', list);
router.post('/:userId', add);
router.delete('/:id', remove);

module.exports = router;