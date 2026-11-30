const PhotoConsent = require('../models/PhotoConsent');
const User = require('../models/User');
const { VERSION, TEXT } = require('../config/consentText');
const { audit } = require('../utils/audit');

const shape = (c) => ({
  acceptedAt: c.acceptedAt,
  version: c.version,
  lang: c.lang,
  text: c.text,
  ip: c.ip,
  userAgent: c.userAgent,
});

// GET /api/consent/me -> has he accepted, and the words he has to accept
async function me(req, res, next) {
  try {
    const c = await PhotoConsent.findOne({ user: req.user._id });
    res.json({ accepted: Boolean(c), acceptedAt: c ? c.acceptedAt : null, version: VERSION, text: TEXT });
  } catch (err) {
    next(err);
  }
}

// POST /api/consent/accept  { agree: true, lang }
// Written once. A second call changes nothing and returns the first record.
async function accept(req, res, next) {
  try {
    const b = req.body || {};
    if (b.agree !== true) return res.status(400).json({ error: 'You must tick "I know and I agree"' });
    const lang = b.lang === 'en' ? 'en' : 'ar';

    let c = await PhotoConsent.findOne({ user: req.user._id });
    if (!c) {
      try {
        c = await PhotoConsent.create({
          user: req.user._id,
          version: VERSION,
          lang,
          text: TEXT[lang], // the words come from the server, never from the browser
          ip: String(req.ip || '').slice(0, 64),
          userAgent: String(req.get('user-agent') || '').slice(0, 300),
        });
        await audit(req, 'consent.accept', `${req.user.name} accepted the photo notice (version ${VERSION})`);
      } catch (err) {
        if (err.code !== 11000) throw err;
        c = await PhotoConsent.findOne({ user: req.user._id }); // two taps at once
      }
    }
    res.status(201).json({ accepted: true, acceptedAt: c.acceptedAt });
  } catch (err) {
    next(err);
  }
}

// GET /api/consent/of/:userId -> the owner reads the saved record of one employee
async function of(req, res, next) {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ error: 'You do not have permission to do this' });
    if (!/^[a-f\d]{24}$/i.test(req.params.userId)) return res.status(400).json({ error: 'Invalid id' });
    const c = await PhotoConsent.findOne({ user: req.params.userId });
    res.json({ consent: c ? shape(c) : null });
  } catch (err) {
    next(err);
  }
}

// GET /api/consent -> the owner sees who accepted and who did not
async function list(req, res, next) {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ error: 'You do not have permission to do this' });
    const users = await User.find({ role: 'employee', isActive: true }).select('name');
    const all = await PhotoConsent.find({ user: { $in: users.map((u) => u._id) } });
    const byUser = new Map(all.map((c) => [String(c.user), c]));
    res.json({
      employees: users.map((u) => {
        const c = byUser.get(String(u._id));
        return { id: String(u._id), name: u.name, accepted: Boolean(c), acceptedAt: c ? c.acceptedAt : null };
      }),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { me, accept, of, list };