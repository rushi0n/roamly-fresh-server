'use strict';

const express = require('express');
const ApiError = require('../utils/ApiError');
const { asyncHandler, ok, parsePagination, paginationMeta } = require('../utils/helpers');
const { auth, requireAdmin } = require('../middleware/auth');
const Destination = require('../models/Destination');
const { normalizePhotoList, normalizeVideoList } = require('../utils/destinationMedia');

const router = express.Router();

// GET /destinations — public; filters: search, category, budgetLevel, status,
// state, city (state/city match case-insensitively, exact value).
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search, category, budgetLevel, status, state, city } = req.query;
    const { page, limit, skip } = parsePagination(req);
    const filter = {};
    if (search) {
      const rx = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { description: rx }, { category: rx }];
    }
    if (category) filter.category = category;
    if (status) filter.status = status;
    if (state) {
      filter.state = new RegExp(
        `^${String(state).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
        'i'
      );
    }
    if (city) {
      filter.city = new RegExp(
        `^${String(city).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
        'i'
      );
    }
    // budgetLevel is accepted as a filter but destinations carry free-form fee
    // text, not a structured budget level; a destination matches when its
    // entryFeeText mentions the level. Kept intentionally loose.
    if (budgetLevel) {
      const rx = new RegExp(String(budgetLevel).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.entryFeeText = rx;
    }
    const [items, total] = await Promise.all([
      Destination.find(filter).sort({ name: 1 }).skip(skip).limit(limit),
      Destination.countDocuments(filter),
    ]);
    return ok(res, items, 200, { pagination: paginationMeta(page, limit, total) });
  })
);

// GET /destinations/:slug
router.get(
  '/:slug',
  asyncHandler(async (req, res) => {
    const dest = await Destination.findOne({ slug: req.params.slug.toLowerCase() });
    if (!dest) throw new ApiError(404, 'NOT_FOUND', 'Destination not found');
    return ok(res, dest);
  })
);

// POST /destinations — admin only
router.post(
  '/',
  auth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = { ...(req.body || {}) };
    // findByIdAndUpdate/create must receive normalized media: legacy string
    // photos become objects, so stored data is always the object shape.
    if (body.photos !== undefined) body.photos = normalizePhotoList(body.photos) || [];
    if (body.videos !== undefined) body.videos = normalizeVideoList(body.videos) || [];
    const dest = await Destination.create(body);
    return ok(res, dest, 201);
  })
);

// PUT /destinations/:id — admin only
router.put(
  '/:id',
  auth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = { ...(req.body || {}) };
    if (body.photos !== undefined) body.photos = normalizePhotoList(body.photos) || [];
    if (body.videos !== undefined) body.videos = normalizeVideoList(body.videos) || [];
    const dest = await Destination.findByIdAndUpdate(req.params.id, body, {
      new: true,
      runValidators: true,
    });
    if (!dest) throw new ApiError(404, 'NOT_FOUND', 'Destination not found');
    return ok(res, dest);
  })
);

// DELETE /destinations/:id — admin only
router.delete(
  '/:id',
  auth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const dest = await Destination.findByIdAndDelete(req.params.id);
    if (!dest) throw new ApiError(404, 'NOT_FOUND', 'Destination not found');
    return ok(res, { message: 'Destination deleted' });
  })
);

module.exports = router;
