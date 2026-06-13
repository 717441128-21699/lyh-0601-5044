const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const {
  getTasks,
  getTask,
  createTask,
  updateTask,
  deleteTask,
  generateDailyTasks,
  assignWorker,
  autoAssignWorkers,
  startTask,
  completeTask,
  cancelTask,
  getTaskStats,
} = require('../controllers/harvestTaskController');

router.route('/stats').get(protect, getTaskStats);
router.route('/generate-daily').post(protect, authorize('admin', 'owner'), generateDailyTasks);
router.route('/auto-assign').post(protect, authorize('admin', 'owner'), autoAssignWorkers);

router.route('/:id/assign').post(protect, authorize('admin', 'owner'), assignWorker);
router.route('/:id/start').put(protect, startTask);
router.route('/:id/complete').put(protect, completeTask);
router.route('/:id/cancel').put(protect, authorize('admin', 'owner'), cancelTask);

router.route('/')
  .get(protect, getTasks)
  .post(protect, authorize('admin', 'owner'), createTask);

router.route('/:id')
  .get(protect, getTask)
  .put(protect, authorize('admin', 'owner'), updateTask)
  .delete(protect, authorize('admin', 'owner'), deleteTask);

module.exports = router;
