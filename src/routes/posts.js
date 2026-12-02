'use strict';

const express = require('express');
const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const { asyncHandler, ok, parsePagination, paginationMeta } = require('../utils/helpers');
const { auth, optionalAuth } = require('../middleware/auth');
const { parseDataImageUri, UPLOAD_ERROR } = require('../utils/imageUpload');
const Post = require('../models/Post');
const Like = require('../models/Like');
const Comment = require('../models/Comment');
const Follow = require('../models/Follow');
const Notification = require('../models/Notification');

const router = express.Router();

const POST_POPULATE = [
  { path: 'author', select: 'name username avatarUrl' },
  { path: 'destination', select: 'name slug' },
];

async function withLikedFlag(posts, userId) {
  const pub = posts.map((p) => p.toPublicJSON());
  if (!userId) return pub.map((p) => ({ ...p, likedByMe: false }));
  const ids = posts.map((p) => p._id);
  const likes = await Like.find({ user: userId, post: { $in: ids } }).select('post');
  const liked = new Set(likes.map((l) => l.post.toString()));
  return pub.map((p) => ({ ...p, likedByMe: liked.has(p._id.toString()) }));
}

// POST /posts — media is either mediaUrls (bundled assets/... paths or
// http(s) URLs, 1-10) or mediaData (a device photo as a data URI, same
// validator and 2MB cap as stories).
router.post(
  '/',
  auth,
  asyncHandler(async (req, res) => {
    const {
      caption,
      destinationId,
      budgetLevel,
      travelStyle,
      tripStartDate,
      tripEndDate,
      mediaUrls,
      mediaData,
    } = req.body || {};
    if (!caption || !caption.trim()) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'caption is required');
    }
    let upload = null;
    if (mediaData !== undefined && mediaData !== null && mediaData !== '') {
      upload = parseDataImageUri(mediaData);
      if (!upload) {
        throw new ApiError(400, 'VALIDATION_ERROR', UPLOAD_ERROR);
      }
    }
    if (!upload && (!Array.isArray(mediaUrls) || mediaUrls.length < 1 || mediaUrls.length > 10)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'mediaUrls must be an array of 1–10 strings (or send the photo as mediaData)');
    }
    if (budgetLevel && !['budget', 'mid-range', 'premium'].includes(budgetLevel)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'budgetLevel must be budget, mid-range or premium');
    }
    const post = await Post.create({
      author: req.user._id,
      caption: caption.trim(),
      mediaUrls: Array.isArray(mediaUrls) ? mediaUrls : [],
      mediaData: upload ? String(mediaData).trim() : '',
      destination: destinationId && mongoose.Types.ObjectId.isValid(destinationId) ? destinationId : null,
      budgetLevel: budgetLevel || null,
      travelStyle: travelStyle || '',
      tripStartDate: tripStartDate || null,
      tripEndDate: tripEndDate || null,
    });
    await post.populate(POST_POPULATE);
    return ok(res, { ...post.toPublicJSON(), likedByMe: false }, 201);
  })
);

// GET /posts/feed — followed + own, newest first
router.get(
  '/feed',
  auth,
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req);
    const follows = await Follow.find({ follower: req.user._id }).select('following');
    const authors = [req.user._id, ...follows.map((f) => f.following)];
    // Approved posts from followed + own authors, plus the requester's own
    // posts regardless of status (author sees their own pending/rejected).
    const filter = {
      author: { $in: authors },
      $or: [{ status: 'approved' }, { author: req.user._id }],
    };
    const [posts, total] = await Promise.all([
      Post.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate(POST_POPULATE),
      Post.countDocuments(filter),
    ]);
    return ok(res, await withLikedFlag(posts, req.user._id), 200, {
      pagination: paginationMeta(page, limit, total),
    });
  })
);

// GET /posts/explore — public, newest first. Logged-in callers also get
// correct likedByMe flags; guests get likedByMe: false. The caller's OWN
// posts are included regardless of status (a pending post is visible to its
// author here too, so posting never looks like it vanished); everyone else
// sees approved posts only.
router.get(
  '/explore',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req);
    const filter = req.user
      ? { $or: [{ status: 'approved' }, { author: req.user._id }] }
      : { status: 'approved' };
    const [posts, total] = await Promise.all([
      Post.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate(POST_POPULATE),
      Post.countDocuments(filter),
    ]);
    return ok(res, await withLikedFlag(posts, req.user ? req.user._id : null), 200, {
      pagination: paginationMeta(page, limit, total),
    });
  })
);

