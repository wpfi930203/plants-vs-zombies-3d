// 游戏核心：关卡、种植、僵尸、波次、阳光、割草机、胜负
import * as THREE from 'three';
import {
  PLANTS, ZOMBIES, PLANT_ORDER, COLS, LANES, CELL, colX, laneZ,
  MOWER_X, DEATH_X, SPAWN_X, PEA_SPEED, SUN_VALUE, SKY_SUN_EVERY,
  START_SUN,
} from './config.js';
import { LEVELS, getLevel, buildLevelWaves } from './levels.js';
import { createTerrain } from './terrain.js';

import { buildZombieHat } from './models.js';

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const ZOMBIE_FACE_Y = -Math.PI / 2;   // 僵尸朝 -X 走
const PLANT_FACE_Y = 0.14;            // 植物稍微转向镜头

export class Game {
  constructor({ world, ui, assets, audio, level = 0 }) {
    this.world = world;
    this.ui = ui;
    this.assets = assets;
    this.audio = audio;

    this.levelIndex = level;
    this.level = getLevel(level);
    this.laneCount = this.level.lanes || LANES;
    this.terrain = null;

    this.root = new THREE.Group();
    world.scene.add(this.root);

    this.sunMeshes = [];
    this.state = 'idle';       // idle | playing | won | lost
    this.selected = null;
    this.shovelActive = false;
    this.time = 0;

    // 共享几何
    this.geo = {
      pea: new THREE.SphereGeometry(0.095, 12, 10),
      icePea: new THREE.SphereGeometry(0.1, 12, 10),
      sun: new THREE.SphereGeometry(0.27, 18, 14),
      sunGlow: new THREE.SphereGeometry(0.42, 16, 12),
      dot: new THREE.SphereGeometry(0.07, 8, 6),
      butter: new THREE.BoxGeometry(0.18, 0.16, 0.18),
      nut: new THREE.SphereGeometry(0.42, 16, 12),
      bolt: new THREE.CylinderGeometry(0.05, 0.05, 1.6, 8),
    };
    this.mat = {
      butter: new THREE.MeshStandardMaterial({ color: 0xffd24a, roughness: 0.6, emissive: 0x6b4a00, emissiveIntensity: 0.2 }),
      nut: new THREE.MeshStandardMaterial({ color: 0xb9813f, roughness: 0.75, metalness: 0.25 }),
      bolt: new THREE.MeshBasicMaterial({ color: 0x8be9ff, transparent: true, opacity: 0.85, toneMapped: false }),
      pea: new THREE.MeshStandardMaterial({ color: 0x7ed321, emissive: 0x2f6b0c, emissiveIntensity: 0.35, roughness: 0.5 }),
      icePea: new THREE.MeshStandardMaterial({ color: 0xa9e8ff, emissive: 0x2b7fa8, emissiveIntensity: 0.55, roughness: 0.35 }),
      sun: new THREE.MeshStandardMaterial({
        color: 0xffcf1a, emissive: 0xff9d00, emissiveIntensity: 0.9,
        roughness: 0.35, toneMapped: false,
      }),
      sunGlow: new THREE.MeshBasicMaterial({
        color: 0xffdc5c, transparent: true, opacity: 0.16,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }),
      boom: new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.85, depthWrite: false }),
      dirt: new THREE.MeshStandardMaterial({ color: 0x6b4a25, roughness: 1 }),
    };
  }

  /* ================= 重置 / 开始 ================= */

  reset(nextLevelIndex = null) {
    if (nextLevelIndex !== null) {
      this.levelIndex = nextLevelIndex;
      this.level = getLevel(nextLevelIndex);
      this.laneCount = this.level.lanes || LANES;
    }
    while (this.root.children.length) this.root.remove(this.root.children[0]);
    if (this.terrain) {
      this.world.scene.remove(this.terrain.group);
      this.terrain = null;
    }
    this.sunMeshes = [];

    this.plants = [];
    this.zombies = [];
    this.peas = [];
    this.suns = [];
    this.effects = [];
    this.mowers = [];
    this.bolts = [];
    this.rolls = [];
    this.pads = new Set();
    this.grid = Array.from({ length: this.laneCount }, () => new Array(COLS).fill(null));

    this.levelPlants = this.level.plants.slice();
    this.sun = this.level.startSun ?? START_SUN;
    this.cooldowns = {};
    for (const k of this.levelPlants) this.cooldowns[k] = 0;

    this.selected = null;
    this.shovelActive = false;
    this.time = 0;
    this.skySunTimer = 3;
    this.skySunIndex = 0;

    this.waves = buildLevelWaves(this.level);
    this.waveIndex = -1;
    this.waveState = 'idle';
    this.waveTimer = 11;       // 第一波前给玩家布置时间
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.spawnInterval = 2.2;
    this.lastLane = -1;
    this.endTimer = 0;
    this.killed = 0;
    this.planted = 0;

    this.terrain = createTerrain(this.world.scene, this.level);
    this.poolView = 'surface';
    this.terrain.onTideChange = (flood) => {
      this.ui.banner(flood ? '涨潮！低洼处的植物被淹没' : '退潮，河床露出来了', 2000);
      this.audio.play(flood ? 'wave' : 'sun');
    };

    for (let l = 0; l < this.laneCount; l++) this.createMower(l);

    this.ui.buildSeedBank(this.levelPlants);
    this.state = 'playing';
    this.ui.sync({
      sun: this.sun, cooldowns: this.cooldowns, selected: null, shovel: false, progress: 0,
      waveLabel: `第 1 / ${this.waves.length} 波`,
    });
    this.ui.banner(this.level.name, 1600);
    this.ui.hint(this.level.tip, 4200);
    this.audio.play('wave');
  }

  laneY(lane) {
    return this.terrain ? this.terrain.laneY(lane) : 0;
  }

  slopeY(x) {
    const sl = this.terrain && this.terrain.slope;
    return sl ? sl.yAt(x) : 0;
  }

  /* ================= 输入 ================= */

  selectPlant(key) {
    if (this.state !== 'playing') return;
    const def = PLANTS[key];
    if (!def) return;
    if (this.cooldowns[key] > 0) {
      this.ui.hint(`${def.name} 还在冷却`);
      return;
    }
    if (this.sun < def.cost) {
      this.ui.hint(`阳光不够，需要 ${def.cost}`);
      return;
    }
    this.shovelActive = false;
    this.selected = this.selected === key ? null : key;
  }

  toggleShovel() {
    if (this.state !== 'playing') return;
    this.selected = null;
    this.shovelActive = !this.shovelActive;
    if (this.shovelActive) this.ui.hint('点植物把它铲掉（不返还阳光）');
  }

  cancelSelection() {
    this.selected = null;
    this.shovelActive = false;
  }

  pointerMove(ev) {
    if (this.state !== 'playing') {
      this.world.highlight.visible = false;
      this.world.highlightRing.visible = false;
      return;
    }
    const p = this.world.pointerToWorld(ev);
    const cell = this.world.worldToCell(p, this.laneCount);
    const { highlight, highlightRing } = this.world;
    if (!cell) {
      highlight.visible = false;
      highlightRing.visible = false;
      return;
    }
    highlight.visible = true;
    highlightRing.visible = true;
    const x = colX(cell.col);
    const z = laneZ(cell.lane);
    const hy = this.laneY(cell.lane) + 0.055;
    highlight.position.set(x, hy, z);
    highlightRing.position.set(x, hy + 0.007, z);

    const occupied = !!this.grid[cell.lane][cell.col];
    let color = 0xffffff;
    let opacity = 0.3;
    if (this.shovelActive) {
      color = occupied ? 0xff6b5a : 0xffffff;
      opacity = occupied ? 0.42 : 0.12;
    } else if (this.selected) {
      if (occupied) { color = 0xff6b5a; opacity = 0.4; }
      else if (this.sun < PLANTS[this.selected].cost) { color = 0xffa94d; opacity = 0.35; }
      else { color = 0x9dff6b; opacity = 0.38; }
    } else {
      opacity = 0.16;
    }
    highlight.material.color.setHex(color);
    highlight.material.opacity = opacity;
    highlightRing.material.color.setHex(color);
  }

  pointerDown(ev) {
    if (this.state !== 'playing') return;

    // 1) 阳光优先
    // 阳光优先：射线可能先打中光晕子物体，需要沿父链找回 sunRef
    const hits = this.world.pointerHits(ev, this.sunMeshes);
    for (const hit of hits) {
      let o = hit.object;
      while (o && !(o.userData && o.userData.sunRef)) o = o.parent;
      if (o && o.userData.sunRef) {
        this.collectSun(o.userData.sunRef);
        return;
      }
    }

    // 2) 格子
    const p = this.world.pointerToWorld(ev);
    const cell = this.world.worldToCell(p, this.laneCount);
    if (!cell) return;

    if (this.shovelActive) {
      const plant = this.grid[cell.lane][cell.col];
      if (plant) this.removePlant(plant, true);
      else this.ui.hint('这里没有植物');
      return;
    }

    if (this.selected) {
      this.tryPlant(this.selected, cell);
    }
  }

  /* ================= 种植 ================= */

  tryPlant(type, { col, lane }) {
    const def = PLANTS[type];
    const fail = (why) => { (this.plantFails = this.plantFails || []).push(`${type}@${col},${lane}:${why}`); };
    if (!this.levelPlants.includes(type)) { this.ui.hint('这一关没有这种植物'); fail('noPlant'); return; }
    if (this.grid[lane][col]) { this.ui.hint('这个格子已经有植物了'); fail('occupied'); return; }
    if (this.sun < def.cost) { this.ui.hint(`阳光不够，需要 ${def.cost}`); fail('sun'); return; }
    if (this.cooldowns[type] > 0) { this.ui.hint(`${def.name} 还在冷却`); fail('cooldown'); return; }

    // 滚石坚果只能种在斜坡上
    if (type === 'springnut' && !(this.terrain && this.terrain.slope && this.terrain.slope.onCol(col))) {
      this.ui.hint('滚石坚果只能种在斜坡上');
      return;
    }

    // 矮墙占位
    if (this.terrain && this.terrain.wallAt(col, lane)) {
      this.ui.hint('这里被矮墙占着，种不了');
      return;
    }

    // 水面规则
    const isWater = this.terrain && this.terrain.isWater(col, lane);
    const padKey = `${col},${lane}`;
    if (isWater && type !== 'lilypad' && type !== 'anglerkelp' && !def.amph) {
      if (!this.pads.has(padKey)) {
        this.ui.hint('水面上要先铺睡莲');
        fail('noPad'); return;
      }
    }
    if (type === 'lilypad' && !isWater) {
      this.ui.hint('睡莲只能种在水里');
      return;
    }

    this.sun -= def.cost;
    this.cooldowns[type] = def.cooldown;

    if (type === 'lilypad') {
      this.pads.add(padKey);
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(CELL * 0.42, CELL * 0.42, 0.08, 18),
        new THREE.MeshStandardMaterial({ color: 0x4fae5a, roughness: 0.8 }),
      );
      pad.position.set(colX(col), this.laneY(lane) + 0.06, laneZ(lane));
      pad.receiveShadow = true;
      this.root.add(pad);
      this.audio.play('plant');
      this.puff(colX(col), this.laneY(lane) + 0.2, laneZ(lane), 0x9fe4ff, 3);
      return;
    }

    const { group, mixer } = this.assets.instance('plant', type);
    const y0 = this.laneY(lane) + this.slopeY(colX(col))
      + (isWater && def.layer === 'bottom' ? -2.3 : 0)
      + (isWater && type !== 'anglerkelp' && type !== 'lilypad' ? 0.12 : 0);
    group.position.set(colX(col), y0, laneZ(lane));
    group.rotation.y = PLANT_FACE_Y;
    this.root.add(group);

    const plant = {
      type, def, col, lane, x: colX(col), z: laneZ(lane),
      layer: def.layer || 'surface',
      hp: def.hp, maxHp: def.hp,
      group, mixer, timer: 0,
      phase: rand(0, Math.PI * 2),
      armed: false, armT: 0,
      pendingFX: 0,
      baseY: y0,
      hurt: 0,
    };
    if (def.sunEvery) plant.timer = def.sunEvery * 0.55;
    if (def.zapEvery) plant.timer = def.zapEvery * 0.5;
    if (def.rollDelay) plant.timer = def.rollDelay;
    if (def.shootEvery) plant.timer = def.shootEvery * 0.6;
    if (type === 'cherrybomb') plant.timer = def.fuse;
    if (type === 'potatomine') plant.armT = 0;

    this.plants.push(plant);
    this.grid[lane][col] = plant;
    this.planted += 1;

    this.selected = null;
    this.audio.play('plant');
    this.puff(colX(col), 0.12, laneZ(lane), 0xb7d97a);
  }

  removePlant(plant, byPlayer = false) {
    const i = this.plants.indexOf(plant);
    if (i >= 0) this.plants.splice(i, 1);
    if (this.grid[plant.lane] && this.grid[plant.lane][plant.col] === plant) {
      this.grid[plant.lane][plant.col] = null;
    }
    this.root.remove(plant.group);
    if (byPlayer) this.puff(plant.x, 0.2, plant.z, 0xd9c08a);
  }

  /* ================= 阳光 ================= */

  makeSunMesh(x, y, z) {
    const mesh = new THREE.Mesh(this.geo.sun, this.mat.sun);
    mesh.position.set(x, y, z);
    mesh.castShadow = false;
    const glow = new THREE.Mesh(this.geo.sunGlow, this.mat.sunGlow);
    glow.renderOrder = -1;
    mesh.add(glow);
    this.root.add(mesh);
    this.sunMeshes.push(mesh);
    return mesh;
  }

  spawnSkySun() {
    const x = rand(-5.6, 5.6);
    const z = rand(-3.1, 3.1);
    const mesh = this.makeSunMesh(x, 6.6, z);
    const sun = {
      mesh, value: SUN_VALUE, x, y: 6.6, z,
      vy: 0, vx: rand(-0.25, 0.25), vz: rand(-0.15, 0.15),
      gravity: -0.9, ground: 0.42, life: 7.5, idle: 0, state: 'falling', spin: rand(0, 6),
    };
    mesh.userData.sunRef = sun;
    this.suns.push(sun);
  }

  spawnPlantSun(plant) {
    const mesh = this.makeSunMesh(plant.x, 1.05, plant.z);
    const sun = {
      mesh, value: SUN_VALUE, x: plant.x, y: 1.05, z: plant.z,
      vy: 2.6, vx: rand(-0.8, 0.8), vz: rand(-0.5, 0.5),
      gravity: -6.5, ground: 0.4, life: 6, idle: 0, state: 'flying', spin: rand(0, 6),
    };
    mesh.userData.sunRef = sun;
    this.suns.push(sun);
  }

  collectSun(sun) {
    if (!sun || sun.dead) return;
    sun.dead = true;
    this.sun += sun.value;
    this.audio.play('sun');
    const px = sun.mesh.position.x;
    const py = sun.mesh.position.y;
    const pz = sun.mesh.position.z;
    this.root.remove(sun.mesh);
    this.puff(px, py, pz, 0xffe066, 5);
    const i = this.sunMeshes.indexOf(sun.mesh);
    if (i >= 0) this.sunMeshes.splice(i, 1);
    const j = this.suns.indexOf(sun);
    if (j >= 0) this.suns.splice(j, 1);
  }

  updateSuns(dt) {
    for (let i = this.suns.length - 1; i >= 0; i--) {
      const s = this.suns[i];
      s.spin += dt * 2;
      if (s.state !== 'idle') {
        s.vy += s.gravity * dt;
        s.y += s.vy * dt;
        s.x += s.vx * dt;
        s.z += s.vz * dt;
        if (s.y <= s.ground) {
          s.y = s.ground;
          if (Math.abs(s.vy) > 1.1) { s.vy = -s.vy * 0.32; s.vx *= 0.6; s.vz *= 0.6; }
          else { s.vy = 0; s.state = 'idle'; s.idle = 0; }
        }
      } else {
        s.idle += dt;
        if (s.idle > s.life) this.collectSun(s);
      }
      // 超时掉落物自动消失
      if (s.state === 'falling' && s.y < -2) {
        this.root.remove(s.mesh);
        this.suns.splice(i, 1);
        const k = this.sunMeshes.indexOf(s.mesh);
        if (k >= 0) this.sunMeshes.splice(k, 1);
        continue;
      }
      s.mesh.position.set(s.x, s.y + Math.sin(s.spin) * 0.04, s.z);
      s.mesh.rotation.y = s.spin * 0.5;
      const pulse = 1 + Math.sin(s.spin * 1.6) * 0.05;
      s.mesh.scale.setScalar(pulse);
    }
  }

  /* ================= 僵尸 ================= */

  pickLane() {
    const n = this.laneCount;
    let l = Math.floor(Math.random() * n);
    if (l === this.lastLane && Math.random() < 0.5) l = (l + 1 + Math.floor(Math.random() * Math.max(1, n - 1))) % n;
    this.lastLane = l;
    return l;
  }

  spawnZombie(type, lane) {
    const def = ZOMBIES[type] || ZOMBIES.basic;
    const inst = this.assets.instance('zombie', type);
    const { group, mixer } = inst;

    // 用的是复用来的普通僵尸模型时，把锥桶/铁桶戴上去
    let hat = null;
    if (!inst.placeholder && inst.aliased) {
      const h = buildZombieHat(type);
      if (h.children.length) {
        // 头顶 = 中轴附近的最高点（僵尸双手前伸比头还高，不能直接取全局最高）
        group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(group);
        const size = new THREE.Vector3();
        const mid = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(mid);
        const rx = size.x * 0.3;
        const rz = size.z * 0.3;

        const v = new THREE.Vector3();
        let top = null;
        group.traverse((o) => {
          if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
          const pos = o.geometry.attributes.position;
          for (let i = 0; i < pos.count; i += 3) {
            v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
            if (Math.abs(v.x - mid.x) > rx || Math.abs(v.z - mid.z) > rz) continue;
            if (!top || v.y > top.y) top = v.clone();
          }
        });

        const k = Math.max(0.85, Math.min(1.6, size.y / 1.9));
        h.scale.setScalar(k * 1.25);
        if (top) {
          h.position.set(top.x, top.y - 0.02 * k, top.z);
        } else {
          h.position.set(mid.x, box.max.y - size.y * 0.14, mid.z);
        }
        group.add(h);
        hat = h;
      }
    }
    // 新僵尸没有专属模型，用染色区分
    const TINT = { skate: 0xff7a5c, ladder: 0xffd166, minisub: 0x2f6b7a, dolphin: 0x4aa3ff, grappler: 0xc0c0d0 };
    if (TINT[type]) {
      group.traverse((o) => {
        if ((o.isMesh || o.isSkinnedMesh) && o.material && !o.userData.__tinted) {
          const paint = (m) => {
            const c = m.clone();
            if (c.color) c.color.lerp(new THREE.Color(TINT[type]), 0.45);
            return c;
          };
          o.material = Array.isArray(o.material) ? o.material.map(paint) : paint(o.material);
          o.userData.__tinted = true;
        }
      });
    }

    // 水下单位必须走在有水的行，否则陆地植物根本打不到它
    if (def.layer === 'bottom' && this.terrain) {
      if (!this.terrain.isWater(6, lane)) {
        const poolLanes = [];
        for (let l = 0; l < this.laneCount; l += 1) {
          if (this.terrain.isWater(6, l)) poolLanes.push(l);
        }
        if (poolLanes.length) lane = poolLanes[Math.floor(Math.random() * poolLanes.length)];
      }
    }

    const x = SPAWN_X + rand(0, 0.5);
    const by = this.laneY(lane) + this.slopeY(x);
    group.position.set(x, by, laneZ(lane));
    group.rotation.y = ZOMBIE_FACE_Y;
    this.root.add(group);

    this.zombies.push({
      type, def, lane, x, z: laneZ(lane),
      layer: def.layer || 'surface',
      hp: def.hp, maxHp: def.hp,
      group, mixer,
      hat,
      speed: def.speed * rand(0.92, 1.08),
      slowT: 0, stunT: 0,
      eating: null,
      hurt: 0,
      walk: rand(0, Math.PI * 2),
      dead: false, deadT: 0,
      baseY: by,
      climbing: null,
      climbedTier: 0,
      laddered: false,
    });
    return this.zombies[this.zombies.length - 1];
  }

  damageZombie(z, dmg, fromIce = false) {
    if (z.dead) return;
    z.hp -= dmg;
    z.hurt = 0.12;
    if (fromIce) z.slowT = Math.max(z.slowT, PLANTS.snowpea.slowTime);
    if (z.hp <= 0) {
      z.dead = true;
      z.deadT = 0;
      this.killed += 1;
      this.audio.play('hit');
      this.puff(z.x, 0.6, z.z, 0x9aa87a, 5);
      // 掉头
      z.fallDir = rand(-0.7, 0.7);
    }
  }

  /* ================= 射击 / 爆炸 ================= */

  shoot(plant, ice = false) {
    const baseY = this.laneY(plant.lane);
    const layer = plant.layer || 'surface';

    // 抛物线投掷（玉米投手）：越过矮墙，落点范围定身
    if (plant.def.lob) {
      const m = new THREE.Mesh(this.geo.butter, this.mat.butter);
      m.position.set(plant.x + 0.3, baseY + 1.15, plant.z);
      m.castShadow = true;
      this.root.add(m);
      this.peas.push({
        mesh: m, lob: true, x: plant.x + 0.3, y: baseY + 1.15, z: plant.z,
        lane: plant.lane, layer, dmg: plant.def.damage, stun: plant.def.stun || 0,
        vx: 6.2, vy: 3.4, life: 4, startY: baseY,
      });
      plant.recoil = 0.12;
      this.audio.play('shoot');
      return;
    }

    const m = new THREE.Mesh(ice ? this.geo.icePea : this.geo.pea, ice ? this.mat.icePea : this.mat.pea);
    const y = baseY + 0.95;
    m.position.set(plant.x + 0.42, y, plant.z);
    m.castShadow = true;
    this.root.add(m);
    this.peas.push({
      mesh: m, x: plant.x + 0.42, z: plant.z, lane: plant.lane, y,
      layer, dmg: plant.def.damage, ice, life: 3,
    });
    plant.recoil = 0.12;
    this.audio.play('shoot');
  }

  explode(x, z, radius, damage, color = 0xffb347) {
    this.audio.play('boom');
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 14), this.mat.boom.clone());
    mesh.material.color.setHex(color);
    mesh.position.set(x, 0.6, z);
    this.root.add(mesh);
    this.effects.push({ kind: 'boom', mesh, life: 0.45, max: 0.45, radius });

    for (const z2 of this.zombies) {
      if (z2.dead) continue;
      const dx = z2.x - x;
      const dz = z2.z - z;
      if (Math.hypot(dx, dz) <= radius + 0.35) this.damageZombie(z2, damage);
    }
    this.shake(0.35);
  }

  puff(x, y, z, color = 0xffffff, count = 3) {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.geo.dot, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
      m.position.set(x + rand(-0.2, 0.2), y + rand(-0.1, 0.2), z + rand(-0.2, 0.2));
      this.root.add(m);
      this.effects.push({
        kind: 'puff', mesh: m, life: 0.42, max: 0.42,
        vx: rand(-1.1, 1.1), vy: rand(0.8, 2.2), vz: rand(-1.1, 1.1),
      });
    }
  }

  shake(amount) {
    this.shakeT = 0.25;
    this.shakeAmt = amount;
  }

  /* ================= 斜坡保龄球 ================= */

  launchRoller(plant) {
    // 滚石：立即结算一条线上的撞击 + 滚过去的视觉特效（避免长驻物理对象）
    const g = new THREE.Mesh(this.geo.nut, this.mat.nut);
    g.castShadow = true;
    g.position.set(plant.x, (plant.baseY || 0) + 0.45, plant.z);
    this.root.add(g);
    this.effects.push({
      kind: 'puff', mesh: g, life: 1.1, max: 1.1, vx: 9.5, vy: -1.2, vz: 0, grow: 0.2,
    });

    let hits = 0;
    for (const z of this.zombies) {
      if (z.dead || z.lane !== plant.lane || z.x < plant.x - 0.5) continue;
      const dmg = hits === 0 ? plant.def.rollDamage : plant.def.bounceDamage;
      this.damageZombie(z, dmg);
      hits += 1;
      if (hits >= 4) break;
    }
    if (hits) this.shake(0.3);
    this.audio.play('mower');
    this.ui.hint(hits ? `滚石砸中 ${hits} 只僵尸！` : '滚石滚过去了，可惜没撞到', 1400);
  }

  updateRolls(dt) {
    for (let i = this.rolls.length - 1; i >= 0; i--) {
      const r = this.rolls[i];
      r.speed = Math.min(12, r.speed + dt * 7);
      r.x += r.speed * dt;
      r.mesh.position.set(r.x, r.y, laneZ(r.lane));
      r.mesh.rotation.z -= r.speed * dt * 1.6;

      for (const z of this.zombies) {
        if (z.dead || z.lane !== r.lane || r.hitSet.has(z)) continue;
        if (Math.abs(z.x - r.x) < 0.75) {
          r.hitSet.add(z);
          const bonus = Math.round(r.speed * 45);
          this.damageZombie(z, r.dmg + bonus);
          this.shake(0.3);
          this.puff(r.x, r.y, laneZ(r.lane), 0xffc46b, 6);
          if (r.bounces > 0) {
            r.bounces -= 1;
            r.dmg = r.bounceDmg;
            const next = r.lane + (Math.random() < 0.5 ? -1 : 1);
            if (next >= 0 && next < this.laneCount) r.lane = next;
          }
          break;
        }
      }

      if (r.x > 11.5) {
        this.root.remove(r.mesh);
        this.rolls.splice(i, 1);
      }
    }
  }

  /* ================= 水下电击 ================= */

  kelpZap(plant) {
    const baseY = (plant.baseY || 0);
    const bolt = new THREE.Mesh(this.geo.bolt, this.mat.bolt);
    bolt.position.set(plant.x, baseY + 1.6, plant.z);
    this.root.add(bolt);
    this.effects.push({ kind: 'puff', mesh: bolt, life: 0.3, max: 0.3, vx: 0, vy: 0, vz: 0 });

    for (const z of this.zombies) {
      if (z.dead || z.lane !== plant.lane) continue;
      const dx = Math.abs(z.x - plant.x);
      if (dx > 1.2) continue;
      // 池底亡灵吃全额，水面的被声呐电一下吃一半
      const dmg = (z.layer || 'surface') === 'bottom' ? plant.def.damage : plant.def.damage * 0.5;
      this.damageZombie(z, dmg);
    }
    this.audio.play('hit');
  }

  /* ================= 雷达 ================= */

  radarPulse(plant) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.5, 24),
      new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(plant.x, (plant.baseY || 0) + 0.1, plant.z);
    this.root.add(ring);
    this.effects.push({ kind: 'boom', mesh: ring, life: 0.6, max: 0.6, radius: 3 });

    const far = this.zombies.filter((z) => !z.dead && z.x > plant.x + 2);
    if (far.length) this.ui.hint(`雷达：前方 ${far.length} 只僵尸`, 1200);
  }

  /* ================= 割草机 ================= */

  createMower(lane) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.52),
      new THREE.MeshStandardMaterial({ color: 0xd63b2f, roughness: 0.6, metalness: 0.15 }));
    body.position.y = 0.33;
    body.castShadow = true;
    g.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x8f2419, roughness: 0.7 }));
    top.position.set(-0.05, 0.58, 0);
    top.castShadow = true;
    g.add(top);
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 14),
      new THREE.MeshStandardMaterial({ color: 0xcfd6da, metalness: 0.85, roughness: 0.3 }));
    blade.rotation.z = Math.PI / 2;
    blade.position.set(0.33, 0.2, 0);
    g.add(blade);
    for (const s of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 12),
        new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.9 }));
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(-0.18, 0.16, s * 0.27);
      g.add(wheel);
    }
    g.position.set(MOWER_X, 0, laneZ(lane));
    g.castShadow = true;
    this.root.add(g);
    this.mowers.push({ lane, group: g, x: MOWER_X, state: 'idle', spin: 0 });
  }

  triggerMower(lane) {
    const m = this.mowers.find((mm) => mm.lane === lane && mm.state === 'idle');
    if (!m) return false;
    m.state = 'running';
    m.spin = 0;
    this.audio.play('mower');
    this.ui.hint('割草机启动了！');
    return true;
  }

  updateMowers(dt) {
    for (const m of this.mowers) {
      if (m.state !== 'running') continue;
      m.x += 13 * dt;
      m.spin += dt * 30;
      m.group.position.x = m.x;
      m.dustT = (m.dustT || 0) - dt;
      if (m.dustT <= 0) {
        m.dustT = 0.045;
        this.puff(m.x - 0.55, 0.16, laneZ(m.lane), 0xcfc7b2, 1);
      }
      m.group.children.forEach((c) => { if (c.geometry && c.geometry.type === 'CylinderGeometry') c.rotation.y = m.spin; });
      for (const z of this.zombies) {
        if (z.dead || z.lane !== m.lane) continue;
        if (Math.abs(z.x - m.x) < 0.85) this.damageZombie(z, 9999);
      }
      if (m.x > 11) {
        m.state = 'gone';
        this.root.remove(m.group);
      }
    }
  }

  /* ================= 波次 ================= */

  startNextWave() {
    this.waveIndex += 1;
    if (this.waveIndex >= this.waves.length) {
      this.waveState = 'finished';
      return;
    }
    const wave = this.waves[this.waveIndex];
    this.spawnQueue = wave.zombies.slice();
    this.spawnTimer = 0.4;
    this.spawnInterval = clamp(2.3 - this.waveIndex * 0.12, 1.0, 2.3);
    this.waveState = 'active';
    this.audio.play('wave');
    if (wave.final) {
      this.ui.banner('一大波僵尸正在接近！', 2600);
    } else if (this.waveIndex === 0) {
      this.ui.banner('僵尸来了！', 1600);
    } else {
      this.ui.hint(`第 ${this.waveIndex + 1} 波`, 1400);
    }
  }

  updateWaves(dt) {
    if (this.spawnQueue.length) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const type = this.spawnQueue.shift();
        this.spawnZombie(type, this.pickLane());
        this.spawnTimer = this.spawnInterval * rand(0.75, 1.25);
      }
      return;
    }

    const alive = this.zombies.some((z) => !z.dead);
    if (this.waveState === 'active' && !alive) {
      const last = this.waveIndex >= this.waves.length - 1;
      this.waveState = last ? 'finished' : 'idle';
      this.waveTimer = last ? 2.2 : 7.5;
      if (!last) {
        this.ui.hint('这一波清空了，准备下一波', 1800);
      }
      return;
    }

    if (this.waveState === 'idle') {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) this.startNextWave();
    }
  }

  /* ================= 主更新 ================= */

  update(dt) {
    if (this.state !== 'playing') return;
    dt = Math.min(dt, 0.05);
    this.time += dt;

    for (const k of this.levelPlants) {
      if (this.cooldowns[k] > 0) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    }

    // 天空阳光
    this.skySunTimer -= dt;
    if (this.skySunTimer <= 0) {
      this.spawnSkySun();
      this.skySunTimer = SKY_SUN_EVERY * rand(0.85, 1.15);
    }

    this.updateSuns(dt);
    this.updatePlants(dt);
    this.updatePeas(dt);
    this.updateRolls(dt);
    this.updateZombies(dt);
    this.updateMowers(dt);
    this.updateEffects(dt);
    this.updateWaves(dt);
    if (this.terrain) this.terrain.update(dt, this.time);

    // 胜利判定
    const lastWaveDone = (this.waveState === 'finished' || this.waveIndex >= this.waves.length - 1)
      && (this.waveState === 'finished' || this.waveState === 'idle')
      && !this.zombies.some((z) => !z.dead);
    if (lastWaveDone && this.state === 'playing') {
      this.endTimer += dt;
      if (this.endTimer > 2) this.win();
    }

    const progress = clamp(
      (this.waveIndex + (this.waveState === 'active' ? 0.5 : 1)) / this.waves.length, 0, 1,
    );
    const cdRatio = {};
    for (const k of this.levelPlants) {
      cdRatio[k] = this.cooldowns[k] > 0 ? this.cooldowns[k] / PLANTS[k].cooldown : 0;
    }
    this.ui.sync({
      sun: this.sun,
      cooldowns: cdRatio,
      selected: this.selected,
      shovel: this.shovelActive,
      progress,
      waveLabel: `第 ${Math.min(this.waveIndex + 1, this.waves.length)} / ${this.waves.length} 波`,
      levelLabel: this.level.code,
    });

    // 相机轻微震动
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const s = Math.max(0, this.shakeT / 0.25) * this.shakeAmt;
      this.world.camera.position.copy(this.world.camBase)
        .add(new THREE.Vector3(rand(-s, s) * 0.5, rand(-s, s) * 0.4, 0));
      this.world.camera.lookAt(new THREE.Vector3(0, 0.55, 0.35));
    } else if (this.world.camera.position.distanceToSquared(this.world.camBase) > 1e-6) {
      this.world.camera.position.copy(this.world.camBase);
      this.world.camera.lookAt(new THREE.Vector3(0, 0.55, 0.35));
    }
  }

  updatePlants(dt) {
    for (let i = this.plants.length - 1; i >= 0; i--) {
      const p = this.plants[i];
      p.phase += dt;
      if (p.hurt > 0) p.hurt -= dt;
      if (p.recoil > 0) p.recoil -= dt;

      const bob = Math.sin(p.phase * 2.2) * 0.02;
      p.group.position.y = (p.baseY || 0) + bob + (p.recoil > 0 ? -0.03 : 0);
      const hurtShake = p.hurt > 0 ? Math.sin(this.time * 46) * 0.07 : 0;
      p.group.rotation.z = Math.sin(p.phase * 1.7) * 0.02 + hurtShake;

      if (p.mixer) p.mixer.update(dt);

      // 潮汐：普通植物被淹会停止攻击并掉血
      if (this.terrain && this.terrain.flooded && !p.def.amph && this.terrain.isWater(p.col, p.lane)) {
        p.hp -= 5 * dt;
        p.group.position.y = (p.baseY || 0) + bob - 0.25;
        if (Math.random() < dt * 2) this.puff(p.x, 0.3, p.z, 0x49b6d6, 1);
        continue;
      }

      // 有 shootEvery 的植物：通用射手
      if (p.def.shootEvery) {
        p.timer -= dt;
        const target = this.zombies.find((z) => !z.dead
          && z.lane === p.lane
          && (z.layer || 'surface') === (p.layer || 'surface')
          && z.x > p.x - 0.15 && z.x < 10.5);
        if (target && p.timer <= 0) {
          p.timer = p.def.shootEvery;
          this.shoot(p, p.type === 'snowpea');
          if (p.type === 'repeater') {
            p.pendingFX = 1;
            p.pendingT = 0.16;
          }
        }
        if (p.pendingFX > 0) {
          p.pendingT -= dt;
          if (p.pendingT <= 0) {
            p.pendingFX = 0;
            this.shoot(p, false);
          }
        }
      }

      switch (p.type) {
        case 'sunflower':
        case 'gyrosun': {
          p.timer -= dt;
          if (p.timer <= 0) {
            p.timer = p.def.sunEvery;
            this.spawnPlantSun(p);
            if (p.def.radar) this.radarPulse(p);
            p.group.scale.setScalar(1.12);
            setTimeout(() => { if (p.group) p.group.scale.setScalar(1); }, 140);
          }
          break;
        }
        case 'springnut': {
          // 周期性滚石：站在坡上不断往下滚
          p.timer -= dt;
          if (p.timer <= 0) {
            p.timer = p.def.interval || 3.5;
            this.launchRoller(p);
          }
          break;
        }
        case 'anglerkelp': {
          p.timer -= dt;
          if (p.timer <= 0) {
            p.timer = p.def.zapEvery;
            this.kelpZap(p);
          }
          break;
        }
        case 'peashooter':
        case 'snowpea':
        case 'repeater':
        case 'kernelpult':
        case 'mangrove':
        case 'lilypad':
          break;
        case 'cherrybomb': {
          p.timer -= dt;
          const k = 1 + Math.sin(this.time * 22) * 0.06;
          p.group.scale.setScalar(k);
          if (p.timer <= 0) {
            this.explode(p.x, p.z, p.def.radius, p.def.damage, 0xff5b3a);
            this.removePlant(p);
          }
          break;
        }
        case 'potatomine': {
          if (!p.armed) {
            p.armT += dt;
            if (p.armT >= p.def.armTime) {
              p.armed = true;
              p.puffT = 0.4;
              this.puff(p.x, 0.5, p.z, 0xffd76b, 6);
              const bulb = p.group.userData.limbs && p.group.userData.limbs.bulb;
              if (bulb && bulb.material) {
                bulb.material = bulb.material.clone();
                bulb.material.color = new THREE.Color(0xff3b30);
                bulb.material.emissive = new THREE.Color(0xff2200);
                bulb.material.emissiveIntensity = 1.6;
              }
            }
          } else {
            const victim = this.zombies.find((z) => !z.dead && z.lane === p.lane && Math.abs(z.x - p.x) < 0.55);
            if (victim) {
              this.explode(p.x, p.z, p.def.radius, p.def.damage, 0xffa000);
              this.removePlant(p);
            }
          }
          break;
        }
        default:
          break;
      }

      if (p.hp <= 0) this.removePlant(p);
    }
  }

  updatePeas(dt) {
    for (let i = this.peas.length - 1; i >= 0; i--) {
      const pea = this.peas[i];
      pea.life -= dt;

      /* ---- 抛物线投掷 ---- */
      if (pea.lob) {
        pea.x += pea.vx * dt;
        pea.vy -= 9.8 * dt;
        pea.y += pea.vy * dt;
        pea.mesh.position.set(pea.x, pea.y, pea.z);
        pea.mesh.rotation.x += dt * 6;

        const groundY = (pea.startY || 0) + 0.15;
        if (pea.y <= groundY && pea.vy < 0) {
          // 落地：范围定身
          for (const z of this.zombies) {
            if (z.dead || z.lane !== pea.lane) continue;
            if (Math.abs(z.x - pea.x) < 0.95) {
              this.damageZombie(z, pea.dmg);
              if (pea.stun) z.stunT = Math.max(z.stunT || 0, pea.stun);
            }
          }
          this.puff(pea.x, groundY + 0.1, pea.z, 0xffd24a, 6);
          this.root.remove(pea.mesh);
          this.peas.splice(i, 1);
          continue;
        }
        if (pea.x > 11.5 || pea.life <= 0) {
          this.root.remove(pea.mesh);
          this.peas.splice(i, 1);
        }
        continue;
      }

      /* ---- 直线弹道 ---- */
      pea.x += PEA_SPEED * dt;
      pea.mesh.position.x = pea.x;
      pea.mesh.rotation.z -= dt * 12;

      // 矮墙拦截
      if (this.terrain && (pea.layer || 'surface') === 'surface') {
        const c = Math.round((pea.x - colX(0)) / CELL);
        const wall = c >= 0 && c < COLS ? this.terrain.wallAt(c, pea.lane) : null;
        if (wall && !wall.laddered) {
          this.terrain.decayWall(wall, pea.dmg);
          this.puff(pea.x, (this.laneY(pea.lane) || 0) + 1.0, pea.z, 0xc98a6a, 4);
          this.root.remove(pea.mesh);
          this.peas.splice(i, 1);
          continue;
        }
      }

      let hit = null;
      for (const z of this.zombies) {
        if (z.dead || z.lane !== pea.lane) continue;
        if ((z.layer || 'surface') !== (pea.layer || 'surface')) continue;
        if (Math.abs(z.x - pea.x) < 0.42 && z.x > pea.x - 0.25) { hit = z; break; }
      }
      if (hit) {
        // 滑板僵尸有闪避
        if (hit.def && hit.def.dodge && Math.random() < hit.def.dodge) {
          this.puff(pea.x, 0.9, pea.z, 0xffffff, 2);
          this.root.remove(pea.mesh);
          this.peas.splice(i, 1);
          continue;
        }
        // 梯子僵尸的盾牌挡掉大部分直线射击
        let dmg = pea.dmg;
        if (hit.def && hit.def.shield) {
          dmg = Math.round(dmg * 0.25);
          this.puff(pea.x, 0.9, pea.z, 0xdfe6ee, 3);
        }
        this.damageZombie(hit, dmg, pea.ice);
        this.puff(pea.x, 0.9, pea.z, pea.ice ? 0xa9e8ff : 0x9fe05a, 2);
        this.root.remove(pea.mesh);
        this.peas.splice(i, 1);
        continue;
      }
      if (pea.x > 11.5 || pea.life <= 0) {
        this.root.remove(pea.mesh);
        this.peas.splice(i, 1);
      }
    }
  }

  updateZombies(dt) {
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const z = this.zombies[i];

      if (z.dead) {
        z.deadT += dt;
        z.group.rotation.z = Math.min(1.45, z.deadT * 3.2);
        const fade = Math.max(0, 1 - z.deadT / 1.1);
        z.group.traverse((o) => {
          if ((o.isMesh || o.isSkinnedMesh) && o.material) {
            if (!o.material.userData.__faded) {
              o.material = o.material.clone();
              o.material.userData.__faded = true;
              o.material.transparent = true;
            }
            o.material.opacity = fade;
          }
        });
        if (z.deadT > 1.2) {
          this.root.remove(z.group);
          this.zombies.splice(i, 1);
        }
        continue;
      }

      if (z.hurt > 0) {
        z.hurt -= dt;
        const s = 1 + 0.07 * (z.hurt / 0.12);
        z.group.scale.setScalar(s);
      } else if (z.group.scale.x !== 1) {
        z.group.scale.setScalar(1);
      }

      if (z.stunT > 0) z.stunT -= dt;
      if (z.slowT > 0) z.slowT -= dt;
      let speed = z.speed * (z.slowT > 0 ? 0.5 : 1);
      if (this.terrain && this.terrain.slope && this.terrain.slope.onRange(z.x)) speed *= 0.8; // 上坡减速
      if (z.type === 'dolphin' && this.terrain && this.terrain.flooded) speed *= (z.def.surge || 1.8);
      if (z.stunT > 0) speed = 0;

      /* ---- 层间攀爬（钟楼） ---- */
      if (z.climbT > 0) {
        z.climbT -= dt;
        const t = clamp(1 - z.climbT / 1.2, 0, 1);
        z.group.position.set(z.x, z.baseY + (z.climbToY - z.baseY) * t, laneZ(z.lane));
        if (z.climbT <= 0) {
          z.baseY = z.climbToY;
          z.lane = z.climbToLane;
          z.z = laneZ(z.lane);
          z.gridTier = (z.gridTier || 0) + 1;
        }
        z.walk += dt * 4;
        continue;
      }

      /* ---- 矮墙阻挡：停在墙外，不打进墙里 ---- */
      if (this.terrain && this.terrain.walls.size) {
        let wall = null;
        for (const w of this.terrain.walls.values()) {
          if (w.lane !== z.lane || w.laddered) continue;
          const wx = colX(w.col);
          if (wx > z.x - 1.0 && wx < z.x + 1.4) { wall = w; break; }
        }
        if (wall) {
          // 墙右边缘 + 僵尸半个身位，避免身体插进砖里
          const stopX = colX(wall.col) + CELL * 0.5 + 0.5;
          if (z.x <= stopX) {
            z.x = stopX;
            if (z.def.ladder) {
              wall.laddered = true;
              this.puff(colX(wall.col), 1.7, laneZ(wall.lane), 0xffd166, 8);
              this.ui.hint('梯子僵尸架起了梯子，后面的僵尸能翻墙了！');
            } else {
              this.terrain.decayWall(wall, z.def.dps * dt * 1.8);
            }
            z.walk += dt * 4;
            z.group.position.set(z.x, (z.baseY || 0) + Math.abs(Math.sin(z.walk)) * 0.045, laneZ(z.lane));
            continue;
          }
        }
      }

      /* ---- 层间攀爬上坡（钟楼） ---- */
      if (this.level.climb) {
        const c = Math.round((z.x - colX(0)) / CELL);
        const step = this.level.climb.find((s) => s.lane === z.lane && s.col === c && !z.climbDone?.[s.lane]);
        if (step) {
          z.climbDone = z.climbDone || {};
          z.climbDone[step.lane] = true;
          z.climbT = 1.2;
          z.climbToLane = step.lane + 1;
          z.climbToY = this.laneY(z.climbToLane);
          continue;
        }
      }

      // 找正在吃的植物（同层才吃）
      let food = null;
      for (const p of this.plants) {
        if (p.lane !== z.lane) continue;
        if ((p.layer || 'surface') !== (z.layer || 'surface')) continue;
        const dx = z.x - p.x;
        if (dx >= 0.15 && dx <= 0.78) { food = p; break; }
      }

      if (food) {
        z.eating = food;
        food.hp -= z.def.dps * dt;
        food.hurt = 0.15;
        if (Math.random() < dt * 6) this.audio.play('chomp');
        if (food.hp <= 0) {
          this.removePlant(food);
          z.eating = null;
        }
      } else {
        z.eating = null;
        z.x -= speed * dt;
        z.walk += dt * (z.slowT > 0 ? 3.2 : 5.2);
      }

      z.group.position.x = z.x;
      if (this.terrain && this.terrain.slope) {
        z.baseY = this.laneY(z.lane) + this.slopeY(z.x);
      }
      const bob = Math.abs(Math.sin(z.walk)) * 0.045;
      z.group.position.y = (z.baseY || 0) + bob;
      // 啃植物时前倾
      const lean = z.eating ? 0.24 : 0;
      z.group.rotation.x += (lean - z.group.rotation.x) * Math.min(1, dt * 9);
      const limbs = z.group.userData.limbs;
      if (limbs) {
        const sw = Math.sin(z.walk) * 0.42;
        if (limbs.legL) limbs.legL.rotation.z = sw;
        if (limbs.legR) limbs.legR.rotation.z = -sw;
        if (limbs.armL) limbs.armL.rotation.z = Math.PI / 2 + Math.sin(z.walk) * 0.18;
        if (limbs.armR) limbs.armR.rotation.z = Math.PI / 2 - Math.sin(z.walk) * 0.18;
        if (limbs.head) limbs.head.rotation.z = Math.sin(z.walk * 0.5) * 0.05;
        if (limbs.acc) limbs.acc.visible = z.hp > z.maxHp * 0.5;
      }
      // 掉装备
      const acc = z.group.userData.limbs && z.group.userData.limbs.acc;
      if (acc && z.hp <= z.maxHp * 0.5) acc.visible = false;
      if (z.hat) z.hat.visible = z.hp > z.maxHp * 0.5;

      if (z.mixer) {
        z.mixer.update(dt);
        if (z.eating) z.mixer.timeScale = 0.25;
        else z.mixer.timeScale = z.slowT > 0 ? 0.6 : 1;
      }

      // 到达房子
      if (z.x < MOWER_X + 0.55) {
        if (!this.triggerMower(z.lane)) {
          this.lose();
          return;
        }
      }
      if (z.x < DEATH_X) {
        this.lose();
        return;
      }
    }
  }

  updateEffects(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.life -= dt;
      const t = 1 - e.life / e.max;
      if (e.kind === 'boom') {
        const s = 0.5 + t * e.radius * 2.1;
        e.mesh.scale.setScalar(s);
        e.mesh.material.opacity = Math.max(0, 0.85 * (1 - t));
      } else if (e.kind === 'puff') {
        e.mesh.position.x += (e.vx || 0) * dt;
        e.mesh.position.y += (e.vy || 0) * dt;
        e.mesh.position.z += (e.vz || 0) * dt;
        if (e.vy) e.vy -= 5 * dt;
        if (e.mesh.material && e.mesh.material.opacity !== undefined) {
          e.mesh.material.opacity = Math.max(0, 0.9 * (1 - t));
        }
        e.mesh.scale.setScalar(1 + t * (e.grow ? 1.4 : 0.8));
      } else if (e.kind === 'pop') {
        e.mesh.position.y += (e.vy || 0) * dt;
        e.mesh.scale.setScalar(1 + t * 1.4);
        if (e.mesh.material) e.mesh.material.opacity = Math.max(0, 1 - t);
      }
      if (e.life <= 0) {
        if (e.mesh.parent) e.mesh.parent.remove(e.mesh);
        // 注意：不要 dispose 共享几何体（this.geo.*），否则后续复用会渲染已释放的 buffer
        if (e.mesh.material && e.mesh.material.userData && e.mesh.material.userData.__own) {
          e.mesh.material.dispose();
        }
        this.effects.splice(i, 1);
      }
    }
  }

  /* ================= 胜负 ================= */

  win() {
    if (this.state !== 'playing') return;
    this.state = 'won';
    this.audio.play('win');
    this.ui.banner('你赢了！', 2600);
    const hasNext = this.levelIndex < LEVELS.length - 1;
    try {
      const best = JSON.parse(localStorage.getItem('pvz3d.progress') || '{}');
      best[this.levelIndex] = true;
      localStorage.setItem('pvz3d.progress', JSON.stringify(best));
    } catch (e) { /* ignore */ }
    setTimeout(() => {
      this.ui.showEnd({
        title: `${this.level.name} · 通关！`,
        lines: [
          `消灭僵尸 <b>${this.killed}</b> 只`,
          `种下植物 <b>${this.planted}</b> 株`,
          `剩余阳光 <b>${Math.floor(this.sun)}</b>`,
          hasNext ? `下一关：<b>${LEVELS[this.levelIndex + 1].name}</b>` : '全部关卡通关，厉害！',
        ],
        button: hasNext ? '进入下一关' : '再玩一次',
        tone: 'win',
        onRestart: () => {
          if (hasNext) this.reset(this.levelIndex + 1);
          else this.reset(this.levelIndex);
        },
      });
    }, 1400);
  }

  lose() {
    if (this.state !== 'playing') return;
    this.state = 'lost';
    this.audio.play('lose');
    this.ui.banner('僵尸吃掉了你的脑子！', 2600);
    setTimeout(() => {
      this.ui.showEnd({
        title: '僵尸吃掉了你的脑子',
        lines: [
          `坚持到第 <b>${Math.max(1, this.waveIndex + 1)}</b> 波`,
          `消灭僵尸 <b>${this.killed}</b> 只`,
          '再来一次，多种几株向日葵？',
        ],
        button: '重新挑战',
        tone: 'lose',
        onRestart: () => { this.reset(); },
      });
    }, 1600);
  }
}
