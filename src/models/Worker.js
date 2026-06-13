const mongoose = require('mongoose');

const WorkerSchema = new mongoose.Schema(
  {
    workerCode: {
      type: String,
      required: [true, '请输入工人编号'],
      unique: true,
      trim: true,
    },
    user: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    name: {
      type: String,
      required: [true, '请输入姓名'],
      trim: true,
    },
    gender: {
      type: String,
      enum: ['male', 'female', 'other'],
    },
    phone: {
      type: String,
      trim: true,
    },
    idCard: String,
    skills: [
      {
        type: String,
        enum: ['红富士采摘', '嘎啦采摘', '元帅采摘', '金冠采摘', '分拣', '包装', '入库', '出库'],
      },
    ],
    skillLevel: {
      type: Number,
      min: 1,
      max: 5,
      default: 3,
    },
    status: {
      type: String,
      enum: ['idle', 'working', 'rest', 'leave'],
      default: 'idle',
    },
    currentTask: {
      type: mongoose.Schema.ObjectId,
      ref: 'HarvestTask',
    },
    dailyTarget: {
      type: Number,
      default: 100,
    },
    todayCompleted: {
      type: Number,
      default: 0,
    },
    hireDate: Date,
    avatar: String,
    remarks: String,
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

WorkerSchema.index({ status: 1, skills: 1 });
WorkerSchema.index({ status: 1, skillLevel: -1 });

WorkerSchema.virtual('taskHistory', {
  ref: 'HarvestTask',
  localField: '_id',
  foreignField: 'assignedWorker',
  justOne: false,
  options: { sort: { createdAt: -1 }, limit: 10 },
});

module.exports = mongoose.model('Worker', WorkerSchema);
