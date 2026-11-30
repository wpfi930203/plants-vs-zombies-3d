// 关卡数据 + 新增角色定义（第 2~6 关）
// 关卡配置驱动：布局 / 地形 / 机制 / 出场角色 / 波次
import { PLANTS, ZOMBIES } from './config.js';

/* ---------------- 新增植物 ---------------- */
Object.assign(PLANTS, {
  springnut: {
    name: '弹簧滚石坚果', cost: 75, cooldown: 15, hp: 300,
    icon: '🌰', color: 0xb97b3a, height: 1.2, kind: 'roller',
    rollDelay: 1.0, interval: 3.5, rollDamage: 420, bounceDamage: 200,
    desc: '放上斜坡后会滚下去，撞飞一路僵尸并弹跳一次',
  },
  kernelpult: {
    name: '潜望镜玉米投手', cost: 150, cooldown: 12, hp: 300,
    icon: '🌽', color: 0xf0c440, height: 1.3, lob: true,
    shootEvery: 3.2, damage: 55, stun: 1.6, reveal: 2.2,
    desc: '抛物线投掷黄油，越过矮墙并定身僵尸；可驱散迷雾',
  },
  lilypad: {
    name: '睡莲', cost: 25, cooldown: 5, hp: 300,
    icon: '🪷', color: 0x4fae5a, height: 0.25, kind: 'pad',
    desc: '铺在水面上，让普通植物能种在水里',
  },
  anglerkelp: {
    name: '深海灯笼鱼草', cost: 175, cooldown: 18, hp: 500,
    icon: '🐟', color: 0x1f7a8c, height: 1.1, layer: 'bottom',
    shootEvery: 1.4, damage: 55, zapEvery: 5.5,
    desc: '种在池底，攻击水下僵尸，并周期性电击水面单位',
  },
  mangrove: {
    name: '红树林哨兵', cost: 150, cooldown: 12, hp: 400,
    icon: '🌴', color: 0x2f6b3a, height: 1.5, amph: true,
    shootEvery: 1.5, damage: 25,
    desc: '两栖：涨潮时根系抬高本体，不受水位影响',
  },
  gyrosun: {
    name: '旋转向日葵雷达', cost: 75, cooldown: 10, hp: 300,
    icon: '🌻', color: 0xf5c518, height: 1.35, radar: true,
    sunEvery: 7.5, sunValue: 50,
    desc: '产出双倍阳光，并标注画面外侧的僵尸方位',
  },
});

/* ---------------- 新增僵尸 ---------------- */
Object.assign(ZOMBIES, {
  skate: {
    name: '滑板冲锋僵尸', hp: 260, speed: 0.85, dps: 55,
    icon: '🛹', height: 1.85, dodge: 0.25,
  },
  ladder: {
    name: '梯子盾牌僵尸', hp: 520, speed: 0.34, dps: 55,
    icon: '🪜', height: 1.9, shield: true, ladder: true,
  },
  minisub: {
    name: '重装潜水艇僵尸', hp: 700, speed: 0.24, dps: 90,
    icon: '🚢', height: 1.6, layer: 'bottom',
  },
  dolphin: {
    name: '冲浪海豚骑士', hp: 450, speed: 0.4, dps: 55,
    icon: '🐬', height: 1.8, surge: 1.8,
  },
  grappler: {
    name: '飞爪攀岩僵尸', hp: 420, speed: 0.42, dps: 55,
    icon: '🧗', height: 1.85, climb: true,
  },
});

const W = (list) => list;

