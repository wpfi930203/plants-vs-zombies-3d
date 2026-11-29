// 游戏核心：种植、僵尸、波次、阳光、割草机、胜负
import * as THREE from 'three';
import {
  PLANTS, ZOMBIES, PLANT_ORDER, COLS, LANES, CELL, colX, laneZ,
  MOWER_X, DEATH_X, SPAWN_X, PEA_SPEED, SUN_VALUE, SKY_SUN_EVERY,
  START_SUN, buildWaves,
} from './config.js';

import { buildZombieHat } from './models.js';

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const ZOMBIE_FACE_Y = -Math.PI / 2;   // 僵尸朝 -X 走
const PLANT_FACE_Y = 0.14;            // 植物稍微转向镜头

export class Game {
  constructor({ world, ui, assets, audio }) {
    this.world = world;
    this.ui = ui;
    this.assets = assets;
    this.audio = audio;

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
    };
    this.mat = {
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

  reset() {
    while (this.root.children.length) this.root.remove(this.root.children[0]);
    this.sunMeshes = [];

    this.plants = [];
    this.zombies = [];
    this.peas = [];
    this.suns = [];
    this.effects = [];
    this.mowers = [];
    this.grid = Array.from({ length: LANES }, () => new Array(COLS).fill(null));

    this.sun = START_SUN;
    this.cooldowns = {};
    for (const k of PLANT_ORDER) this.cooldowns[k] = 0;

    this.selected = null;
    this.shovelActive = false;
    this.time = 0;
    this.skySunTimer = 3;
    this.skySunIndex = 0;

    this.waves = buildWaves();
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

    for (let l = 0; l < LANES; l++) this.createMower(l);

    this.state = 'playing';
    this.ui.sync({
      sun: this.sun, cooldowns: this.cooldowns, selected: null, shovel: false, progress: 0,
    });
    this.ui.banner('准备… 安放… 种植！', 2200);
    this.audio.play('wave');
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
    const cell = this.world.worldToCell(p);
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
    highlight.position.set(x, 0.055, z);
    highlightRing.position.set(x, 0.062, z);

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
    const cell = this.world.worldToCell(p);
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
    if (this.grid[lane][col]) { this.ui.hint('这个格子已经有植物了'); return; }
    if (this.sun < def.cost) { this.ui.hint(`阳光不够，需要 ${def.cost}`); return; }
    if (this.cooldowns[type] > 0) { this.ui.hint(`${def.name} 还在冷却`); return; }

    this.sun -= def.cost;
    this.cooldowns[type] = def.cooldown;

    const { group, mixer } = this.assets.instance('plant', type);
    group.position.set(colX(col), 0, laneZ(lane));
    group.rotation.y = PLANT_FACE_Y;
    this.root.add(group);

    const plant = {
      type, def, col, lane, x: colX(col), z: laneZ(lane),
      hp: def.hp, maxHp: def.hp,
      group, mixer, timer: 0,
      phase: rand(0, Math.PI * 2),
      armed: false, armT: 0,
      pendingFX: 0,
      baseY: 0,
      hurt: 0,
    };
    if (type === 'sunflower') plant.timer = def.sunEvery * 0.55;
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
    let l = Math.floor(Math.random() * LANES);
    if (l === this.lastLane && Math.random() < 0.5) l = (l + 1 + Math.floor(Math.random() * 4)) % LANES;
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
        h.position.y = def.height * 0.92;
        group.add(h);
        hat = h;
      }
    }

    const x = SPAWN_X + rand(0, 0.5);
    group.position.set(x, 0, laneZ(lane));
    group.rotation.y = ZOMBIE_FACE_Y;
    this.root.add(group);

