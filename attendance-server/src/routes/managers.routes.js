const router = require('express').Router();
const { list, one } = require('../controllers/managers.controller');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);
router.get('/', list);
router.get('/:id', one);

module.exports = router;