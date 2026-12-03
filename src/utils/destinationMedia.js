'use strict';

// Shared media helpers for destinations.
//
// The photo catalogs (Vadodara + all-India) store photos as objects
// { url, caption, source, license, isCover }, but the original seed stored
// photos as plain URL strings (local asset paths). Both shapes must keep
// working: the API always *returns* objects, and writes accept either.

const FREE_LICENSE_HOSTS = ['wikimedia.org', 'commons.wikimedia.org', 'upload.wikimedia.org'];

// A photo/video is treated as freely licensed when it comes from Wikimedia
// Commons (the catalogs say so explicitly on the source line). Everything
// else — travel blogs, news sites, tourism boards — is 'unknown' until
// someone checks the source page and confirms the licence.
function licenseFor(url, source) {
  const haystack = `${url || ''} ${source || ''}`.toLowerCase();
  if (FREE_LICENSE_HOSTS.some((h) => haystack.includes(h))) return 'free';
  return 'unknown';
}

function isHttpUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const u = new URL(value.trim());
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.host.length > 0;
  } catch (_) {
    return false;
  }
}

// Normalize one photo (string or object) into the object shape.
// Returns null when the entry has no usable URL.
function normalizePhoto(entry) {
  if (typeof entry === 'string') {
    const url = entry.trim();
    if (!url) return null;
    return { url, caption: '', source: '', license: licenseFor(url, ''), isCover: false };
  }
  if (entry && typeof entry === 'object') {
    const url = typeof entry.url === 'string' ? entry.url.trim() : '';
    if (!url) return null;
    const photo = {
      url,
      caption: typeof entry.caption === 'string' ? entry.caption : '',
      source: typeof entry.source === 'string' ? entry.source : '',
      license:
        typeof entry.license === 'string' && entry.license
          ? entry.license
          : licenseFor(url, entry.source),
      isCover: entry.isCover === true,
    };
    // Kept through normalization so the Cloudinary migration (see
    // scripts/migrate-to-cloudinary.js) survives the pre-save hook:
    // originalUrl is the pre-migration source URL (rollback), and
    // cloudinaryPublicId is the Cloudinary asset id. Only stored when set,
    // so unmigrated photos keep their exact existing shape.
    if (typeof entry.originalUrl === 'string' && entry.originalUrl) {
      photo.originalUrl = entry.originalUrl;
    }
    if (typeof entry.cloudinaryPublicId === 'string' && entry.cloudinaryPublicId) {
      photo.cloudinaryPublicId = entry.cloudinaryPublicId;
    }
    return photo;
  }
  return null;
}

function normalizePhotoList(input) {
  if (input === undefined || input === null) return undefined;
  if (!Array.isArray(input)) throw new TypeError('photos must be an array');
  const out = [];
  for (const entry of input) {
    const photo = normalizePhoto(entry);
    if (photo) out.push(photo);
  }
  // Exactly one cover: the first photo, unless one is already flagged.
  if (out.length > 0 && !out.some((p) => p.isCover)) out[0].isCover = true;
  return out;
}

// Normalize one video entry. Returns null when there is no usable URL.
function normalizeVideo(entry) {
  if (typeof entry === 'string') {
    const url = entry.trim();
    if (!url) return null;
    return { url, source: '', license: licenseFor(url, '') };
  }
  if (entry && typeof entry === 'object') {
    const url = typeof entry.url === 'string' ? entry.url.trim() : '';
    if (!url) return null;
    const video = {
      url,
      source: typeof entry.source === 'string' ? entry.source : '',
      license:
        typeof entry.license === 'string' && entry.license
          ? entry.license
          : licenseFor(url, entry.source),
    };
    // Preserved like the photo fields above (Cloudinary migration).
    if (typeof entry.originalUrl === 'string' && entry.originalUrl) {
      video.originalUrl = entry.originalUrl;
    }
    if (typeof entry.cloudinaryPublicId === 'string' && entry.cloudinaryPublicId) {
      video.cloudinaryPublicId = entry.cloudinaryPublicId;
    }
    return video;
  }
  return null;
}

function normalizeVideoList(input) {
  if (input === undefined || input === null) return undefined;
  if (!Array.isArray(input)) throw new TypeError('videos must be an array');
  const out = [];
  for (const entry of input) {
    const video = normalizeVideo(entry);
    if (video) out.push(video);
  }
  return out;
}

// A place is 'verified' only when EVERY photo and video is freely licensed.
// One unknown-licence photo keeps the whole place on 'needs-check', so the
// admin panel never shows a place as safe when part of its media is not.
function computeLicenseStatus(photos, videos) {
  const media = [...(photos || []), ...(videos || [])];
  if (media.length === 0) return 'needs-check';
  return media.every((m) => m.license === 'free') ? 'verified' : 'needs-check';
}

module.exports = {
  licenseFor,
  isHttpUrl,
  normalizePhoto,
  normalizePhotoList,
  normalizeVideo,
  normalizeVideoList,
  computeLicenseStatus,
};
