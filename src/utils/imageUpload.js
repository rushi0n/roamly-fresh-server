'use strict';

// Device-photo uploads, shared by stories and posts: a photo picked from
// the device / taken with the camera is sent as a base64 data URI in
// `mediaData` (max 2MB decoded — no Cloudinary, no keys, no external
// upload service; the image lives on the document itself and is served
// back as a data URI the app renders directly).
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2MB decoded image
const MAX_DATA_URI_CHARS = 3000000; // ~2MB image as base64 + prefix

const UPLOAD_ERROR =
  'That photo could not be used — send a JPEG, PNG, WebP or GIF image no larger than 2MB';

// Validate a `data:image/...;base64,...` upload. Returns null when it
// is not a real image (wrong type, bad base64, over the size cap, or
// bytes that are not a JPEG/PNG/WebP/GIF) — the caller turns that
// into a friendly 400. A valid image returns its mime + byte size.
function parseDataImageUri(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s || s.length > MAX_DATA_URI_CHARS) return null;
  const m = s.match(/^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  let buf;
  try {
    buf = Buffer.from(m[2], 'base64');
  } catch (_) {
    return null;
  }
  if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) return null;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isGif = buf.slice(0, 3).toString('ascii') === 'GIF';
  const isWebp =
    buf.slice(0, 4).toString('ascii') === 'RIFF' &&
    buf.slice(8, 12).toString('ascii') === 'WEBP';
  if (!(isJpeg || isPng || isGif || isWebp)) return null;
  return { mime: m[1], bytes: buf.length };
}

module.exports = { MAX_UPLOAD_BYTES, MAX_DATA_URI_CHARS, UPLOAD_ERROR, parseDataImageUri };
