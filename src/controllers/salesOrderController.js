const asyncHandler = require('../middleware/asyncHandler');
const SalesOrder = require('../models/SalesOrder');
const Inventory = require('../models/Inventory');
const OutboundTask = require('../models/OutboundTask');
const { generateOrderNo, generateTaskCode, getGradeStandard } = require('../utils');
const notificationService = require('../services/notificationService');

exports.getOrders = asyncHandler(async (req, res, next) => {
  const {
    page = 1,
    limit = 20,
    status,
    paymentStatus,
    customerName,
    startDate,
    endDate,
    sort = '-createdAt',
  } = req.query;

  const query = {};
  if (status) query.status = status;
  if (paymentStatus) query.paymentStatus = paymentStatus;
  if (customerName) query.customerName = { $regex: customerName, $options: 'i' };
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate);
    if (endDate) query.createdAt.$lte = new Date(endDate);
  }

  const orders = await SalesOrder.find(query)
    .sort(sort)
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('reviewedBy', 'name')
    .populate('createdBy', 'name');

  const total = await SalesOrder.countDocuments(query);

  res.status(200).json({
    success: true,
    data: orders,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

exports.getOrder = asyncHandler(async (req, res, next) => {
  const order = await SalesOrder.findById(req.params.id)
    .populate('reviewedBy', 'name phone')
    .populate('createdBy', 'name phone')
    .populate('outboundTask', 'taskCode status');

  if (!order) {
    return res.status(404).json({
      success: false,
      message: '订单不存在',
    });
  }

  res.status(200).json({
    success: true,
    data: order,
  });
});

exports.createOrder = asyncHandler(async (req, res, next) => {
  const { items, customerName, customerPhone, customerAddress, deliveryDate, deliveryMethod, notes } = req.body;

  if (!items || items.length === 0) {
    return res.status(400).json({
      success: false,
      message: '订单至少需要一个商品条目',
    });
  }

  const orderNo = generateOrderNo();

  let totalAmount = 0;
  const processedItems = items.map(item => {
    const gradeStandard = getGradeStandard(item.grade);
    const unitPrice = item.unitPrice || (gradeStandard.priceMultiplier * 10);
    const subtotal = unitPrice * item.quantity;
    totalAmount += subtotal;
    return {
      ...item,
      unitPrice,
      subtotal,
    };
  });

  const order = await SalesOrder.create({
    orderNo,
    customerName,
    customerPhone,
    customerAddress,
    deliveryDate,
    deliveryMethod,
    items: processedItems,
    totalAmount,
    notes,
    createdBy: req.user._id,
  });

  await notificationService.sendOrderNotification(order, 'new');

  res.status(201).json({
    success: true,
    data: order,
  });
});

exports.updateOrder = asyncHandler(async (req, res, next) => {
  let order = await SalesOrder.findById(req.params.id);

  if (!order) {
    return res.status(404).json({
      success: false,
      message: '订单不存在',
    });
  }

  if (order.status !== 'pending') {
    return res.status(400).json({
      success: false,
      message: '只有待审核的订单才能修改',
    });
  }

  const updateData = { ...req.body };

  if (updateData.items) {
    let totalAmount = 0;
    updateData.items = updateData.items.map(item => {
      const subtotal = (item.unitPrice || 0) * (item.quantity || 0);
      totalAmount += subtotal;
      return { ...item, subtotal };
    });
    updateData.totalAmount = totalAmount;
  }

  order = await SalesOrder.findByIdAndUpdate(req.params.id, updateData, {
    new: true,
    runValidators: true,
  });

  res.status(200).json({
    success: true,
    data: order,
  });
});

exports.reviewOrder = asyncHandler(async (req, res, next) => {
  const { approved, reviewNotes } = req.body;

  const order = await SalesOrder.findById(req.params.id);

  if (!order) {
    return res.status(404).json({
      success: false,
      message: '订单不存在',
    });
  }

  if (order.status !== 'pending') {
    return res.status(400).json({
      success: false,
      message: '只有待审核的订单才能审核',
    });
  }

  order.reviewedBy = req.user._id;
  order.reviewedAt = new Date();
  order.reviewNotes = reviewNotes || '';

  if (approved) {
    const stockCheck = await checkStockAvailability(order.items);
    if (!stockCheck.sufficient) {
      return res.status(400).json({
        success: false,
        message: '库存不足',
        details: stockCheck.insufficientItems,
      });
    }

    await lockStock(order.items);

    order.status = 'approved';
    order.stockLocked = true;
    order.stockLockedAt = new Date();

    const outboundTask = await createOutboundTaskFromOrder(order);
    order.outboundTask = outboundTask._id;

    await notificationService.sendOrderNotification(order, 'approved');
  } else {
    order.status = 'rejected';
    await notificationService.sendOrderNotification(order, 'rejected');
  }

  await order.save();

  res.status(200).json({
    success: true,
    message: approved ? '订单审核通过，已锁定库存并生成出库任务' : '订单审核已拒绝',
    data: order,
  });
});

exports.shipOrder = asyncHandler(async (req, res, next) => {
  const { trackingNo, shippingCarrier } = req.body;

  const order = await SalesOrder.findById(req.params.id);

  if (!order) {
    return res.status(404).json({
      success: false,
      message: '订单不存在',
    });
  }

  if (order.status !== 'processing') {
    return res.status(400).json({
      success: false,
      message: '只有处理中的订单才能发货',
    });
  }

  order.status = 'shipped';
  order.shippedAt = new Date();
  order.trackingNo = trackingNo;
  if (shippingCarrier) order.shippingCarrier = shippingCarrier;

  if (order.outboundTask) {
    const outboundTask = await OutboundTask.findById(order.outboundTask);
    if (outboundTask) {
      outboundTask.status = 'shipped';
      outboundTask.shippedAt = new Date();
      outboundTask.trackingNo = trackingNo;
      outboundTask.shippingCarrier = shippingCarrier;
      await outboundTask.save();
    }
  }

  await order.save();
  await notificationService.sendOrderNotification(order, 'shipped');

  res.status(200).json({
    success: true,
    message: '订单已发货',
    data: order,
  });
});

exports.completeOrder = asyncHandler(async (req, res, next) => {
  const order = await SalesOrder.findById(req.params.id);

  if (!order) {
    return res.status(404).json({
      success: false,
      message: '订单不存在',
    });
  }

  if (order.status !== 'shipped') {
    return res.status(400).json({
      success: false,
      message: '只有已发货的订单才能完成',
    });
  }

  order.status = 'completed';
  order.completedAt = new Date();
  order.paymentStatus = 'paid';

  if (order.outboundTask) {
    const outboundTask = await OutboundTask.findById(order.outboundTask);
    if (outboundTask) {
      outboundTask.status = 'completed';
      outboundTask.completedAt = new Date();
      await outboundTask.save();
    }
  }

  await order.save();
  await notificationService.sendOrderNotification(order, 'completed');

  res.status(200).json({
    success: true,
    message: '订单已完成',
    data: order,
  });
});

exports.cancelOrder = asyncHandler(async (req, res, next) => {
  const { reason } = req.body;

  const order = await SalesOrder.findById(req.params.id);

  if (!order) {
    return res.status(404).json({
      success: false,
      message: '订单不存在',
    });
  }

  if (order.status === 'completed' || order.status === 'cancelled') {
    return res.status(400).json({
      success: false,
      message: '该订单状态无法取消',
    });
  }

  if (order.stockLocked) {
    await unlockStock(order.items);
  }

  order.status = 'cancelled';
  order.notes = reason || order.notes;

  if (order.outboundTask) {
    const outboundTask = await OutboundTask.findById(order.outboundTask);
    if (outboundTask && outboundTask.status !== 'shipped' && outboundTask.status !== 'completed') {
      outboundTask.status = 'cancelled';
      await outboundTask.save();
    }
  }

  await order.save();

  res.status(200).json({
    success: true,
    message: '订单已取消',
    data: order,
  });
});

exports.deleteOrder = asyncHandler(async (req, res, next) => {
  const order = await SalesOrder.findById(req.params.id);

  if (!order) {
    return res.status(404).json({
      success: false,
      message: '订单不存在',
    });
  }

  if (order.status === 'approved' || order.status === 'processing' || order.status === 'shipped') {
    return res.status(400).json({
      success: false,
      message: '已审核的订单不能删除，请先取消订单',
    });
  }

  await SalesOrder.findByIdAndDelete(req.params.id);

  res.status(200).json({
    success: true,
    message: '订单已删除',
  });
});

exports.getOrderStats = asyncHandler(async (req, res, next) => {
  const { startDate, endDate } = req.query;

  const query = {};
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate);
    if (endDate) query.createdAt.$lte = new Date(endDate);
  }

  const statusStats = await SalesOrder.aggregate([
    { $match: query },
    { $group: { _id: '$status', count: { $sum: 1 }, totalAmount: { $sum: '$totalAmount' } } },
  ]);

  const totalStats = await SalesOrder.aggregate([
    { $match: { ...query, status: { $nin: ['cancelled', 'rejected'] } } },
    { $group: {
        _id: null,
        totalOrders: { $sum: 1 },
        totalAmount: { $sum: '$totalAmount' },
        avgAmount: { $avg: '$totalAmount' },
      }
    },
  ]);

  const paymentStats = await SalesOrder.aggregate([
    { $match: query },
    { $group: { _id: '$paymentStatus', count: { $sum: 1 }, totalAmount: { $sum: '$totalAmount' } } },
  ]);

  res.status(200).json({
    success: true,
    data: {
      totalOrders: totalStats[0]?.totalOrders || 0,
      totalAmount: totalStats[0]?.totalAmount || 0,
      avgOrderAmount: totalStats[0]?.avgAmount || 0,
      statusStats,
      paymentStats,
    },
  });
});

