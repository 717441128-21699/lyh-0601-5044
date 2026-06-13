const mongoose = require('mongoose');

const DailyReportSchema = new mongoose.Schema(
  {
    reportDate: {
      type: Date,
      required: true,
    },
    reportCode: {
      type: String,
      required: true,
      unique: true,
    },
    harvestStats: {
      totalTasks: { type: Number, default: 0 },
      completedTasks: { type: Number, default: 0 },
      totalWeight: { type: Number, default: 0 },
      gradeDistribution: {
        '特级': { type: Number, default: 0 },
        '一级': { type: Number, default: 0 },
        '二级': { type: Number, default: 0 },
        '三级': { type: Number, default: 0 },
      },
      byPlot: {},
      byVariety: {},
    },
    inventoryStats: {
      totalStock: { type: Number, default: 0 },
      inboundQuantity: { type: Number, default: 0 },
      outboundQuantity: { type: Number, default: 0 },
      lowStockItems: { type: Number, default: 0 },
      byVariety: {},
      byGrade: {},
    },
    salesStats: {
      totalOrders: { type: Number, default: 0 },
      totalAmount: { type: Number, default: 0 },
      completedOrders: { type: Number, default: 0 },
      pendingOrders: { type: Number, default: 0 },
    },
    workerStats: {
      totalWorkers: { type: Number, default: 0 },
      activeWorkers: { type: Number, default: 0 },
      idleWorkers: { type: Number, default: 0 },
      workingWorkers: { type: Number, default: 0 },
      avgEfficiency: { type: Number, default: 0 },
    },
    qualityStats: {
      inspectionCount: { type: Number, default: 0 },
      passCount: { type: Number, default: 0 },
      rejectCount: { type: Number, default: 0 },
      passRate: { type: Number, default: 0 },
      avgQualityScore: { type: Number, default: 0 },
    },
    generatedAt: {
      type: Date,
      default: Date.now,
    },
    generatedBy: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    status: {
      type: String,
      enum: ['draft', 'final', 'archived'],
      default: 'final',
    },
    notes: String,
  },
  {
    timestamps: true,
  }
);

DailyReportSchema.index({ reportDate: -1 });
DailyReportSchema.index({ reportCode: 1 }, { unique: true });

module.exports = mongoose.model('DailyReport', DailyReportSchema);
