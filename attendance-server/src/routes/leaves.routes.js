const router = require('express').Router();
const { create, mine, balance, cancel, list, teamList, decide } = require('../controllers/leaves.controller');
const { requireAuth, requireRole, requireManager } = require('../middleware/auth');

router.use(requireAuth);

// Any logged-in user: my own requests
router.post('/', create);
router.get('/mine', mine);
router.get('/balance', balance);
router.post('/:id/cancel', cancel);

// Department managers: the requests of my team (must be before "/:id" style routes)
router.get('/team', requireManager, teamList);

// Owner only: see everyone's requests
router.get('/', requireRole('owner'), list);

// Owner (any request) or manager (short requests of his own team): the controller checks which
router.post('/:id/decision', decide);

module.exports = router;