'use strict';

const mongoose = require('mongoose');

const tripDestinationSchema = new mongoose.Schema(
  {
    destination: { type: mongoose.Schema.Types.ObjectId, ref: 'Destination', required: true },
    order: { type: Number, required: true },
    notes: { type: String, default: '' },
    plannedDate: { type: Date, default: null },
  },
  { _id: false }
);

const tripDayPlaceSchema = new mongoose.Schema(
  {
    destination: { type: mongoose.Schema.Types.ObjectId, ref: 'Destination', required: true },
    startTime: { type: String, default: '' },
    hours: { type: Number, default: null },
  },
  { _id: false }
);

const tripDaySchema = new mongoose.Schema(
  {
    date: { type: Date, default: null },
    places: { type: [tripDayPlaceSchema], default: [] },
  },
  { _id: false }
);

const tripSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    destinations: { type: [tripDestinationSchema], default: [] },
    // Day-wise plan: one entry per day with real dates. `destinations`
    // above stays in sync (flat list, plannedDate = the day's date) so
    // older clients that only read destinations keep working.
    days: { type: [tripDaySchema], default: [] },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    status: { type: String, enum: ['planned', 'ongoing', 'completed'], default: 'planned' },
    people: { type: Number, default: 1, min: 1, max: 20 },
    // Estimated total entry fees per person (rupees), from the places'
    // own fee text. Null when no place in the trip has a usable fee.
    estimatedFeePerPerson: { type: Number, default: null },
    // Public trips can be followed by other travellers (GET /trips/public).
    isPublic: { type: Boolean, default: false },
    // Where this trip came from when it was copied: the source trip
    // (or itinerary title) and the traveller who made it.
    basedOn: {
      trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', default: null },
      title: { type: String, default: '' },
      ownerName: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Trip', tripSchema);
