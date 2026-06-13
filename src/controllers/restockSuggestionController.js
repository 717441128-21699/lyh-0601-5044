const asyncHandler = require('../middleware/asyncHandler');
const RestockSuggestion = require('../models/RestockSuggestion');
const Inventory = require('../models/Inventory');
const { generateTaskCode } = require('../utils');
const notificationService = require('../services/notificationService');

exports.getSuggestions = asyncHandler(async (req, res, next) => {
  const {
    page = 1,
    limit = 20,
    status,
    priority,
    variety,
    sort = 'priority -createdAt',
  } = req.query;

  const query = {};
  if (status) query.status = status;
  if (priority) query.priority = priority;
  if (variety) query.variety = variety;

  const suggestions = await RestockSuggestion.find(query)
    .sort(sort)
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('relatedSalesOrder', 'orderNo customerName totalAmount');

  const total = await RestockSuggestion.countDocuments(query);

  res.status(200).json({
    success: true,
    data: suggestions,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

exports.getSuggestion = asyncHandler(async (req, res, next) => {
  const suggestion = await RestockSuggestion.findById(req.params.id)
    .populate('relatedSalesOrder', 'orderNo customerName totalAmount status')
    .populate('handledBy', 'name');

  if (!suggestion) {
    return res.status(404).json({
      success: false,
      message: '补货建议不存在',
    });
  }

  res.status(200).json({
    success: true,
    data: suggestion,
  });
});

exports.createSuggestion = asyncHandler(async (req, res, next) => {
  const { variety, grade, reason, relatedSalesOrder, priority = 'medium' } = req.body;

  const inventory = await Inventory.findOne({ variety, grade });
  const currentStock = inventory ? inventory.quantity : 0;
  const safetyStock = inventory ? inventory.safetyStock : 100;
  const suggestedQuantity = Math.max(safetyStock * 2 - currentStock, safetyStock);

  const suggestionCode = generateTaskCode('RS');

  const suggestion = await RestockSuggestion.create({
    suggestionCode,
    variety,
    grade,
    currentStock,
    safetyStock,
    suggestedQuantity,
    reason,
    priority,
    relatedSalesOrder: relatedSalesOrder || null,
    generatedBy: req.user._id,
  });

  if (inventory) {
    await notificationService.sendInventoryWarning(inventory, 'restock');
  }

  res.status(201).json({
    success: true,
    data: suggestion,
  });
});

exports.updateSuggestion = asyncHandler(async (req, res, next) => {
  let suggestion = await RestockSuggestion.findById(req.params.id);

  if (!suggestion) {
    return res.status(404).json({
      success: false,
      message: '补货建议不存在',
    });
  }

  suggestion = await RestockSuggestion.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });

  res.status(200).json({
    success: true,
    data: suggestion,
  });
});

exports.deleteSuggestion = asyncHandler(async (req, res, next) => {
  const suggestion = await RestockSuggestion.findById(req.params.id);

  if (!suggestion) {
    return res.status(404).json({
      success: false,
      message: '补货建议不存在',
    });
  }

  await RestockSuggestion.findByIdAndDelete(req.params.id);

  res.status(200).json({
    success: true,
    message: '补货建议已删除',
  });
});

exports.handleSuggestion = asyncHandler(async (req, res, next) => {
  const { action, notes } = req.body;

  const suggestion = await RestockSuggestion.findById(req.params.id);

  if (!suggestion) {
    return res.status(404).json({
      success: false,
      message: '补货建议不存在',
    });
  }

  if (suggestion.status !== 'pending') {
    return res.status(400).json({
      success: false,
      message: '只有待处理的建议才能处理',
    });
  }

  if (action === 'complete') {
    suggestion.status = 'completed';
    suggestion.handledBy = req.user._id;
    suggestion.handledAt = new Date();
    suggestion.notes = notes || suggestion.notes;
  } else if (action === 'dismiss') {
    suggestion.status = 'dismissed';
    suggestion.handledBy = req.user._id;
    suggestion.handledAt = new Date();
    suggestion.notes = notes || suggestion.notes;
  } else if (action === 'in_progress') {
    suggestion.status = 'in_progress';
  } else {
    return res.status(400).json({
      success: false,
      message: '无效的处理动作',
    });
  }

  await suggestion.save();

  res.status(200).json({
    success: true,
    message: `补货建议已${action === 'complete' ? '完成' : action === 'dismiss' ? '忽略' : '处理中'}`,
    data: suggestion,
  });
});

exports.generateAllRestockSuggestions = asyncHandler(async (req, res, next) => {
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
        generatedBy: req.user._id,
      });

      generatedSuggestions.push(suggestion);
      notificationService.sendInventoryWarning(item, item.quantity <= 0 ? 'out' : 'low');
    }
  }

  res.status(201).json({
    success: true,
    message: `生成了 ${generatedSuggestions.length} 条补货建议`,
    data: generatedSuggestions,
    checkedItems: lowStockItems.length,
  });
});

exports.getSuggestionStats = asyncHandler(async (req, res, next) => {
  const statusStats = await RestockSuggestion.aggregate([
    { $group: { _id: '$status', count: { $sum: 1 }, totalQuantity: { $sum: '$suggestedQuantity' } } },
  ]);

  const priorityStats = await RestockSuggestion.aggregate([
    { $group: { _id: '$priority', count: { $sum: 1 } } },
  ]);

  const varietyStats = await RestockSuggestion.aggregate([
    { $group: { _id: '$variety', count: { $sum: 1 }, totalQuantity: { $sum: '$suggestedQuantity' } } },
  ]);

  const totalSuggestions = await RestockSuggestion.countDocuments();
  const pendingCount = await RestockSuggestion.countDocuments({ status: 'pending' });

  res.status(200).json({
    success: true,
    data: {
      totalSuggestions,
      pendingCount,
      statusStats,
      priorityStats,
      varietyStats,
    },
  });
});
