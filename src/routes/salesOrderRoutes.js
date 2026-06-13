const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const {
  getOrders,
  getOrder,
  createOrder,
  updateOrder,
  reviewOrder,
  shipOrder,
  completeOrder,
  cancelOrder,
  deleteOrder,
  getOrderStats,
} = require('../controllers/salesOrderController');

router.route('/stats').get(protect, getOrderStats);
router.route('/:id/review').post(protect, authorize('admin', 'owner'), reviewOrder);
router.route('/:id/ship').put(protect, authorize('admin', 'owner', 'warehouse'), shipOrder);
router.route('/:id/complete').put(protect, authorize('admin', 'owner'), completeOrder);
router.route('/:id/cancel').put(protect, authorize('admin', 'owner'), cancelOrder);

router.route('/')
  .get(protect, getOrders)
  .post(protect, createOrder);

router.route('/:id')
  .get(protect, getOrder)
  .put(protect, authorize('admin', 'owner'), updateOrder)
  .delete(protect, authorize('admin', 'owner'), deleteOrder);

module.exports = router;