async function checkStockAvailability(items) {
  const insufficientItems = [];
  let sufficient = true;

  for (const item of items) {
    const skuCode = `SKU-${item.variety}-${item.grade}`.replace(/\s/g, '');
    const inventory = await Inventory.findOne({ skuCode });

    if (!inventory || inventory.quantity < item.quantity) {
      sufficient = false;
      insufficientItems.push({
        variety: item.variety,
        grade: item.grade,
        ordered: item.quantity,
        available: inventory ? inventory.quantity : 0,
      });
    }
  }

  return { sufficient, insufficientItems };
}

async function lockStock(items) {
  for (const item of items) {
    const skuCode = `SKU-${item.variety}-${item.grade}`.replace(/\s/g, '');
    const inventory = await Inventory.findOne({ skuCode });

    if (inventory) {
      inventory.quantity -= item.quantity;
      if (inventory.quantity <= inventory.safetyStock) {
        inventory.isBelowSafety = true;
        inventory.status = inventory.quantity <= 0 ? 'out_of_stock' : 'low_stock';
      }
      inventory.totalValue = inventory.quantity * inventory.averagePrice;
      await inventory.save();

      if (inventory.isBelowSafety) {
        notificationService.sendInventoryWarning(inventory, inventory.quantity <= 0 ? 'out' : 'low');
      }
    }
  }
}

