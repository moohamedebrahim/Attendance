const MonthClose = require('../models/MonthClose');

// The message when someone tries to change a month the owner already closed
const CLOSED_MESSAGE = 'This month is already closed';

// true when the month "YYYY-MM" was closed by the owner
async function isClosed(month) {
  return Boolean(await MonthClose.exists({ month }));
}

// true when any month from the month of fromKey to the month of toKey ("YYYY-MM-DD") is closed
async function anyClosed(fromKey, toKey) {
  return Boolean(await MonthClose.exists({ month: { $gte: fromKey.slice(0, 7), $lte: toKey.slice(0, 7) } }));
}

module.exports = { isClosed, anyClosed, CLOSED_MESSAGE };