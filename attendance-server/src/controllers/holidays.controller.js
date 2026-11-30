const Holiday = require('../models/Holiday');
const { isValidDateKey } = require('../utils/leaves');
const { dateKey } = require('../utils/time');
const { audit } = require('../utils/audit');
const { isClosed, CLOSED_MESSAGE } = require('../utils/monthLock');

const isId = (x) => typeof x === 'string' && /^[a-f\d]{24}$/i.test(x);
const publicHoliday = (h) => ({ id: h._id, date: h.date, name: h.name });
const MAX_BULK = 40;

// A holiday changes the day (and the pay) of its month, so a closed month cannot be touched
async function closedAmong(dates) {
  for (const m of new Set(dates.map((d) => d.slice(0, 7)))) {
    if (await isClosed(m)) return m;
  }
  return null;
}

// GET /api/holidays?year=2026  -> everyone can see the holidays
async function list(req, res, next) {
  try {
    const year = req.query.year === undefined ? dateKey().slice(0, 4) : req.query.year;
    if (!/^\d{4}$/.test(year)) return res.status(400).json({ error: 'year must look like 2026' });
    const items = await Holiday.find({ date: { $gte: `${year}-01-01`, $lte: `${year}-12-31` } }).sort({ date: 1 });
    res.json({ year, holidays: items.map(publicHoliday) });
  } catch (err) {
    next(err);
  }
}

// POST /api/holidays  { date, name }  (owner)
async function create(req, res, next) {
  try {
    const b = req.body || {};
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (!isValidDateKey(b.date)) return res.status(400).json({ error: 'Date must look like 2026-10-25' });
    if (name.length < 2) return res.status(400).json({ error: 'Please write the holiday name' });
    if (name.length > 100) return res.status(400).json({ error: 'Name is too long (100 characters max)' });
    if (await closedAmong([b.date])) return res.status(409).json({ error: CLOSED_MESSAGE });
    try {
      const h = await Holiday.create({ date: b.date, name });
      await audit(req, 'holiday.create', `Added holiday ${h.name} on ${h.date}`);
      res.status(201).json({ holiday: publicHoliday(h) });
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'There is already a holiday on that date' });
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

// POST /api/holidays/bulk  { items: [{ date, name }] }  (owner)
// Adds many days at once (a holiday of several days, or the fixed holidays of a year).
// Days that already have a holiday are skipped.
async function createMany(req, res, next) {
  try {
    const items = req.body && req.body.items;
    if (!Array.isArray(items) || items.length === 0 || items.length > MAX_BULK) {
      return res.status(400).json({ error: `Send from 1 to ${MAX_BULK} days` });
    }
    const clean = [];
    for (const x of items) {
      const name = x && typeof x.name === 'string' ? x.name.trim() : '';
      if (!x || !isValidDateKey(x.date)) return res.status(400).json({ error: 'Date must look like 2026-10-25' });
      if (name.length < 2 || name.length > 100) return res.status(400).json({ error: 'The holiday name must be from 2 to 100 characters' });
      clean.push({ date: x.date, name });
    }
    if (await closedAmong(clean.map((x) => x.date))) return res.status(409).json({ error: CLOSED_MESSAGE });

    const have = new Set((await Holiday.find({ date: { $in: clean.map((x) => x.date) } })).map((h) => h.date));
    const seen = new Set();
    const fresh = clean.filter((x) => {
      if (have.has(x.date) || seen.has(x.date)) return false;
      seen.add(x.date);
      return true;
    });
    if (fresh.length > 0) {
      await Holiday.insertMany(fresh, { ordered: false });
      await audit(req, 'holiday.create', `Added ${fresh.length} holiday day(s): ${fresh.map((x) => `${x.name} ${x.date}`).join(', ').slice(0, 300)}`);
    }
    res.status(201).json({ added: fresh.length, skipped: clean.length - fresh.length });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/holidays/:id  (owner)
async function remove(req, res, next) {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ error: 'Invalid holiday id' });
    const h = await Holiday.findById(req.params.id);
    if (!h) return res.status(404).json({ error: 'Holiday not found' });
    if (await closedAmong([h.date])) return res.status(409).json({ error: CLOSED_MESSAGE });
    await h.deleteOne();
    await audit(req, 'holiday.delete', `Removed holiday ${h.name} on ${h.date}`);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { list, create, createMany, remove };