const CompanySetting = require('../models/CompanySetting');
const { clientIp, getNetworkSetting } = require('../utils/network');
const rulesStore = require('../utils/rulesStore');
const { getFeatures } = require('../utils/features');
const { audit } = require('../utils/audit');

const FEATURE_KEYS = [
  'requirePhoto',
  'autoCheckout',
  'overtime',
  'managerCanCorrect',
  'managerCanAskBonus',
  'managerCanDecideLeaves',
  'managerCanDecidePermissions',
  'managerCanAdjust',
];

// GET /api/settings/network -> the switch, the allowed addresses, and the address this request came from
async function getNetwork(req, res, next) {
  try {
    const s = await getNetworkSetting();
    res.json({ enabled: s.enabled, allowed: s.allowed, yourIp: clientIp(req) });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/settings/network   { enabled, allowed: ["192.168.1.*", "41.33.10.5"] }
async function saveNetwork(req, res, next) {
  try {
    const { enabled, allowed } = req.body || {};
    if (!Array.isArray(allowed) || allowed.length > 50) {
      return res.status(400).json({ error: 'Allowed addresses must be a list' });
    }
    const list = [...new Set(allowed.map((x) => String(x).trim()).filter(Boolean))];
    if (list.some((x) => x.length > 45 || !/^[0-9a-fA-F:.]+\*?$/.test(x))) {
      return res.status(400).json({ error: 'One of the addresses is not valid' });
    }
    if (enabled && list.length === 0) {
      return res.status(400).json({ error: 'Add at least one address before turning this on' });
    }

    await CompanySetting.findOneAndUpdate(
      { key: 'company' },
      { networkEnabled: Boolean(enabled), allowedIps: list },
      { upsert: true }
    );
    res.json({ enabled: Boolean(enabled), allowed: list, yourIp: clientIp(req) });
  } catch (err) {
    next(err);
  }
}

// GET /api/settings/rules -> the rules in force now, and the defaults (for the "restore" button)
async function getRules(req, res, next) {
  try {
    res.json({ rules: rulesStore.current(), defaults: rulesStore.defaults() });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/settings/rules   { rules: {...} }
async function saveRules(req, res, next) {
  try {
    const result = rulesStore.validate(req.body && req.body.rules);
    if (result.error) return res.status(400).json({ error: result.error });

    await CompanySetting.findOneAndUpdate({ key: 'company' }, { rules: result.values }, { upsert: true });
    rulesStore.apply(result.values);
    await audit(req, 'settings.rules', 'Changed the attendance rules');
    res.json({ rules: rulesStore.current(), defaults: rulesStore.defaults() });
  } catch (err) {
    next(err);
  }
}

// GET /api/settings/features -> the optional features and manager permissions
async function getFeaturesRoute(req, res, next) {
  try {
    res.json(await getFeatures());
  } catch (err) {
    next(err);
  }
}

// PATCH /api/settings/features   { requirePhoto?, autoCheckout?, overtime?, managerCanCorrect?, ... }
async function saveFeatures(req, res, next) {
  try {
    const body = req.body || {};
    const changes = {};
    for (const key of FEATURE_KEYS) {
      if (body[key] === undefined) continue;
      if (typeof body[key] !== 'boolean') return res.status(400).json({ error: `${key} must be true or false` });
      changes[key] = body[key];
    }
    if (Object.keys(changes).length === 0) return res.status(400).json({ error: 'Nothing to change' });

    await CompanySetting.findOneAndUpdate({ key: 'company' }, changes, { upsert: true });
    res.json(await getFeatures());
  } catch (err) {
    next(err);
  }
}

module.exports = { getNetwork, saveNetwork, getRules, saveRules, getFeaturesRoute, saveFeatures };