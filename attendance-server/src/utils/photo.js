// Checks the photo the browser sends with a check-in: "data:image/jpeg;base64,...".
// Returns the JPEG bytes, or null when it is not a small, real JPEG.
const MAX_BYTES = 250 * 1024;

function parsePhoto(value) {
  if (typeof value !== 'string') return null;
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!m) return null;
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 100 || buf.length > MAX_BYTES) return null;
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null; // JPEG signature
  return buf;
}

module.exports = { parsePhoto, MAX_BYTES };