/* ---------------- 关卡 ---------------- */
export const LEVELS = [
  {
    id: 1, code: '1-1', name: '阶梯庭院',
    tip: '基础关：收集阳光，种植物，挡住 5 波僵尸',
    startSun: 50,
    waves: 5,
    plants: ['sunflower', 'peashooter', 'wallnut', 'potatomine', 'cherrybomb', 'snowpea', 'repeater'],
    waveList: W([
      { basic: 3 },
      { basic: 4 },
      { basic: 4, cone: 1 },
      { basic: 5, cone: 2 },
      { basic: 5, cone: 2, bucket: 2, final: true },
    ]),
    mechanics: {},
  },

  {
    id: 2, code: '1-2', name: '斜坡保龄球',
    tip: '左侧两列是 30° 斜坡：种下弹簧滚石坚果让它滚下去撞飞僵尸',
    startSun: 75,
    waves: 5,
    plants: ['sunflower', 'peashooter', 'springnut', 'wallnut', 'snowpea'],
    waveList: W([
      { basic: 3, skate: 1 },
      { basic: 4, skate: 2 },
      { basic: 4, cone: 2, skate: 3 },
      { basic: 5, cone: 3, skate: 3 },
      { basic: 5, cone: 3, bucket: 2, skate: 4, final: true },
    ]),
    mechanics: { slope: { cols: [0, 1], height: 1.8 } },
  },

  {
    id: 3, code: '1-3', name: '迷雾矮墙阵',
    tip: '6 堵矮墙挡住平射豌豆：用玉米投手越过矮墙，小心梯子僵尸翻墙',
    startSun: 100,
    waves: 5,
    plants: ['sunflower', 'peashooter', 'kernelpult', 'wallnut', 'snowpea'],
    waveList: W([
      { basic: 3 },
      { basic: 4 },
      { basic: 3, ladder: 1 },
      { basic: 3, cone: 1, ladder: 1 },
      { basic: 3, cone: 1, bucket: 1, ladder: 2, final: true },
    ]),
    mechanics: {
      walls: [[2, 1], [3, 3], [5, 0], [4, 4], [6, 2], [7, 1]],
      wallHp: 900,
    },
  },

  {
    id: 4, code: '2-1', name: '深渊透明泳池',
    tip: '中间三行是泳池：水面要铺睡莲，池底种灯笼鱼草，Tab 切换视角',
    startSun: 100,
    waves: 5,
    plants: ['sunflower', 'peashooter', 'lilypad', 'anglerkelp', 'wallnut', 'snowpea'],
    waveList: W([
      { basic: 3 },
      { basic: 3, minisub: 1 },
      { basic: 3, cone: 1, minisub: 1 },
      { basic: 4, cone: 2, minisub: 2 },
      { basic: 4, cone: 2, bucket: 1, minisub: 2, final: true },
    ]),
    mechanics: { pool: { lanes: [1, 2, 3], depth: 2.5 } },
  },

  {
    id: 5, code: '2-2', name: '潮汐水闸',
    tip: '中间河床每 30 秒涨潮：普通植物会被淹，红树林哨兵两栖不受影响',
    startSun: 100,
    waves: 5,
    plants: ['sunflower', 'peashooter', 'mangrove', 'wallnut', 'snowpea', 'repeater'],
    waveList: W([
      { basic: 3 },
      { basic: 3, dolphin: 1 },
      { basic: 4, dolphin: 2 },
      { basic: 4, cone: 2, dolphin: 2 },
      { basic: 5, cone: 2, bucket: 1, dolphin: 3, final: true },
    ]),
    mechanics: { tide: { lanes: [1, 2, 3], period: 30, floodDepth: 1.5 } },
  },

  {
    id: 6, code: '3-1', name: '螺旋钟楼',
    tip: '三层钟楼：僵尸沿着坡道往上爬，高处的植物可以向下俯射',
    startSun: 125,
    waves: 5,
    lanes: 3,
    lanes_hint: '3 层平台',
    plants: ['gyrosun', 'peashooter', 'kernelpult', 'wallnut', 'snowpea'],
    waveList: W([
      { basic: 3 },
      { basic: 4 },
      { basic: 3, grappler: 1 },
      { basic: 4, cone: 2, grappler: 2 },
      { basic: 4, cone: 2, bucket: 2, grappler: 2, final: true },
    ]),
    mechanics: { tower: true },
  },
];

export function getLevel(index) {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, index))];
}

// 关卡需要的模型 key（只拉这一关用得到的，避免一次性 20 个请求）
const PLANT_ALIAS = { snowpea: 'peashooter', repeater: 'peashooter' };
const Z_MODEL = {
  basic: 'zombie', cone: 'conehead', bucket: 'buckethead',
  skate: 'skate', ladder: 'ladder', minisub: 'minisub',
  dolphin: 'dolphin', grappler: 'grappler',
};

export function neededKeys(level) {
  const keys = new Set();
  for (const p of level.plants) {
    keys.add(p);
    if (PLANT_ALIAS[p]) keys.add(PLANT_ALIAS[p]);
  }
  for (const wave of level.waveList) {
    for (const type of Object.keys(wave)) {
      if (type === 'final') continue;
      const k = Z_MODEL[type];
      if (!k) continue;
      keys.add(k);
      // 锥桶/铁桶/新僵尸都是复用普通僵尸模型做的
      if (k === 'conehead' || k === 'buckethead') keys.add('zombie');
    }
  }
  return [...keys];
}

/** 把关卡里的波次描述展开成可用的波次数组 */
export function buildLevelWaves(level) {
  return level.waveList.map((p, i) => {
    const list = [];
    for (const [type, n] of Object.entries(p)) {
      if (type === 'final') continue;
      for (let k = 0; k < n; k++) list.push(type);
    }
    for (let k = list.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [list[k], list[j]] = [list[j], list[k]];
    }
    return { index: i, zombies: list, final: !!p.final };
  });
}
