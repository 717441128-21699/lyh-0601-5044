const mongoose = require('mongoose');

const TreeSchema = new mongoose.Schema(
  {
    treeCode: {
      type: String,
      required: [true, '请输入果树编号'],
      unique: true,
      trim: true,
    },
    variety: {
      type: String,
      required: [true, '请输入品种'],
      trim: true,
    },
    plot: {
      type: String,
      required: [true, '请输入地块'],
      trim: true,
    },
    row: Number,
    column: Number,
    age: {
      type: Number,
      min: [0, '树龄不能为负数'],
    },
    plantingDate: Date,
    position: {
      lat: Number,
      lng: Number,
    },
    status: {
      type: String,
      enum: ['healthy', 'diseased', 'dormant', 'harvestable'],
      default: 'healthy',
    },
    estimatedYield: {
      type: Number,
      default: 0,
    },
    lastHarvestDate: Date,
    currentMaturityScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    growthStage: {
      type: String,
      enum: ['seedling', 'flowering', 'fruiting', 'mature', 'dormant'],
      default: 'seedling',
    },
    notes: String,
    sensorId: String,
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

TreeSchema.index({ plot: 1, variety: 1 });
TreeSchema.index({ status: 1, currentMaturityScore: -1 });

TreeSchema.virtual('growthData', {
  ref: 'GrowthData',
  localField: '_id',
  foreignField: 'tree',
  justOne: false,
  options: { sort: { createdAt: -1 }, limit: 10 },
});

module.exports = mongoose.model('Tree', TreeSchema);
