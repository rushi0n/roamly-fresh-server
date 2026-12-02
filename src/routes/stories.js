'use strict';

// Stories: photo stories with a user-chosen lifetime — 24h (default),
// 48h, or 7 days. Media comes from one of three places: a bundled
// destination-asset path (assets/...), a pasted http(s) image URL, or
// a photo picked from the device / taken with the camera, sent as a
// base64 data URI in `mediaData` (max 2MB decoded — no Cloudinary,
// no keys, no external upload service; the image lives on the story
// itself and is served back in the feed/viewer as a data URI).
const express = require('express');
const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const { asyncHandler, ok } = require('../utils/helpers');
const { auth } = require('../middleware/auth');
const Story = require('../models/Story');
const User = require('../models/User');
const Follow = require('../models/Follow');

const router = express.Router();

const STORY_DURATIONS_HOURS = [24, 48, 168]; // 24h, 48h, 7 days
const FEED_LIMIT = 100;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2MB decoded image
const MAX_DATA_URI_CHARS = 3000000; // ~2MB image as base64 + prefix

function isValidImageUrl(v) {
  if (typeof v !== 'string') return false;
  const s = v.trim();
  if (!s) return false;
  return s.startsWith('assets/') || /^https?:\/\/.+/.test(s);
}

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

async function resolveUser(identifier) {
  if (mongoose.Types.ObjectId.isValid(identifier)) {
    const byId = await User.findById(identifier);
    if (byId) return byId;
  }
  return User.findOne({ username: String(identifier).toLowerCase() });
}

// POST /stories — auth. Body {imageUrl?, mediaData?, caption?,
// durationHours?}. Exactly one of imageUrl (bundled assets/... path
// or http(s) URL) or mediaData (data:image/...;base64 upload, max
// 2MB) is required. durationHours is 24 (default), 48 or 168;
// expiresAt = createdAt + the chosen duration. 201.
router.post(
  '/',
  auth,
  asyncHandler(async (req, res) => {
    const { imageUrl, mediaData, caption, durationHours } = req.body || {};
    let upload = null;
    if (mediaData !== undefined && mediaData !== null && mediaData !== '') {
      upload = parseDataImageUri(mediaData);
      if (!upload) {
        throw new ApiError(
          400,
          'VALIDATION_ERROR',
          'That photo could not be used — send a JPEG, PNG, WebP or GIF image no larger than 2MB'
        );
      }
    }
    if (!upload && !isValidImageUrl(imageUrl)) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'imageUrl is required and must be a bundled assets/... path or an http(s) image URL (or send the photo as mediaData)'
      );
    }
    if (caption !== undefined && String(caption).length > 300) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'caption must be at most 300 characters');
    }
    const hours = durationHours === undefined ? 24 : durationHours;
    if (!STORY_DURATIONS_HOURS.includes(hours)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'durationHours must be one of 24, 48, 168');
    }
    const story = await Story.create({
      user: req.user._id,
      imageUrl: upload ? '' : String(imageUrl).trim(),
      mediaData: upload ? String(mediaData).trim() : '',
      caption: caption ? String(caption).trim() : '',
      expiresAt: new Date(Date.now() + hours * 60 * 60 * 1000),
    });
    await story.populate('user', 'name username avatarUrl');
    return ok(res, story.toPublicJSON(), 201);
  })
);

// GET /stories/feed — auth. Unexpired stories from people I follow plus
// my own, grouped by user; groups ordered by each group's newest story
// (newest first). Response: [{user, stories: [story, ...]}, ...].
router.get(
  '/feed',
  auth,
  asyncHandler(async (req, res) => {
    const follows = await Follow.find({ follower: req.user._id }).select('following');
    const authors = [req.user._id, ...follows.map((f) => f.following)];
    const stories = await Story.find({
      user: { $in: authors },
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: -1 })
      .limit(FEED_LIMIT)
      .populate('user', 'name username avatarUrl');
    // Stories arrive newest-first, so groups form in newest-first order.
    const groups = [];
    const byUser = new Map();
    for (const s of stories) {
      const key = s.user._id.toString();
      let group = byUser.get(key);
      if (!group) {
        group = { user: s.toPublicJSON().user, stories: [] };
        byUser.set(key, group);
        groups.push(group);
      }
      group.stories.push(s.toPublicJSON());
    }
    return ok(res, groups);
  })
);

// GET /stories/:userId — auth. One user's unexpired stories, newest first.
// :userId is a user id or a username.
router.get(
  '/:userId',
  auth,
  asyncHandler(async (req, res) => {
    const user = await resolveUser(req.params.userId);
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');
    const stories = await Story.find({
      user: user._id,
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: -1 })
      .populate('user', 'name username avatarUrl');
    return ok(res, stories.map((s) => s.toPublicJSON()));
  })
);

// DELETE /stories/:id — owner or admin.
router.delete(
  '/:id',
  auth,
  asyncHandler(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new ApiError(404, 'NOT_FOUND', 'Story not found');
    }
    const story = await Story.findById(req.params.id);
    if (!story) throw new ApiError(404, 'NOT_FOUND', 'Story not found');
    const isOwner = story.user.equals(req.user._id);
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      throw new ApiError(403, 'FORBIDDEN', 'Only the story author or an admin can delete it');
    }
    await story.deleteOne();
    return ok(res, { message: 'Story deleted' });
  })
);

module.exports = router;
