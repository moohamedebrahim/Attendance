const router = require('express').Router();
const c = require('../controllers/profile.controller');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);
router.get('/', c.get);
router.patch('/', c.update);
router.get('/of/:userId', c.getOf);
router.patch('/of/:userId', c.ownerSet);
router.post('/avatar', c.setAvatar);
router.delete('/avatar', c.removeAvatar);
router.get('/avatar/:userId', c.getAvatar);
router.get('/files', c.listFiles);
router.post('/files', c.addFile);
router.get('/files/:id', c.getFile);
router.delete('/files/:id', c.removeFile);

module.exports = router;