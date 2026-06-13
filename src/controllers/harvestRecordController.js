const asyncHandler = require('../middleware/asyncHandler');
const HarvestRecord = require('../models/HarvestRecord');
const HarvestTask = require('../models/HarvestTask');
const Worker = require('../models/Worker');
const { generateTaskCode, calculateGrade, getGradeStandard } = require('../utils');
const notificationService = require('../services/notificationService');

const GRADE_DEVIATION_THRESHOLD = 0.2;

exports.getRecords = asyncHandler(async (req, res, next) => {
  const {
    page = 1,
    limit = 20,
    status,
    grade,
    variety,
    task,
    worker,
    startDate,
    endDate,
    sort = '-createdAt',
  } = req.query;

  const query = {};
  if (status) query.status = status;
  if (grade) query.grade = grade;
  if (variety) query.variety = variety;
  if (task) query.task = task;
  if (worker) query.worker = worker;
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate);
    if (endDate) query.createdAt.$lte = new Date(endDate);
  }

  const records = await HarvestRecord.find(query)
    .sort(sort)
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .populate('task', 'taskCode plot variety status')
    .populate('worker', 'workerCode name phone')
    .populate('tree', 'treeCode variety plot');

  const total = await HarvestRecord.countDocuments(query);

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

exports.getRecord = asyncHandler(async (req, res, next) => {
  const record = await HarvestRecord.findById(req.params.id)
    .populate('task', 'taskCode plot variety status estimatedYield')
    .populate('worker', 'workerCode name phone skills')
    .populate('tree', 'treeCode variety plot age');

  if (!record) {
    return res.status(404).json({
      success: false,
      message: '采摘记录不存在',
    });
  }

  res.status(200).json({
    success: true,
    data: record,
  });
});

exports.createRecord = asyncHandler(async (req, res, next) => {
  const { task, tree, worker, weight, qualityParams, unitCount, variety, plot } = req.body;

  const recordCode = generateTaskCode('REC');

  let taskDoc = null;
  if (task) {
    taskDoc = await HarvestTask.findById(task);
    if (!taskDoc) {
      return res.status(404).json({
        success: false,
        message: '关联的采摘任务不存在',
      });
    }
  }

  let grade = null;
  let qualityScore = 0;
  if (qualityParams) {
    grade = calculateGrade(weight / (unitCount || 1), qualityParams);
    const gradeStandard = getGradeStandard(grade);
    qualityScore = gradeStandard.minScore + Math.random() * 10;
  }

  const record = await HarvestRecord.create({
    recordCode,
    task: task || null,
    tree: tree || null,
    worker,
    variety: variety || (taskDoc ? taskDoc.variety : null),
    plot: plot || (taskDoc ? taskDoc.plot : null),
    weight,
    unitCount,
    qualityParams: qualityParams || {},
    grade,
    qualityScore,
    status: 'pending',
    uploadedBy: req.user._id,
  });

  if (taskDoc) {
    taskDoc.actualYield += weight;
    await taskDoc.save();
  }

  res.status(201).json({
    success: true,
    data: record,
  });
});

