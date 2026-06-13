const mongoose = require('mongoose');

const HarvestRecordSchema = new mongoose.Schema(
  {
    recordCode: {
      type: String,
      required: true,
      unique: true,
    },
    task: {
      type: mongoose.Schema.ObjectId,
      ref: 'HarvestTask',
      required: true,
    },
    tree: {
      type: mongoose.Schema.ObjectId,
      ref: 'Tree',
    },
    worker: {
      type: mongoose.Schema.ObjectId,
      ref: 'Worker',
      required: true,
    },
    variety: String,
    plot: String,
    weight: {
      type: Number,
      required: [true, '请输入采摘重量'],
      min: [0, '重量不能为负数'],
    },
    unitCount: {
      type: Number,
      default: 0,
    },
    grade: {
      type: String,
      enum: ['特级', '一级', '二级', '三级'],
    },
    qualityParams: {
      size: Number,
      color: Number,
      defectRate: Number,
      sugarContent: Number,
    },
    qualityScore: {
      type: Number,
      min: 0,
      max: 100,
    },
    status: {
      type: String,
      enum: ['pending', 'qualified', 'rejected', 'resubmitted'],
      default: 'pending',
    },
    inspectionResult: {
      passed: Boolean,
      deviation: Number,
      notes: String,
      inspector: {
        type: mongoose.Schema.ObjectId,
        ref: 'User',
      },
      inspectedAt: Date,
    },
    rejectionReason: String,
    resubmissionCount: {
      type: Number,
      default: 0,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
    uploadedBy: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    images: [String],
    notes: String,
  },
  {
    timestamps: true,
  }
);

HarvestRecordSchema.index({ task: 1, status: 1 });
HarvestRecordSchema.index({ worker: 1, createdAt: -1 });
HarvestRecordSchema.index({ variety: 1, grade: 1, status: 1 });

module.exports = mongoose.model('HarvestRecord', HarvestRecordSchema);
