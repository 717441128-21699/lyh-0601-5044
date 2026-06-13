const mongoose = require('mongoose');

const InventorySchema = new mongoose.Schema(
  {
    skuCode: {
      type: String,
      required: true,
      unique: true,
    },
    variety: {
      type: String,
      required: true,
    },
    grade: {
      type: String,
      enum: ['特级', '一级', '二级', '三级'],
      required: true,
    },
    quantity: {
      type: Number,
      default: 0,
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
      shelfLife: Number,
    },
    safetyStock: {
      type: Number,
      default: 100,
    },
    isBelowSafety: {
      type: Boolean,
      default: false,
    },
    averagePrice: {
      type: Number,
      default: 0,
    },
    totalValue: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['in_stock', 'low_stock', 'out_of_stock', 'reserved'],
      default: 'in_stock',
    },
    lastInboundAt: Date,
    lastOutboundAt: Date,
    lastCountAt: Date,
    notes: String,
  },
  {
    timestamps: true,
  }
);

InventorySchema.index({ variety: 1, grade: 1 });
InventorySchema.index({ status: 1 });
InventorySchema.index({ isBelowSafety: 1 });
InventorySchema.index({ location: 1 });

module.exports = mongoose.model('Inventory', InventorySchema);
