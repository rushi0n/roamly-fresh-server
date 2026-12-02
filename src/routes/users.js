'use strict';

const express = require('express');
const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const { asyncHandler, ok, parsePagination, paginationMeta } = require('../utils/helpers');
const { auth, optionalAuth } = require('../middleware/auth');
const User = require('../models/User');
const Post = require('../models/Post');
const Follow = require('../models/Follow');
const Destination = require('../models/Destination');
const Notification = require('../models/Notification');

const router = express.Router();

async function resolveUser(identifier) {
  if (mongoose.Types.ObjectId.isValid(identifier)) {
    const byId = await User.findById(identifier);
    if (byId) return byId;
  }
  return User.findOne({ username: identifier.toLowerCase() });
}

function publicUser(u, isFollowing = false) {
  const json = u.toPublicJSON();
  json.isFollowing = isFollowing;
  return json;
}

/// Attach the honest isFollowing flag for a list of users, as seen by
/// `viewerId`. One Follow query for the whole list (no N+1). Own profile
/// and anonymous viewers always get false.
async function withIsFollowing(users, viewerId) {
  if (!viewerId || users.length === 0) {
    return users.map((u) => publicUser(u, false));
  }
  const ids = users.map((u) => u._id);
  const follows = await Follow.find({
    follower: viewerId,
    following: { $in: ids },
  }).select('following');
  const set = new Set(follows.map((f) => f.following.toString()));
  return users.map((u) => {
    const isOwn = u._id.equals(viewerId);
    return publicUser(u, isOwn ? false : set.has(u._id.toString()));
  });
}

// GET /users/me
router.get(
  '/me',
  auth,
  asyncHandler(async (req, res) => {
    const json = req.user.toPublicJSON();
    json.postsCount = await Post.countDocuments({ author: req.user._id });
    return ok(res, json);
  })
);

// PUT /users/me
router.put(
  '/me',
  auth,
  asyncHandler(async (req, res) => {
    const { name, username, bio } = req.body || {};
    if (username !== undefined) {
      const clean = String(username).trim().toLowerCase();
      if (!/^[a-z0-9_]{3,30}$/.test(clean)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'username must be 3–30 lowercase letters, digits or _');
      }
      const clash = await User.findOne({ username: clean, _id: { $ne: req.user._id } });
      if (clash) throw new ApiError(409, 'DUPLICATE', 'username already taken');
      req.user.username = clean;
    }
    if (name !== undefined) req.user.name = String(name).trim();
    if (bio !== undefined) req.user.bio = String(bio).slice(0, 300);
    await req.user.save();
    return ok(res, req.user.toPublicJSON());
  })
);

// GET /users/search?q=
router.get(
  '/search',
  auth,
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) return ok(res, [], 200, { pagination: paginationMeta(1, 20, 0) });
    const { page, limit, skip } = parsePagination(req);
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const filter = { $or: [{ username: rx }, { name: rx }] };
    const [users, total] = await Promise.all([
      User.find(filter).sort({ followersCount: -1 }).skip(skip).limit(limit),
      User.countDocuments(filter),
    ]);
    return ok(res, await withIsFollowing(users, req.user._id), 200, {
      pagination: paginationMeta(page, limit, total),
    });
  })
);

// Saved destinations — GET /users/me/saved-destinations
router.get(
  '/me/saved-destinations',
  auth,
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req);
    const user = await User.findById(req.user._id).populate('savedDestinations');
    const all = user.savedDestinations || [];
    const total = all.length;
    const slice = all.slice(skip, skip + limit);
    return ok(res, slice, 200, { pagination: paginationMeta(page, limit, total) });
  })
);

