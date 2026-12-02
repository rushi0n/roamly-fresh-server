'use strict';

const express = require('express');
const ApiError = require('../utils/ApiError');
const { asyncHandler, ok, parsePagination, paginationMeta } = require('../utils/helpers');
const { auth } = require('../middleware/auth');
const Trip = require('../models/Trip');
const Destination = require('../models/Destination');
const planner = require('../utils/planner');

const router = express.Router();

const TRIP_POPULATE = [
  { path: 'destinations.destination', select: 'name slug category photos' },
  {
    path: 'days.places.destination',
    select: 'name slug category photos entryFeeText idealDuration',
  },
];
const OWNER_POPULATE = { path: 'owner', select: 'name username' };

function assertOwner(trip, userId) {
  if (!trip.owner.equals(userId)) {
    throw new ApiError(403, 'FORBIDDEN', 'This trip belongs to another user');
  }
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseDate(value) {
  if (value === undefined || value === null || value === '') return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parsePeople(value) {
  if (value === undefined || value === null || value === '') return 1;
  const n = parseInt(value, 10);
  if (!Number.isInteger(n) || n < 1 || n > 20) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'people must be between 1 and 20');
  }
  return n;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function shortDate(d) {
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function defaultTitle(startDate, endDate) {
  if (startDate && endDate) return `Trip · ${shortDate(startDate)} – ${shortDate(endDate)}`;
  if (startDate) return `Trip · ${shortDate(startDate)}`;
  return 'My trip';
}

/** Resolve place references to Destination docs, in input order, deduped.
 * placeIds are ObjectIds or slugs; destinationNames are matched
 * case-insensitively by name. */
async function resolvePlaces({ placeIds, destinationNames, destinations }) {
  const docs = [];
  const seen = new Set();
  const add = (doc) => {
    if (doc && !seen.has(String(doc._id))) {
      seen.add(String(doc._id));
      docs.push(doc);
    }
  };
  if (Array.isArray(placeIds)) {
    for (const raw of placeIds) {
      const id = String(raw || '').trim();
      if (!id) continue;
      let doc = null;
      if (/^[0-9a-fA-F]{24}$/.test(id)) doc = await Destination.findById(id);
      if (!doc) doc = await Destination.findOne({ slug: id.toLowerCase() });
      add(doc);
    }
  }
  const names = [];
  if (Array.isArray(destinationNames)) names.push(...destinationNames);
  if (Array.isArray(destinations)) {
    for (const item of destinations) {
      if (typeof item === 'string') names.push(item);
      else if (item && typeof item === 'object' && item.destination) {
        const ref = String(item.destination);
        let doc = null;
        if (/^[0-9a-fA-F]{24}$/.test(ref)) doc = await Destination.findById(ref);
        if (!doc) doc = await Destination.findOne({ slug: ref.toLowerCase() });
        add(doc);
      }
    }
  }
  for (const raw of names) {
    const name = String(raw || '').trim();
    if (!name) continue;
    add(await Destination.findOne({ name: new RegExp(`^${escapeRegExp(name)}$`, 'i') }));
  }
  return docs;
}

/** Build the stored day plan + flat destination list from resolved docs. */
function buildTripDays(docs, startDate, endDate) {
  const days = startDate && endDate ? planner.dayCount(startDate, endDate) : null;
  if (days === null || days < 1 || days > 30) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Trip dates must span 1-30 days');
  }
  const pool = docs.map((d) => planner.normalise(d, true));
  const built = planner.buildDays(pool, startDate, days);
  const flat = [];
  const storedDays = built.days.map((day) => ({
    date: day.date,
    places: day.places.map((p) => {
      flat.push({
        destination: p.destination._id,
        order: flat.length + 1,
        notes: '',
        plannedDate: day.date,
      });
      return { destination: p.destination._id, startTime: p.startTime, hours: p.hours };
    }),
  }));
  const knownFees = docs.filter((d) => planner.parseFeeRupees(d.entryFeeText) !== null).length;
  return {
    days: storedDays,
    destinations: flat,
    estimatedFeePerPerson: knownFees > 0 ? built.totalFee : null,
  };
}

/** Validate client-supplied days (from an AI plan with swaps) and resolve
 * every place in them. Returns the stored days + flat list + fee. */
async function buildTripDaysFromClient(clientDays, startDate, endDate) {
  if (!Array.isArray(clientDays) || clientDays.length === 0 || clientDays.length > 30) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'days must list 1-30 days');
  }
  const flat = [];
  const storedDays = [];
  let totalFee = 0;
  let knownFees = 0;
  for (const day of clientDays) {
    const date = parseDate(day && day.date);
    const places = [];
    const rawPlaces = day && Array.isArray(day.places) ? day.places : [];
    for (const p of rawPlaces) {
      const ref = String((p && (p.destinationId || p.destination)) || '').trim();
      if (!ref) continue;
      let doc = null;
      if (/^[0-9a-fA-F]{24}$/.test(ref)) doc = await Destination.findById(ref);
      if (!doc) doc = await Destination.findOne({ slug: ref.toLowerCase() });
      if (!doc) {
        throw new ApiError(400, 'VALIDATION_ERROR', `Unknown destination: ${ref}`);
      }
      flat.push({
        destination: doc._id,
        order: flat.length + 1,
        notes: '',
        plannedDate: date,
      });
      places.push({
        destination: doc._id,
        startTime: (p && p.startTime) || '',
        hours: (p && typeof p.hours === 'number' ? p.hours : planner.parseDurationHours(doc.idealDuration)),
      });
      const fee = planner.parseFeeRupees(doc.entryFeeText);
      if (fee !== null) {
        totalFee += fee;
        knownFees += 1;
      }
    }
    storedDays.push({ date, places });
  }
  return {
    days: storedDays,
    destinations: flat,
    estimatedFeePerPerson: knownFees > 0 ? totalFee : null,
  };
}

