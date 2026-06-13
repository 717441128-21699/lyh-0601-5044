const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const {
  getReports,
  getReport,
  generateDailyReport,
  exportReport,
  getReportStats,
  deleteReport,
} = require('../controllers/reportController');

router.route('/stats').get(protect, getReportStats);
router.route('/generate-daily').post(protect, authorize('admin', 'owner'), generateDailyReport);
router.route('/export').get(protect, exportReport);

router.route('/')
  .get(protect, getReports);

router.route('/:id')
  .get(protect, getReport)
  .delete(protect, authorize('admin', 'owner'), deleteReport);

module.exports = router;
