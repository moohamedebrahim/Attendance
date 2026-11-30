const router = require('express').Router();
const { inbox, seen } = require('../controllers/inbox.controller');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);
router.get('/', inbox);
router.post('/seen', seen);

module.exports = router;