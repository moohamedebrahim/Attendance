const app = require('./app');
const connectDB = require('./config/db');
const { port } = require('./config/env');
const { loadRules } = require('./utils/rulesStore');
const { startAutoCheckout } = require('./utils/autoCheckout');
const { startOvertimeWatch } = require('./utils/overtime');

async function start() {
  try {
    await connectDB();
    await loadRules(); // the rules the owner saved replace the defaults
    app.listen(port, () => {
      console.log(`Server running on http://localhost:${port}`);
    });
    startAutoCheckout(); // closes the days of people who forgot to check out (when the owner turned it on)
    startOvertimeWatch(); // ends or cancels running overtime
  } catch (err) {
    console.error('Could not connect to the database:', err.message);
    process.exit(1);
  }
}

start();