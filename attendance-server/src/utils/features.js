const CompanySetting = require('../models/CompanySetting');

// The optional features and manager permissions the owner chose. Manager permissions are on unless turned off.
async function getFeatures() {
  const s = await CompanySetting.findOne({ key: 'company' });
  const on = (key) => !s || s[key] !== false;
  return {
    requirePhoto: Boolean(s && s.requirePhoto),
    autoCheckout: Boolean(s && s.autoCheckout),
    overtime: Boolean(s && s.overtime),
    managerCanCorrect: on('managerCanCorrect'),
    managerCanAskBonus: on('managerCanAskBonus'),
    managerCanDecideLeaves: on('managerCanDecideLeaves'),
    managerCanDecidePermissions: on('managerCanDecidePermissions'),
    managerCanAdjust: on('managerCanAdjust'),
  };
}

module.exports = { getFeatures };