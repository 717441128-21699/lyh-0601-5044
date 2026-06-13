const mongoose = require('mongoose');

const NotificationSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: ['task', 'inventory', 'order', 'quality', 'system', 'report'],
      required: true,
    },
    priority: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium',
    },
    recipients: [
      {
        user: { type: mongoose.Schema.ObjectId, ref: 'User' },
        read: { type: Boolean, default: false },
        readAt: Date,
      },
    ],
    recipientRoles: [
      {
        type: String,
        enum: ['owner', 'quality', 'warehouse', 'worker', 'admin'],
      },
    ],
    relatedModel: {
      type: String,
    },
    relatedId: {
      type: mongoose.Schema.ObjectId,
    },
    data: {},
    createdAt: {
      type: Date,
      default: Date.now,
    },
    createdBy: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
    },
  },
  {
    timestamps: true,
  }
);

NotificationSchema.index({ 'recipients.user': 1, 'recipients.read': 1, createdAt: -1 });
NotificationSchema.index({ type: 1, priority: -1 });
NotificationSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Notification', NotificationSchema);
