'use strict';

const express = require('express');
const ApiError = require('../utils/ApiError');
const { asyncHandler, ok, parsePagination, paginationMeta } = require('../utils/helpers');
const { auth } = require('../middleware/auth');
const Itinerary = require('../models/Itinerary');
const Trip = require('../models/Trip');

const router = express.Router();

const ITINERARY_POPULATE = { path: 'days.places', select: 'name slug category photos idealDuration' };

// GET /itineraries — public
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req);
    const [items, total] = await Promise.all([
      Itinerary.find({}).sort({ createdAt: 1 }).skip(skip).limit(limit).populate(ITINERARY_POPULATE),
      Itinerary.countDocuments({}),
    ]);
    return ok(res, items, 200, { pagination: paginationMeta(page, limit, total) });
  })
);

// GET /itineraries/:slug — public
router.get(
  '/:slug',
  asyncHandler(async (req, res) => {
    const itinerary = await Itinerary.findOne({ slug: req.params.slug.toLowerCase() }).populate(
      ITINERARY_POPULATE
    );
    if (!itinerary) throw new ApiError(404, 'NOT_FOUND', 'Itinerary not found');
    return ok(res, itinerary);
  })
);

// POST /itineraries/:slug/save-as-trip — auth; creates a Trip from the itinerary
router.post(
  '/:slug/save-as-trip',
  auth,
  asyncHandler(async (req, res) => {
    const itinerary = await Itinerary.findOne({ slug: req.params.slug.toLowerCase() });
    if (!itinerary) throw new ApiError(404, 'NOT_FOUND', 'Itinerary not found');
    const { startDate, endDate } = req.body || {};
    const destinations = [];
    itinerary.days.forEach((day) => {
      day.places.forEach((placeId) => {
        destinations.push({
          destination: placeId,
          order: destinations.length + 1,
          notes: day.title,
          plannedDate: null,
        });
      });
    });
    const trip = await Trip.create({
      owner: req.user._id,
      title: itinerary.title,
      destinations,
      startDate: startDate || null,
      endDate: endDate || null,
      status: 'planned',
    });
    await trip.populate({ path: 'destinations.destination', select: 'name slug category photos' });
    return ok(res, trip, 201, { message: `Saved "${itinerary.title}" as a trip` });
  })
);

module.exports = router;