exports.qualityInspection = asyncHandler(async (req, res, next) => {
  const { expectedGrade, passed, notes } = req.body;

  const record = await HarvestRecord.findById(req.params.id);
  if (!record) {
    return res.status(404).json({
      success: false,
      message: '采摘记录不存在',
    });
  }

  if (record.status !== 'pending' && record.status !== 'resubmitted') {
    return res.status(400).json({
      success: false,
      message: '只有待检或重新提交的记录才能进行质检',
    });
  }

  const actualGrade = record.grade;
  const expectedStandard = getGradeStandard(expectedGrade || actualGrade);
  const actualStandard = getGradeStandard(actualGrade);

  const deviation = Math.abs(expectedStandard.minScore - actualStandard.minScore) / 100;

  const threshold = parseFloat(process.env.GRADE_DEVIATION_THRESHOLD) || GRADE_DEVIATION_THRESHOLD;
  const isPassed = passed !== undefined ? passed : deviation <= threshold;

  record.inspectionResult = {
    passed: isPassed,
    deviation,
    notes: notes || '',
    inspector: req.user._id,
    inspectedAt: new Date(),
  };

  if (isPassed) {
    record.status = 'qualified';
  } else {
    record.status = 'rejected';
    record.rejectionReason = notes || `品级偏差超过阈值(${deviation.toFixed(2)} > ${threshold})，请重新分拣`;
    record.rejectionCount = (record.rejectionCount || 0) + 1;
  }

  await record.save();

  if (record.task) {
    const task = await HarvestTask.findById(record.task);
    if (task && isPassed && record.grade) {
      if (task.gradeDistribution[record.grade] !== undefined) {
        task.gradeDistribution[record.grade] += record.weight;
      }
      await task.save();
    }
  }

  if (isPassed) {
    await notificationService.sendQualityNotification(record, 'passed');
  } else {
    await notificationService.sendQualityNotification(record, 'rejected');
  }

  res.status(200).json({
    success: true,
    message: isPassed ? '质检通过' : '质检不合格，已退回',
    data: record,
    deviation,
    threshold,
  });
});

exports.resubmitRecord = asyncHandler(async (req, res, next) => {
  const { weight, qualityParams, unitCount } = req.body;

  const record = await HarvestRecord.findById(req.params.id);
  if (!record) {
    return res.status(404).json({
      success: false,
      message: '采摘记录不存在',
    });
  }

  if (record.status !== 'rejected') {
    return res.status(400).json({
      success: false,
      message: '只有被拒绝的记录才能重新提交',
    });
  }

  if (weight !== undefined) record.weight = weight;
  if (unitCount !== undefined) record.unitCount = unitCount;
  if (qualityParams) {
    record.qualityParams = { ...record.qualityParams, ...qualityParams };
    const grade = calculateGrade(record.weight / (record.unitCount || 1), record.qualityParams);
    record.grade = grade;
    const gradeStandard = getGradeStandard(grade);
    record.qualityScore = gradeStandard.minScore + Math.random() * 10;
  }

  record.status = 'resubmitted';
  record.resubmissionCount = (record.resubmissionCount || 0) + 1;
  record.inspectionResult = undefined;

  await record.save();

  await notificationService.sendQualityNotification(record, 'resubmit');

  res.status(200).json({
    success: true,
    message: '记录已重新提交，等待质检',
    data: record,
  });
});

exports.batchQualityInspection = asyncHandler(async (req, res, next) => {
  const { recordIds, expectedGrade } = req.body;

  if (!recordIds || !Array.isArray(recordIds)) {
    return res.status(400).json({
      success: false,
      message: '请提供记录ID数组',
    });
  }

  const results = [];
  const threshold = parseFloat(process.env.GRADE_DEVIATION_THRESHOLD) || GRADE_DEVIATION_THRESHOLD;

  for (const recordId of recordIds) {
    try {
      const record = await HarvestRecord.findById(recordId);
      if (!record || (record.status !== 'pending' && record.status !== 'resubmitted')) {
        results.push({ id: recordId, success: false, message: '记录不存在或状态不允许质检' });
        continue;
      }

      const actualGrade = record.grade;
      const expectedStandard = getGradeStandard(expectedGrade || actualGrade);
      const actualStandard = getGradeStandard(actualGrade);
      const deviation = Math.abs(expectedStandard.minScore - actualStandard.minScore) / 100;
      const isPassed = deviation <= threshold;

      record.inspectionResult = {
        passed: isPassed,
        deviation,
        notes: '',
        inspector: req.user._id,
        inspectedAt: new Date(),
      };

      if (isPassed) {
        record.status = 'qualified';
      } else {
        record.status = 'rejected';
        record.rejectionReason = `品级偏差超过阈值(${deviation.toFixed(2)} > ${threshold})，请重新分拣`;
      }

      await record.save();
      results.push({ id: recordId, success: true, status: isPassed ? 'qualified' : 'rejected', deviation });

      if (isPassed) {
        notificationService.sendQualityNotification(record, 'passed');
      } else {
        notificationService.sendQualityNotification(record, 'rejected');
      }
    } catch (error) {
      results.push({ id: recordId, success: false, message: error.message });
    }
  }

  const passedCount = results.filter(r => r.success && r.status === 'qualified').length;
  const rejectedCount = results.filter(r => r.success && r.status === 'rejected').length;

  res.status(200).json({
    success: true,
    message: `批量质检完成，通过 ${passedCount} 条，退回 ${rejectedCount} 条`,
    data: results,
    summary: {
      total: recordIds.length,
      passed: passedCount,
      rejected: rejectedCount,
    },
  });
});

