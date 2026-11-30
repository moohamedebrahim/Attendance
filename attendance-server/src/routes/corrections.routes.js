const router = require('express').Router();
const c = require('../controllers/corrections.controller');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

// Owner (everyone) or department manager (own team): the controller checks which
router.get('/people', c.people);
router.post('/', c.create);

// People who checked in and never checked out: list them, and set their check-out
router.get('/forgotten', c.forgotten);
router.post('/forgotten/fix', c.fixForgotten);

// Requests: an employee sends them, the owner or his manager decides
router.get('/requests', c.listRequests);
router.post('/requests', c.createRequest);
router.get('/requests/mine', c.mineRequests);
router.get('/requests/counts', c.counts);
router.post('/requests/seen', c.seen);
router.post('/requests/:id/cancel', c.cancel);
router.post('/requests/:id/decide', c.decide);

module.exports = router;