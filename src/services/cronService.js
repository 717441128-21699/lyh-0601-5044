const cron = require('node-cron');
const DailyReport = require('../models/DailyReport');
const HarvestTask = require('../models/HarvestTask');
const HarvestRecord = require('../models/HarvestRecord');
const Inventory = require('../models/Inventory');
const InboundRecord = require('../models/InboundRecord');
const OutboundTask = require('../models/OutboundTask');
const SalesOrder = require('../models/SalesOrder');
const Worker = require('../models/Worker');
const Tree = require('../models/Tree');
const RestockSuggestion = require('../models/RestockSuggestion');
const { generateTaskCode, calculateHarvestPriority } = require('../utils');
const notificationService = require('./notificationService');

class CronService {
  constructor() {
    this.tasks = [];
  }

  init() {
    console.log('初始化定时任务...');

    this.scheduleDailyReport();
    this.scheduleDailyTaskGeneration();
    this.scheduleDailyWorkerReset();
    this.scheduleStockCheck();

    console.log('定时任务已启动');
  }

  scheduleDailyReport() {
    const cronTime = process.env.CRON_DAILY_REPORT_TIME || '0 1 * * *';
    const task = cron.schedule(cronTime, async () => {
      console.log('开始生成每日报表...');
      try {
        await this.generateDailyReport();
        console.log('每日报表生成完成');
      } catch (error) {
        console.error('生成每日报表失败:', error);
      }
    });

    this.tasks.push({ name: 'dailyReport', task });
    console.log(`每日报表定时任务已设置 (${cronTime})`);
  }

  scheduleDailyTaskGeneration() {
    const cronTime = process.env.CRON_DAILY_TASK_TIME || '0 6 * * *';
    const task = cron.schedule(cronTime, async () => {
      console.log('开始生成每日采摘任务...');
      try {
        await this.generateDailyHarvestTasks();
        console.log('每日采摘任务生成完成');
      } catch (error) {
        console.error('生成每日采摘任务失败:', error);
      }
    });

    this.tasks.push({ name: 'dailyTaskGeneration', task });
    console.log(`每日采摘任务定时任务已设置 (${cronTime})`);
  }

  scheduleDailyWorkerReset() {
    const cronTime = '0 0 * * *';
    const task = cron.schedule(cronTime, async () => {
      console.log('开始重置工人每日统计...');
      try {
        await Worker.updateMany({}, { $set: { todayCompleted: 0 } });
        console.log('工人每日统计重置完成');
      } catch (error) {
        console.error('重置工人每日统计失败:', error);
      }
    });

    this.tasks.push({ name: 'dailyWorkerReset', task });
    console.log(`工人每日统计重置定时任务已设置 (${cronTime})`);
  }

  scheduleStockCheck() {
    const cronTime = '0 8 * * *';
    const task = cron.schedule(cronTime, async () => {
      console.log('开始检查库存...');
      try {
        await this.checkLowStockAndGenerateSuggestions();
        console.log('库存检查完成');
      } catch (error) {
        console.error('库存检查失败:', error);
      }
    });

    this.tasks.push({ name: 'stockCheck', task });
    console.log(`库存检查定时任务已设置 (${cronTime})`);
  }

  async generateDailyReport() {
    const reportDate = new Date();
    reportDate.setDate(reportDate.getDate() - 1);
    reportDate.setHours(0, 0, 0, 0);

    const endOfDay = new Date(reportDate);
    endOfDay.setHours(23, 59, 59, 999);

    const reportCode = `RPT-${reportDate.toISOString().slice(0, 10).replace(/-/g, '')}`;

    const existing = await DailyReport.findOne({ reportCode });
    if (existing) {
      console.log(`报表 ${reportCode} 已存在，跳过生成`);
      return;
    }

    const taskDateQuery = {
      taskDate: { $gte: reportDate, $lte: endOfDay },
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
      createdAt: { $gte: reportDate, $lte: endOfDay },
      status: 'completed',
    });
    const inboundQuantity = inboundRecords.reduce((sum, r) => sum + r.quantity, 0);

