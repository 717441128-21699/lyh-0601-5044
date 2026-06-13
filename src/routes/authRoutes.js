const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');

const {
  register,
  login,
  getCurrentUser,
  updateProfile,
  updatePassword,
  getUsers,
  updateUserStatus,
} = require('../controllers/authController');

router.post('/register', register);
router.post('/login', login);
router.get('/me', protect, getCurrentUser);
router.put('/profile', protect, updateProfile);
router.put('/password', protect, updatePassword);

router.get('/users', protect, authorize('admin', 'owner'), getUsers);
router.put('/users/:id/status', protect, authorize('admin', 'owner'), updateUserStatus);

module.exports = router;
