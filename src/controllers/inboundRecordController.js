const asyncHandler = require('../middleware/asyncHandler');
const InboundRecord = require('../models/InboundRecord');

exports.getInboundRecords = asyncHandler(async (req, res, next) => {
  const {
    page = 1,
    limit = 20,
    status,
    sourceType,
    variety,
    grade,
    startDate,
    endDate,
    sort = '-createdAt',
  } = req.query;

  const query = {};
  if (status) query.status = status;
  if (sourceType) query.sourceType = sourceType;
  if (variety) query.variety = variety;
  if (grade) query.grade = grade;
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate);
    if (endDate) query.createdAt.$lte = new Date(endDate);
  }

  const records = await InboundRecord.find(query)
    .sort(sort)
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('location', 'locationCode zone')
    .populate('harvestRecord', 'recordCode weight grade')
    .populate('operator', 'name');

  const total = await InboundRecord.countDocuments(query);

  res.status(200).json({
    success: true,
    data: records,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

exports.getInboundRecord = asyncHandler(async (req, res, next) => {
  const record = await InboundRecord.findById(req.params.id)
    .populate('location', 'locationCode zone temperature humidity')
    .populate('harvestRecord', 'recordCode weight grade qualityParams')
    .populate('operator', 'name phone');

  if (!record) {
    return res.status(404).json({
      success: false,
      message: '入库记录不存在',
    });
  }

  res.status(200).json({
    success: true,
    data: record,
  });
});

exports.getInboundStats = asyncHandler(async (req, res, next) => {
  const { startDate, endDate, variety } = req.query;

  const query = { status: 'completed' };
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate);
    if (endDate) query.createdAt.$lte = new Date(endDate);
  }
  if (variety) query.variety = variety;

  const totalRecords = await InboundRecord.countDocuments(query);
  const totalQuantity = await InboundRecord.aggregate([
    { $match: query },
    { $group: { _id: null, total: { $sum: '$quantity' } } },
  ]);

  const varietyStats = await InboundRecord.aggregate([
    { $match: query },
    { $group: { _id: '$variety', count: { $sum: 1 }, quantity: { $sum: '$quantity' } } },
  ]);

  const gradeStats = await InboundRecord.aggregate([
    { $match: query },
    { $group: { _id: '$grade', count: { $sum: 1 }, quantity: { $sum: '$quantity' } } },
  ]);

  const sourceStats = await InboundRecord.aggregate([
    { $match: query },
    { $group: { _id: '$sourceType', count: { $sum: 1 }, quantity: { $sum: '$quantity' } } },
  ]);

  res.status(200).json({
    success: true,
    data: {
      totalRecords,
      totalQuantity: totalQuantity[0]?.total || 0,
      varietyStats,
      gradeStats,
      sourceStats,
    },
  });
});

module.exports = {
  getInboundRecords,
  getInboundRecord,
  getInboundStats,
};
