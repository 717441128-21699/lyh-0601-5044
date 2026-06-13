const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const {
  getSuggestions,
  getSuggestion,
  createSuggestion,
  updateSuggestion,
  deleteSuggestion,
  handleSuggestion,
  generateAllRestockSuggestions,
  getSuggestionStats,
} = require('../controllers/restockSuggestionController');

router.route('/stats').get(protect, getSuggestionStats);
router.route('/generate-all').post(protect, authorize('admin', 'owner'), generateAllRestockSuggestions);
router.route('/:id/handle').put(protect, authorize('admin', 'owner'), handleSuggestion);

router.route('/')
  .get(protect, getSuggestions)
  .post(protect, authorize('admin', 'owner'), createSuggestion);

router.route('/:id')
  .get(protect, getSuggestion)
  .put(protect, authorize('admin', 'owner'), updateSuggestion)
  .delete(protect, authorize('admin', 'owner'), deleteSuggestion);

module.exports = router;
