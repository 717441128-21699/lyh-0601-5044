const asyncHandler = require('../middleware/asyncHandler');
const User = require('../models/User');

exports.register = asyncHandler(async (req, res, next) => {
  const { username, password, name, phone, email, role } = req.body;

  const user = await User.create({
    username,
    password,
    name,
    phone,
    email,
    role: role || 'worker',
  });

  const token = user.getSignedJwtToken();

  user.lastLogin = new Date();
  await user.save();

  const userData = user.toObject();
  delete userData.password;

  res.status(201).json({
    success: true,
    token,
    data: userData,
  });
});

exports.login = asyncHandler(async (req, res, next) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({
      success: false,
      message: '请提供用户名和密码',
    });
  }

  const user = await User.findOne({ username }).select('+password');

  if (!user) {
    return res.status(401).json({
      success: false,
      message: '用户名或密码错误',
    });
  }

  if (user.status !== 'active') {
    return res.status(401).json({
      success: false,
      message: '账户已被禁用',
    });
  }

  const isMatch = await user.matchPassword(password);

  if (!isMatch) {
    return res.status(401).json({
      success: false,
      message: '用户名或密码错误',
    });
  }

  const token = user.getSignedJwtToken();

  user.lastLogin = new Date();
  await user.save();

  const userData = user.toObject();
  delete userData.password;

  res.status(200).json({
    success: true,
    token,
    data: userData,
  });
});

exports.getCurrentUser = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user._id);

  res.status(200).json({
    success: true,
    data: user,
  });
});

exports.updateProfile = asyncHandler(async (req, res, next) => {
  const fieldsToUpdate = {
    name: req.body.name,
    phone: req.body.phone,
    email: req.body.email,
    avatar: req.body.avatar,
  };

  Object.keys(fieldsToUpdate).forEach(key => {
    if (fieldsToUpdate[key] === undefined) {
      delete fieldsToUpdate[key];
    }
  });

  const user = await User.findByIdAndUpdate(req.user._id, fieldsToUpdate, {
    new: true,
    runValidators: true,
  });

  res.status(200).json({
    success: true,
    data: user,
  });
});

exports.updatePassword = asyncHandler(async (req, res, next) => {
  const { currentPassword, newPassword } = req.body;

  const user = await User.findById(req.user._id).select('+password');

  if (!(await user.matchPassword(currentPassword))) {
    return res.status(401).json({
      success: false,
      message: '当前密码不正确',
    });
  }

  user.password = newPassword;
  await user.save();

  const token = user.getSignedJwtToken();

  res.status(200).json({
    success: true,
    message: '密码修改成功',
    token,
  });
});

exports.getUsers = asyncHandler(async (req, res, next) => {
  const { page = 1, limit = 20, role, status, sort = '-createdAt' } = req.query;

  const query = {};
  if (role) query.role = role;
  if (status) query.status = status;

  const users = await User.find(query)
    .sort(sort)
    .limit(limit * 1)
    .skip((page - 1) * limit);

  const total = await User.countDocuments(query);

  res.status(200).json({
    success: true,
    data: users,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / limit),
    },
  });
});

exports.updateUserStatus = asyncHandler(async (req, res, next) => {
  const { status } = req.body;

  const user = await User.findById(req.params.id);

  if (!user) {
    return res.status(404).json({
      success: false,
      message: '用户不存在',
    });
  }

  user.status = status;
  await user.save();

  res.status(200).json({
    success: true,
    data: user,
  });
});
