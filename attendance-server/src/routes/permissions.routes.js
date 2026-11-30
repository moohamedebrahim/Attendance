const router = require('express').Router();
const { create, mine, cancel, list, teamList, decide } = require('../controllers/permissions.controller');
const { requireAuth, requireRole, requireManager } = require('../middleware/auth');

router.use(requireAuth);

// Any logged-in user: my own requests
router.post('/', create);
router.get('/mine', mine);
router.post('/:id/cancel', cancel);

// Department managers: my team's requests
router.get('/team', requireManager, teamList);

// Owner only: everyone's requests
router.get('/', requireRole('owner'), list);

// Owner (any) or manager (own team): the controller checks which
router.post('/:id/decision', decide);

module.exports = router;