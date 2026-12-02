'use strict';

const express = require('express');
const ApiError = require('../utils/ApiError');
const { asyncHandler, ok, parsePagination, paginationMeta } = require('../utils/helpers');
const { auth } = require('../middleware/auth');
const Trip = require('../models/Trip');

const router = express.Router();

const TRIP_POPULATE = { path: 'destinations.destination', select: 'name slug category photos' };

function assertOwner(trip, userId) {
  if (!trip.owner.equals(userId)) {
    throw new ApiError(403, 'FORBIDDEN', 'This trip belongs to another user');
  }
}

// POST /trips
router.post(
  '/',
  auth,
  asyncHandler(async (req, res) => {
    const { title, destinations, startDate, endDate, status } = req.body || {};
    if (!title || !title.trim()) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'title is required');
    }
    if (status && !['planned', 'ongoing', 'completed'].includes(status)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'status must be planned, ongoing or completed');
    }
    const trip = await Trip.create({
      owner: req.user._id,
      title: title.trim(),
      destinations: Array.isArray(destinations) ? destinations : [],
      startDate: startDate || null,
      endDate: endDate || null,
      status: status || 'planned',
    });
    await trip.populate(TRIP_POPULATE);
    return ok(res, trip, 201);
  })
);

// GET /trips — owner only
router.get(
  '/',
  auth,
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req);
    const filter = { owner: req.user._id };
    const [trips, total] = await Promise.all([
      Trip.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate(TRIP_POPULATE),
      Trip.countDocuments(filter),
    ]);
    return ok(res, trips, 200, { pagination: paginationMeta(page, limit, total) });
  })
);

// GET /trips/:id — owner only
router.get(
  '/:id',
  auth,
  asyncHandler(async (req, res) => {
    const trip = await Trip.findById(req.params.id).populate(TRIP_POPULATE);
    if (!trip) throw new ApiError(404, 'NOT_FOUND', 'Trip not found');
    assertOwner(trip, req.user._id);
    return ok(res, trip);
  })
);

// PUT /trips/:id — owner only
router.put(
  '/:id',
  auth,
  asyncHandler(async (req, res) => {
    const trip = await Trip.findById(req.params.id);
    if (!trip) throw new ApiError(404, 'NOT_FOUND', 'Trip not found');
    assertOwner(trip, req.user._id);
    const { title, destinations, startDate, endDate, status } = req.body || {};
    if (status && !['planned', 'ongoing', 'completed'].includes(status)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'status must be planned, ongoing or completed');
    }
    if (title !== undefined) trip.title = String(title).trim();
    if (destinations !== undefined) trip.destinations = destinations;
    if (startDate !== undefined) trip.startDate = startDate || null;
    if (endDate !== undefined) trip.endDate = endDate || null;
    if (status !== undefined) trip.status = status;
    await trip.save();
    await trip.populate(TRIP_POPULATE);
    return ok(res, trip);
  })
);

// DELETE /trips/:id — owner only
router.delete(
  '/:id',
  auth,
  asyncHandler(async (req, res) => {
    const trip = await Trip.findById(req.params.id);
    if (!trip) throw new ApiError(404, 'NOT_FOUND', 'Trip not found');
    assertOwner(trip, req.user._id);
    await trip.deleteOne();
    return ok(res, { message: 'Trip deleted' });
  })
);

module.exports = router;
