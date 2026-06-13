const asyncHandler = require('../middleware/asyncHandler');
const Inventory = require('../models/Inventory');
const ColdStorage = require('../models/ColdStorage');
const InboundRecord = require('../models/InboundRecord');
const HarvestRecord = require('../models/HarvestRecord');
const RestockSuggestion = require('../models/RestockSuggestion');
const { getStorageCondition, generateTaskCode } = require('../utils');
const notificationService = require('../services/notificationService');

exports.getInventory = asyncHandler(async (req, res, next) => {
  const {
    page = 1,
    limit = 20,
    variety,
    grade,
    status,
    isBelowSafety,
    sort = 'variety grade',
  } = req.query;

  const query = {};
  if (variety) query.variety = variety;
  if (grade) query.grade = grade;
  if (status) query.status = status;
  if (isBelowSafety !== undefined) query.isBelowSafety = isBelowSafety === 'true';

  const inventory = await Inventory.find(query)
    .sort(sort)
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('location', 'locationCode zone temperature humidity');

  const total = await Inventory.countDocuments(query);

  res.status(200).json({
    success: true,
    data: inventory,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

exports.getInventoryItem = asyncHandler(async (req, res, next) => {
  const item = await Inventory.findById(req.params.id)
    .populate('location', 'locationCode zone temperature humidity capacity');

  if (!item) {
    return res.status(404).json({
      success: false,
      message: '库存记录不存在',
    });
  }

  res.status(200).json({
    success: true,
    data: item,
  });
});

exports.createInventory = asyncHandler(async (req, res, next) => {
  const { variety, grade, ...rest } = req.body;

  const skuCode = `SKU-${variety}-${grade}`.replace(/\s/g, '');

  const existing = await Inventory.findOne({ skuCode });
  if (existing) {
    return res.status(400).json({
      success: false,
      message: '该品种品级的库存已存在',
    });
  }

  const storageCondition = getStorageCondition(variety);

  const item = await Inventory.create({
    ...rest,
    skuCode,
    variety,
    grade,
    storageCondition,
  });

  res.status(201).json({
    success: true,
    data: item,
  });
});

exports.updateInventory = asyncHandler(async (req, res, next) => {
  let item = await Inventory.findById(req.params.id);

  if (!item) {
    return res.status(404).json({
      success: false,
      message: '库存记录不存在',
    });
  }

  const oldQuantity = item.quantity;
  item = await Inventory.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });

  if (req.body.quantity !== undefined) {
    item = await updateInventoryStatus(item);
    await item.save();

    if (oldQuantity > item.safetyStock && item.quantity <= item.safetyStock) {
      await checkAndCreateRestockSuggestion(item);
    }
  }

  res.status(200).json({
    success: true,
    data: item,
  });
});

exports.deleteInventory = asyncHandler(async (req, res, next) => {
  const item = await Inventory.findById(req.params.id);

  if (!item) {
    return res.status(404).json({
      success: false,
      message: '库存记录不存在',
    });
  }

  await Inventory.findByIdAndDelete(req.params.id);

  res.status(200).json({
    success: true,
    message: '库存记录已删除',
  });
});

exports.inboundStock = asyncHandler(async (req, res, next) => {
  const { variety, grade, quantity, harvestRecord, sourceType = 'harvest', batchNo, notes } = req.body;

  const storageCondition = getStorageCondition(variety);
  const zoneMap = {
    '特级': 'A区',
    '一级': 'B区',
    '二级': 'C区',
    '三级': 'D区',
  };
  const targetZone = zoneMap[grade] || 'C区';

  const availableLocations = await ColdStorage.find({
    zone: targetZone,
    available: true,
    status: 'normal',
    $expr: { $gt: ['$capacity', '$currentStock'] },
  }).sort('locationCode');

  let location = null;
  let locationCode = null;

  if (availableLocations.length > 0) {
    location = availableLocations[0];
    locationCode = location.locationCode;

    const newStock = location.currentStock + quantity;
    if (newStock <= location.capacity) {
      location.currentStock = newStock;
      location.currentVariety = variety;
      location.currentGrade = grade;
      if (newStock >= location.capacity) {
        location.available = false;
        location.status = 'full';
      }
      await location.save();
    } else {
      location = null;
    }
  }

  const skuCode = `SKU-${variety}-${grade}`.replace(/\s/g, '');

  let inventoryItem = await Inventory.findOne({ skuCode });
  const isNew = !inventoryItem;

  if (isNew) {
    inventoryItem = new Inventory({
      skuCode,
      variety,
      grade,
      quantity: 0,
      safetyStock: 100,
      location: location ? location._id : null,
      locationCode,
      storageCondition,
    });
  }

  const oldQuantity = inventoryItem.quantity;
  inventoryItem.quantity += quantity;
  inventoryItem.lastInboundAt = new Date();
  if (location) {
    inventoryItem.location = location._id;
    inventoryItem.locationCode = locationCode;
  }
  inventoryItem = await updateInventoryStatus(inventoryItem);
  await inventoryItem.save();

  const inboundNo = generateTaskCode('INB');
  const inboundRecord = await InboundRecord.create({
    inboundNo,
    sourceType,
    harvestRecord: harvestRecord || null,
    variety,
    grade,
    quantity,
    location: location ? location._id : null,
    locationCode,
    batchNo,
    storageCondition,
    status: 'completed',
    operator: req.user._id,
    operatorName: req.user.name,
    receivedAt: new Date(),
    completedAt: new Date(),
    qualityCheck: {
      passed: true,
      inspector: req.user._id,
      inspectedAt: new Date(),
      notes: '入库质检通过',
    },
    notes,
  });

  if (harvestRecord) {
    await HarvestRecord.findByIdAndUpdate(harvestRecord, { status: 'qualified' });
  }

  res.status(201).json({
    success: true,
    message: '入库成功',
    data: {
      inventory: inventoryItem,
      inboundRecord,
      location: locationCode,
    },
    isNew,
  });
});

exports.outboundStock = asyncHandler(async (req, res, next) => {
  const { variety, grade, quantity, reason, orderNo } = req.body;

  const skuCode = `SKU-${variety}-${grade}`.replace(/\s/g, '');

  const inventoryItem = await Inventory.findOne({ skuCode });
  if (!inventoryItem) {
    return res.status(404).json({
      success: false,
      message: '库存不存在',
    });
  }

  if (inventoryItem.quantity < quantity) {
    return res.status(400).json({
      success: false,
      message: '库存不足',
    });
  }

  const oldQuantity = inventoryItem.quantity;
  inventoryItem.quantity -= quantity;
  inventoryItem.lastOutboundAt = new Date();

  if (inventoryItem.location) {
    const location = await ColdStorage.findById(inventoryItem.location);
    if (location) {
      location.currentStock = Math.max(0, location.currentStock - quantity);
      if (location.status === 'full' && location.currentStock < location.capacity) {
        location.available = true;
        location.status = 'normal';
      }
      if (location.currentStock === 0) {
        location.currentVariety = null;
        location.currentGrade = null;
      }
      await location.save();
    }
  }

  inventoryItem = await updateInventoryStatus(inventoryItem);
  await inventoryItem.save();

  if (oldQuantity > inventoryItem.safetyStock && inventoryItem.quantity <= inventoryItem.safetyStock) {
    await checkAndCreateRestockSuggestion(inventoryItem);
  }

  res.status(200).json({
    success: true,
    message: '出库成功',
    data: {
      inventory: inventoryItem,
      quantity,
      remaining: inventoryItem.quantity,
    },
  });
});

exports.transferStock = asyncHandler(async (req, res, next) => {
  const { fromLocation, toLocation, variety, grade, quantity } = req.body;

  const skuCode = `SKU-${variety}-${grade}`.replace(/\s/g, '');
  const inventoryItem = await Inventory.findOne({ skuCode });

  if (!inventoryItem) {
    return res.status(404).json({
      success: false,
      message: '库存不存在',
    });
  }

  const fromLoc = await ColdStorage.findById(fromLocation);
  const toLoc = await ColdStorage.findById(toLocation);

  if (!fromLoc || !toLoc) {
    return res.status(404).json({
      success: false,
      message: '源库位或目标库位不存在',
    });
  }

  if (fromLoc.currentStock < quantity) {
    return res.status(400).json({
      success: false,
      message: '源库位库存不足',
    });
  }

  const toNewStock = toLoc.currentStock + quantity;
  if (toNewStock > toLoc.capacity) {
    return res.status(400).json({
      success: false,
      message: '目标库位容量不足',
    });
  }

  fromLoc.currentStock -= quantity;
  if (fromLoc.status === 'full') {
    fromLoc.available = true;
    fromLoc.status = 'normal';
  }
  if (fromLoc.currentStock === 0) {
    fromLoc.currentVariety = null;
    fromLoc.currentGrade = null;
  }
  await fromLoc.save();

  toLoc.currentStock = toNewStock;
  toLoc.currentVariety = variety;
  toLoc.currentGrade = grade;
  if (toNewStock >= toLoc.capacity) {
    toLoc.available = false;
    toLoc.status = 'full';
  }
  await toLoc.save();

  inventoryItem.location = toLoc._id;
  inventoryItem.locationCode = toLoc.locationCode;
  await inventoryItem.save();

  res.status(200).json({
    success: true,
    message: '移库成功',
    data: {
      fromLocation: fromLoc.locationCode,
      toLocation: toLoc.locationCode,
      quantity,
    },
  });
});

exports.checkLowStock = asyncHandler(async (req, res, next) => {
  const lowStockItems = await Inventory.find({
    isBelowSafety: true,
    quantity: { $gt: 0 },
  }).sort({ quantity: 1 });

  const outOfStockItems = await Inventory.find({
    quantity: 0,
  });

  res.status(200).json({
    success: true,
    data: {
      lowStock: lowStockItems,
      outOfStock: outOfStockItems,
      lowStockCount: lowStockItems.length,
      outOfStockCount: outOfStockItems.length,
    },
  });
});

exports.getInventoryStats = asyncHandler(async (req, res, next) => {
  const { variety, grade } = req.query;

  const query = {};
  if (variety) query.variety = variety;
  if (grade) query.grade = grade;

  const totalItems = await Inventory.countDocuments(query);
  const lowStockCount = await Inventory.countDocuments({ ...query, isBelowSafety: true });
  const outOfStockCount = await Inventory.countDocuments({ ...query, quantity: 0 });

  const totalValue = await Inventory.aggregate([
    { $match: query },
    { $group: { _id: null, total: { $sum: '$totalValue' }, totalQty: { $sum: '$quantity' } } },
  ]);

  const varietyStats = await Inventory.aggregate([
    { $match: query },
    { $group: {
        _id: '$variety',
        quantity: { $sum: '$quantity' },
        value: { $sum: '$totalValue' },
        itemCount: { $sum: 1 },
      }
    },
  ]);

  const gradeStats = await Inventory.aggregate([
    { $match: query },
    { $group: {
        _id: '$grade',
        quantity: { $sum: '$quantity' },
        value: { $sum: '$totalValue' },
      }
    },
  ]);

  res.status(200).json({
    success: true,
    data: {
      totalItems,
      totalQuantity: totalValue[0]?.totalQty || 0,
      totalValue: totalValue[0]?.total || 0,
      lowStockCount,
      outOfStockCount,
      varietyStats,
      gradeStats,
    },
  });
});

async function updateInventoryStatus(item) {
  item.isBelowSafety = item.quantity <= item.safetyStock;
  item.totalValue = item.quantity * item.averagePrice;

  if (item.quantity <= 0) {
    item.status = 'out_of_stock';
  } else if (item.quantity <= item.safetyStock) {
    item.status = 'low_stock';
  } else {
    item.status = 'in_stock';
  }

  return item;
}

async function checkAndCreateRestockSuggestion(inventory) {
  const existingSuggestion = await RestockSuggestion.findOne({
    variety: inventory.variety,
    grade: inventory.grade,
    status: { $in: ['pending', 'in_progress'] },
  });

  if (existingSuggestion) {
    return null;
  }

  const suggestedQuantity = inventory.safetyStock * 2 - inventory.quantity;

  const suggestion = await RestockSuggestion.create({
    suggestionCode: generateTaskCode('RS'),
    variety: inventory.variety,
    grade: inventory.grade,
    currentStock: inventory.quantity,
    safetyStock: inventory.safetyStock,
    suggestedQuantity: Math.max(suggestedQuantity, inventory.safetyStock),
    reason: '库存低于安全线',
    priority: inventory.quantity <= 0 ? 'high' : 'medium',
    status: 'pending',
  });

  await notificationService.sendInventoryWarning(inventory, inventory.quantity <= 0 ? 'out' : 'low');

  return suggestion;
}

module.exports = {
  getInventory,
  getInventoryItem,
  createInventory,
  updateInventory,
  deleteInventory,
  inboundStock,
  outboundStock,
  transferStock,
  checkLowStock,
  getInventoryStats,
};
