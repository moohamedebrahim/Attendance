const router = require('express').Router();
const { create, mine, cancel, list, teamList, decide } = require('../controllers/objections.controller');
const { requireAuth, requireRole, requireManager } = require('../middleware/auth');

router.use(requireAuth);

router.post('/', create);
router.get('/mine', mine);
router.post('/:id/cancel', cancel);

router.get('/team', requireManager, teamList);
router.get('/', requireRole('owner'), list);

// The controller checks whether the caller is the owner or the manager of that person
router.post('/:id/decision', decide);

module.exports = router;