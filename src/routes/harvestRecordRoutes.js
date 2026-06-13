const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const {
  getRecords,
  getRecord,
  createRecord,
  updateRecord,
  deleteRecord,
  qualityInspection,
  resubmitRecord,
  batchQualityInspection,
  getRecordStats,
} = require('../controllers/harvestRecordController');

router.route('/stats').get(protect, getRecordStats);
router.route('/batch-inspection').post(protect, authorize('admin', 'quality'), batchQualityInspection);

router.route('/:id/inspect').post(protect, authorize('admin', 'quality'), qualityInspection);
router.route('/:id/resubmit').put(protect, resubmitRecord);

router.route('/')
  .get(protect, getRecords)
  .post(protect, createRecord);

router.route('/:id')
  .get(protect, getRecord)
  .put(protect, authorize('admin', 'quality'), updateRecord)
  .delete(protect, authorize('admin'), deleteRecord);

module.exports = router;
