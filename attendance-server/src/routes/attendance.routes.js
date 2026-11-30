const router = require('express').Router();
const { checkIn, checkOut, today, month } = require('../controllers/attendance.controller');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth); // every attendance route needs a logged-in user
router.post('/check-in', checkIn);
router.post('/check-out', checkOut);
router.get('/today', today);
router.get('/month', month);

module.exports = router;