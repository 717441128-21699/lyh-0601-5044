const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');

const {
  getNotifications,
  getNotification,
  markAsRead,
  markAllAsRead,
  getUnreadCount,
  deleteNotification,
} = require('../controllers/notificationController');

router.route('/unread-count').get(protect, getUnreadCount);
router.route('/mark-all-read').put(protect, markAllAsRead);

router.route('/:id/read').put(protect, markAsRead);
router.route('/:id')
  .get(protect, getNotification)
  .delete(protect, deleteNotification);

router.route('/')
  .get(protect, getNotifications);

module.exports = router;
