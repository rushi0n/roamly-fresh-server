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

// POST /itineraries/:slug/save-as-trip — auth; creates a Trip from the itinerary.
// "Follow this journey": the itinerary's day plan becomes the trip's days,
// dated from startDate when given, with people + Roamly attribution.
router.post(
  '/:slug/save-as-trip',
  auth,
  asyncHandler(async (req, res) => {
    const itinerary = await Itinerary.findOne({ slug: req.params.slug.toLowerCase() }).populate({
      path: 'days.places',
      select: 'name slug category photos entryFeeText idealDuration',
    });
    if (!itinerary) throw new ApiError(404, 'NOT_FOUND', 'Itinerary not found');
    const { startDate, endDate, people } = req.body || {};
    const start = startDate ? new Date(startDate) : null;
    const end = endDate ? new Date(endDate) : null;
    if ((startDate && (!start || Number.isNaN(start.getTime()))) ||
        (endDate && (!end || Number.isNaN(end.getTime())))) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'startDate / endDate must be valid dates');
    }
    if (start && end && end < start) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'endDate must not be before startDate');
    }
    const headcount = people === undefined || people === null || people === ''
      ? 1
      : parseInt(people, 10);
    if (!Number.isInteger(headcount) || headcount < 1 || headcount > 20) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'people must be between 1 and 20');
    }
    const destinations = [];
    const days = itinerary.days.map((day, i) => {
      let date = null;
      if (start) {
        date = new Date(start);
        date.setDate(date.getDate() + i);
      }
      const places = day.places.map((place) => {
        const id = place && place._id ? place._id : place;
        destinations.push({
          destination: id,
          order: destinations.length + 1,
          notes: day.title,
          plannedDate: date,
        });
        return { destination: id, startTime: '', hours: null };
      });
      return { date, places };
    });
    const trip = await Trip.create({
      owner: req.user._id,
      title: itinerary.title,
      destinations,
      days,
      startDate: start,
      endDate: end,
      status: 'planned',
      people: headcount,
      basedOn: { title: itinerary.title, ownerName: 'Roamly' },
    });
    await trip.populate({ path: 'destinations.destination', select: 'name slug category photos' });
    await trip.populate({
      path: 'days.places.destination',
      select: 'name slug category photos entryFeeText idealDuration',
    });
    return ok(res, trip, 201, { message: `Saved "${itinerary.title}" as a trip` });
  })
);

module.exports = router;
