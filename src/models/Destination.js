'use strict';

const mongoose = require('mongoose');
const { normalizePhotoList, normalizeVideoList } = require('../utils/destinationMedia');

const videoSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, trim: true },
    source: { type: String, default: '', trim: true },
    license: { type: String, default: 'unknown', trim: true },
    // Set by scripts/migrate-to-cloudinary.js: originalUrl is the
    // pre-migration source URL (rollback), cloudinaryPublicId the asset id.
    originalUrl: { type: String, default: '', trim: true },
    cloudinaryPublicId: { type: String, default: '', trim: true },
  },
  { _id: false }
);

// Photos are stored as objects { url, caption, source, license, isCover },
// but the original seed stored plain URL strings. Mongoose 8 casts a stored
// string against a subdocument schema into garbage (character-indexed keys)
// instead of failing, so photos stay a Mixed array with a validator, and
// normalization happens explicitly: pre-save converts strings to objects,
// and the JSON transform converts them on every read. The API therefore
// always returns photo objects, whatever the stored shape.
function photosValidator(arr) {
  if (!Array.isArray(arr)) return false;
  return arr.every(
    (p) =>
      typeof p === 'string' ||
      (p && typeof p === 'object' && typeof p.url === 'string' && p.url.trim().length > 0)
  );
}

function normalizeForOutput(doc, ret) {
  if (Array.isArray(ret.photos)) {
    try {
      ret.photos = normalizePhotoList(ret.photos) || [];
    } catch (_) {
      ret.photos = [];
    }
  }
  if (Array.isArray(ret.videos)) {
    try {
      ret.videos = normalizeVideoList(ret.videos) || [];
    } catch (_) {
      ret.videos = [];
    }
  }
  return ret;
}

const destinationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    category: { type: String, required: true, trim: true },
    city: { type: String, default: 'Vadodara', trim: true },
    state: { type: String, default: '', trim: true },
    rating: { type: Number, default: null, min: 0, max: 5 },
    description: { type: String, required: true },
    entryFeeText: { type: String, default: '' },
    feeVerified: { type: Boolean, default: false },
    hoursText: { type: String, default: '' },
    closedDay: { type: String, default: '' },
    bestSeason: { type: String, default: '' },
    idealDuration: { type: String, default: '' },
    distanceFromStationKm: { type: Number, default: null },
    distanceText: { type: String, default: '' },
    howToReach: { type: String, default: '' },
    highlights: { type: [String], default: [] },
    photos: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
      validate: {
        validator: photosValidator,
        message: 'photos must be URL strings or photo objects with a url',
      },
    },
    videos: { type: [videoSchema], default: [] },
    licenseStatus: {
      type: String,
      enum: ['verified', 'needs-check'],
      default: 'needs-check',
    },
    status: {
      type: String,
      enum: ['open', 'verify-status', 'exterior-only', 'heritage-note', 'closed'],
      default: 'open',
    },
  },
  { timestamps: true }
);

destinationSchema.set('toJSON', { transform: normalizeForOutput });
destinationSchema.set('toObject', { transform: normalizeForOutput });

// Migrate legacy string photos to objects on save.
destinationSchema.pre('save', function normalizePhotosOnSave(next) {
  try {
    if (Array.isArray(this.photos)) {
      const normalized = normalizePhotoList(this.photos);
      if (normalized !== undefined) this.photos = normalized;
    }
    if (Array.isArray(this.videos)) {
      const normalized = normalizeVideoList(this.videos);
      if (normalized !== undefined) this.videos = normalized;
    }
    next();
  } catch (err) {
    next(err);
  }
});

module.exports = mongoose.model('Destination', destinationSchema);
