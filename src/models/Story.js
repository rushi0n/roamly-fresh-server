'use strict';

const mongoose = require('mongoose');

const storySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Same rule as create-post media: a bundled destination-asset path
    // (assets/...) or a pasted http(s) image URL. No upload, no camera.
    // OR a device photo / camera shot sent as a base64 data URI in
    // `mediaData` (no Cloudinary — see the route). Exactly one of
    // imageUrl / mediaData is set; `toPublicJSON` returns whichever
    // one is set as `imageUrl`, so readers never care which it was.
    imageUrl: { type: String, default: '', trim: true, maxlength: 2048 },
    mediaData: { type: String, default: '', maxlength: 3000000 },
    caption: { type: String, default: '', trim: true, maxlength: 300 },
    // Stories live 24h. Reads always filter expiresAt > now, so an
    // expired story is never returned — even if the row still exists.
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

storySchema.index({ user: 1, createdAt: -1 });
storySchema.index({ expiresAt: 1 });

// `author` is a populated User doc (name/username/avatarUrl selected).
storySchema.methods.toPublicJSON = function () {
  const u = this.user || {};
  return {
    id: this._id.toString(),
    user: {
      id: (u._id || u.id || '').toString(),
      name: u.name || '',
      username: u.username || '',
      avatarUrl: u.avatarUrl || '',
    },
    imageUrl: this.mediaData || this.imageUrl,
    caption: this.caption || '',
    createdAt: this.createdAt,
    expiresAt: this.expiresAt,
  };
};

module.exports = mongoose.model('Story', storySchema);
