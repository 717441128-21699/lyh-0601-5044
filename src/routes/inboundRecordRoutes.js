const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const {
  getInboundRecords,
  getInboundRecord,
  getInboundStats,
} = require('../controllers/inboundRecordController');

router.route('/stats').get(protect, getInboundStats);

router.route('/')
  .get(protect, getInboundRecords);

router.route('/:id')
  .get(protect, getInboundRecord);

module.exports = router;
