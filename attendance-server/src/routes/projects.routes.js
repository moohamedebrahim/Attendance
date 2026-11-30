const express = require('express');
const { requireAuth } = require('../middleware/auth');
const projects = require('../controllers/projects.controller');

const router = express.Router();

router.use(requireAuth);
router.get('/:userId', projects.list);
router.post('/', projects.add);
router.patch('/:id', projects.update);
router.delete('/:id', projects.remove);

module.exports = router;