// POST /users/me/saved-destinations
router.post(
  '/me/saved-destinations',
  auth,
  asyncHandler(async (req, res) => {
    const { destinationId } = req.body || {};
    if (!destinationId || !mongoose.Types.ObjectId.isValid(destinationId)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'destinationId is required and must be a valid id');
    }
    const dest = await Destination.findById(destinationId);
    if (!dest) throw new ApiError(404, 'NOT_FOUND', 'Destination not found');
    if (!req.user.savedDestinations.some((d) => d.toString() === destinationId)) {
      req.user.savedDestinations.push(dest._id);
    }
    // A place lives in exactly one list — saving it again moves it
    // back out of Visited into Want to Go.
    req.user.visitedDestinations = (req.user.visitedDestinations || []).filter(
      (d) => d.toString() !== destinationId
    );
    await req.user.save();
    return ok(res, dest, 201);
  })
);

// DELETE /users/me/saved-destinations/:destinationId
router.delete(
  '/me/saved-destinations/:destinationId',
  auth,
  asyncHandler(async (req, res) => {
    req.user.savedDestinations = req.user.savedDestinations.filter(
      (d) => d.toString() !== req.params.destinationId
    );
    await req.user.save();
    return ok(res, { message: 'Destination removed from saved list' });
  })
);

// Visited destinations — the "been there" list inside Want to Go.
// Marking a place visited moves it out of Want to Go; removing it
// from Visited just drops it (it does not go back to Want to Go —
// tap Save on the place to put it back).

// GET /users/me/visited-destinations
router.get(
  '/me/visited-destinations',
  auth,
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req);
    const user = await User.findById(req.user._id).populate('visitedDestinations');
    const all = user.visitedDestinations || [];
    const total = all.length;
    const slice = all.slice(skip, skip + limit);
    return ok(res, slice, 200, { pagination: paginationMeta(page, limit, total) });
  })
);

// POST /users/me/visited-destinations
router.post(
  '/me/visited-destinations',
  auth,
  asyncHandler(async (req, res) => {
    const { destinationId } = req.body || {};
    if (!destinationId || !mongoose.Types.ObjectId.isValid(destinationId)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'destinationId is required and must be a valid id');
    }
    const dest = await Destination.findById(destinationId);
    if (!dest) throw new ApiError(404, 'NOT_FOUND', 'Destination not found');
    if (
      !(req.user.visitedDestinations || []).some(
        (d) => d.toString() === destinationId
      )
    ) {
      req.user.visitedDestinations = [...(req.user.visitedDestinations || []), dest._id];
    }
    // Moving to Visited takes it out of Want to Go.
    req.user.savedDestinations = req.user.savedDestinations.filter(
      (d) => d.toString() !== destinationId
    );
    await req.user.save();
    return ok(res, dest, 201);
  })
);

// DELETE /users/me/visited-destinations/:destinationId
router.delete(
  '/me/visited-destinations/:destinationId',
  auth,
  asyncHandler(async (req, res) => {
    req.user.visitedDestinations = (req.user.visitedDestinations || []).filter(
      (d) => d.toString() !== req.params.destinationId
    );
    await req.user.save();
    return ok(res, { message: 'Destination removed from visited list' });
  })
);

// GET /users/:username — public profile. When the caller is logged in,
// isFollowing is computed honestly (a Follow doc exists, viewer != target);
// guests and own profile always get false.
router.get(
  '/:username',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const user = await resolveUser(req.params.username);
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');
    const [result] = await withIsFollowing([user], req.user ? req.user._id : null);
    // Posts count matches what this viewer can see: all posts for the
    // author/admin, approved posts only for everyone else.
    const isAuthor = req.user && req.user._id.equals(user._id);
    const isAdmin = req.user && req.user.role === 'admin';
    const filter = { author: user._id };
    if (!isAuthor && !isAdmin) filter.status = 'approved';
    result.postsCount = await Post.countDocuments(filter);
    return ok(res, result);
  })
);

