// 资源加载：优先用 AI 生成的 GLB，缺失时回退到程序化占位模型。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/SkeletonUtils.js';
import { buildPlaceholderPlant, buildPlaceholderZombie, normalizeModel } from './models.js';

// 每个模型：目标高度（米）、朝向修正 face（度，绕 Y）、轴向修正 tilt（度，绕 X）。
// 混元导出的 GLB 内部节点已带 +90°X 转成 Y-up，所以 tilt 保持 0；
// 这些模型原生朝 -X，face 取 150 左右让它朝右（+X，僵尸方向）同时保留 3/4 侧脸。
export const MODEL_FILES = {
  sunflower:  { file: 'assets/models/sunflower.glb',  height: 1.45, face: 30, tilt: 0 },
  peashooter: { file: 'assets/models/peashooter.glb', height: 1.30, face: 75, tilt: 0 },
  wallnut:    { file: 'assets/models/wallnut.glb',    height: 1.35, face: 45, tilt: 0 },
  potatomine: { file: 'assets/models/potatomine.glb', height: 0.80, face: 0, tilt: 0 },
  cherrybomb: { file: 'assets/models/cherrybomb.glb', height: 1.00, face: 75, tilt: 0 },
  // 这两个没单独生成时，复用豌豆射手并染色
  snowpea:    { file: 'assets/models/snowpea.glb',    height: 1.30, face: 75, tilt: 0, alias: 'peashooter', tint: 0x9fe4ff },
  repeater:   { file: 'assets/models/repeater.glb',   height: 1.30, face: 75, tilt: 0, alias: 'peashooter', tint: 0x3f8f1f },
  zombie:     { file: 'assets/models/zombie.glb',     height: 1.90, face: 30, tilt: 0 },
  // 这两个没单独生成时，复用普通僵尸，锥桶/铁桶由 game.js 用几何体补上
  conehead:   { file: 'assets/models/conehead.glb',   height: 2.00, face: 30, tilt: 0, alias: 'zombie' },
  buckethead: { file: 'assets/models/buckethead.glb', height: 1.95, face: 30, tilt: 0, alias: 'zombie' },
  // 第 2~6 关新增角色（没生成 GLB 时自动走程序化占位）
  springnut:  { file: 'assets/models/springnut.glb',  height: 1.10, face: 30, tilt: 0 },
  kernelpult: { file: 'assets/models/kernelpult.glb', height: 1.35, face: 75, tilt: 0 },
  anglerkelp: { file: 'assets/models/anglerkelp.glb', height: 1.30, face: 75, tilt: 0 },
  mangrove:   { file: 'assets/models/mangrove.glb',   height: 1.60, face: 75, tilt: 0 },
  gyrosun:    { file: 'assets/models/gyrosun.glb',    height: 1.45, face: 30, tilt: 0 },
  skate:      { file: 'assets/models/skate.glb',      height: 1.90, face: 30, tilt: 0 },
  ladder:     { file: 'assets/models/ladder.glb',     height: 1.95, face: 30, tilt: 0 },
  minisub:    { file: 'assets/models/minisub.glb',    height: 1.70, face: 30, tilt: 0 },
  dolphin:    { file: 'assets/models/dolphin.glb',    height: 1.85, face: 30, tilt: 0 },
  grappler:   { file: 'assets/models/grappler.glb',   height: 1.85, face: 30, tilt: 0 },
};

const ZOMBIE_MODEL = {
  basic: 'zombie', cone: 'conehead', bucket: 'buckethead',
  skate: 'skate', ladder: 'ladder', minisub: 'minisub', dolphin: 'dolphin', grappler: 'grappler',
};

export class Assets {
  constructor() {
    this.loader = new GLTFLoader();
    this.models = new Map(); // key -> { group, animations, cfg }
    this.status = new Map(); // key -> 'ok' | 'missing'
    this.tried = new Set();  // 试过的 key，避免 404 反复重试
  }

  /** 按需加载：只拉这一关需要的模型（缺的下次不再重试） */
  async ensure(keys, onProgress = () => {}) {
    const list = [...new Set(keys)].filter((k) => MODEL_FILES[k] && !this.tried.has(k));
    if (!list.length) return this;
    let done = 0;
    await Promise.all(list.map(async (key) => {
      const cfg = MODEL_FILES[key];
      this.tried.add(key);
      try {
        const gltf = await this.loader.loadAsync(cfg.file);
        const holder = normalizeModel(
          gltf.scene,
          cfg.height,
          THREE.MathUtils.degToRad(cfg.face || 0),
          THREE.MathUtils.degToRad(cfg.tilt || 0),
          !!cfg.mirror,
        );
        const animations = gltf.animations || [];
        this.models.set(key, { group: holder, animations, cfg });
        this.status.set(key, 'ok');
      } catch (err) {
        this.status.set(key, 'missing');
      } finally {
        done += 1;
        onProgress(done, list.length);
      }
    }));
    return this;
  }

  /** 兼容旧调用：加载全部（现在已改为按关卡加载） */
  async load(onProgress = () => {}) {
    return this.ensure(Object.keys(MODEL_FILES), onProgress);
  }

  has(key) { return this.models.has(key); }

  count() { return this.models.size; }

  /**
   * 生成一个可用实例。
   * @param {'plant'|'zombie'} kind
   * @param {string} type 植物名或僵尸类型
   */
  instance(kind, type) {
    const key = kind === 'zombie' ? (ZOMBIE_MODEL[type] || 'zombie') : type;
    let entry = this.models.get(key);
    let tint = null;
    let aliased = false;

    if (!entry) {
      const cfg = MODEL_FILES[key];
      if (cfg && cfg.alias && this.models.has(cfg.alias)) {
        entry = this.models.get(cfg.alias);
        tint = cfg.tint || null;
        aliased = true;
      }
    }

    if (!entry) {
      const g = kind === 'zombie' ? buildPlaceholderZombie(type) : buildPlaceholderPlant(type);
      g.userData.placeholder = true;
      return { group: g, mixer: null, placeholder: true, aliased: false };
    }

    const group = cloneSkeleton(entry.group);
    group.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });

    // 复用别的模型时染色（寒冰射手 = 蓝色豌豆射手等）
    if (tint !== null) {
      group.traverse((o) => {
        if ((o.isMesh || o.isSkinnedMesh) && o.material) {
          const paint = (m) => {
            const c = m.clone();
            if (c.color) c.color.setHex(tint);
            return c;
          };
          o.material = Array.isArray(o.material) ? o.material.map(paint) : paint(o.material);
        }
      });
    }

    let mixer = null;
    if (entry.animations.length) {
      mixer = new THREE.AnimationMixer(group);
      const clip = entry.animations[0];
      const action = mixer.clipAction(clip);
      action.play();
    }
    group.userData.placeholder = false;
    return { group, mixer, placeholder: false, aliased };
  }
}
