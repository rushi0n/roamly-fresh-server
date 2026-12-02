'use strict';

const mongoose = require('mongoose');

const postSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    caption: { type: String, required: true, trim: true, maxlength: 2200 },
    mediaUrls: {
      type: [String],
      required: true,
      validate: {
        validator: (v) => Array.isArray(v) && v.length >= 1 && v.length <= 10,
        message: 'mediaUrls must contain 1–10 items',
      },
    },
    destination: { type: mongoose.Schema.Types.ObjectId, ref: 'Destination', default: null },
    budgetLevel: { type: String, enum: ['budget', 'mid-range', 'premium', null], default: null },
    travelStyle: { type: String, trim: true, default: '' },
    tripStartDate: { type: Date, default: null },
    tripEndDate: { type: Date, default: null },
    likesCount: { type: Number, default: 0 },
    commentsCount: { type: Number, default: 0 },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    rejectionReason: { type: String, default: '', maxlength: 500 },
  },
  { timestamps: true }
);

postSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Post', postSchema);
