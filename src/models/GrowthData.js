const mongoose = require('mongoose');

const GrowthDataSchema = new mongoose.Schema(
  {
    tree: {
      type: mongoose.Schema.ObjectId,
      ref: 'Tree',
      required: true,
    },
    sugarContent: {
      type: Number,
      min: 0,
      max: 30,
    },
    firmness: {
      type: Number,
      min: 0,
      max: 20,
    },
    colorIndex: {
      type: Number,
      min: 0,
      max: 1,
    },
    size: {
      type: Number,
      min: 0,
    },
    weight: {
      type: Number,
      min: 0,
    },
    temperature: Number,
    humidity: Number,
    soilMoisture: Number,
    maturityScore: {
      type: Number,
      min: 0,
      max: 100,
    },
    collectedBy: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    collectionSource: {
      type: String,
      enum: ['sensor', 'manual'],
      default: 'sensor',
    },
    notes: String,
  },
  {
    timestamps: true,
  }
);

GrowthDataSchema.index({ tree: 1, createdAt: -1 });

module.exports = mongoose.model('GrowthData', GrowthDataSchema);
