const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const {
  getWorkers,
  getWorker,
  createWorker,
  updateWorker,
  deleteWorker,
  updateWorkerStatus,
  updateWorkerSkills,
  getAvailableWorkers,
  getWorkerStats,
  batchCreateWorkers,
  resetDailyStats,
} = require('../controllers/workerController');

router.route('/stats').get(protect, getWorkerStats);
router.route('/available').get(protect, getAvailableWorkers);
router.route('/batch').post(protect, authorize('admin', 'owner'), batchCreateWorkers);
router.route('/reset-daily').post(protect, authorize('admin', 'owner'), resetDailyStats);

router.route('/:id/status').put(protect, authorize('admin', 'owner'), updateWorkerStatus);
router.route('/:id/skills').put(protect, authorize('admin', 'owner'), updateWorkerSkills);

router.route('/')
  .get(protect, getWorkers)
  .post(protect, authorize('admin', 'owner'), createWorker);

router.route('/:id')
  .get(protect, getWorker)
  .put(protect, authorize('admin', 'owner'), updateWorker)
  .delete(protect, authorize('admin', 'owner'), deleteWorker);

module.exports = router;
