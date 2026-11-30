// A short readable name for the browser and system in a User-Agent header: "Chrome on Windows"
function deviceOf(userAgent) {
  const ua = String(userAgent || '');
  if (!ua) return '';

  let os = 'Unknown system';
  if (/iPhone|iPad|iPod/i.test(ua)) os = /iPad/i.test(ua) ? 'iPad' : 'iPhone';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'Mac';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Unknown browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Browser';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';

  return `${browser} on ${os}`;
}

module.exports = { deviceOf };