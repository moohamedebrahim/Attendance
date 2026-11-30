const express = require('express');
const { requireAuth } = require('../middleware/auth');
const sections = require('../controllers/profileSections.controller');

const router = express.Router();

router.use(requireAuth);
router.get('/:userId', sections.list);
router.post('/', sections.add);
router.patch('/:id', sections.update);
router.delete('/:id', sections.remove);

module.exports = router;