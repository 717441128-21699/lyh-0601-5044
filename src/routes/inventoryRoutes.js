const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const {
  getInventory,
  getInventoryItem,
  createInventory,
  updateInventory,
  deleteInventory,
  inboundStock,
  outboundStock,
  transferStock,
  checkLowStock,
  getInventoryStats,
} = require('../controllers/inventoryController');

router.route('/stats').get(protect, getInventoryStats);
router.route('/low-stock').get(protect, checkLowStock);
router.route('/inbound').post(protect, authorize('admin', 'owner', 'warehouse'), inboundStock);
router.route('/outbound').post(protect, authorize('admin', 'owner', 'warehouse'), outboundStock);
router.route('/transfer').post(protect, authorize('admin', 'owner', 'warehouse'), transferStock);

router.route('/')
  .get(protect, getInventory)
  .post(protect, authorize('admin', 'owner'), createInventory);

router.route('/:id')
  .get(protect, getInventoryItem)
  .put(protect, authorize('admin', 'owner', 'warehouse'), updateInventory)
  .delete(protect, authorize('admin', 'owner'), deleteInventory);

module.exports = router;
