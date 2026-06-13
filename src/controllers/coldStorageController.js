const asyncHandler = require('../middleware/asyncHandler');
const ColdStorage = require('../models/ColdStorage');

exports.getLocations = asyncHandler(async (req, res, next) => {
  const { page = 1, limit = 50, zone, available, status, sort = 'locationCode' } = req.query;

  const query = {};
  if (zone) query.zone = zone;
  if (available !== undefined) query.available = available === 'true';
  if (status) query.status = status;

  const locations = await ColdStorage.find(query)
    .sort(sort)
    .limit(limit * 1)
    .skip((page - 1) * limit);

  const total = await ColdStorage.countDocuments(query);

  res.status(200).json({
    success: true,
    data: locations,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

exports.getLocation = asyncHandler(async (req, res, next) => {
  const location = await ColdStorage.findById(req.params.id);

  if (!location) {
    return res.status(404).json({
      success: false,
      message: '库位不存在',
    });
  }

  res.status(200).json({
    success: true,
    data: location,
  });
});

exports.createLocation = asyncHandler(async (req, res, next) => {
  const location = await ColdStorage.create(req.body);

  res.status(201).json({
    success: true,
    data: location,
  });
});

exports.updateLocation = asyncHandler(async (req, res, next) => {
  let location = await ColdStorage.findById(req.params.id);

  if (!location) {
    return res.status(404).json({
      success: false,
      message: '库位不存在',
    });
  }

  location = await ColdStorage.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });

  res.status(200).json({
    success: true,
    data: location,
  });
});

exports.deleteLocation = asyncHandler(async (req, res, next) => {
  const location = await ColdStorage.findById(req.params.id);

  if (!location) {
    return res.status(404).json({
      success: false,
      message: '库位不存在',
    });
  }

  if (location.currentStock > 0) {
    return res.status(400).json({
      success: false,
      message: '库位还有库存，无法删除',
    });
  }

  await ColdStorage.findByIdAndDelete(req.params.id);

  res.status(200).json({
    success: true,
    message: '库位已删除',
  });
});

exports.getAvailableLocations = asyncHandler(async (req, res, next) => {
  const { zone, grade, minCapacity } = req.query;

  const query = {
    available: true,
    status: 'normal',
  };

  if (zone) {
    query.zone = zone;
  } else if (grade) {
    const zoneMap = {
      '特级': 'A区',
      '一级': 'B区',
      '二级': 'C区',
      '三级': 'D区',
    };
    query.zone = zoneMap[grade] || 'C区';
  }

  let locations = await ColdStorage.find(query).sort('locationCode');

  if (minCapacity) {
    locations = locations.filter(loc => (loc.capacity - loc.currentStock) >= parseInt(minCapacity));
  }

  res.status(200).json({
    success: true,
    data: locations,
    count: locations.length,
  });
});

exports.getStorageStats = asyncHandler(async (req, res, next) => {
  const totalLocations = await ColdStorage.countDocuments();
  const availableLocations = await ColdStorage.countDocuments({ available: true, status: 'normal' });

  const zoneStats = await ColdStorage.aggregate([
    { $group: {
        _id: '$zone',
        count: { $sum: 1 },
        totalCapacity: { $sum: '$capacity' },
        totalStock: { $sum: '$currentStock' },
        available: { $sum: { $cond: ['$available', 1, 0] } },
      }
    },
  ]);

  const totalCapacity = await ColdStorage.aggregate([
    { $group: { _id: null, total: { $sum: '$capacity' }, stock: { $sum: '$currentStock' } } },
  ]);

  const utilizationRate = totalCapacity[0]?.total > 0
    ? (totalCapacity[0].stock / totalCapacity[0].total * 100).toFixed(2)
    : 0;

  res.status(200).json({
    success: true,
    data: {
      totalLocations,
      availableLocations,
      totalCapacity: totalCapacity[0]?.total || 0,
      totalStock: totalCapacity[0]?.stock || 0,
      utilizationRate,
      zoneStats,
    },
  });
});

exports.batchCreateLocations = asyncHandler(async (req, res, next) => {
  const { locations } = req.body;

  if (!locations || !Array.isArray(locations)) {
    return res.status(400).json({
      success: false,
      message: '请提供库位数组',
    });
  }

  const result = await ColdStorage.insertMany(locations);

  res.status(201).json({
    success: true,
    data: result,
    count: result.length,
  });
});
