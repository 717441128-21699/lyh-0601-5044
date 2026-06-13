const mongoose = require('mongoose');

const HarvestTaskSchema = new mongoose.Schema(
  {
    taskCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    taskDate: {
      type: Date,
      required: true,
    },
    plot: {
      type: String,
      required: true,
    },
    variety: {
      type: String,
      required: true,
    },
    trees: [
      {
        type: mongoose.Schema.ObjectId,
        ref: 'Tree',
      },
    ],
    treeCount: {
      type: Number,
      default: 0,
    },
    estimatedYield: {
      type: Number,
      default: 0,
    },
    priority: {
      type: Number,
      default: 0,
    },
    priorityLevel: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium',
    },
    status: {
      type: String,
      enum: ['pending', 'assigned', 'in_progress', 'completed', 'cancelled'],
      default: 'pending',
    },
    assignedWorker: {
      type: mongoose.Schema.ObjectId,
      ref: 'Worker',
    },
    assignedAt: Date,
    startedAt: Date,
    completedAt: Date,
    actualYield: {
      type: Number,
      default: 0,
    },
    gradeDistribution: {
      '特级': { type: Number, default: 0 },
      '一级': { type: Number, default: 0 },
      '二级': { type: Number, default: 0 },
      '三级': { type: Number, default: 0 },
    },
    qualityScore: {
      type: Number,
      min: 0,
      max: 100,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    createdBy: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    notes: String,
    rejectionCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

HarvestTaskSchema.index({ taskDate: 1, status: 1, priority: -1 });
HarvestTaskSchema.index({ assignedWorker: 1, status: 1 });
HarvestTaskSchema.index({ plot: 1, taskDate: 1 });

module.exports = mongoose.model('HarvestTask', HarvestTaskSchema);
