const asyncHandler = require('../middleware/asyncHandler');
const Worker = require('../models/Worker');
const User = require('../models/User');

exports.getWorkers = asyncHandler(async (req, res, next) => {
  const { page = 1, limit = 20, status, skill, sort = '-createdAt' } = req.query;

  const query = {};
  if (status) query.status = status;
  if (skill) query.skills = { $in: [skill] };

  const workers = await Worker.find(query)
    .sort(sort)
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('user', 'name phone email')
    .populate('currentTask', 'taskCode status plot variety');

  const total = await Worker.countDocuments(query);

  res.status(200).json({
    success: true,
    data: workers,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

exports.getWorker = asyncHandler(async (req, res, next) => {
  const worker = await Worker.findById(req.params.id)
    .populate('user', 'name phone email role')
    .populate('currentTask', 'taskCode status plot variety estimatedYield');

  if (!worker) {
    return res.status(404).json({
      success: false,
      message: '工人不存在',
    });
  }

  res.status(200).json({
    success: true,
    data: worker,
  });
});

exports.createWorker = asyncHandler(async (req, res, next) => {
  const { user, workerCode, name, phone, skills, ...rest } = req.body;

  const existingWorker = await Worker.findOne({ workerCode });
  if (existingWorker) {
    return res.status(400).json({
      success: false,
      message: '工人编号已存在',
    });
  }

  let userId = user;
  if (!userId) {
    const newUser = await User.create({
      username: workerCode,
      password: '123456',
      name,
      phone,
      role: 'worker',
    });
    userId = newUser._id;
  }

  const worker = await Worker.create({
    ...rest,
    workerCode,
    name,
    phone,
    skills,
    user: userId,
  });

  res.status(201).json({
    success: true,
    data: worker,
  });
});

exports.updateWorker = asyncHandler(async (req, res, next) => {
  let worker = await Worker.findById(req.params.id);

  if (!worker) {
    return res.status(404).json({
      success: false,
      message: '工人不存在',
    });
  }

  worker = await Worker.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });

  res.status(200).json({
    success: true,
    data: worker,
  });
});

exports.deleteWorker = asyncHandler(async (req, res, next) => {
  const worker = await Worker.findById(req.params.id);

  if (!worker) {
    return res.status(404).json({
      success: false,
      message: '工人不存在',
    });
  }

  await Worker.findByIdAndDelete(req.params.id);

  if (worker.user) {
    await User.findByIdAndUpdate(worker.user, { status: 'inactive' });
  }

  res.status(200).json({
    success: true,
    message: '工人已删除',
  });
});

exports.updateWorkerStatus = asyncHandler(async (req, res, next) => {
  const { status } = req.body;

  const worker = await Worker.findById(req.params.id);

  if (!worker) {
    return res.status(404).json({
      success: false,
      message: '工人不存在',
    });
  }

  worker.status = status;
  await worker.save();

  res.status(200).json({
    success: true,
    data: worker,
  });
});

exports.updateWorkerSkills = asyncHandler(async (req, res, next) => {
  const { skills, skillLevel } = req.body;

  const worker = await Worker.findById(req.params.id);

  if (!worker) {
    return res.status(404).json({
      success: false,
      message: '工人不存在',
    });
  }

  if (skills) {
    worker.skills = skills;
  }
  if (skillLevel !== undefined) {
    worker.skillLevel = skillLevel;
  }

  await worker.save();

  res.status(200).json({
    success: true,
    data: worker,
  });
});

exports.getAvailableWorkers = asyncHandler(async (req, res, next) => {
  const { skill, sort = 'skillLevel' } = req.query;

  const query = {
    status: 'idle',
  };

  if (skill) {
    query.skills = { $in: [skill] };
  }

  const workers = await Worker.find(query)
    .sort(`${sort === 'skillLevel' ? '-' : ''}${sort}`)
    .limit(50);

  res.status(200).json({
    success: true,
    data: workers,
    count: workers.length,
  });
});

exports.getWorkerStats = asyncHandler(async (req, res, next) => {
  const totalWorkers = await Worker.countDocuments();

  const statusStats = await Worker.aggregate([
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const skillStats = await Worker.aggregate([
    { $unwind: '$skills' },
    { $group: { _id: '$skills', count: { $sum: 1 } } },
  ]);

  const avgSkillLevel = await Worker.aggregate([
    { $group: { _id: null, avgLevel: { $avg: '$skillLevel' } } },
  ]);

  res.status(200).json({
    success: true,
    data: {
      totalWorkers,
      statusStats,
      skillStats,
      avgSkillLevel: avgSkillLevel[0]?.avgLevel || 0,
    },
  });
});

exports.batchCreateWorkers = asyncHandler(async (req, res, next) => {
  const { workers } = req.body;

  if (!workers || !Array.isArray(workers)) {
    return res.status(400).json({
      success: false,
      message: '请提供工人数组',
    });
  }

  const result = await Worker.insertMany(workers);

  res.status(201).json({
    success: true,
    data: result,
    count: result.length,
  });
});

exports.resetDailyStats = asyncHandler(async (req, res, next) => {
  const result = await Worker.updateMany(
    {},
    { $set: { todayCompleted: 0 } }
  );

  res.status(200).json({
    success: true,
    message: '已重置每日统计',
    updatedCount: result.nModified,
  });
});
