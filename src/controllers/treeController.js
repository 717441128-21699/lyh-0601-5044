const asyncHandler = require('../middleware/asyncHandler');
const Tree = require('../models/Tree');
const GrowthData = require('../models/GrowthData');
const { calculateMaturityScore } = require('../utils');

exports.getTrees = asyncHandler(async (req, res, next) => {
  const { page = 1, limit = 20, variety, plot, status, sort = '-createdAt' } = req.query;

  const query = {};
  if (variety) query.variety = variety;
  if (plot) query.plot = plot;
  if (status) query.status = status;

  const trees = await Tree.find(query)
    .sort(sort)
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('growthData');

  const total = await Tree.countDocuments(query);

  res.status(200).json({
    success: true,
    data: trees,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

exports.getTree = asyncHandler(async (req, res, next) => {
  const tree = await Tree.findById(req.params.id).populate('growthData');

  if (!tree) {
    return res.status(404).json({
      success: false,
      message: '果树不存在',
    });
  }

  res.status(200).json({
    success: true,
    data: tree,
  });
});

exports.createTree = asyncHandler(async (req, res, next) => {
  const tree = await Tree.create(req.body);

  res.status(201).json({
    success: true,
    data: tree,
  });
});

exports.updateTree = asyncHandler(async (req, res, next) => {
  let tree = await Tree.findById(req.params.id);

  if (!tree) {
    return res.status(404).json({
      success: false,
      message: '果树不存在',
    });
  }

  tree = await Tree.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });

  res.status(200).json({
    success: true,
    data: tree,
  });
});

exports.deleteTree = asyncHandler(async (req, res, next) => {
  const tree = await Tree.findById(req.params.id);

  if (!tree) {
    return res.status(404).json({
      success: false,
      message: '果树不存在',
    });
  }

  await Tree.findByIdAndDelete(req.params.id);

  res.status(200).json({
    success: true,
    message: '果树已删除',
  });
});

exports.collectGrowthData = asyncHandler(async (req, res, next) => {
  const { treeId } = req.params;
  const tree = await Tree.findById(treeId);

  if (!tree) {
    return res.status(404).json({
      success: false,
      message: '果树不存在',
    });
  }

  const growthData = await GrowthData.create({
    ...req.body,
    tree: treeId,
    collectedBy: req.user._id,
  });

  const maturityScore = calculateMaturityScore(req.body, tree.variety);

  if (maturityScore > tree.currentMaturityScore) {
    tree.currentMaturityScore = maturityScore;

    if (maturityScore >= 70) {
      tree.growthStage = 'mature';
      tree.status = 'harvestable';
    } else if (maturityScore >= 40) {
      tree.growthStage = 'fruiting';
    }

    await tree.save();
  }

  res.status(201).json({
    success: true,
    data: {
      growthData,
      maturityScore,
    },
  });
});

exports.getGrowthData = asyncHandler(async (req, res, next) => {
  const { treeId } = req.params;
  const { page = 1, limit = 30, startDate, endDate } = req.query;

  const query = { tree: treeId };
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate);
    if (endDate) query.createdAt.$lte = new Date(endDate);
  }

  const growthData = await GrowthData.find(query)
    .sort('-createdAt')
    .limit(limit * 1)
    .skip((page - 1) * limit);

  const total = await GrowthData.countDocuments(query);

  res.status(200).json({
    success: true,
    data: growthData,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

exports.getTreeStats = asyncHandler(async (req, res, next) => {
  const { variety, plot } = req.query;

  const query = {};
  if (variety) query.variety = variety;
  if (plot) query.plot = plot;

  const totalTrees = await Tree.countDocuments(query);

  const statusStats = await Tree.aggregate([
    { $match: query },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const varietyStats = await Tree.aggregate([
    { $match: query },
    { $group: { _id: '$variety', count: { $sum: 1 }, avgMaturity: { $avg: '$currentMaturityScore' } } },
  ]);

  const plotStats = await Tree.aggregate([
    { $match: query },
    { $group: { _id: '$plot', count: { $sum: 1 }, totalYield: { $sum: '$estimatedYield' } } },
  ]);

  const harvestableTrees = await Tree.countDocuments({ ...query, status: 'harvestable' });

  res.status(200).json({
    success: true,
    data: {
      totalTrees,
      harvestableTrees,
      statusStats,
      varietyStats,
      plotStats,
    },
  });
});

exports.batchCreateTrees = asyncHandler(async (req, res, next) => {
  const { trees } = req.body;

  if (!trees || !Array.isArray(trees)) {
    return res.status(400).json({
      success: false,
      message: '请提供果树数组',
    });
  }

  const result = await Tree.insertMany(trees);

  res.status(201).json({
    success: true,
    data: result,
    count: result.length,
  });
});
