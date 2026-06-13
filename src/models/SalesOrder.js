const mongoose = require('mongoose');

const SalesOrderSchema = new mongoose.Schema(
  {
    orderNo: {
      type: String,
      required: true,
      unique: true,
    },
    customerName: {
      type: String,
      required: true,
    },
    customerPhone: String,
    customerAddress: String,
    items: [
      {
        variety: { type: String, required: true },
        grade: { type: String, required: true },
        quantity: { type: Number, required: true },
        unitPrice: { type: Number, default: 0 },
        subtotal: { type: Number, default: 0 },
      },
    ],
    totalAmount: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['pending', 'reviewing', 'approved', 'rejected', 'processing', 'shipped', 'completed', 'cancelled'],
      default: 'pending',
    },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'partial', 'paid', 'refunded'],
      default: 'unpaid',
    },
    deliveryDate: Date,
    deliveryMethod: String,
    trackingNo: String,
    reviewNotes: String,
    reviewedBy: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    reviewedAt: Date,
    stockLocked: {
      type: Boolean,
      default: false,
    },
    stockLockedAt: Date,
    outboundTask: {
      type: mongoose.Schema.ObjectId,
      ref: 'OutboundTask',
    },
    createdBy: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    shippedAt: Date,
    completedAt: Date,
    notes: String,
  },
  {
    timestamps: true,
  }
);

SalesOrderSchema.index({ status: 1, createdAt: -1 });
SalesOrderSchema.index({ customerName: 1 });

module.exports = mongoose.model('SalesOrder', SalesOrderSchema);
