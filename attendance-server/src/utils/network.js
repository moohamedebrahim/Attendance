const CompanySetting = require('../models/CompanySetting');

// The visitor's address, tidied: "::ffff:1.2.3.4" -> "1.2.3.4", "::1" -> "127.0.0.1"
function clientIp(req) {
  let ip = req.ip || (req.socket && req.socket.remoteAddress) || '';
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1') ip = '127.0.0.1';
  return ip;
}

// "192.168.1.*" matches the whole range; anything else must match exactly
function matches(ip, entry) {
  if (entry.endsWith('*')) return ip.startsWith(entry.slice(0, -1));
  return ip === entry;
}

async function getNetworkSetting() {
  const s = await CompanySetting.findOne({ key: 'company' });
  return { enabled: s ? s.networkEnabled : false, allowed: s ? s.allowedIps : [] };
}

// true when the person may check in from where they are
async function networkAllows(req) {
  const s = await getNetworkSetting();
  if (!s.enabled || s.allowed.length === 0) return true;
  const ip = clientIp(req);
  return s.allowed.some((entry) => matches(ip, entry));
}

module.exports = { clientIp, getNetworkSetting, networkAllows };