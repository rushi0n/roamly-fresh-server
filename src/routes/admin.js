'use strict';

const express = require('express');
const ApiError = require('../utils/ApiError');
const { asyncHandler, ok, parsePagination, paginationMeta } = require('../utils/helpers');
const { auth, requireAdmin } = require('../middleware/auth');
const User = require('../models/User');
const Post = require('../models/Post');
const Destination = require('../models/Destination');

const {
  normalizePhotoList,
  normalizeVideoList,
  computeLicenseStatus,
  isHttpUrl,
} = require('../utils/destinationMedia');

// Validate a photo/video list from the request body. Accepts plain URL
// strings or objects with a url; every URL must be http(s). Returns the
// normalized object list, or undefined when the field was absent.
function parseMediaField(body, field) {
  if (body[field] === undefined) return undefined;
  if (!Array.isArray(body[field])) {
    throw new ApiError(400, 'VALIDATION_ERROR', `${field} must be an array`);
  }
  const normalized =
    field === 'photos' ? normalizePhotoList(body[field]) : normalizeVideoList(body[field]);
  for (const item of normalized) {
    if (!isHttpUrl(item.url)) {
      throw new ApiError(400, 'VALIDATION_ERROR', `${field} URLs must be http(s) URLs`);
    }
  }
  return normalized;
}

function parseLicenseStatus(body) {
  if (body.licenseStatus === undefined) return undefined;
  if (!['verified', 'needs-check'].includes(body.licenseStatus)) {
    throw new ApiError(400, 'VALIDATION_ERROR', "licenseStatus must be 'verified' or 'needs-check'");
  }
  return body.licenseStatus;
}

const router = express.Router();

// All admin routes require a signed-in admin.
router.use(auth, requireAdmin);

const POST_POPULATE = [
  { path: 'author', select: 'name username avatarUrl' },
  { path: 'destination', select: 'name slug' },
];

// GET /admin/users — newest first. ?filter=new → only adminSeen=false.
// ?q= searches name, email and username (case-insensitive).
router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req);
    const filter = {};
    if (req.query.filter === 'new') filter.adminSeen = false;
    if (req.query.q) {
      const rx = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { email: rx }, { username: rx }];
    }
    const [users, total, newCount] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      User.countDocuments(filter),
      User.countDocuments({ adminSeen: false }),
    ]);
    return ok(res, users.map((u) => u.toAdminJSON()), 200, {
      pagination: paginationMeta(page, limit, total),
      newCount,
    });
  })
);

// PATCH /admin/users/:id — adminSeen, isActive, role. Admins cannot
// deactivate or demote themselves.
router.patch(
  '/users/:id',
  asyncHandler(async (req, res) => {
    const { adminSeen, isActive, role } = req.body || {};
    if (adminSeen !== undefined && typeof adminSeen !== 'boolean') {
      throw new ApiError(400, 'VALIDATION_ERROR', 'adminSeen must be a boolean');
    }
    if (isActive !== undefined && typeof isActive !== 'boolean') {
      throw new ApiError(400, 'VALIDATION_ERROR', 'isActive must be a boolean');
    }
    if (role !== undefined && !['traveller', 'admin'].includes(role)) {
      throw new ApiError(400, 'VALIDATION_ERROR', "role must be 'traveller' or 'admin'");
    }
    const user = await User.findById(req.params.id);
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');
    const isSelf = user._id.equals(req.user._id);
    if (isSelf && isActive === false) {
      throw new ApiError(403, 'FORBIDDEN', 'You cannot deactivate your own account');
    }
    if (isSelf && role === 'traveller') {
      throw new ApiError(403, 'FORBIDDEN', 'You cannot demote yourself');
    }
    if (adminSeen !== undefined) user.adminSeen = adminSeen;
    if (isActive !== undefined) user.isActive = isActive;
    if (role !== undefined) user.role = role;
    await user.save();
    return ok(res, user.toAdminJSON());
  })
);

