const router = require('express').Router();
const c = require('../controllers/consent.controller');
const { requireAuth } = require('../middleware/auth');

// No PATCH, PUT or DELETE on purpose: an accepted notice cannot be changed.
router.use(requireAuth);
router.get('/me', c.me);
router.post('/accept', c.accept);
router.get('/of/:userId', c.of);
router.get('/', c.list);

module.exports = router;