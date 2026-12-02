'use strict';

const mongoose = require('mongoose');

const postSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    caption: { type: String, required: true, trim: true, maxlength: 2200 },
    mediaUrls: {
      type: [String],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length <= 10,
        message: 'mediaUrls must contain at most 10 items',
      },
    },
    // A photo picked from the device / taken with the camera, stored as
    // a base64 data URI (same pattern as stories). `toPublicJSON` serves
    // it as mediaUrls[0], so readers never care which it was. A post
    // needs mediaUrls (1-10) OR mediaData — enforced in the route.
    mediaData: { type: String, default: '', maxlength: 3000000 },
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

// Readers get the device photo (if any) as mediaUrls[0], followed by
// any bundled/URL photos — one shape for every post.
postSchema.methods.toPublicJSON = function () {
  const obj = this.toObject();
  const urls = Array.isArray(obj.mediaUrls) ? obj.mediaUrls : [];
  obj.mediaUrls = obj.mediaData ? [obj.mediaData, ...urls] : urls;
  delete obj.mediaData;
  return obj;
};

module.exports = mongoose.model('Post', postSchema);