exports.updateRecord = asyncHandler(async (req, res, next) => {
  let record = await HarvestRecord.findById(req.params.id);

  if (!record) {
    return res.status(404).json({
      success: false,
      message: '采摘记录不存在',
    });
  }

  record = await HarvestRecord.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });

  res.status(200).json({
    success: true,
    data: record,
  });
});

exports.deleteRecord = asyncHandler(async (req, res, next) => {
  const record = await HarvestRecord.findById(req.params.id);

  if (!record) {
    return res.status(404).json({
      success: false,
      message: '采摘记录不存在',
    });
  }

  if (record.task) {
    const task = await HarvestTask.findById(record.task);
    if (task) {
      task.actualYield = Math.max(0, task.actualYield - record.weight);
      if (task.gradeDistribution && record.grade) {
        task.gradeDistribution[record.grade] = Math.max(0, (task.gradeDistribution[record.grade] || 0) - record.weight);
      }
      await task.save();
    }
  }

  await HarvestRecord.findByIdAndDelete(req.params.id);

  res.status(200).json({
    success: true,
    message: '采摘记录已删除',
  });
});

exports.getRecordStats = asyncHandler(async (req, res, next) => {
  const { startDate, endDate, variety, plot } = req.query;

  const query = {};
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate);
    if (endDate) query.createdAt.$lte = new Date(endDate);
  }
  if (variety) query.variety = variety;
  if (plot) query.plot = plot;

  const statusStats = await HarvestRecord.aggregate([
    { $match: query },
    { $group: { _id: '$status', count: { $sum: 1 }, totalWeight: { $sum: '$weight' } } },
  ]);

  const gradeStats = await HarvestRecord.aggregate([
    { $match: { ...query, status: 'qualified' } },
    { $group: { _id: '$grade', count: { $sum: 1 }, totalWeight: { $sum: '$weight' } } },
  ]);

  const varietyStats = await HarvestRecord.aggregate([
    { $match: query },
    { $group: { _id: '$variety', count: { $sum: 1 }, totalWeight: { $sum: '$weight' } } },
  ]);

  const plotStats = await HarvestRecord.aggregate([
    { $match: query },
    { $group: { _id: '$plot', count: { $sum: 1 }, totalWeight: { $sum: '$weight' } } },
  ]);

  const totalRecords = await HarvestRecord.countDocuments(query);
  const totalWeight = await HarvestRecord.aggregate([
    { $match: query },
    { $group: { _id: null, total: { $sum: '$weight' } } },
  ]);

  const qualifiedCount = await HarvestRecord.countDocuments({ ...query, status: 'qualified' });

  res.status(200).json({
    success: true,
    data: {
      totalRecords,
      totalWeight: totalWeight[0]?.total || 0,
      qualifiedCount,
      passRate: totalRecords > 0 ? (qualifiedCount / totalRecords * 100).toFixed(2) : 0,
      statusStats,
      gradeStats,
      varietyStats,
      plotStats,
    },
  });
});
