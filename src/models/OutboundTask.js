const mongoose = require('mongoose');

const OutboundTaskSchema = new mongoose.Schema(
  {
    taskCode: {
      type: String,
      required: true,
      unique: true,
    },
    order: {
      type: mongoose.Schema.ObjectId,
      ref: 'SalesOrder',
    },
    orderNo: String,
    taskType: {
      type: String,
      enum: ['sales', 'transfer', 'return', 'other'],
      default: 'sales',
    },
    items: [
      {
        variety: { type: String, required: true },
        grade: { type: String, required: true },
        quantity: { type: Number, required: true },
        location: { type: mongoose.Schema.ObjectId, ref: 'ColdStorage' },
        locationCode: String,
      },
    ],
    totalQuantity: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['pending', 'picking', 'packing', 'shipped', 'completed', 'cancelled'],
      default: 'pending',
    },
    priority: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium',
    },
    assignedPacker: {
      type: mongoose.Schema.ObjectId,
      ref: 'Worker',
    },
    assignedShipper: {
      type: mongoose.Schema.ObjectId,
      ref: 'Worker',
    },
    packerAssignedAt: Date,
    shipperAssignedAt: Date,
    pickedAt: Date,
    packedAt: Date,
    shippedAt: Date,
    completedAt: Date,
    packagingType: String,
    weight: Number,
    trackingNo: String,
    shippingCarrier: String,
    createdBy: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    notes: String,
  },
  {
    timestamps: true,
  }
);

OutboundTaskSchema.index({ status: 1, createdAt: -1 });
OutboundTaskSchema.index({ assignedPacker: 1, status: 1 });
OutboundTaskSchema.index({ assignedShipper: 1, status: 1 });

module.exports = mongoose.model('OutboundTask', OutboundTaskSchema);