// GET /posts/:id — pending/rejected posts are hidden from everyone except
// the author and admins (guests see only approved posts).
router.get(
  '/:id',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.id).populate(POST_POPULATE);
    if (!post) throw new ApiError(404, 'NOT_FOUND', 'Post not found');
    const isAuthor = req.user && post.author._id.equals(req.user._id);
    const isAdmin = req.user && req.user.role === 'admin';
    if (post.status !== 'approved' && !isAuthor && !isAdmin) {
      throw new ApiError(404, 'NOT_FOUND', 'Post not found');
    }
    return ok(res, post.toPublicJSON());
  })
);

// DELETE /posts/:id — owner only
router.delete(
  '/:id',
  auth,
  asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.id);
    if (!post) throw new ApiError(404, 'NOT_FOUND', 'Post not found');
    if (!post.author.equals(req.user._id)) {
      throw new ApiError(403, 'FORBIDDEN', 'Only the post author can delete it');
    }
    await Promise.all([
      Like.deleteMany({ post: post._id }),
      Comment.deleteMany({ post: post._id }),
      Notification.deleteMany({ post: post._id }),
    ]);
    await post.deleteOne();
    return ok(res, { message: 'Post deleted' });
  })
);

// POST /posts/:id/like
router.post(
  '/:id/like',
  auth,
  asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.id);
    if (!post) throw new ApiError(404, 'NOT_FOUND', 'Post not found');
    const existing = await Like.findOne({ user: req.user._id, post: post._id });
    if (existing) return ok(res, { liked: true, likesCount: post.likesCount });
    await Like.create({ user: req.user._id, post: post._id });
    await Post.updateOne({ _id: post._id }, { $inc: { likesCount: 1 } });
    if (!post.author.equals(req.user._id)) {
      await Notification.create({
        recipient: post.author,
        type: 'like',
        actor: req.user._id,
        post: post._id,
        message: `${req.user.username} liked your post`,
      });
    }
    const updated = await Post.findById(post._id);
    return ok(res, { liked: true, likesCount: updated.likesCount }, 201);
  })
);

// DELETE /posts/:id/like
router.delete(
  '/:id/like',
  auth,
  asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.id);
    if (!post) throw new ApiError(404, 'NOT_FOUND', 'Post not found');
    const removed = await Like.findOneAndDelete({ user: req.user._id, post: post._id });
    if (removed) await Post.updateOne({ _id: post._id }, { $inc: { likesCount: -1 } });
    const updated = await Post.findById(post._id);
    return ok(res, { liked: false, likesCount: updated.likesCount });
  })
);

// GET /posts/:id/comments
router.get(
  '/:id/comments',
  asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.id);
    if (!post) throw new ApiError(404, 'NOT_FOUND', 'Post not found');
    const { page, limit, skip } = parsePagination(req);
    const [comments, total] = await Promise.all([
      Comment.find({ post: post._id })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('author', 'name username avatarUrl'),
      Comment.countDocuments({ post: post._id }),
    ]);
    return ok(res, comments, 200, { pagination: paginationMeta(page, limit, total) });
  })
);

// POST /posts/:id/comments
router.post(
  '/:id/comments',
  auth,
  asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.id);
    if (!post) throw new ApiError(404, 'NOT_FOUND', 'Post not found');
    const { text } = req.body || {};
    if (!text || !text.trim()) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'text is required');
    }
    const comment = await Comment.create({
      post: post._id,
      author: req.user._id,
      text: text.trim(),
    });
    await Post.updateOne({ _id: post._id }, { $inc: { commentsCount: 1 } });
    if (!post.author.equals(req.user._id)) {
      await Notification.create({
        recipient: post.author,
        type: 'comment',
        actor: req.user._id,
        post: post._id,
        message: `${req.user.username} commented on your post`,
      });
    }
    await comment.populate('author', 'name username avatarUrl');
    return ok(res, comment, 201);
  })
);

// DELETE /comments/:id — comment owner or post author
router.delete(
  '/comments/:id',
  auth,
  asyncHandler(async (req, res) => {
    const comment = await Comment.findById(req.params.id).populate('post', 'author');
    if (!comment) throw new ApiError(404, 'NOT_FOUND', 'Comment not found');
    const isCommentOwner = comment.author.equals(req.user._id);
    const isPostAuthor = comment.post && comment.post.author.equals(req.user._id);
    if (!isCommentOwner && !isPostAuthor) {
      throw new ApiError(403, 'FORBIDDEN', 'Only the comment author or the post author can delete it');
    }
    await Post.updateOne({ _id: comment.post._id }, { $inc: { commentsCount: -1 } });
    await comment.deleteOne();
    return ok(res, { message: 'Comment deleted' });
  })
);

module.exports = router;
