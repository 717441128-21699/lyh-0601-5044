const asyncHandler = require('../middleware/asyncHandler');
const OutboundTask = require('../models/OutboundTask');
const Worker = require('../models/Worker');
const SalesOrder = require('../models/SalesOrder');
const notificationService = require('../services/notificationService');

exports.getOutboundTasks = asyncHandler(async (req, res, next) => {
  const {
    page = 1,
    limit = 20,
    status,
    taskType,
    assignedPacker,
    assignedShipper,
    sort = 'priority -createdAt',
  } = req.query;

  const query = {};
  if (status) query.status = status;
  if (taskType) query.taskType = taskType;
  if (assignedPacker) query.assignedPacker = assignedPacker;
  if (assignedShipper) query.assignedShipper = assignedShipper;

  const tasks = await OutboundTask.find(query)
    .sort(sort)
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('order', 'orderNo customerName customerPhone totalAmount')
    .populate('assignedPacker', 'workerCode name phone')
    .populate('assignedShipper', 'workerCode name phone')
    .populate('createdBy', 'name');

  const total = await OutboundTask.countDocuments(query);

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

exports.getOutboundTask = asyncHandler(async (req, res, next) => {
  const task = await OutboundTask.findById(req.params.id)
    .populate('order', 'orderNo customerName customerPhone customerAddress totalAmount deliveryDate')
    .populate('assignedPacker', 'workerCode name phone skills')
    .populate('assignedShipper', 'workerCode name phone skills')
    .populate('createdBy', 'name phone');

  if (!task) {
    return res.status(404).json({
      success: false,
      message: '出库任务不存在',
    });
  }

  res.status(200).json({
    success: true,
    data: task,
  });
});

exports.assignPacker = asyncHandler(async (req, res, next) => {
  const { workerId } = req.body;

  const task = await OutboundTask.findById(req.params.id);
  if (!task) {
    return res.status(404).json({
      success: false,
      message: '出库任务不存在',
    });
  }

  if (task.status !== 'pending') {
    return res.status(400).json({
      success: false,
      message: '只有待处理的任务才能分配包装人员',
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
      message: '工人当前状态不是空闲',
    });
  }

  if (!worker.skills.includes('包装')) {
    return res.status(400).json({
      success: false,
      message: '该工人没有包装技能',
    });
  }

  task.assignedPacker = workerId;
  task.packerAssignedAt = new Date();
  task.status = 'picking';

  await task.save();

  worker.status = 'working';
  worker.currentTask = task._id;
  await worker.save();

  res.status(200).json({
    success: true,
    message: '包装人员分配成功',
    data: task,
  });
});

exports.assignShipper = asyncHandler(async (req, res, next) => {
  const { workerId } = req.body;

  const task = await OutboundTask.findById(req.params.id);
  if (!task) {
    return res.status(404).json({
      success: false,
      message: '出库任务不存在',
    });
  }

  if (task.status !== 'packing') {
    return res.status(400).json({
      success: false,
      message: '只有包装中的任务才能分配发货人员',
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
      message: '工人当前状态不是空闲',
    });
  }

  if (!worker.skills.includes('出库')) {
    return res.status(400).json({
      success: false,
      message: '该工人没有出库发货技能',
    });
  }

  task.assignedShipper = workerId;
  task.shipperAssignedAt = new Date();

  await task.save();

  res.status(200).json({
    success: true,
    message: '发货人员分配成功',
    data: task,
  });
});

exports.autoAssignWorkers = asyncHandler(async (req, res, next) => {
  const pendingTasks = await OutboundTask.find({ status: 'pending' }).sort('priority -createdAt');

  const packingTasks = await OutboundTask.find({ status: 'packing', assignedShipper: { $exists: false } }).sort('priority -createdAt');

  const results = {
    packersAssigned: 0,
    shippersAssigned: 0,
    tasks: [],
  };

  const availablePackers = await Worker.find({
    status: 'idle',
    skills: { $in: ['包装'] },
  }).sort({ skillLevel: -1 });

  const usedPackers = new Set();
  for (const task of pendingTasks) {
    const availablePacker = availablePackers.find(p => !usedPackers.has(p._id.toString()));
    if (availablePacker) {
      task.assignedPacker = availablePacker._id;
      task.packerAssignedAt = new Date();
      task.status = 'picking';
      await task.save();

      availablePacker.status = 'working';
      availablePacker.currentTask = task._id;
      await availablePacker.save();

      usedPackers.add(availablePacker._id.toString());
      results.packersAssigned++;
      results.tasks.push(task._id);
    }
  }

  const availableShippers = await Worker.find({
    status: 'idle',
    skills: { $in: ['出库'] },
  }).sort({ skillLevel: -1 });

  const usedShippers = new Set();
  for (const task of packingTasks) {
    const availableShipper = availableShippers.find(s => !usedShippers.has(s._id.toString()));
    if (availableShipper) {
      task.assignedShipper = availableShipper._id;
      task.shipperAssignedAt = new Date();
      await task.save();

      usedShippers.add(availableShipper._id.toString());
      results.shippersAssigned++;
      if (!results.tasks.includes(task._id)) {
        results.tasks.push(task._id);
      }
    }
  }

  res.status(200).json({
    success: true,
    message: `自动分配了 ${results.packersAssigned} 个包装人员和 ${results.shippersAssigned} 个发货人员`,
    data: results,
  });
});

exports.startPacking = asyncHandler(async (req, res, next) => {
  const task = await OutboundTask.findById(req.params.id);

  if (!task) {
    return res.status(404).json({
      success: false,
      message: '出库任务不存在',
    });
  }

  if (task.status !== 'picking') {
    return res.status(400).json({
      success: false,
      message: '只有拣货中的任务才能开始包装',
    });
  }

  task.status = 'packing';
  await task.save();

  res.status(200).json({
    success: true,
    message: '开始包装',
    data: task,
  });
});

exports.completePacking = asyncHandler(async (req, res, next) => {
  const { weight, packagingType } = req.body;

  const task = await OutboundTask.findById(req.params.id);

  if (!task) {
    return res.status(404).json({
      success: false,
      message: '出库任务不存在',
    });
  }

  if (task.status !== 'packing') {
    return res.status(400).json({
      success: false,
      message: '只有包装中的任务才能完成包装',
    });
  }

  task.status = 'shipped';
  task.weight = weight;
  task.packagingType = packagingType;
  task.packedAt = new Date();

  if (task.assignedPacker) {
    const packer = await Worker.findById(task.assignedPacker);
    if (packer) {
      packer.status = 'idle';
      packer.currentTask = null;
      await packer.save();
    }
  }

  await task.save();

  res.status(200).json({
    success: true,
    message: '包装完成，等待发货',
    data: task,
  });
});

exports.shipTask = asyncHandler(async (req, res, next) => {
  const { trackingNo, shippingCarrier } = req.body;

  const task = await OutboundTask.findById(req.params.id);

  if (!task) {
    return res.status(404).json({
      success: false,
      message: '出库任务不存在',
    });
  }

  if (task.status !== 'shipped') {
    return res.status(400).json({
      success: false,
      message: '只有待发货的任务才能发货',
    });
  }

  task.status = 'shipped';
  task.shippedAt = new Date();
  task.trackingNo = trackingNo;
  task.shippingCarrier = shippingCarrier;

  if (task.assignedShipper) {
    const shipper = await Worker.findById(task.assignedShipper);
    if (shipper) {
      shipper.status = 'idle';
      shipper.currentTask = null;
      await shipper.save();
    }
  }

  await task.save();

  if (task.order) {
    const order = await SalesOrder.findById(task.order);
    if (order) {
      order.status = 'shipped';
      order.shippedAt = new Date();
      order.trackingNo = trackingNo;
      order.shippingCarrier = shippingCarrier;
      await order.save();
      notificationService.sendOrderNotification(order, 'shipped');
    }
  }

  res.status(200).json({
    success: true,
    message: '已发货',
    data: task,
  });
});

exports.completeTask = asyncHandler(async (req, res, next) => {
  const task = await OutboundTask.findById(req.params.id);

  if (!task) {
    return res.status(404).json({
      success: false,
      message: '出库任务不存在',
    });
  }

  if (task.status !== 'shipped') {
    return res.status(400).json({
      success: false,
      message: '只有已发货的任务才能完成',
    });
  }

  task.status = 'completed';
  task.completedAt = new Date();

  await task.save();

  if (task.order) {
    const order = await SalesOrder.findById(task.order);
    if (order) {
      order.status = 'completed';
      order.completedAt = new Date();
      await order.save();
      notificationService.sendOrderNotification(order, 'completed');
    }
  }

  res.status(200).json({
    success: true,
    message: '出库任务已完成',
    data: task,
  });
});

exports.cancelTask = asyncHandler(async (req, res, next) => {
  const { reason } = req.body;

  const task = await OutboundTask.findById(req.params.id);

  if (!task) {
    return res.status(404).json({
      success: false,
      message: '出库任务不存在',
    });
  }

  if (task.status === 'shipped' || task.status === 'completed' || task.status === 'cancelled') {
    return res.status(400).json({
      success: false,
      message: '该状态的任务无法取消',
    });
  }

  task.status = 'cancelled';
  task.notes = reason || task.notes;

  if (task.assignedPacker) {
    const packer = await Worker.findById(task.assignedPacker);
    if (packer) {
      packer.status = 'idle';
      packer.currentTask = null;
      await packer.save();
    }
  }

  if (task.assignedShipper) {
    const shipper = await Worker.findById(task.assignedShipper);
    if (shipper) {
      shipper.status = 'idle';
      shipper.currentTask = null;
      await shipper.save();
    }
  }

  await task.save();

  res.status(200).json({
    success: true,
    message: '出库任务已取消',
    data: task,
  });
});

exports.getOutboundStats = asyncHandler(async (req, res, next) => {
  const { startDate, endDate } = req.query;

  const query = {};
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate);
    if (endDate) query.createdAt.$lte = new Date(endDate);
  }

  const statusStats = await OutboundTask.aggregate([
    { $match: query },
    { $group: { _id: '$status', count: { $sum: 1 }, totalQty: { $sum: '$totalQuantity' } } },
  ]);

  const priorityStats = await OutboundTask.aggregate([
    { $match: query },
    { $group: { _id: '$priority', count: { $sum: 1 } } },
  ]);

  const typeStats = await OutboundTask.aggregate([
    { $match: query },
    { $group: { _id: '$taskType', count: { $sum: 1 }, totalQty: { $sum: '$totalQuantity' } } },
  ]);

  const totalTasks = await OutboundTask.countDocuments(query);
  const completedTasks = await OutboundTask.countDocuments({ ...query, status: 'completed' });

  res.status(200).json({
    success: true,
    data: {
      totalTasks,
      completedTasks,
      completionRate: totalTasks > 0 ? (completedTasks / totalTasks * 100).toFixed(2) : 0,
      statusStats,
      priorityStats,
      typeStats,
    },
  });
});

module.exports = {
  getOutboundTasks,
  getOutboundTask,
  assignPacker,
  assignShipper,
  autoAssignWorkers,
  startPacking,
  completePacking,
  shipTask,
  completeTask,
  cancelTask,
  getOutboundStats,
};
