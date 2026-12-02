'use strict';

const express = require('express');
const ApiError = require('../utils/ApiError');
const { asyncHandler, ok, parsePagination, paginationMeta } = require('../utils/helpers');
const { auth } = require('../middleware/auth');
const Notification = require('../models/Notification');

const router = express.Router();

// GET /notifications — auth
router.get(
  '/',
  auth,
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req);
    const filter = { recipient: req.user._id };
    const [items, total, unreadCount] = await Promise.all([
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('actor', 'name username avatarUrl')
        .populate('post', 'caption mediaUrls'),
      Notification.countDocuments(filter),
      Notification.countDocuments({ ...filter, read: false }),
    ]);
    return ok(res, items, 200, {
      pagination: paginationMeta(page, limit, total),
      unreadCount,
    });
  })
);

// PUT /notifications/read-all — auth
router.put(
  '/read-all',
  auth,
  asyncHandler(async (req, res) => {
    await Notification.updateMany(
      { recipient: req.user._id, read: false },
      { $set: { read: true } }
    );
    return ok(res, { message: 'All notifications marked as read' });
  })
);

// PUT /notifications/:id/read — auth
router.put(
  '/:id/read',
  auth,
  asyncHandler(async (req, res) => {
    const notif = await Notification.findOne({ _id: req.params.id, recipient: req.user._id });
    if (!notif) throw new ApiError(404, 'NOT_FOUND', 'Notification not found');
    notif.read = true;
    await notif.save();
    return ok(res, notif);
  })
);

module.exports = router;