function destinationSummary(d) {
  const fee = planner.parseFeeRupees(d.entryFeeText);
  return {
    id: d._id,
    name: d.name,
    slug: d.slug,
    category: d.category,
    photos: d.photos || [],
    entryFeeText: d.entryFeeText || '',
    idealDuration: d.idealDuration || '',
    fee,
    feeKnown: fee !== null,
  };
}

async function populateTrip(trip) {
  await trip.populate(TRIP_POPULATE);
  await trip.populate(OWNER_POPULATE);
  return trip;
}

// POST /trips/plan — AI (rule-based) plan. No save: returns the suggested
// day-wise plan for the answers. Days are derived from the dates.
router.post(
  '/plan',
  auth,
  asyncHandler(async (req, res) => {
    const { people, startDate, endDate, variety } = req.body || {};
    const v = String(variety || 'all').toLowerCase();
    if (!planner.VARIETIES.includes(v)) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'variety must be one of: all, heritage, natural, forts'
      );
    }
    const start = parseDate(startDate);
    const end = parseDate(endDate);
    if (!start || !end) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'startDate and endDate are required');
    }
    const days = planner.dayCount(start, end);
    if (days === null || days < 1 || days > planner.MAX_PLAN_DAYS) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        `Trip must be 1-${planner.MAX_PLAN_DAYS} days (from your start and end dates)`
      );
    }
    const destinations = await Destination.find({}).sort({ name: 1 });
    const plan = planner.planTrip({
      destinations,
      people: parsePeople(people),
      startDate: start,
      endDate: end,
      variety: v,
    });
    return ok(res, {
      days: plan.days.map((d) => ({
        date: d.date,
        places: d.places.map((p) => ({
          destination: destinationSummary(p.destination),
          startTime: p.startTime,
          endTime: p.endTime,
          hours: p.hours,
          matchedVariety: p.matchedVariety,
        })),
      })),
      daysCount: plan.daysCount,
      totalFeePerPerson: plan.totalFeePerPerson,
      feesUnknown: plan.feesUnknown,
      relaxed: plan.relaxed,
      people: plan.people,
      startDate: plan.startDate,
      endDate: plan.endDate,
      variety: plan.variety,
    });
  })
);

// GET /trips/public — journeys other travellers shared, newest first.
router.get(
  '/public',
  asyncHandler(async (req, res) => {
    const trips = await Trip.find({ isPublic: true })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate(OWNER_POPULATE)
      .populate(TRIP_POPULATE);
    return ok(res, trips);
  })
);

// POST /trips — manual create. Accepts placeIds (ids/slugs),
// destinationNames, a legacy `destinations` array, or an exact `days`
// plan (from an AI plan with swaps). The server builds the day-wise plan.
router.post(
  '/',
  auth,
  asyncHandler(async (req, res) => {
    const { title, destinations, placeIds, destinationNames, days, startDate, endDate, status } =
      req.body || {};
    if (status && !['planned', 'ongoing', 'completed'].includes(status)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'status must be planned, ongoing or completed');
    }
    const start = parseDate(startDate);
    const end = parseDate(endDate);
    if ((startDate && !start) || (endDate && !end)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'startDate / endDate must be valid dates');
    }
    if (start && end && end < start) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'endDate must not be before startDate');
    }
    const people = parsePeople(req.body && req.body.people);
    let plan;
    let finalStart = start;
    let finalEnd = end;
    if (Array.isArray(days) && days.length > 0) {
      plan = await buildTripDaysFromClient(days, start, end);
      // The day plan carries the dates when the body does not.
      if (!finalStart && plan.days.length > 0 && plan.days[0].date) {
        finalStart = new Date(plan.days[0].date);
      }
      if (!finalEnd && plan.days.length > 0) {
        const last = plan.days[plan.days.length - 1];
        if (last.date) finalEnd = new Date(last.date);
      }
    } else {
      const docs = await resolvePlaces({ placeIds, destinationNames, destinations });
      if (docs.length > 0 && start && end) {
        plan = buildTripDays(docs, start, end);
      } else if (docs.length > 0) {
        plan = {
          days: [],
          destinations: docs.map((d, i) => ({
            destination: d._id,
            order: i + 1,
            notes: '',
            plannedDate: null,
          })),
          estimatedFeePerPerson:
            docs.some((d) => planner.parseFeeRupees(d.entryFeeText) !== null)
              ? docs.reduce((s, d) => s + (planner.parseFeeRupees(d.entryFeeText) || 0), 0)
              : null,
        };
      }
    }
    if (!plan && (!title || !title.trim())) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'title is required');
    }
    const trip = await Trip.create({
      owner: req.user._id,
      title: (title && title.trim()) || defaultTitle(finalStart, finalEnd),
      destinations: plan ? plan.destinations : [],
      days: plan ? plan.days : [],
      startDate: finalStart,
      endDate: finalEnd,
      status: status || 'planned',
      people,
      estimatedFeePerPerson: plan ? plan.estimatedFeePerPerson : null,
    });
    await populateTrip(trip);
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
    const trip = await Trip.findById(req.params.id).populate(TRIP_POPULATE).populate(OWNER_POPULATE);
    if (!trip) throw new ApiError(404, 'NOT_FOUND', 'Trip not found');
    assertOwner(trip, req.user._id);
    return ok(res, trip);
  })
);

