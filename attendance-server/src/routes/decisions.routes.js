const router = require('express').Router();
const { pending, opinion, decide, review, answerReview } = require('../controllers/decisions.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

router.use(requireAuth);

// The owner sees every undecided day, a department manager sees his own team
router.get('/pending', pending);
// A department manager gives his opinion about a day of his team (optional, nobody waits for it)
router.post('/opinion', opinion);
// The owner decides the deduction: the decision is final at once
router.post('/decide', requireRole('owner'), decide);
// A department manager asks the owner to change a decision about his team
router.post('/review', review);
// The owner accepts or rejects that request
router.post('/review/answer', requireRole('owner'), answerReview);

module.exports = router;