// GET /admin/journeys — moderation queue, newest first.
// ?status=pending|approved|rejected|all (default pending).
router.get(
  '/journeys',
  asyncHandler(async (req, res) => {
    const status = req.query.status || 'pending';
    if (!['pending', 'approved', 'rejected', 'all'].includes(status)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'status must be pending, approved, rejected or all');
    }
    const { page, limit, skip } = parsePagination(req);
    const filter = status === 'all' ? {} : { status };
    const [posts, total, counts] = await Promise.all([
      Post.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate(POST_POPULATE),
      Post.countDocuments(filter),
      Promise.all([
        Post.countDocuments({ status: 'pending' }),
        Post.countDocuments({ status: 'approved' }),
        Post.countDocuments({ status: 'rejected' }),
      ]),
    ]);
    const [pending, approved, rejected] = counts;
    return ok(res, posts.map((p) => p.toPublicJSON()), 200, {
      pagination: paginationMeta(page, limit, total),
      pending,
      approved,
      rejected,
    });
  })
);

// PATCH /admin/journeys/:id — approve or reject a post.
router.patch(
  '/journeys/:id',
  asyncHandler(async (req, res) => {
    const { status, reason } = req.body || {};
    if (!['approved', 'rejected'].includes(status)) {
      throw new ApiError(400, 'VALIDATION_ERROR', "status must be 'approved' or 'rejected'");
    }
    const post = await Post.findById(req.params.id);
    if (!post) throw new ApiError(404, 'NOT_FOUND', 'Post not found');
    post.status = status;
    post.rejectionReason = status === 'rejected' ? String(reason || '') : '';
    await post.save();
    await post.populate(POST_POPULATE);
    return ok(res, post.toPublicJSON());
  })
);

function slugify(name) {
  return String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

async function uniqueSlug(name) {
  const base = slugify(name) || 'place';
  let slug = base;
  let n = 2;
  while (await Destination.findOne({ slug })) {
    slug = `${base}-${n++}`;
  }
  return slug;
}

// GET /admin/places — the panel's place list, newest first.
// ?q= searches name, city, state (case-insensitive);
// ?licenseStatus=verified|needs-check filters by licence status.
router.get(
  '/places',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req);
    const filter = {};
    if (req.query.q) {
      const rx = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { city: rx }, { state: rx }];
    }
    if (req.query.licenseStatus) {
      if (!['verified', 'needs-check'].includes(req.query.licenseStatus)) {
        throw new ApiError(400, 'VALIDATION_ERROR', "licenseStatus must be 'verified' or 'needs-check'");
      }
      filter.licenseStatus = req.query.licenseStatus;
    }
    const [items, total] = await Promise.all([
      Destination.find(filter).sort({ name: 1 }).skip(skip).limit(limit),
      Destination.countDocuments(filter),
    ]);
    return ok(res, items, 200, { pagination: paginationMeta(page, limit, total) });
  })
);

// POST /admin/places — validated destination creation (the panel uses this;
// POST /destinations stays as-is). Required: name, category, description.
// photos/videos accept plain URL strings or objects; every URL must be
// http(s). licenseStatus defaults to computed (verified only when every
// photo and video is freely licensed).
router.post(
  '/places',
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (!name || !category || !description) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'name, category and description are required');
    }
    const status = body.status === undefined ? 'open' : body.status;
    const destStatuses = ['open', 'verify-status', 'exterior-only', 'heritage-note', 'closed'];
    if (!destStatuses.includes(status)) {
      throw new ApiError(400, 'VALIDATION_ERROR', `status must be one of: ${destStatuses.join(', ')}`);
    }
    if (body.rating !== undefined && body.rating !== null) {
      if (typeof body.rating !== 'number' || body.rating < 0 || body.rating > 5) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'rating must be a number between 0 and 5');
      }
    }
    if (body.highlights !== undefined && !Array.isArray(body.highlights)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'highlights must be an array of strings');
    }
    if (body.feeVerified !== undefined && typeof body.feeVerified !== 'boolean') {
      throw new ApiError(400, 'VALIDATION_ERROR', 'feeVerified must be a boolean');
    }
    const photos = parseMediaField(body, 'photos') || [];
    const videos = parseMediaField(body, 'videos') || [];
    const licenseStatus =
      parseLicenseStatus(body) || computeLicenseStatus(photos, videos);
    const dest = await Destination.create({
      name,
      slug: await uniqueSlug(name),
      category,
      description,
      city: typeof body.city === 'string' && body.city.trim() ? body.city.trim() : 'Vadodara',
      state: typeof body.state === 'string' ? body.state.trim() : '',
      rating: body.rating === undefined ? null : body.rating,
      entryFeeText: body.entryFeeText || '',
      feeVerified: body.feeVerified === undefined ? false : body.feeVerified,
      hoursText: body.hoursText || '',
      howToReach: body.howToReach || '',
      photos,
      videos,
      licenseStatus,
      highlights: body.highlights || [],
      bestSeason: body.bestSeason || '',
      idealDuration: body.idealDuration || '',
      distanceText: body.distanceText || '',
      status,
    });
    return ok(res, dest, 201);
  })
);

