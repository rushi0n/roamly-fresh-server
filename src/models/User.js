'use strict';

const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      minlength: 3,
      maxlength: 30,
      match: /^[a-z0-9_]+$/,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    passwordHash: { type: String, required: true, select: false },
    bio: { type: String, default: '', maxlength: 300 },
    avatarUrl: { type: String, default: '' },
    role: { type: String, enum: ['traveller', 'admin'], default: 'traveller' },
    authProvider: { type: String, enum: ['email', 'google'], default: 'email' },
    googleId: { type: String, default: null, sparse: true, unique: true },
    lastLoginAt: { type: Date, default: null },
    adminSeen: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    followersCount: { type: Number, default: 0 },
    followingCount: { type: Number, default: 0 },
    savedDestinations: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Destination' }],
    // Places the traveller has been to. A place lives in exactly one
    // of saved / visited — marking visited removes it from saved, and
    // saving it again moves it back. See routes/users.js.
    visitedDestinations: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Destination' }],
    resetPasswordToken: { type: String, select: false },
    resetPasswordExpires: { type: Date, select: false },
  },
  { timestamps: true }
);

// Sparse unique index skips documents where googleId is absent, but an
// explicit null IS indexed — so unset it when empty, otherwise the second
// email user would hit a duplicate-key error on googleId: null.
userSchema.pre('save', function (next) {
  if (this.googleId == null || this.googleId === '') this.googleId = undefined;
  next();
});

userSchema.methods.toPublicJSON = function () {  return {
    id: this._id.toString(),
    name: this.name,
    username: this.username,
    email: this.email,
    bio: this.bio,
    avatarUrl: this.avatarUrl,
    role: this.role,
    followersCount: this.followersCount,
    followingCount: this.followingCount,
    createdAt: this.createdAt,
  };
};

userSchema.methods.toAdminJSON = function () {
  return {
    ...this.toPublicJSON(),
    authProvider: this.authProvider,
    googleId: this.googleId,
    lastLoginAt: this.lastLoginAt,
    adminSeen: this.adminSeen,
    isActive: this.isActive,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('User', userSchema);
