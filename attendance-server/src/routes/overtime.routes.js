const router = require('express').Router();
const { mine, request, confirm, warningSeen, team, cancel } = require('../controllers/overtime.controller');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

// The employee
router.get('/mine', mine);
router.post('/', request);
router.post('/confirm', confirm);
router.post('/warning-seen', warningSeen);

// The owner (everyone) and a department manager (his team): the controller checks which
router.get('/team', team);
router.post('/:id/cancel', cancel);

module.exports = router;