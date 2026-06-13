const moment = require('moment');

const calculateMaturityScore = (growthData, variety) => {
  const { sugarContent, firmness, colorIndex, size } = growthData;
  let score = 0;

  if (sugarContent !== undefined) {
    score += Math.min(sugarContent / 15 * 30, 30);
  }

  if (firmness !== undefined) {
    score += Math.max(0, 30 - Math.abs(firmness - 8) * 5);
  }

  if (colorIndex !== undefined) {
    score += colorIndex * 25;
  }

  if (size !== undefined) {
    score += Math.min(size / 10 * 15, 15);
  }

  return Math.min(Math.max(score, 0), 100);
};

const calculateHarvestPriority = (tree, maturityScore) => {
  const { variety, age, plot } = tree;
  let priority = maturityScore;

  const varietyPriority = {
    '红富士': 10,
    '嘎啦': 8,
    '元帅': 6,
    '金冠': 5,
  };
  priority += varietyPriority[variety] || 0;

  if (age > 5) priority += 5;

  return priority;
};

const calculateGrade = (weight, qualityParams) => {
  const { size, color, defectRate, sugarContent } = qualityParams;
  let score = 0;

  if (weight >= 250) score += 25;
  else if (weight >= 200) score += 20;
  else if (weight >= 150) score += 15;
  else score += 10;

  if (size) {
    if (size >= 85) score += 25;
    else if (size >= 75) score += 20;
    else if (size >= 65) score += 15;
    else score += 10;
  }

  if (color) {
    score += color * 25;
  }

  if (defectRate !== undefined) {
    score += Math.max(0, 25 - defectRate * 50);
  }

  if (sugarContent) {
    score += Math.min(sugarContent / 20 * 25, 25);
  }

  if (score >= 85) return '特级';
  if (score >= 70) return '一级';
  if (score >= 55) return '二级';
  return '三级';
};

const getGradeStandard = (grade) => {
  const standards = {
    '特级': { minScore: 85, priceMultiplier: 1.5 },
    '一级': { minScore: 70, priceMultiplier: 1.2 },
    '二级': { minScore: 55, priceMultiplier: 1.0 },
    '三级': { minScore: 40, priceMultiplier: 0.7 },
  };
  return standards[grade] || standards['二级'];
};

const generateTaskCode = (prefix = 'TASK') => {
  const date = moment().format('YYYYMMDD');
  const random = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `${prefix}-${date}-${random}`;
};

const generateOrderNo = () => {
  const date = moment().format('YYYYMMDDHHmmss');
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `ORD${date}${random}`;
};

const calculateStorageLocation = (grade, variety, coldStorage) => {
  const zoneMap = {
    '特级': 'A区',
    '一级': 'B区',
    '二级': 'C区',
    '三级': 'D区',
  };

  const zone = zoneMap[grade] || 'C区';

  const availableLocations = coldStorage.filter(
    (loc) => loc.zone === zone && loc.available
  );

  if (availableLocations.length > 0) {
    return availableLocations[0].code;
  }

  return `${zone}-001`;
};

const getStorageCondition = (variety) => {
  const conditions = {
    '红富士': { temperature: -1, humidity: 90, shelfLife: 180 },
    '嘎啦': { temperature: 0, humidity: 85, shelfLife: 90 },
    '元帅': { temperature: -1, humidity: 90, shelfLife: 120 },
    '金冠': { temperature: 0, humidity: 85, shelfLife: 100 },
  };
  return conditions[variety] || { temperature: 0, humidity: 85, shelfLife: 90 };
};

module.exports = {
  calculateMaturityScore,
  calculateHarvestPriority,
  calculateGrade,
  getGradeStandard,
  generateTaskCode,
  generateOrderNo,
  calculateStorageLocation,
  getStorageCondition,
};
