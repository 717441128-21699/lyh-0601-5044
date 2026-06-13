const asyncHandler = require('../middleware/asyncHandler');
const DailyReport = require('../models/DailyReport');
const HarvestTask = require('../models/HarvestTask');
const HarvestRecord = require('../models/HarvestRecord');
const Inventory = require('../models/Inventory');
const InboundRecord = require('../models/InboundRecord');
const OutboundTask = require('../models/OutboundTask');
const SalesOrder = require('../models/SalesOrder');
const Worker = require('../models/Worker');
const ExcelJS = require('exceljs');
const { generateTaskCode } = require('../utils');
const notificationService = require('../services/notificationService');

exports.getReports = asyncHandler(async (req, res, next) => {
  const {
    page = 1,
    limit = 20,
    startDate,
    endDate,
    sort = '-reportDate',
  } = req.query;

  const query = {};
  if (startDate || endDate) {
    query.reportDate = {};
    if (startDate) query.reportDate.$gte = new Date(startDate);
    if (endDate) query.reportDate.$lte = new Date(endDate);
  }

  const reports = await DailyReport.find(query)
    .sort(sort)
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('generatedBy', 'name');

  const total = await DailyReport.countDocuments(query);

  res.status(200).json({
    success: true,
    data: reports,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

exports.getReport = asyncHandler(async (req, res, next) => {
  const report = await DailyReport.findById(req.params.id)
    .populate('generatedBy', 'name phone');

  if (!report) {
    return res.status(404).json({
      success: false,
      message: '报表不存在',
    });
  }

  res.status(200).json({
    success: true,
    data: report,
  });
});

exports.generateDailyReport = asyncHandler(async (req, res, next) => {
  const { reportDate = new Date() } = req.body;

  const startOfDay = new Date(reportDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(reportDate);
  endOfDay.setHours(23, 59, 59, 999);

  const reportCode = `RPT-${startOfDay.toISOString().slice(0, 10).replace(/-/g, '')}`;

  const existing = await DailyReport.findOne({ reportCode });
  if (existing) {
    return res.status(400).json({
      success: false,
      message: '该日期的报表已存在',
    });
  }

  const taskDateQuery = {
    taskDate: { $gte: startOfDay, $lte: endOfDay },
  };

  const totalTasks = await HarvestTask.countDocuments(taskDateQuery);
  const completedTasks = await HarvestTask.countDocuments({ ...taskDateQuery, status: 'completed' });

  const harvestTasks = await HarvestTask.find(taskDateQuery);
  const totalWeight = harvestTasks.reduce((sum, task) => sum + (task.actualYield || 0), 0);

  const gradeDistribution = { '特级': 0, '一级': 0, '二级': 0, '三级': 0 };
  harvestTasks.forEach(task => {
    if (task.gradeDistribution) {
      Object.keys(gradeDistribution).forEach(grade => {
        gradeDistribution[grade] += task.gradeDistribution[grade] || 0;
      });
    }
  });

  const byPlot = {};
  const byVariety = {};
  harvestTasks.forEach(task => {
    if (!byPlot[task.plot]) {
      byPlot[task.plot] = { tasks: 0, weight: 0 };
    }
    byPlot[task.plot].tasks += 1;
    byPlot[task.plot].weight += task.actualYield || 0;

    if (!byVariety[task.variety]) {
      byVariety[task.variety] = { tasks: 0, weight: 0 };
    }
    byVariety[task.variety].tasks += 1;
    byVariety[task.variety].weight += task.actualYield || 0;
  });

  const inventoryTotal = await Inventory.aggregate([
    { $group: { _id: null, total: { $sum: '$quantity' }, value: { $sum: '$totalValue' } } },
  ]);

  const inboundRecords = await InboundRecord.find({
    createdAt: { $gte: startOfDay, $lte: endOfDay },
    status: 'completed',
  });
  const inboundQuantity = inboundRecords.reduce((sum, r) => sum + r.quantity, 0);

  const outboundTasks = await OutboundTask.find({
    createdAt: { $gte: startOfDay, $lte: endOfDay },
    status: 'completed',
  });
  const outboundQuantity = outboundTasks.reduce((sum, t) => sum + (t.totalQuantity || 0), 0);

  const lowStockItems = await Inventory.countDocuments({ isBelowSafety: true });

  const inventoryByVariety = {};
  const inventoryByGrade = {};
  const allInventory = await Inventory.find();
  allInventory.forEach(item => {
    if (!inventoryByVariety[item.variety]) {
      inventoryByVariety[item.variety] = { quantity: 0, value: 0 };
    }
    inventoryByVariety[item.variety].quantity += item.quantity;
    inventoryByVariety[item.variety].value += item.totalValue;

    if (!inventoryByGrade[item.grade]) {
      inventoryByGrade[item.grade] = { quantity: 0, value: 0 };
    }
    inventoryByGrade[item.grade].quantity += item.quantity;
    inventoryByGrade[item.grade].value += item.totalValue;
  });

  const ordersQuery = {
    createdAt: { $gte: startOfDay, $lte: endOfDay },
  };
  const totalOrders = await SalesOrder.countDocuments(ordersQuery);
  const completedOrders = await SalesOrder.countDocuments({ ...ordersQuery, status: 'completed' });
  const pendingOrders = await SalesOrder.countDocuments({ ...ordersQuery, status: { $in: ['pending', 'approved', 'processing'] } });

  const salesAmount = await SalesOrder.aggregate([
    { $match: { ...ordersQuery, status: { $nin: ['cancelled', 'rejected'] } } },
    { $group: { _id: null, total: { $sum: '$totalAmount' } } },
  ]);

  const totalWorkers = await Worker.countDocuments();
  const activeWorkers = await Worker.countDocuments({ status: { $ne: 'leave' } });
  const idleWorkers = await Worker.countDocuments({ status: 'idle' });
  const workingWorkers = await Worker.countDocuments({ status: 'working' });

  const todayCompleted = await Worker.aggregate([
    { $group: { _id: null, total: { $sum: '$todayCompleted' } } },
  ]);

  const avgEfficiency = totalWorkers > 0
    ? (todayCompleted[0]?.total || 0) / totalWorkers
    : 0;

  const recordsQuery = {
    createdAt: { $gte: startOfDay, $lte: endOfDay },
  };
  const inspectionCount = await HarvestRecord.countDocuments({
    ...recordsQuery,
    status: { $in: ['qualified', 'rejected'] },
  });
  const passCount = await HarvestRecord.countDocuments({ ...recordsQuery, status: 'qualified' });
  const rejectCount = await HarvestRecord.countDocuments({ ...recordsQuery, status: 'rejected' });
  const passRate = inspectionCount > 0 ? (passCount / inspectionCount * 100).toFixed(2) : 0;

  const qualityScores = await HarvestRecord.aggregate([
    { $match: { ...recordsQuery, qualityScore: { $exists: true } } },
    { $group: { _id: null, avg: { $avg: '$qualityScore' } } },
  ]);

  const report = await DailyReport.create({
    reportCode,
    reportDate: startOfDay,
    harvestStats: {
      totalTasks,
      completedTasks,
      totalWeight,
      gradeDistribution,
      byPlot,
      byVariety,
    },
    inventoryStats: {
      totalStock: inventoryTotal[0]?.total || 0,
      inboundQuantity,
      outboundQuantity,
      lowStockItems,
      byVariety: inventoryByVariety,
      byGrade: inventoryByGrade,
    },
    salesStats: {
      totalOrders,
      totalAmount: salesAmount[0]?.total || 0,
      completedOrders,
      pendingOrders,
    },
    workerStats: {
      totalWorkers,
      activeWorkers,
      idleWorkers,
      workingWorkers,
      avgEfficiency,
    },
    qualityStats: {
      inspectionCount,
      passCount,
      rejectCount,
      passRate,
      avgQualityScore: qualityScores[0]?.avg || 0,
    },
    generatedBy: req.user._id,
    status: 'final',
  });

  await notificationService.sendReportNotification(report, 'daily');

  res.status(201).json({
    success: true,
    message: '日报表生成成功',
    data: report,
  });
});

exports.exportReport = asyncHandler(async (req, res, next) => {
  const { format = 'xlsx', type = 'daily', startDate, endDate, plot } = req.query;

  let reports;
  const query = {};
  if (startDate || endDate) {
    query.reportDate = {};
    if (startDate) query.reportDate.$gte = new Date(startDate);
    if (endDate) query.reportDate.$lte = new Date(endDate);
  }

  reports = await DailyReport.find(query).sort('reportDate');

  if (reports.length === 0) {
    return res.status(404).json({
      success: false,
      message: '没有找到报表数据',
    });
  }

  if (type === 'harvest') {
    const harvestRecords = await HarvestRecord.find({
      status: 'qualified',
      ...(startDate || endDate ? { createdAt: {} } : {}),
      ...(startDate ? { 'createdAt.$gte': new Date(startDate) } : {}),
      ...(endDate ? { 'createdAt.$lte': new Date(endDate) } : {}),
      ...(plot ? { plot } : {}),
    }).populate('task', 'plot');

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('采摘数据');

    worksheet.columns = [
      { header: '记录编号', key: 'recordCode', width: 25 },
      { header: '日期', key: 'date', width: 15 },
      { header: '地块', key: 'plot', width: 15 },
      { header: '品种', key: 'variety', width: 15 },
      { header: '品级', key: 'grade', width: 10 },
      { header: '重量(kg)', key: 'weight', width: 12 },
      { header: '数量(个)', key: 'unitCount', width: 12 },
      { header: '质检状态', key: 'status', width: 12 },
    ];

    harvestRecords.forEach(record => {
      worksheet.addRow({
        recordCode: record.recordCode,
        date: record.createdAt.toISOString().slice(0, 10),
        plot: record.plot,
        variety: record.variety,
        grade: record.grade,
        weight: record.weight,
        unitCount: record.unitCount,
        status: record.status,
      });
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=harvest-report-${Date.now()}.xlsx`);

    await workbook.xlsx.write(res);
    return;
  }

  const workbook = new ExcelJS.Workbook();

  reports.forEach(report => {
    const dateStr = report.reportDate.toISOString().slice(0, 10);
    const worksheet = workbook.addWorksheet(dateStr);

    let row = 1;
    worksheet.getCell(`A${row}`).value = '生产经营统计日报表';
    worksheet.getCell(`A${row}`).font = { size: 16, bold: true };
    worksheet.mergeCells(`A${row}:D${row}`);
    row += 2;

    worksheet.getCell(`A${row}`).value = `报表日期：${dateStr}`;
    worksheet.getCell(`A${row}`).font = { bold: true };
    worksheet.mergeCells(`A${row}:D${row}`);
    row += 2;

    worksheet.getCell(`A${row}`).value = '一、采摘统计';
    worksheet.getCell(`A${row}`).font = { size: 12, bold: true };
    worksheet.mergeCells(`A${row}:D${row}`);
    row++;

    worksheet.getCell(`A${row}`).value = '总任务数';
    worksheet.getCell(`B${row}`).value = report.harvestStats.totalTasks;
    worksheet.getCell(`C${row}`).value = '已完成任务';
    worksheet.getCell(`D${row}`).value = report.harvestStats.completedTasks;
    row++;

    worksheet.getCell(`A${row}`).value = '总采摘重量(kg)';
    worksheet.getCell(`B${row}`).value = report.harvestStats.totalWeight;
    worksheet.getCell(`C${row}`).value = '完成率';
    worksheet.getCell(`D${row}`).value = report.harvestStats.totalTasks > 0
      ? `${(report.harvestStats.completedTasks / report.harvestStats.totalTasks * 100).toFixed(1)}%`
      : '0%';
    row += 2;

    worksheet.getCell(`A${row}`).value = '品级分布(kg)';
    worksheet.getCell(`A${row}`).font = { bold: true };
    row++;
    worksheet.getCell(`A${row}`).value = '特级';
    worksheet.getCell(`B${row}`).value = report.harvestStats.gradeDistribution['特级'] || 0;
    worksheet.getCell(`C${row}`).value = '一级';
    worksheet.getCell(`D${row}`).value = report.harvestStats.gradeDistribution['一级'] || 0;
    row++;
    worksheet.getCell(`A${row}`).value = '二级';
    worksheet.getCell(`B${row}`).value = report.harvestStats.gradeDistribution['二级'] || 0;
    worksheet.getCell(`C${row}`).value = '三级';
    worksheet.getCell(`D${row}`).value = report.harvestStats.gradeDistribution['三级'] || 0;
    row += 2;

    worksheet.getCell(`A${row}`).value = '二、库存统计';
    worksheet.getCell(`A${row}`).font = { size: 12, bold: true };
    worksheet.mergeCells(`A${row}:D${row}`);
    row++;

    worksheet.getCell(`A${row}`).value = '总库存(kg)';
    worksheet.getCell(`B${row}`).value = report.inventoryStats.totalStock;
    worksheet.getCell(`C${row}`).value = '低库存品项';
    worksheet.getCell(`D${row}`).value = report.inventoryStats.lowStockItems;
    row++;

    worksheet.getCell(`A${row}`).value = '今日入库(kg)';
    worksheet.getCell(`B${row}`).value = report.inventoryStats.inboundQuantity;
    worksheet.getCell(`C${row}`).value = '今日出库(kg)';
    worksheet.getCell(`D${row}`).value = report.inventoryStats.outboundQuantity;
    row += 2;

    worksheet.getCell(`A${row}`).value = '三、销售统计';
    worksheet.getCell(`A${row}`).font = { size: 12, bold: true };
    worksheet.mergeCells(`A${row}:D${row}`);
    row++;

    worksheet.getCell(`A${row}`).value = '订单总数';
    worksheet.getCell(`B${row}`).value = report.salesStats.totalOrders;
    worksheet.getCell(`C${row}`).value = '已完成订单';
    worksheet.getCell(`D${row}`).value = report.salesStats.completedOrders;
    row++;

    worksheet.getCell(`A${row}`).value = '销售总额(元)';
    worksheet.getCell(`B${row}`).value = report.salesStats.totalAmount;
    worksheet.getCell(`C${row}`).value = '待处理订单';
    worksheet.getCell(`D${row}`).value = report.salesStats.pendingOrders;
    row += 2;

    worksheet.getCell(`A${row}`).value = '四、人员统计';
    worksheet.getCell(`A${row}`).font = { size: 12, bold: true };
    worksheet.mergeCells(`A${row}:D${row}`);
    row++;

    worksheet.getCell(`A${row}`).value = '工人总数';
    worksheet.getCell(`B${row}`).value = report.workerStats.totalWorkers;
    worksheet.getCell(`C${row}`).value = '在岗人数';
    worksheet.getCell(`D${row}`).value = report.workerStats.activeWorkers;
    row++;

    worksheet.getCell(`A${row}`).value = '工作中人数';
    worksheet.getCell(`B${row}`).value = report.workerStats.workingWorkers;
    worksheet.getCell(`C${row}`).value = '空闲人数';
    worksheet.getCell(`D${row}`).value = report.workerStats.idleWorkers;
    row += 2;

    worksheet.getCell(`A${row}`).value = '五、质检统计';
    worksheet.getCell(`A${row}`).font = { size: 12, bold: true };
    worksheet.mergeCells(`A${row}:D${row}`);
    row++;

    worksheet.getCell(`A${row}`).value = '质检总数';
    worksheet.getCell(`B${row}`).value = report.qualityStats.inspectionCount;
    worksheet.getCell(`C${row}`).value = '通过数';
    worksheet.getCell(`D${row}`).value = report.qualityStats.passCount;
    row++;

    worksheet.getCell(`A${row}`).value = '退回数';
    worksheet.getCell(`B${row}`).value = report.qualityStats.rejectCount;
    worksheet.getCell(`C${row}`).value = '通过率';
    worksheet.getCell(`D${row}`).value = `${report.qualityStats.passRate}%`;
  });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename=daily-report-${Date.now()}.xlsx`);

  await workbook.xlsx.write(res);
});

exports.getReportStats = asyncHandler(async (req, res, next) => {
  const { startDate, endDate } = req.query;

  const query = {};
  if (startDate || endDate) {
    query.reportDate = {};
    if (startDate) query.reportDate.$gte = new Date(startDate);
    if (endDate) query.reportDate.$lte = new Date(endDate);
  }

  const reports = await DailyReport.find(query).sort('reportDate');

  const summary = {
    totalHarvestWeight: 0,
    totalSalesAmount: 0,
    totalOrders: 0,
    avgHarvestPerDay: 0,
    avgQualityPassRate: 0,
    reportCount: reports.length,
  };

  if (reports.length > 0) {
    summary.totalHarvestWeight = reports.reduce((sum, r) => sum + r.harvestStats.totalWeight, 0);
    summary.totalSalesAmount = reports.reduce((sum, r) => sum + r.salesStats.totalAmount, 0);
    summary.totalOrders = reports.reduce((sum, r) => sum + r.salesStats.totalOrders, 0);
    summary.avgHarvestPerDay = summary.totalHarvestWeight / reports.length;
    summary.avgQualityPassRate = reports.reduce((sum, r) => sum + parseFloat(r.qualityStats.passRate), 0) / reports.length;
  }

  res.status(200).json({
    success: true,
    data: {
      summary,
      trend: reports.map(r => ({
        date: r.reportDate.toISOString().slice(0, 10),
        harvestWeight: r.harvestStats.totalWeight,
        salesAmount: r.salesStats.totalAmount,
        orders: r.salesStats.totalOrders,
        passRate: r.qualityStats.passRate,
      })),
    },
  });
});

exports.deleteReport = asyncHandler(async (req, res, next) => {
  const report = await DailyReport.findById(req.params.id);

  if (!report) {
    return res.status(404).json({
      success: false,
      message: '报表不存在',
    });
  }

  await DailyReport.findByIdAndDelete(req.params.id);

  res.status(200).json({
    success: true,
    message: '报表已删除',
  });
});

module.exports = {
  getReports,
  getReport,
  generateDailyReport,
  exportReport,
  getReportStats,
  deleteReport,
};
