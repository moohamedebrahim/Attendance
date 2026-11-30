const rules = require('../config/rules');
const CompanySetting = require('../models/CompanySetting');

// A copy of the defaults, taken before anything is changed
const DEFAULTS = JSON.parse(JSON.stringify(rules));

// [min, max] of every whole-number rule the owner can edit
const NUMBERS = {
  graceMinutes: [0, 120],
  absentAfterMinutes: [1, 480],
  lateDeduction: [0, 100000],
  veryLateDeduction: [0, 100000],
  absentDeduction: [0, 100000],
  forgivenessPerMonth: [0, 31],
  earlyBonus: [0, 100000],
  earlyBonusMinutes: [0, 240],
  greensPerRed: [1, 50],
  greensPerBlack: [1, 50],
  maxBonus: [0, 1000000],
  managerLeaveMaxDays: [0, 30],
  annualLeaveDays: [0, 365],
  overtimeMinMinutes: [0, 480],
  overtimeMaxHours: [1, 8],
  overtimeRatePercent: [100, 500],
  overtimeGreenMinutes: [1, 480],
};

const isInt = (n) => typeof n === 'number' && Number.isInteger(n);

// Returns { error } or { values } (a clean copy of the editable rules)
// A rule that is missing (rules saved before it existed) takes its default value.
function validate(input) {
  if (!input || typeof input !== 'object') return { error: 'Rules are missing' };
  const values = {};

  for (const [key, [min, max]] of Object.entries(NUMBERS)) {
    const n = input[key] === undefined ? DEFAULTS[key] : input[key];
    if (!isInt(n) || n < min || n > max) return { error: `${key} must be a whole number from ${min} to ${max}` };
    values[key] = n;
  }
  if (values.absentAfterMinutes <= values.graceMinutes) {
    return { error: 'The very late limit must be bigger than the grace minutes' };
  }

  const lv = input.commitmentLevels;
  if (!lv || !isInt(lv.good) || !isInt(lv.average) || lv.good > 100 || lv.average < 0 || lv.good < lv.average) {
    return { error: 'Commitment levels are not valid' };
  }
  values.commitmentLevels = { good: lv.good, average: lv.average };

  const tiers = input.commitmentBonuses;
  if (!Array.isArray(tiers) || tiers.length > 6) return { error: 'Commitment bonus tiers are not valid' };
  const seen = new Set();
  const clean = [];
  for (const x of tiers) {
    if (!x || !isInt(x.min) || x.min < 1 || x.min > 100 || !isInt(x.amount) || x.amount < 0 || x.amount > 1000000 || seen.has(x.min)) {
      return { error: 'Commitment bonus tiers are not valid' };
    }
    seen.add(x.min);
    clean.push({ min: x.min, amount: x.amount });
  }
  values.commitmentBonuses = clean.sort((a, b) => b.min - a.min);
  return { values };
}

// Writes the values on the shared rules object, so every file that reads it sees them at once
function apply(values) {
  Object.assign(rules, values);
}

// The editable rules as they are right now
function current() {
  const out = {};
  for (const key of Object.keys(NUMBERS)) out[key] = rules[key];
  out.commitmentLevels = { ...rules.commitmentLevels };
  out.commitmentBonuses = (rules.commitmentBonuses || []).map((x) => ({ ...x }));
  return out;
}

function defaults() {
  const out = {};
  for (const key of Object.keys(NUMBERS)) out[key] = DEFAULTS[key];
  out.commitmentLevels = { ...DEFAULTS.commitmentLevels };
  out.commitmentBonuses = (DEFAULTS.commitmentBonuses || []).map((x) => ({ ...x }));
  return out;
}

// At start-up: use the saved rules if there are any
async function loadRules() {
  const s = await CompanySetting.findOne({ key: 'company' });
  if (s && s.rules) {
    const r = validate(s.rules);
    if (r.values) apply(r.values);
    else console.warn('Saved rules are not valid, the defaults are used:', r.error);
  }
}

module.exports = { validate, apply, current, defaults, loadRules };