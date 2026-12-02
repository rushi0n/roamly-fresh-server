'use strict';

const mongoose = require('mongoose');

const destinationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    category: { type: String, required: true, trim: true },
    city: { type: String, default: 'Vadodara', trim: true },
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
    photos: { type: [String], default: [] },
    status: {
      type: String,
      enum: ['open', 'verify-status', 'exterior-only', 'heritage-note', 'closed'],
      default: 'open',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Destination', destinationSchema);
