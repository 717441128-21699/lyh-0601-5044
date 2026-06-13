const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const {
  getLocations,
  getLocation,
  createLocation,
  updateLocation,
  deleteLocation,
  getAvailableLocations,
  getStorageStats,
  batchCreateLocations,
} = require('../controllers/coldStorageController');

router.route('/stats').get(protect, getStorageStats);
router.route('/available').get(protect, getAvailableLocations);
router.route('/batch').post(protect, authorize('admin', 'owner', 'warehouse'), batchCreateLocations);

router.route('/')
  .get(protect, getLocations)
  .post(protect, authorize('admin', 'owner', 'warehouse'), createLocation);

router.route('/:id')
  .get(protect, getLocation)
  .put(protect, authorize('admin', 'owner', 'warehouse'), updateLocation)
  .delete(protect, authorize('admin', 'owner'), deleteLocation);

module.exports = router;
