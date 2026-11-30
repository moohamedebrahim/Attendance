const router = require('express').Router();
const { requireAuth, requireRole } = require('../middleware/auth');
const { getSettings, saveSettings, proposals, send, mine, markSeen, forUser } = require('../controllers/warnings.controller');

router.use(requireAuth);

// the employee's own
router.get('/mine', mine);
router.post('/mine/seen', markSeen);

// the owner
router.get('/settings', requireRole('owner'), getSettings);
router.patch('/settings', requireRole('owner'), saveSettings);
router.get('/proposals', requireRole('owner'), proposals);
router.post('/', requireRole('owner'), send);

// the owner, or the manager of that employee's department (checked inside)
router.get('/user/:id', forUser);

module.exports = router;