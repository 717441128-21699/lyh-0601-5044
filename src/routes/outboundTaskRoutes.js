const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const {
  getOutboundTasks,
  getOutboundTask,
  assignPacker,
  assignShipper,
  autoAssignWorkers,
  startPacking,
  completePacking,
  shipTask,
  completeTask,
  cancelTask,
  getOutboundStats,
} = require('../controllers/outboundTaskController');

router.route('/stats').get(protect, getOutboundStats);
router.route('/auto-assign').post(protect, authorize('admin', 'owner', 'warehouse'), autoAssignWorkers);

router.route('/:id/assign-packer').post(protect, authorize('admin', 'owner', 'warehouse'), assignPacker);
router.route('/:id/assign-shipper').post(protect, authorize('admin', 'owner', 'warehouse'), assignShipper);
router.route('/:id/start-packing').put(protect, startPacking);
router.route('/:id/complete-packing').put(protect, completePacking);
router.route('/:id/ship').put(protect, shipTask);
router.route('/:id/complete').put(protect, authorize('admin', 'owner'), completeTask);
router.route('/:id/cancel').put(protect, authorize('admin', 'owner'), cancelTask);

router.route('/')
  .get(protect, getOutboundTasks);

router.route('/:id')
  .get(protect, getOutboundTask);

module.exports = router;
