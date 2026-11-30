const router = require('express').Router();
const c = require('../controllers/feedback.controller');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);
router.post('/', c.create);
router.get('/mine', c.mine);
router.post('/seen', c.seen);
router.get('/inbox', c.inbox);
router.get('/counts', c.counts);
router.post('/:id/read', c.read);
router.post('/:id/reply', c.reply);

module.exports = router;