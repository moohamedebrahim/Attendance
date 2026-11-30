const router = require('express').Router();
const { rate, mine, team, list, decideBonus } = require('../controllers/ratings.controller');
const { requireAuth, requireRole, requireManager } = require('../middleware/auth');

router.use(requireAuth);

router.get('/mine', mine); // anyone: my own ratings
router.get('/team', requireManager, team); // managers: ratings in my department
router.post('/', rate); // owner or manager: the controller checks which person may be rated

// Owner only
router.get('/', requireRole('owner'), list);
router.post('/:id/bonus', requireRole('owner'), decideBonus);

module.exports = router;