// PATCH /admin/places/:id — edit a place. Only the fields sent are
// changed; photos/videos replace the whole list when sent. Same URL
// validation as POST. licenseStatus, when sent, is used as-is.
router.patch(
  '/places/:id',
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const dest = await Destination.findById(req.params.id);
    if (!dest) throw new ApiError(404, 'NOT_FOUND', 'Destination not found');

    const updates = {};
    const stringFields = [
      'name', 'category', 'description', 'city', 'state', 'entryFeeText',
      'hoursText', 'closedDay', 'bestSeason', 'idealDuration',
      'distanceText', 'howToReach',
    ];
    for (const field of stringFields) {
      if (body[field] !== undefined) {
        if (typeof body[field] !== 'string') {
          throw new ApiError(400, 'VALIDATION_ERROR', `${field} must be a string`);
        }
        updates[field] = body[field].trim();
      }
    }
    if (updates.name !== undefined && !updates.name) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'name must not be empty');
    }
    if (updates.category !== undefined && !updates.category) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'category must not be empty');
    }
    if (updates.description !== undefined && !updates.description) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'description must not be empty');
    }
    if (body.rating !== undefined) {
      if (body.rating !== null && (typeof body.rating !== 'number' || body.rating < 0 || body.rating > 5)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'rating must be a number between 0 and 5');
      }
      updates.rating = body.rating;
    }
    if (body.feeVerified !== undefined) {
      if (typeof body.feeVerified !== 'boolean') {
        throw new ApiError(400, 'VALIDATION_ERROR', 'feeVerified must be a boolean');
      }
      updates.feeVerified = body.feeVerified;
    }
    if (body.status !== undefined) {
      const destStatuses = ['open', 'verify-status', 'exterior-only', 'heritage-note', 'closed'];
      if (!destStatuses.includes(body.status)) {
        throw new ApiError(400, 'VALIDATION_ERROR', `status must be one of: ${destStatuses.join(', ')}`);
      }
      updates.status = body.status;
    }
    if (body.highlights !== undefined) {
      if (!Array.isArray(body.highlights)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'highlights must be an array of strings');
      }
      updates.highlights = body.highlights;
    }
    const photos = parseMediaField(body, 'photos');
    if (photos !== undefined) updates.photos = photos;
    const videos = parseMediaField(body, 'videos');
    if (videos !== undefined) updates.videos = videos;
    const licenseStatus = parseLicenseStatus(body);
    if (licenseStatus !== undefined) {
      updates.licenseStatus = licenseStatus;
    } else if (photos !== undefined || videos !== undefined) {
      // Media changed without an explicit status: recompute from the new lists.
      updates.licenseStatus = computeLicenseStatus(
        photos !== undefined ? photos : dest.photos,
        videos !== undefined ? videos : dest.videos
      );
    }
    Object.assign(dest, updates);
    await dest.save();
    return ok(res, dest);
  })
);

module.exports = router;
