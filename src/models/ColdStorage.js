const mongoose = require('mongoose');

const ColdStorageSchema = new mongoose.Schema(
  {
    locationCode: {
      type: String,
      required: true,
      unique: true,
    },
    zone: {
      type: String,
      enum: ['A区', 'B区', 'C区', 'D区'],
      required: true,
    },
    row: String,
    column: String,
    layer: Number,
    capacity: {
      type: Number,
      default: 1000,
    },
    currentStock: {
      type: Number,
      default: 0,
    },
    temperature: {
      type: Number,
      default: 0,
    },
    humidity: {
      type: Number,
      default: 85,
    },
    available: {
      type: Boolean,
      default: true,
    },
    status: {
      type: String,
      enum: ['normal', 'maintenance', 'full'],
      default: 'normal',
    },
    currentVariety: String,
    currentGrade: String,
    lastStockUpdate: Date,
    notes: String,
  },
  {
    timestamps: true,
  }
);

ColdStorageSchema.index({ zone: 1, available: 1 });
ColdStorageSchema.index({ locationCode: 1 }, { unique: true });

module.exports = mongoose.model('ColdStorage', ColdStorageSchema);
