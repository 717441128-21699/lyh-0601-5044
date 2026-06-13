const asyncHandler = require('../middleware/asyncHandler');
const HarvestTask = require('../models/HarvestTask');
const Tree = require('../models/Tree');
const Worker = require('../models/Worker');
const { generateTaskCode, calculateHarvestPriority } = require('../utils');
const notificationService = require('../services/notificationService');

exports.getTasks = asyncHandler(async (req, res, next) => {
  const {
    page = 1,
    limit = 20,
    status,
    plot,
    variety,
    taskDate,
    assignedWorker,
    sort = 'priority -createdAt',
  } = req.query;

  const query = {};
  if (status) query.status = status;
  if (plot) query.plot = plot;
  if (variety) query.variety = variety;
  if (assignedWorker) query.assignedWorker = assignedWorker;
  if (taskDate) {
    const start = new Date(taskDate);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    query.taskDate = { $gte: start, $lt: end };
  }

  const tasks = await HarvestTask.find(query)
    .sort(sort)
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('trees', 'treeCode variety plot status currentMaturityScore')
    .populate('assignedWorker', 'workerCode name phone skills');

  const total = await HarvestTask.countDocuments(query);

  res.status(200).json({
    success: true,
    data: tasks,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

exports.getTask = asyncHandler(async (req, res, next) => {
  const task = await HarvestTask.findById(req.params.id)
    .populate('trees', 'treeCode variety plot status currentMaturityScore estimatedYield')
    .populate('assignedWorker', 'workerCode name phone skills status')
    .populate('createdBy', 'name');

  if (!task) {
    return res.status(404).json({
      success: false,
      message: '采摘任务不存在',
    });
  }

  res.status(200).json({
    success: true,
    data: task,
  });
});

exports.createTask = asyncHandler(async (req, res, next) => {
  const { trees, taskDate, plot, variety, ...rest } = req.body;

  const taskCode = generateTaskCode('HARVEST');

  const task = await HarvestTask.create({
    ...rest,
    taskCode,
    taskDate: taskDate || new Date(),
    plot,
    variety,
    trees: trees || [],
    treeCount: trees ? trees.length : 0,
    createdBy: req.user._id,
  });

  res.status(201).json({
    success: true,
    data: task,
  });
});

exports.updateTask = asyncHandler(async (req, res, next) => {
  let task = await HarvestTask.findById(req.params.id);

  if (!task) {
    return res.status(404).json({
      success: false,
      message: '采摘任务不存在',
    });
  }

  const updateData = { ...req.body };
  if (updateData.trees) {
    updateData.treeCount = updateData.trees.length;
  }

  task = await HarvestTask.findByIdAndUpdate(req.params.id, updateData, {
    new: true,
    runValidators: true,
  });

  if (req.body.status && req.body.status !== task.status) {
    notificationService.sendTaskNotification(task, 'update');
  }

  res.status(200).json({
    success: true,
    data: task,
  });
});

exports.deleteTask = asyncHandler(async (req, res, next) => {
  const task = await HarvestTask.findById(req.params.id);

  if (!task) {
    return res.status(404).json({
      success: false,
      message: '采摘任务不存在',
    });
  }

  await HarvestTask.findByIdAndDelete(req.params.id);

  res.status(200).json({
    success: true,
    message: '采摘任务已删除',
  });
});

exports.generateDailyTasks = asyncHandler(async (req, res, next) => {
  const { taskDate = new Date(), minMaturityScore = 70 } = req.body;

  const harvestableTrees = await Tree.find({
    status: 'harvestable',
    currentMaturityScore: { $gte: minMaturityScore },
  }).sort({ plot: 1, currentMaturityScore: -1 });

  if (harvestableTrees.length === 0) {
    return res.status(200).json({
      success: true,
      message: '没有可采摘的果树',
      data: [],
      treeCount: 0,
    });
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
        priority: 0,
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
      taskDate: new Date(taskDate),
      plot: group.plot,
      variety: group.variety,
      trees: group.trees,
      treeCount: group.trees.length,
      estimatedYield: group.totalYield,
      priority,
      priorityLevel,
      status: 'pending',
      createdBy: req.user._id,
    });

    await task.save();
    tasks.push(task);
  }

  tasks.sort((a, b) => b.priority - a.priority);

  notificationService.sendSystemNotification(
    '每日采摘任务已生成',
    `已生成 ${tasks.length} 个采摘任务，共涉及 ${harvestableTrees.length} 棵果树，请及时分派工人。`,
    'high'
  );

  res.status(201).json({
    success: true,
    message: `成功生成 ${tasks.length} 个采摘任务`,
    data: tasks,
    treeCount: harvestableTrees.length,
  });
});

exports.assignWorker = asyncHandler(async (req, res, next) => {
  const { workerId } = req.body;

  const task = await HarvestTask.findById(req.params.id);
  if (!task) {
    return res.status(404).json({
      success: false,
      message: '采摘任务不存在',
    });
  }

  if (task.status !== 'pending') {
    return res.status(400).json({
      success: false,
      message: '只有待处理的任务才能分派工人',
    });
  }

  const worker = await Worker.findById(workerId);
  if (!worker) {
    return res.status(404).json({
      success: false,
      message: '工人不存在',
    });
  }

  if (worker.status !== 'idle') {
    return res.status(400).json({
      success: false,
      message: '工人当前状态不是空闲，无法分派任务',
    });
  }

  const skillMatch = worker.skills.some(skill => skill.includes(task.variety));
  if (!skillMatch) {
    return res.status(400).json({
      success: false,
      message: '工人技能不匹配，无法分派此品种的采摘任务',
    });
  }

  task.assignedWorker = workerId;
  task.status = 'assigned';
  task.assignedAt = new Date();

  await task.save();

  worker.status = 'working';
  worker.currentTask = task._id;
  await worker.save();

  await notificationService.sendTaskNotification(task, 'new');

  res.status(200).json({
    success: true,
    message: '任务分派成功',
    data: task,
  });
});

exports.autoAssignWorkers = asyncHandler(async (req, res, next) => {
  const pendingTasks = await HarvestTask.find({ status: 'pending' }).sort('priority -createdAt');

  if (pendingTasks.length === 0) {
    return res.status(200).json({
      success: true,
      message: '没有待分派的任务',
      data: [],
    });
  }

  const assignedTasks = [];
  const unavailableWorkers = new Set();

  for (const task of pendingTasks) {
    const varietySkill = `${task.variety}采摘`;

    const availableWorkers = await Worker.find({
      status: 'idle',
      skills: { $in: [varietySkill] },
      _id: { $nin: Array.from(unavailableWorkers) },
    }).sort({ skillLevel: -1 });

    if (availableWorkers.length > 0) {
      const worker = availableWorkers[0];

      task.assignedWorker = worker._id;
      task.status = 'assigned';
      task.assignedAt = new Date();
      await task.save();

      worker.status = 'working';
      worker.currentTask = task._id;
      await worker.save();

      unavailableWorkers.add(worker._id);
      assignedTasks.push(task);

      await notificationService.sendTaskNotification(task, 'new');
    }
  }

  res.status(200).json({
    success: true,
    message: `自动分派了 ${assignedTasks.length} 个任务`,
    data: assignedTasks,
    totalPending: pendingTasks.length,
    assignedCount: assignedTasks.length,
  });
});

exports.startTask = asyncHandler(async (req, res, next) => {
  const task = await HarvestTask.findById(req.params.id);

  if (!task) {
    return res.status(404).json({
      success: false,
      message: '采摘任务不存在',
    });
  }

  if (task.status !== 'assigned') {
    return res.status(400).json({
      success: false,
      message: '只有已分派的任务才能开始',
    });
  }

  task.status = 'in_progress';
  task.startedAt = new Date();
  await task.save();

  res.status(200).json({
    success: true,
    message: '任务已开始',
    data: task,
  });
});

exports.completeTask = asyncHandler(async (req, res, next) => {
  const task = await HarvestTask.findById(req.params.id);

  if (!task) {
    return res.status(404).json({
      success: false,
      message: '采摘任务不存在',
    });
  }

  if (task.status !== 'in_progress') {
    return res.status(400).json({
      success: false,
      message: '只有进行中的任务才能完成',
    });
  }

  task.status = 'completed';
  task.completedAt = new Date();
  await task.save();

  if (task.assignedWorker) {
    const worker = await Worker.findById(task.assignedWorker);
    if (worker) {
      worker.status = 'idle';
      worker.currentTask = null;
      worker.todayCompleted += 1;
      await worker.save();
    }
  }

  await notificationService.sendTaskNotification(task, 'completed');

  res.status(200).json({
    success: true,
    message: '任务已完成',
    data: task,
  });
});

exports.cancelTask = asyncHandler(async (req, res, next) => {
  const { reason } = req.body;

  const task = await HarvestTask.findById(req.params.id);

  if (!task) {
    return res.status(404).json({
      success: false,
      message: '采摘任务不存在',
    });
  }

  if (task.status === 'completed' || task.status === 'cancelled') {
    return res.status(400).json({
      success: false,
      message: '该任务状态无法取消',
    });
  }

  const workerId = task.assignedWorker;

  task.status = 'cancelled';
  task.notes = reason || task.notes;
  await task.save();

  if (workerId) {
    const worker = await Worker.findById(workerId);
    if (worker) {
      worker.status = 'idle';
      worker.currentTask = null;
      await worker.save();
    }
  }

  await notificationService.sendTaskNotification(task, 'cancelled');

  res.status(200).json({
    success: true,
    message: '任务已取消',
    data: task,
  });
});

exports.getTaskStats = asyncHandler(async (req, res, next) => {
  const { taskDate, plot } = req.query;

  const query = {};
  if (taskDate) {
    const start = new Date(taskDate);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    query.taskDate = { $gte: start, $lt: end };
  }
  if (plot) query.plot = plot;

  const statusStats = await HarvestTask.aggregate([
    { $match: query },
    { $group: { _id: '$status', count: { $sum: 1 }, totalYield: { $sum: '$estimatedYield' } } },
  ]);

  const priorityStats = await HarvestTask.aggregate([
    { $match: query },
    { $group: { _id: '$priorityLevel', count: { $sum: 1 } } },
  ]);

  const plotStats = await HarvestTask.aggregate([
    { $match: query },
    { $group: { _id: '$plot', count: { $sum: 1 }, totalYield: { $sum: '$estimatedYield' } } },
  ]);

  const varietyStats = await HarvestTask.aggregate([
    { $match: query },
    { $group: { _id: '$variety', count: { $sum: 1 }, totalYield: { $sum: '$estimatedYield' } } },
  ]);

  const totalTasks = await HarvestTask.countDocuments(query);
  const completedTasks = await HarvestTask.countDocuments({ ...query, status: 'completed' });

  res.status(200).json({
    success: true,
    data: {
      totalTasks,
      completedTasks,
      completionRate: totalTasks > 0 ? (completedTasks / totalTasks * 100).toFixed(2) : 0,
      statusStats,
      priorityStats,
      plotStats,
      varietyStats,
    },
  });
});
