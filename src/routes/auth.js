'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const ApiError = require('../utils/ApiError');
const { asyncHandler, ok } = require('../utils/helpers');
const { signToken } = require('../utils/jwt');
const googleAuth = require('../utils/googleAuth');
const User = require('../models/User');

const router = express.Router();

function authPayload(user) {
  return { user: user.toPublicJSON(), token: signToken(user) };
}

// Derive a unique username from an email local part: lowercase, invalid
// chars become '_', 3–30 chars; pad short names, append 2, 3, … on clash.
async function uniqueUsernameFromEmail(email) {
  const local = String(email).split('@')[0].toLowerCase();
  let base = local.replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').slice(0, 30);
  if (base.length < 3) base = (base + '___').slice(0, 3);
  let candidate = base;
  let n = 2;
  while (await User.findOne({ username: candidate })) {
    const suffix = String(n++);
    candidate = base.slice(0, 30 - suffix.length) + suffix;
  }
  return candidate;
}

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const { name, username, email, password } = req.body || {};
    if (!name || !username || !email || !password) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'name, username, email and password are required');
    }
    if (password.length < 6) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Password must be at least 6 characters');
    }
    const existing = await User.findOne({
      $or: [{ email: email.toLowerCase() }, { username: username.toLowerCase() }],
    });
    if (existing) {
      throw new ApiError(409, 'DUPLICATE', 'A user with that email or username already exists');
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ name, username, email, passwordHash });
    return ok(res, authPayload(user), 201);
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'email and password are required');
    }
    const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
    if (!user) throw new ApiError(401, 'UNAUTHORIZED', 'Invalid email or password');
    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) throw new ApiError(401, 'UNAUTHORIZED', 'Invalid email or password');
    user.lastLoginAt = new Date();
    await user.save();
    return ok(res, authPayload(user));
  })
);

// POST /auth/google — sign in (or sign up) with a Google ID token.
router.post(
  '/google',
  asyncHandler(async (req, res) => {
    const { idToken } = req.body || {};
    if (!idToken) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'idToken is required');
    }
    const google = await googleAuth.verifyGoogleIdToken(idToken);
    const email = google.email.toLowerCase();

    let user = await User.findOne({ googleId: google.googleId });
    let created = false;
    if (!user) {
      user = await User.findOne({ email });
      if (user) {
        // Existing email account: link the Google identity to it.
        user.googleId = google.googleId;
        user.authProvider = 'google';
      } else {
        const username = await uniqueUsernameFromEmail(email);
        const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
        user = new User({
          name: (google.name || '').trim() || email.split('@')[0],
          username,
          email,
          passwordHash,
          authProvider: 'google',
          googleId: google.googleId,
          avatarUrl: google.picture || '',
          adminSeen: false,
          isActive: true,
        });
        created = true;
      }
    }
    user.lastLoginAt = new Date();
    if (!user.avatarUrl && google.picture) user.avatarUrl = google.picture;
    await user.save();
    return ok(res, authPayload(user), created ? 201 : 200);
  })
);

router.post(
  '/forgot-password',
  asyncHandler(async (req, res) => {
    const { email } = req.body || {};
    // Always return the same generic success — never reveal whether the email exists.
    if (email) {
      const user = await User.findOne({ email: email.toLowerCase() });
      if (user) {
        const token = crypto.randomBytes(32).toString('hex');
        user.resetPasswordToken = crypto.createHash('sha256').update(token).digest('hex');
        user.resetPasswordExpires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
        await user.save();
        // Dev only: log the raw token so the flow can be tested without email.
        // eslint-disable-next-line no-console
        console.log(`[dev] password reset token for ${email}: ${token}`);
      }
    }
    return ok(res, { message: 'If an account exists for that email, a reset link has been sent.' });
  })
);

router.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    const { token, password } = req.body || {};
    if (!token || !password) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'token and password are required');
    }
    if (password.length < 6) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Password must be at least 6 characters');
    }
    const hashed = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({
      resetPasswordToken: hashed,
      resetPasswordExpires: { $gt: new Date() },
    }).select('+resetPasswordToken +resetPasswordExpires');
    if (!user) throw new ApiError(400, 'INVALID_TOKEN', 'Reset token is invalid or expired');
    user.passwordHash = await bcrypt.hash(password, 10);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();
    return ok(res, { message: 'Password has been reset. You can now log in.' });
  })
);

module.exports = router;