// POST /trips/:id/follow — copy a journey into my trips. The source must
// be mine or shared publicly. Dates shift to the new start date when the
// source had dates; the copy carries basedOn attribution.
router.post(
  '/:id/follow',
  auth,
  asyncHandler(async (req, res) => {
    const source = await Trip.findById(req.params.id)
      .populate(OWNER_POPULATE)
      .populate(TRIP_POPULATE);
    if (!source) throw new ApiError(404, 'NOT_FOUND', 'Trip not found');
    const isOwner = source.owner._id.equals(req.user._id);
    if (!isOwner && !source.isPublic) {
      throw new ApiError(403, 'FORBIDDEN', 'This journey is not shared publicly');
    }
    const { startDate, endDate, people, title } = req.body || {};
    const newStart = parseDate(startDate);
    const newEnd = parseDate(endDate);
    if ((startDate && !newStart) || (endDate && !newEnd)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'startDate / endDate must be valid dates');
    }
    if (newStart && newEnd && newEnd < newStart) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'endDate must not be before startDate');
    }
    const start = newStart || source.startDate || null;
    const end = newEnd || source.endDate || null;
    // Shift the day plan: same shape, moved to the new dates.
    let offsetMs = 0;
    if (source.startDate && newStart) offsetMs = newStart.getTime() - new Date(source.startDate).getTime();
    const days = (source.days || []).map((day, i) => {
      let date = day.date ? new Date(day.date) : null;
      if (date && offsetMs) date = new Date(date.getTime() + offsetMs);
      if (!date && newStart) {
        date = new Date(newStart);
        date.setDate(date.getDate() + i);
      }
      return {
        date,
        places: (day.places || []).map((p) => ({
          destination: p.destination && p.destination._id ? p.destination._id : p.destination,
          startTime: p.startTime || '',
          hours: p.hours ?? null,
        })),
      };
    });
    const destinations = [];
    days.forEach((day) => {
      day.places.forEach((p) => {
        destinations.push({
          destination: p.destination,
          order: destinations.length + 1,
          notes: '',
          plannedDate: day.date,
        });
      });
    });
    if (destinations.length === 0) {
      (source.destinations || []).forEach((d) => {
        destinations.push({
          destination: d.destination && d.destination._id ? d.destination._id : d.destination,
          order: destinations.length + 1,
          notes: d.notes || '',
          plannedDate: d.plannedDate || null,
        });
      });
    }
    const trip = await Trip.create({
      owner: req.user._id,
      title: (title && title.trim()) || source.title,
      destinations,
      days,
      startDate: start,
      endDate: end,
      status: 'planned',
      people: people !== undefined ? parsePeople(people) : source.people || 1,
      estimatedFeePerPerson: source.estimatedFeePerPerson ?? null,
      basedOn: {
        trip: source._id,
        title: source.title,
        ownerName: source.owner ? source.owner.name : '',
      },
    });
    await populateTrip(trip);
    return ok(res, trip, 201);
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
    const { title, destinations, startDate, endDate, status, people, isPublic } = req.body || {};
    if (status && !['planned', 'ongoing', 'completed'].includes(status)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'status must be planned, ongoing or completed');
    }
    if (title !== undefined) trip.title = String(title).trim();
    if (destinations !== undefined) trip.destinations = destinations;
    if (startDate !== undefined) trip.startDate = startDate || null;
    if (endDate !== undefined) trip.endDate = endDate || null;
    if (status !== undefined) trip.status = status;
    if (people !== undefined) trip.people = parsePeople(people);
    if (isPublic !== undefined) trip.isPublic = !!isPublic;
    await trip.save();
    await populateTrip(trip);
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
