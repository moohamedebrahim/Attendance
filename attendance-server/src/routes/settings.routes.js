const router = require('express').Router();
const {
  getNetwork, saveNetwork, getRules, saveRules, getFeaturesRoute, saveFeatures,
} = require('../controllers/settings.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth, requireRole('owner')); // only the owner changes company settings
router.get('/network', getNetwork);
router.patch('/network', saveNetwork);
router.get('/rules', getRules);
router.patch('/rules', saveRules);
router.get('/features', getFeaturesRoute);
router.patch('/features', saveFeatures);

module.exports = router;