    this.zombies.push({
      type, def, lane, x, z: laneZ(lane),
      hp: def.hp, maxHp: def.hp,
      group, mixer,
      hat,
      speed: def.speed * rand(0.92, 1.08),
      slowT: 0,
      eating: null,
      hurt: 0,
      walk: rand(0, Math.PI * 2),
      dead: false, deadT: 0,
      baseY: 0,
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
    const m = new THREE.Mesh(ice ? this.geo.icePea : this.geo.pea, ice ? this.mat.icePea : this.mat.pea);
    const y = 0.95;
    m.position.set(plant.x + 0.42, y, plant.z);
    m.castShadow = true;
    this.root.add(m);
    this.peas.push({ mesh: m, x: plant.x + 0.42, z: plant.z, lane: plant.lane, y, dmg: plant.def.damage, ice, life: 3 });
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

    for (const k of PLANT_ORDER) {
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
    this.updateZombies(dt);
    this.updateMowers(dt);
    this.updateEffects(dt);
    this.updateWaves(dt);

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
    for (const k of PLANT_ORDER) {
      cdRatio[k] = this.cooldowns[k] > 0 ? this.cooldowns[k] / PLANTS[k].cooldown : 0;
    }
    this.ui.sync({
      sun: this.sun,
      cooldowns: cdRatio,
      selected: this.selected,
      shovel: this.shovelActive,
      progress,
      waveLabel: `第 ${Math.min(this.waveIndex + 1, this.waves.length)} / ${this.waves.length} 波`,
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
      p.group.position.y = bob + (p.recoil > 0 ? -0.03 : 0);
      const hurtShake = p.hurt > 0 ? Math.sin(this.time * 46) * 0.07 : 0;
      p.group.rotation.z = Math.sin(p.phase * 1.7) * 0.02 + hurtShake;

      if (p.mixer) p.mixer.update(dt);

      switch (p.type) {
        case 'sunflower': {
          p.timer -= dt;
          if (p.timer <= 0) {
            p.timer = p.def.sunEvery;
            this.spawnPlantSun(p);
            p.group.scale.setScalar(1.12);
            setTimeout(() => { if (p.group) p.group.scale.setScalar(1); }, 140);
          }
          break;
        }
        case 'peashooter':
        case 'snowpea':
        case 'repeater': {
          p.timer -= dt;
          const target = this.zombies.find((z) => !z.dead && z.lane === p.lane && z.x > p.x - 0.15 && z.x < 10.5);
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
          break;
        }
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
      pea.x += PEA_SPEED * dt;
      pea.life -= dt;
      pea.mesh.position.x = pea.x;
      pea.mesh.rotation.z -= dt * 12;

      let hit = null;
      for (const z of this.zombies) {
        if (z.dead || z.lane !== pea.lane) continue;
        if (Math.abs(z.x - pea.x) < 0.42 && z.x > pea.x - 0.25) { hit = z; break; }
      }
      if (hit) {
        this.damageZombie(hit, pea.dmg, pea.ice);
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

      if (z.slowT > 0) z.slowT -= dt;
      const speed = z.speed * (z.slowT > 0 ? 0.5 : 1);

      // 找正在吃的植物
      let food = null;
      for (const p of this.plants) {
        if (p.lane !== z.lane) continue;
        const dx = z.x - p.x;
        if (dx >= -0.15 && dx <= 0.62) { food = p; break; }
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
      const bob = Math.abs(Math.sin(z.walk)) * 0.045;
      z.group.position.y = bob;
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
        e.mesh.material.opacity = Math.max(0, 0.9 * (1 - t));
        e.mesh.scale.setScalar(1 + t * 0.8);
      } else if (e.kind === 'pop') {
        e.mesh.position.y += (e.vy || 0) * dt;
        e.mesh.scale.setScalar(1 + t * 1.4);
        if (e.mesh.material) e.mesh.material.opacity = Math.max(0, 1 - t);
      }
      if (e.life <= 0) {
        if (e.mesh.parent) e.mesh.parent.remove(e.mesh);
        if (e.mesh.geometry && e.mesh.geometry !== this.geo.dot) e.mesh.geometry.dispose();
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
    setTimeout(() => {
      this.ui.showEnd({
        title: '草坪守住了！',
        lines: [
          `消灭僵尸 <b>${this.killed}</b> 只`,
          `种下植物 <b>${this.planted}</b> 株`,
          `剩余阳光 <b>${Math.floor(this.sun)}</b>`,
        ],
        button: '再来一局',
        tone: 'win',
        onRestart: () => { this.reset(); },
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
