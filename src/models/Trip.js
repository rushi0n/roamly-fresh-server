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

const tripSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    destinations: { type: [tripDestinationSchema], default: [] },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    status: { type: String, enum: ['planned', 'ongoing', 'completed'], default: 'planned' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Trip', tripSchema);