    const outboundTasks = await OutboundTask.find({
      createdAt: { $gte: reportDate, $lte: endOfDay },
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
      createdAt: { $gte: reportDate, $lte: endOfDay },
    };
    const totalOrders = await SalesOrder.countDocuments(ordersQuery);
    const completedOrders = await SalesOrder.countDocuments({ ...ordersQuery, status: 'completed' });
    const pendingOrders = await SalesOrder.countDocuments({
      ...ordersQuery,
      status: { $in: ['pending', 'approved', 'processing'] },
    });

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
      createdAt: { $gte: reportDate, $lte: endOfDay },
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
      reportDate,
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
      status: 'final',
    });

    await notificationService.sendReportNotification(report, 'daily');

    return report;
  }

  async generateDailyHarvestTasks() {
    const taskDate = new Date();
    taskDate.setHours(0, 0, 0, 0);

    const harvestableTrees = await Tree.find({
      status: 'harvestable',
      currentMaturityScore: { $gte: 70 },
    }).sort({ plot: 1, currentMaturityScore: -1 });

    if (harvestableTrees.length === 0) {
      console.log('没有可采摘的果树');
      return [];
    }

    const existingTasks = await HarvestTask.countDocuments({
      taskDate: { $gte: taskDate, $lt: new Date(taskDate.getTime() + 24 * 60 * 60 * 1000) },
    });

    if (existingTasks > 0) {
      console.log('今日采摘任务已存在，跳过生成');
      return [];
    }

    const groupedTrees = {};
    harvestableTrees.forEach(tree => {
      const key = `${tree.plot}-${tree.variety}`;
      if (!groupedTrees[key]) {
        groupedTrees[key] = {
          plot: tree.plot,
          variety: tree.variety,
          trees: [],
          avgMaturity: 0,
          totalYield: 0,
        };
      }
      groupedTrees[key].trees.push(tree._id);
      groupedTrees[key].totalYield += tree.estimatedYield || 0;
      groupedTrees[key].avgMaturity =
        groupedTrees[key].trees.length === 1
          ? tree.currentMaturityScore
          : (groupedTrees[key].avgMaturity * (groupedTrees[key].trees.length - 1) + tree.currentMaturityScore) /
            groupedTrees[key].trees.length;
    });

    const tasks = [];
    for (const key of Object.keys(groupedTrees)) {
      const group = groupedTrees[key];
      const sampleTree = { variety: group.variety, age: 0, plot: group.plot };
      const priority = calculateHarvestPriority(sampleTree, group.avgMaturity);

      const priorityLevel = priority >= 80 ? 'high' : priority >= 60 ? 'medium' : 'low';

      const taskCode = generateTaskCode('HARVEST');
      const task = new HarvestTask({
        taskCode,
        taskDate,
        plot: group.plot,
        variety: group.variety,
        trees: group.trees,
        treeCount: group.trees.length,
        estimatedYield: group.totalYield,
        priority,
        priorityLevel,
        status: 'pending',
      });

      await task.save();
      tasks.push(task);
    }

    tasks.sort((a, b) => b.priority - a.priority);

    await notificationService.sendSystemNotification(
      '每日采摘任务已生成',
      `已生成 ${tasks.length} 个采摘任务，共涉及 ${harvestableTrees.length} 棵果树，请及时分派工人。`,
      'high'
    );

    return tasks;
  }

  async checkLowStockAndGenerateSuggestions() {
    const lowStockItems = await Inventory.find({
      isBelowSafety: true,
      quantity: { $lte: 1000 },
    });

    const generatedSuggestions = [];

    for (const item of lowStockItems) {
      const existing = await RestockSuggestion.findOne({
        variety: item.variety,
        grade: item.grade,
        status: { $in: ['pending', 'in_progress'] },
      });

      if (!existing) {
        const suggestedQuantity = item.safetyStock * 2 - item.quantity;

        const suggestion = await RestockSuggestion.create({
          suggestionCode: generateTaskCode('RS'),
          variety: item.variety,
          grade: item.grade,
          currentStock: item.quantity,
          safetyStock: item.safetyStock,
          suggestedQuantity: Math.max(suggestedQuantity, item.safetyStock),
          reason: '库存低于安全线',
          priority: item.quantity <= 0 ? 'high' : 'medium',
          status: 'pending',
        });

        generatedSuggestions.push(suggestion);
        notificationService.sendInventoryWarning(item, item.quantity <= 0 ? 'out' : 'low');
      }
    }

    return generatedSuggestions;
  }

  stopAll() {
    this.tasks.forEach(({ name, task }) => {
      task.stop();
      console.log(`已停止定时任务: ${name}`);
    });
    this.tasks = [];
  }
}

module.exports = new CronService();
