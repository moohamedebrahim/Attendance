const router = require('express').Router();
const { create, mine, cancel, report, team, decide, review, file } = require('../controllers/remote.controller');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

// The employee
router.get('/mine', mine);
router.post('/', create);
router.post('/report', report);
router.post('/:id/cancel', cancel);

// The owner (everyone) and a department manager (his team): the controller checks which
router.get('/team', team);
router.post('/:id/decision', decide);
router.post('/:id/review', review);

// The file of a proof: the employee himself, his manager, or the owner
router.get('/:id/file', file);

module.exports = router;