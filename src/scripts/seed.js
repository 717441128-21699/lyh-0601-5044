require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const User = require('../models/User');
const Tree = require('../models/Tree');
const Worker = require('../models/Worker');
const ColdStorage = require('../models/ColdStorage');
const Inventory = require('../models/Inventory');

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log('MongoDB Connected');
  } catch (error) {
    console.error('MongoDB connection error:', error.message);
    process.exit(1);
  }
};

const seedData = async () => {
  console.log('开始初始化数据...');

  await User.deleteMany({});
  await Tree.deleteMany({});
  await Worker.deleteMany({});
  await ColdStorage.deleteMany({});
  await Inventory.deleteMany({});

  console.log('已清空现有数据');

  const hashedPassword = await bcrypt.hash('123456', 10);

  const users = await User.create([
    {
      username: 'admin',
      password: '123456',
      name: '系统管理员',
      phone: '13800000000',
      email: 'admin@orchard.com',
      role: 'admin',
      status: 'active',
    },
    {
      username: 'owner',
      password: '123456',
      name: '果园主',
      phone: '13800000001',
      email: 'owner@orchard.com',
      role: 'owner',
      status: 'active',
    },
    {
      username: 'quality01',
      password: '123456',
      name: '质检员小王',
      phone: '13800000002',
      email: 'quality@orchard.com',
      role: 'quality',
      status: 'active',
    },
    {
      username: 'warehouse01',
      password: '123456',
      name: '仓管员小李',
      phone: '13800000003',
      email: 'warehouse@orchard.com',
      role: 'warehouse',
      status: 'active',
    },
  ]);

  console.log(`创建了 ${users.length} 个用户');

  const varieties = ['红富士', '嘎啦', '元帅', '金冠'];
  const plots = ['A区1号地块', 'A区2号地块', 'B区1号地块', 'B区2号地块', 'C区1号地块'];

  const trees = [];
  let treeIndex = 1;

  for (const plot of plots) {
    for (const variety of varieties) {
      for (let i = 0; i < 5; i++) {
        const maturityScore = Math.floor(Math.random() * 60) + 30;
        const status = maturityScore >= 70 ? 'harvestable' : 'healthy';
        const growthStage = maturityScore >= 70 ? 'mature' : 'fruiting';

        trees.push({
          treeCode: `TREE-${String(treeIndex).padStart(4, '0')}`,
          variety,
          plot,
          row: Math.floor(i / 3) + 1,
          column: (i % 3) + 1,
          age: Math.floor(Math.random() * 10) + 3,
          plantingDate: new Date(2015 + Math.floor(Math.random() * 5), 0, 1),
          estimatedYield: Math.floor(Math.random() * 100) + 50,
          status,
          currentMaturityScore: maturityScore,
          growthStage,
          sensorId: `SENSOR-${String(treeIndex).padStart(4, '0')}`,
        });
        treeIndex++;
      }
    }
  }

  await Tree.create(trees);
  console.log(`创建了 ${trees.length} 棵果树`);

  const workerSkills = [
    ['红富士采摘', '嘎啦采摘', '分拣'],
    ['红富士采摘', '元帅采摘', '分拣'],
    ['嘎啦采摘', '金冠采摘', '分拣'],
    ['红富士采摘', '金冠采摘', '包装'],
    ['元帅采摘', '分拣', '包装'],
    ['分拣', '包装', '入库'],
    ['包装', '入库', '出库'],
    ['出库', '包装'],
  ];

  const workerNames = ['张三', '李四', '王五', '赵六', '钱七', '孙八', '周九', '吴十'];

  const workers = [];
  for (let i = 0; i < workerNames.length; i++) {
    const workerCode = `WKR-${String(i + 1).padStart(3, '0')}`;
    const skills = workerSkills[i].filter(s => s);

    const workerUser = await User.create({
      username: workerCode.toLowerCase(),
      password: '123456',
      name: workerNames[i],
      phone: `139${String(10000000 + i}`,
      role: 'worker',
      status: 'active',
    });

    workers.push({
      workerCode,
      user: workerUser._id,
      name: workerNames[i],
      gender: i % 2 === 0 ? 'male' : 'female',
      phone: `139${String(10000000 + i)}`,
      skills,
      skillLevel: Math.floor(Math.random() * 3) + 2,
      status: 'idle',
      dailyTarget: 100 + Math.floor(Math.random() * 50),
      hireDate: new Date(2020 + Math.floor(Math.random() * 3), 0, 1),
    });
  }

  await Worker.create(workers);
  console.log(`创建了 ${workers.length} 个工人`);

  const zones = ['A区', 'B区', 'C区', 'D区'];
  const coldStorage = [];
  let locIndex = 1;

  for (const zone of zones) {
    for (let row = 1; row <= 3; row++) {
      for (let col = 1; col <= 5; col++) {
        const locationCode = `${zone}-${String(row).padStart(2, '0')}-${String(col).padStart(2, '0')}`;
        coldStorage.push({
          locationCode,
          zone,
          row: `${row}排`,
          column: `${col}列`,
          layer: 1,
          capacity: 500,
          currentStock: 0,
          temperature: zone === 'A区' ? -2 : 0,
          humidity: 85 + Math.floor(Math.random() * 10),
          available: true,
          status: 'normal',
        });
        locIndex++;
      }
    }
  }

  await ColdStorage.create(coldStorage);
  console.log(`创建了 ${coldStorage.length} 个冷库库位`);

  const inventoryItems = [];
  for (const variety of varieties) {
    const grades = ['特级', '一级', '二级', '三级'];
    for (const grade of grades) {
      const quantity = Math.floor(Math.random() * 500) + 50;
      const avgPrice = grade === '特级' ? 15 : grade === '一级' ? 10 : grade === '二级' ? 7 : 4;

      inventoryItems.push({
        skuCode: `SKU-${variety}-${grade}`,
        variety,
        grade,
        quantity,
        unit: 'kg',
        safetyStock: 100,
        isBelowSafety: quantity <= 100,
        averagePrice: avgPrice,
        totalValue: quantity * avgPrice,
        status: quantity <= 0 ? 'out_of_stock' : quantity <= 100 ? 'low_stock' : 'in_stock',
      });
    }
  }

  await Inventory.create(inventoryItems);
  console.log(`创建了 ${inventoryItems.length} 个库存记录`);

  console.log('\n数据初始化完成！');
  console.log('\n默认账号：');
  console.log('  管理员: admin / 123456');
  console.log('  果园主: owner / 123456');
  console.log('  质检员: quality01 / 123456');
  console.log('  仓管员: warehouse01 / 123456');

  process.exit(0);
};

const run = async () => {
  await connectDB();
  await seedData();
};

run();
