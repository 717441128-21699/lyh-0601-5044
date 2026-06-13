const mongoose = require('mongoose');

const InboundRecordSchema = new mongoose.Schema(
  {
    inboundNo: {
      type: String,
      required: true,
      unique: true,
    },
    sourceType: {
      type: String,
      enum: ['harvest', 'purchase', 'return', 'other'],
      default: 'harvest',
    },
    sourceRef: {
      type: mongoose.Schema.ObjectId,
      refPath: 'sourceModel',
    },
    sourceModel: {
      type: String,
    },
    harvestRecord: {
      type: mongoose.Schema.ObjectId,
      ref: 'HarvestRecord',
    },
    variety: {
      type: String,
      required: true,
    },
    grade: {
      type: String,
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 0,
    },
    unit: {
      type: String,
      default: 'kg',
    },
    location: {
      type: mongoose.Schema.ObjectId,
      ref: 'ColdStorage',
    },
    locationCode: String,
    batchNo: String,
    productionDate: Date,
    expiryDate: Date,
    storageCondition: {
      temperature: Number,
      humidity: Number,
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'completed', 'cancelled'],
      default: 'pending',
    },
    operator: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    operatorName: String,
    receivedAt: Date,
    completedAt: Date,
    qualityCheck: {
      passed: Boolean,
      inspector: {
        type: mongoose.Schema.ObjectId,
        ref: 'User',
      },
      inspectedAt: Date,
      notes: String,
    },
    notes: String,
  },
  {
    timestamps: true,
  }
);

InboundRecordSchema.index({ variety: 1, grade: 1, status: 1 });
InboundRecordSchema.index({ createdAt: -1 });

module.exports = mongoose.model('InboundRecord', InboundRecordSchema);
