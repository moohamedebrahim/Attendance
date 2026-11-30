const router = require('express').Router();
const { team } = require('../controllers/team.controller');
const { requireAuth, requireManager } = require('../middleware/auth');

router.use(requireAuth, requireManager); // only department managers
router.get('/', team);

module.exports = router;