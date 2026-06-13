const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const {
  getTrees,
  getTree,
  createTree,
  updateTree,
  deleteTree,
  collectGrowthData,
  getGrowthData,
  getTreeStats,
  batchCreateTrees,
} = require('../controllers/treeController');

router.route('/stats').get(protect, getTreeStats);
router.route('/batch').post(protect, authorize('admin', 'owner'), batchCreateTrees);

router.route('/:treeId/growth-data')
  .post(protect, authorize('admin', 'owner', 'quality'), collectGrowthData)
  .get(protect, getGrowthData);

router.route('/')
  .get(protect, getTrees)
  .post(protect, authorize('admin', 'owner'), createTree);

router.route('/:id')
  .get(protect, getTree)
  .put(protect, authorize('admin', 'owner'), updateTree)
  .delete(protect, authorize('admin', 'owner'), deleteTree);

module.exports = router;