async function unlockStock(items) {
  for (const item of items) {
    const skuCode = `SKU-${item.variety}-${item.grade}`.replace(/\s/g, '');
    const inventory = await Inventory.findOne({ skuCode });

    if (inventory) {
      inventory.quantity += item.quantity;
      if (inventory.quantity > inventory.safetyStock) {
        inventory.isBelowSafety = false;
        inventory.status = 'in_stock';
      }
      inventory.totalValue = inventory.quantity * inventory.averagePrice;
      await inventory.save();
    }
  }
}

async function createOutboundTaskFromOrder(order) {
  const taskCode = generateTaskCode('OUT');
  const outboundItems = order.items.map(item => ({
    variety: item.variety,
    grade: item.grade,
    quantity: item.quantity,
  }));

  const totalQuantity = order.items.reduce((sum, item) => sum + item.quantity, 0);

  const outboundTask = await OutboundTask.create({
    taskCode,
    order: order._id,
    orderNo: order.orderNo,
    taskType: 'sales',
    items: outboundItems,
    totalQuantity,
    status: 'pending',
    priority: order.totalAmount > 1000 ? 'high' : 'medium',
    createdBy: order.reviewedBy,
  });

  order.status = 'processing';
  await order.save();

  return outboundTask;
}

module.exports = {
  getOrders,
  getOrder,
  createOrder,
  updateOrder,
  reviewOrder,
  shipOrder,
  completeOrder,
  cancelOrder,
  deleteOrder,
  getOrderStats,
};
