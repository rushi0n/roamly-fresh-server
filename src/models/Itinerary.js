'use strict';

const mongoose = require('mongoose');

const itineraryDaySchema = new mongoose.Schema(
  {
    day: { type: Number, required: true },
    title: { type: String, required: true, trim: true },
    places: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Destination' }],
    notes: { type: String, default: '' },
    budgetText: { type: String, default: '' },
  },
  { _id: false }
);

const itinerarySchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, default: '' },
    days: { type: [itineraryDaySchema], default: [] },
    totalBudgetText: { type: String, default: '' },
    coverPhoto: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Itinerary', itinerarySchema);
