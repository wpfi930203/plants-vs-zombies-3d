// 游戏常量与数值配置 —— 全部集中在这里，方便调平衡
export const COLS = 9;
export const LANES = 5;
export const CELL = 1.6;

export const LAWN_W = COLS * CELL;      // 14.4
export const LAWN_H = LANES * CELL;     // 8
export const X0 = -LAWN_W / 2 + CELL / 2; // -6.4  第 0 列中心
export const Z0 = -LAWN_H / 2 + CELL / 2; // -3.2  第 0 行中心

export const colX = (c) => X0 + c * CELL;
export const laneZ = (l) => Z0 + l * CELL;

export const HOUSE_X = -9.2;    // 房子所在
export const MOWER_X = -8.05;   // 割草机（移出第 1 列的植物占位）
export const SPAWN_X = 8.25;    // 僵尸出生（在栅栏内侧，避免开局穿栅栏）
export const DEATH_X = -8.6;    // 僵尸越过割草机才会判负

export const START_SUN = 50;

export const PLANT_ORDER = [
  'sunflower', 'peashooter', 'wallnut', 'potatomine', 'cherrybomb', 'snowpea', 'repeater',
];

export const PLANTS = {
  sunflower: {
    name: '向日葵', cost: 50, cooldown: 7.5, hp: 300,
    sunEvery: 7.5, sunValue: 25, icon: '🌻', color: 0xf5c518, height: 1.35,
    desc: '每隔一会儿生产 25 点阳光',
  },
  peashooter: {
    name: '豌豆射手', cost: 100, cooldown: 7.5, hp: 300,
    shootEvery: 1.3, damage: 20, icon: '🫛', color: 0x5cab2e, height: 1.25,
    desc: '向本行前方发射豌豆',
  },
  wallnut: {
    name: '坚果墙', cost: 50, cooldown: 20, hp: 4000,
    icon: '🌰', color: 0xc08a4a, height: 1.35,
    desc: '高血量肉盾，挡住僵尸',
  },
  potatomine: {
    name: '土豆地雷', cost: 25, cooldown: 25, hp: 300,
    armTime: 14, damage: 1800, radius: 0.9, icon: '🥔', color: 0xb5843f, height: 0.7,
    desc: '埋下后需要 14 秒准备，踩上就炸',
  },
  cherrybomb: {
    name: '樱桃炸弹', cost: 150, cooldown: 40, hp: 300,
    fuse: 1.15, damage: 1800, radius: 2.0, icon: '🍒', color: 0xe0352b, height: 0.9,
    desc: '引爆周围 3×3 的僵尸',
  },
  snowpea: {
    name: '寒冰射手', cost: 175, cooldown: 7.5, hp: 300,
    shootEvery: 1.4, damage: 20, slow: 0.5, slowTime: 3.2,
    icon: '❄️', color: 0x7fd4ef, height: 1.25,
    desc: '豌豆附带冰冻，减速僵尸',
  },
  repeater: {
    name: '双发射手', cost: 200, cooldown: 7.5, hp: 300,
    shootEvery: 1.3, damage: 20, shots: 2, icon: '🌿', color: 0x3f8f1f, height: 1.25,
    desc: '一次连发两颗豌豆',
  },
};

export const ZOMBIES = {
  basic: {
    name: '普通僵尸', hp: 250, speed: 0.38, dps: 55, icon: '🧟', height: 1.85,
  },
  cone: {
    name: '路障僵尸', hp: 560, speed: 0.38, dps: 55, icon: '🚧', height: 1.95,
  },
  bucket: {
    name: '铁桶僵尸', hp: 1100, speed: 0.36, dps: 55, icon: '🪣', height: 1.9,
  },
};

// 生成一轮波次：t 秒后开始，count 只僵尸，lane 随机
export function buildWaves() {
  const plan = [
    { basic: 3 },
    { basic: 4 },
    { basic: 4 },
    { basic: 4, cone: 1 },
    { basic: 5, cone: 2 },
    { basic: 5, cone: 2, bucket: 1 },
    { basic: 5, cone: 3, bucket: 2 },
    { basic: 6, cone: 3, bucket: 2 },
    { basic: 6, cone: 4, bucket: 3 },
    { basic: 8, cone: 4, bucket: 3, final: true },
  ];
  return plan.map((p, i) => {
    const list = [];
    for (const [type, n] of Object.entries(p)) {
      if (type === 'final') continue;
      for (let k = 0; k < n; k++) list.push(type);
    }
    // 打乱，让铁桶/路障分布到整波里
    for (let k = list.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [list[k], list[j]] = [list[j], list[k]];
    }
    return { index: i, zombies: list, final: !!p.final };
  });
}

export const PEA_SPEED = 11;
export const SUN_VALUE = 25;
export const SKY_SUN_EVERY = 8.5;
