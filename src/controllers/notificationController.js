const asyncHandler = require('../middleware/asyncHandler');
const notificationService = require('../services/notificationService');

exports.getNotifications = asyncHandler(async (req, res, next) => {
  const { page = 1, limit = 20, read, type } = req.query;

  const notifications = await notificationService.getUserNotifications(req.user._id, {
    read: read !== undefined ? read === 'true' : undefined,
    type,
    limit: parseInt(limit),
    skip: (page - 1) * limit,
  });

  const unreadCount = await notificationService.getUnreadCount(req.user._id);

  res.status(200).json({
    success: true,
    data: notifications,
    unreadCount,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
    },
  });
});

exports.getNotification = asyncHandler(async (req, res, next) => {
  const Notification = require('../models/Notification');

  const notification = await Notification.findOne({
    _id: req.params.id,
    'recipients.user': req.user._id,
  });

  if (!notification) {
    return res.status(404).json({
      success: false,
      message: '通知不存在',
    });
  }

  await notificationService.markAsRead(req.params.id, req.user._id);

  res.status(200).json({
    success: true,
    data: notification,
  });
});

exports.markAsRead = asyncHandler(async (req, res, next) => {
  const notification = await notificationService.markAsRead(req.params.id, req.user._id);

  if (!notification) {
    return res.status(404).json({
      success: false,
      message: '通知不存在',
    });
  }

  res.status(200).json({
    success: true,
    message: '已标记为已读',
  });
});

exports.markAllAsRead = asyncHandler(async (req, res, next) => {
  await notificationService.markAllAsRead(req.user._id);

  res.status(200).json({
    success: true,
    message: '所有通知已标记为已读',
  });
});

exports.getUnreadCount = asyncHandler(async (req, res, next) => {
  const count = await notificationService.getUnreadCount(req.user._id);

  res.status(200).json({
    success: true,
    data: {
      unreadCount: count,
    },
  });
});

exports.deleteNotification = asyncHandler(async (req, res, next) => {
  const Notification = require('../models/Notification');

  const notification = await Notification.findOne({
    _id: req.params.id,
    'recipients.user': req.user._id,
  });

  if (!notification) {
    return res.status(404).json({
      success: false,
      message: '通知不存在',
    });
  }

  const index = notification.recipients.findIndex(r => r.user.toString() === req.user._id.toString());
  if (index > -1) {
    notification.recipients.splice(index, 1);
  }

  if (notification.recipients.length === 0) {
    await Notification.findByIdAndDelete(req.params.id);
  } else {
    await notification.save();
  }

  res.status(200).json({
    success: true,
    message: '通知已删除',
  });
});
