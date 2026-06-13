const Notification = require('../models/Notification');
const User = require('../models/User');

class NotificationService {
  async createNotification(options) {
    const { title, content, type, priority = 'medium', relatedModel, relatedId, data, recipientRoles, recipientIds } = options;

    const notification = new Notification({
      title,
      content,
      type,
      priority,
      relatedModel,
      relatedId,
      data,
      recipientRoles: recipientRoles || [],
    });

    if (recipientIds && recipientIds.length > 0) {
      notification.recipients = recipientIds.map(userId => ({
        user: userId,
        read: false,
      }));
    } else if (recipientRoles && recipientRoles.length > 0) {
      const users = await User.find({ role: { $in: recipientRoles }, status: 'active' }).select('_id');
      notification.recipients = users.map(user => ({
        user: user._id,
        read: false,
      }));
    }

    await notification.save();
    return notification;
  }

  async sendTaskNotification(task, type = 'new') {
    const titles = {
      new: '新采摘任务分配',
      update: '采摘任务更新',
      completed: '采摘任务完成',
      cancelled: '采摘任务取消',
    };

    const contents = {
      new: `您有新的采摘任务：${task.taskCode}，地块：${task.plot}，品种：${task.variety}，请及时处理。`,
      update: `您的采摘任务${task.taskCode}已更新，请查看。`,
      completed: `采摘任务${task.taskCode}已完成，等待质检。`,
      cancelled: `采摘任务${task.taskCode}已取消。`,
    };

    return this.createNotification({
      title: titles[type] || '采摘任务通知',
      content: contents[type] || '采摘任务有新动态',
      type: 'task',
      priority: type === 'new' ? 'high' : 'medium',
      relatedModel: 'HarvestTask',
      relatedId: task._id,
      recipientIds: task.assignedWorker ? [task.assignedWorker] : [],
      recipientRoles: ['owner', 'quality'],
      data: { taskCode: task.taskCode, plot: task.plot, variety: task.variety, status: task.status },
    });
  }

  async sendInventoryWarning(inventory, type = 'low') {
    const titles = {
      low: '库存预警通知',
      out: '库存缺货通知',
      restock: '补货建议生成',
    };

    const contents = {
      low: `${inventory.variety} ${inventory.grade} 库存不足，当前库存：${inventory.quantity}kg，安全库存：${inventory.safetyStock}kg，请及时补货。`,
      out: `${inventory.variety} ${inventory.grade} 已缺货，请立即处理。`,
      restock: `已生成补货建议：${inventory.variety} ${inventory.grade}，建议补货数量请查看详情。`,
    };

    return this.createNotification({
      title: titles[type] || '库存通知',
      content: contents[type] || '库存有新动态',
      type: 'inventory',
      priority: type === 'out' ? 'high' : 'medium',
      relatedModel: 'Inventory',
      relatedId: inventory._id,
      recipientRoles: ['owner', 'warehouse'],
      data: { variety: inventory.variety, grade: inventory.grade, quantity: inventory.quantity },
    });
  }

  async sendOrderNotification(order, type = 'new') {
    const titles = {
      new: '新销售订单',
      approved: '订单审核通过',
      rejected: '订单审核拒绝',
      shipped: '订单已发货',
      completed: '订单已完成',
    };

    const contents = {
      new: `有新的销售订单：${order.orderNo}，客户：${order.customerName}，金额：${order.totalAmount}元，请及时审核。`,
      approved: `订单${order.orderNo}已审核通过，准备出库。`,
      rejected: `订单${order.orderNo}审核被拒绝，请查看原因。`,
      shipped: `订单${order.orderNo}已发货，请注意查收。`,
      completed: `订单${order.orderNo}已完成。`,
    };

    return this.createNotification({
      title: titles[type] || '订单通知',
      content: contents[type] || '订单有新动态',
      type: 'order',
      priority: type === 'new' || type === 'approved' ? 'high' : 'medium',
      relatedModel: 'SalesOrder',
      relatedId: order._id,
      recipientRoles: ['owner', 'warehouse', 'quality'],
      data: { orderNo: order.orderNo, customerName: order.customerName, totalAmount: order.totalAmount, status: order.status },
    });
  }

  async sendQualityNotification(record, type = 'rejected') {
    const titles = {
      rejected: '质检不合格通知',
      passed: '质检通过通知',
      resubmit: '请重新分拣通知',
    };

    const contents = {
      rejected: `采摘记录${record.recordCode}质检不合格，偏差超过阈值，请重新分拣。`,
      passed: `采摘记录${record.recordCode}质检通过，已安排入库。`,
      resubmit: `请重新分拣采摘记录${record.recordCode}，原因：${record.rejectionReason || '品级不达标'}。`,
    };

    return this.createNotification({
      title: titles[type] || '质检通知',
      content: contents[type] || '质检有新动态',
      type: 'quality',
      priority: type === 'rejected' || type === 'resubmit' ? 'high' : 'medium',
      relatedModel: 'HarvestRecord',
      relatedId: record._id,
      recipientIds: record.worker ? [record.worker] : [],
      recipientRoles: ['owner', 'quality', 'warehouse'],
      data: { recordCode: record.recordCode, status: record.status, grade: record.grade },
    });
  }

  async sendSystemNotification(title, content, priority = 'medium') {
    return this.createNotification({
      title,
      content,
      type: 'system',
      priority,
      recipientRoles: ['owner', 'admin'],
    });
  }

  async sendReportNotification(report, type = 'daily') {
    return this.createNotification({
      title: `${type === 'daily' ? '每日' : ''}生产经营报表已生成`,
      content: `最新的生产经营统计报表已生成，日期：${report.reportDate.toLocaleDateString()}，请查看。`,
      type: 'report',
      priority: 'low',
      relatedModel: 'DailyReport',
      relatedId: report._id,
      recipientRoles: ['owner', 'admin'],
      data: { reportCode: report.reportCode, reportDate: report.reportDate },
    });
  }

  async getUserNotifications(userId, options = {}) {
    const { read, type, limit = 20, skip = 0 } = options;

    const query = {
      'recipients.user': userId,
      status: 'active',
    };

    if (read !== undefined) {
      query['recipients.read'] = read;
    }

    if (type) {
      query.type = type;
    }

    const notifications = await Notification.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return notifications;
  }

  async markAsRead(notificationId, userId) {
    const notification = await Notification.findOne({
      _id: notificationId,
      'recipients.user': userId,
    });

    if (!notification) {
      return null;
    }

    const recipient = notification.recipients.find(r => r.user.toString() === userId.toString());
    if (recipient) {
      recipient.read = true;
      recipient.readAt = new Date();
    }

    await notification.save();
    return notification;
  }

  async markAllAsRead(userId) {
    const result = await Notification.updateMany(
      { 'recipients.user': userId, 'recipients.read': false },
      {
        $set: {
          'recipients.$[elem].read': true,
          'recipients.$[elem].readAt': new Date(),
        },
      },
      { arrayFilters: [{ 'elem.user': userId, 'elem.read': false }] }
    );
    return result;
  }

  async getUnreadCount(userId) {
    const count = await Notification.countDocuments({
      'recipients.user': userId,
      'recipients.read': false,
      status: 'active',
    });
    return count;
  }
}

module.exports = new NotificationService();