// GET /users/:username/posts — non-approved posts are visible only to the
// author themselves (or an admin); other viewers see approved posts only.
router.get(
  '/:username/posts',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const user = await resolveUser(req.params.username);
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');
    const { page, limit, skip } = parsePagination(req);
    const filter = { author: user._id };
    const isAuthor = req.user && req.user._id.equals(user._id);
    const isAdmin = req.user && req.user.role === 'admin';
    if (!isAuthor && !isAdmin) filter.status = 'approved';
    const [posts, total] = await Promise.all([
      Post.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('author', 'name username avatarUrl')
        .populate('destination', 'name slug'),
      Post.countDocuments(filter),
    ]);
    return ok(res, posts, 200, { pagination: paginationMeta(page, limit, total) });
  })
);

// GET /users/:identifier/followers
router.get(
  '/:identifier/followers',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const user = await resolveUser(req.params.identifier);
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');
    const { page, limit, skip } = parsePagination(req);
    const [rows, total] = await Promise.all([
      Follow.find({ following: user._id })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('follower', 'name username avatarUrl followersCount followingCount'),
      Follow.countDocuments({ following: user._id }),
    ]);
    // A populated follower can be null if that account was removed.
    const followers = rows.map((r) => r.follower).filter(Boolean);
    return ok(res, await withIsFollowing(followers, req.user ? req.user._id : null), 200, {
      pagination: paginationMeta(page, limit, total),
    });
  })
);

// GET /users/:identifier/following
router.get(
  '/:identifier/following',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const user = await resolveUser(req.params.identifier);
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found');
    const { page, limit, skip } = parsePagination(req);
    const [rows, total] = await Promise.all([
      Follow.find({ follower: user._id })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('following', 'name username avatarUrl followersCount followingCount'),
      Follow.countDocuments({ follower: user._id }),
    ]);
    const following = rows.map((r) => r.following).filter(Boolean);
    return ok(res, await withIsFollowing(following, req.user ? req.user._id : null), 200, {
      pagination: paginationMeta(page, limit, total),
    });
  })
);

// POST /users/:identifier/follow
router.post(
  '/:identifier/follow',
  auth,
  asyncHandler(async (req, res) => {
    const target = await resolveUser(req.params.identifier);
    if (!target) throw new ApiError(404, 'NOT_FOUND', 'User not found');
    if (target._id.equals(req.user._id)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'You cannot follow yourself');
    }
    const existing = await Follow.findOne({ follower: req.user._id, following: target._id });
    if (existing) {
      return ok(res, {
        following: true,
        followersCount: target.followersCount,
        followingCount: req.user.followingCount,
      });
    }
    await Follow.create({ follower: req.user._id, following: target._id });
    await User.updateOne({ _id: target._id }, { $inc: { followersCount: 1 } });
    await User.updateOne({ _id: req.user._id }, { $inc: { followingCount: 1 } });
    await Notification.create({
      recipient: target._id,
      type: 'follow',
      actor: req.user._id,
      message: `${req.user.username} started following you`,
    });
    const updated = await User.findById(target._id);
    const me = await User.findById(req.user._id);
    return ok(
      res,
      {
        following: true,
        followersCount: updated.followersCount,
        followingCount: me.followingCount,
      },
      201
    );
  })
);

// DELETE /users/:identifier/follow
router.delete(
  '/:identifier/follow',
  auth,
  asyncHandler(async (req, res) => {
    const target = await resolveUser(req.params.identifier);
    if (!target) throw new ApiError(404, 'NOT_FOUND', 'User not found');
    const removed = await Follow.findOneAndDelete({ follower: req.user._id, following: target._id });
    if (removed) {
      await User.updateOne({ _id: target._id }, { $inc: { followersCount: -1 } });
      await User.updateOne({ _id: req.user._id }, { $inc: { followingCount: -1 } });
    }
    const updated = await User.findById(target._id);
    const me = await User.findById(req.user._id);
    return ok(res, {
      following: false,
      followersCount: updated.followersCount,
      followingCount: me.followingCount,
    });
  })
);

module.exports = router;
