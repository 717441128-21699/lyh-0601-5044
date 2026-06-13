require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const connectDB = require('./config/database');
const errorHandler = require('./middleware/errorHandler');
const cronService = require('./services/cronService');

const authRoutes = require('./routes/authRoutes');
const treeRoutes = require('./routes/treeRoutes');
const workerRoutes = require('./routes/workerRoutes');
const harvestTaskRoutes = require('./routes/harvestTaskRoutes');
const harvestRecordRoutes = require('./routes/harvestRecordRoutes');
const coldStorageRoutes = require('./routes/coldStorageRoutes');
const inventoryRoutes = require('./routes/inventoryRoutes');
const inboundRecordRoutes = require('./routes/inboundRecordRoutes');
const restockSuggestionRoutes = require('./routes/restockSuggestionRoutes');
const salesOrderRoutes = require('./routes/salesOrderRoutes');
const outboundTaskRoutes = require('./routes/outboundTaskRoutes');
const reportRoutes = require('./routes/reportRoutes');
const notificationRoutes = require('./routes/notificationRoutes');

connectDB();

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

app.get('/', (req, res) => {
  res.json({
    success: true,
    message: '智慧果园采摘与果品调度管理系统 API',
    version: '1.0.0',
    endpoints: {
      auth: '/api/v1/auth',
      trees: '/api/v1/trees',
      workers: '/api/v1/workers',
      'harvest-tasks': '/api/v1/harvest-tasks',
      'harvest-records': '/api/v1/harvest-records',
      'cold-storage': '/api/v1/cold-storage',
      inventory: '/api/v1/inventory',
      'inbound-records': '/api/v1/inbound-records',
      'restock-suggestions': '/api/v1/restock-suggestions',
      'sales-orders': '/api/v1/sales-orders',
      'outbound-tasks': '/api/v1/outbound-tasks',
      reports: '/api/v1/reports',
      notifications: '/api/v1/notifications',
    },
  });
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/trees', treeRoutes);
app.use('/api/v1/workers', workerRoutes);
app.use('/api/v1/harvest-tasks', harvestTaskRoutes);
app.use('/api/v1/harvest-records', harvestRecordRoutes);
app.use('/api/v1/cold-storage', coldStorageRoutes);
app.use('/api/v1/inventory', inventoryRoutes);
app.use('/api/v1/inbound-records', inboundRecordRoutes);
app.use('/api/v1/restock-suggestions', restockSuggestionRoutes);
app.use('/api/v1/sales-orders', salesOrderRoutes);
app.use('/api/v1/outbound-tasks', outboundTaskRoutes);
app.use('/api/v1/reports', reportRoutes);
app.use('/api/v1/notifications', notificationRoutes);

app.all('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: `无法找到 ${req.originalUrl} 路由`,
  });
});

app.use(errorHandler);

cronService.init();

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`服务器运行在 ${process.env.NODE_ENV} 模式下，端口: ${PORT}`);
});

process.on('unhandledRejection', (err, promise) => {
  console.error(`未处理的Promise拒绝: ${err.message}`);
  console.error(err.stack);
  server.close(() => process.exit(1));
});

module.exports = app;
