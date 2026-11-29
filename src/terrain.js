// 关卡地形：斜坡 / 矮墙 / 泳池双层 / 潮汐水位 / 钟楼层高
import * as THREE from 'three';
import { colX, laneZ, CELL, COLS, LANES, LAWN_W, LAWN_H } from './config.js';

const key = (c, l) => `${c},${l}`;

export function createTerrain(scene, level) {
  const group = new THREE.Group();
  scene.add(group);

  const m = level.mechanics || {};
  const laneCount = level.lanes || LANES;
  const laneHeights = level.laneHeights || null;

  const laneY = (lane) => {
    if (!laneHeights) return 0;
    return laneHeights[Math.min(lane, laneHeights.length - 1)] || 0;
  };

  /* ---------- 楼层平台（螺旋钟楼） ---------- */
  if (laneHeights) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x8d8578, roughness: 0.95 });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x6d6659, roughness: 1 });
    for (let l = 0; l < laneCount; l++) {
      const y = laneHeights[l];
      const plat = new THREE.Mesh(new THREE.BoxGeometry(LAWN_W + 0.6, 0.6, CELL * 0.94), mat);
      plat.position.set(0, y - 0.3, laneZ(l));
      plat.receiveShadow = true;
      plat.castShadow = true;
      group.add(plat);
      if (y > 0) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(LAWN_W + 0.6, y, 0.3), sideMat);
        wall.position.set(0, y / 2, laneZ(l) + CELL * 0.47);
        wall.receiveShadow = true;
        group.add(wall);
      }
    }
  }

  /* ---------- 斜坡（斜坡保龄球） ---------- */
  if (m.slope) {
    const rampMat = new THREE.MeshStandardMaterial({ color: 0xa9744a, roughness: 0.9 });
    const rampW = m.slope.cols.length * CELL;
    const rise = 1.4;
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(rampW, 0.35, LAWN_H), rampMat);
    ramp.position.set(-LAWN_W / 2 + rampW / 2, rise / 2, 0);
    ramp.rotation.z = -Math.atan2(rise, rampW) * 0.9;
    ramp.castShadow = true;
    ramp.receiveShadow = true;
    group.add(ramp);
    // 缓冲垫
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.25, LAWN_H),
      new THREE.MeshStandardMaterial({ color: 0xd64b3a, roughness: 0.8 }),
    );
    pad.position.set(-LAWN_W / 2 + rampW + 0.25, 0.12, 0);
    group.add(pad);
  }

  /* ---------- 矮墙（迷雾矮墙阵） ---------- */
  const walls = new Map();
  if (m.walls) {
    const brick = new THREE.MeshStandardMaterial({ color: 0xa8563c, roughness: 0.95 });
    const moss = new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 1 });
    for (const [c, l] of m.walls) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.92, 1.8, CELL * 0.92), brick);
      body.position.y = 0.9;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.98, 0.12, CELL * 0.98), moss);
      cap.position.y = 1.84;
      g.add(cap);
      g.position.set(colX(c), 0, laneZ(l));
      group.add(g);
      walls.set(key(c, l), { group: g, hp: m.wallHp || 900, maxHp: m.wallHp || 900, laddered: false, col: c, lane: l });
    }
  }

  /* ---------- 泳池 / 潮汐水面 ---------- */
  const waterCells = new Set();
  let waterMesh = null;
  let waterMat = null;
  const poolLanes = m.pool ? m.pool.lanes : (m.tide ? m.tide.lanes : null);
  if (poolLanes) {
    for (const l of poolLanes) {
      for (let c = 1; c < COLS; c++) waterCells.add(key(c, l));
    }
  }

  if (m.pool) {
    const poolMat = new THREE.MeshStandardMaterial({
      color: 0x1b5f74, roughness: 0.25, metalness: 0.1,
      transparent: true, opacity: 0.85,
    });
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(LAWN_W - CELL, 0.1, CELL * poolLanes.length), poolMat);
    bottom.position.set(-CELL / 2, -m.pool.depth, 0);
    group.add(bottom);

    // 玻璃侧壁
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(LAWN_W - CELL, m.pool.depth, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0.28, roughness: 0.1 }),
    );
    glass.position.set(-CELL / 2, -m.pool.depth / 2, (poolLanes.length * CELL) / 2);
    group.add(glass);

    waterMat = new THREE.MeshStandardMaterial({
      color: 0x49b6d6, transparent: true, opacity: 0.42, roughness: 0.15,
      metalness: 0.2, depthWrite: false,
    });
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(LAWN_W - CELL, CELL * poolLanes.length), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(-CELL / 2, 0.04, 0);
    group.add(waterMesh);
  }

  if (m.tide) {
    waterMat = new THREE.MeshStandardMaterial({
      color: 0x49b6d6, transparent: true, opacity: 0.5, roughness: 0.2,
      depthWrite: false,
    });
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(LAWN_W - 2 * CELL, CELL * m.tide.lanes.length), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(-CELL / 2, -0.6, 0);
    group.add(waterMesh);
  }

  /* ---------- 状态 ---------- */
  const state = {
    level,
    group,
    walls,
    waterCells,
    flooded: false,
    floodT: 0,
    tidePhase: 'dry',
    tideProgress: 0,
    view: 'surface',
    laneY,
    laneCount,
  };

  state.wallAt = (c, l) => {
    const w = walls.get(key(c, l));
    if (!w || w.hp <= 0) return null;
    return w;
  };

  state.isWater = (c, l) => waterCells.has(key(c, l));

  state.isFlooded = () => state.flooded;

  state.decayWall = (w, dmg) => {
    if (!w || w.hp <= 0) return;
    w.hp -= dmg;
    w.group.rotation.z = (1 - Math.max(0, w.hp) / w.maxHp) * 0.06;
    if (w.hp <= 0) {
      w.group.visible = false;
      walls.delete(key(w.col, w.lane));
    }
  };

  state.setPoolView = (mode) => {
    state.view = mode;
    if (m.pool && waterMat) {
      waterMat.opacity = mode === 'under' ? 0.16 : 0.42;
    }
  };

  state.update = (dt, time) => {
    if (!waterMesh) return;
    if (m.tide) {
      const period = m.tide.period || 30;
      state.tideT = (state.tideT || 0) + dt;
      const cycle = state.tideT % (period * 2);
      const flood = cycle >= period;
      if (flood !== state.flooded) {
        state.flooded = flood;
        state.tidePhase = flood ? 'flood' : 'dry';
        state.onTideChange && state.onTideChange(flood);
      }
      const target = flood ? m.tide.floodDepth || 1.5 : -0.6;
      waterMesh.position.y += (target - waterMesh.position.y) * Math.min(1, dt * 2.2);
      state.tideProgress = flood
        ? 1 - (cycle - period) / period
        : 1 - cycle / period;
    } else if (m.pool) {
      waterMesh.position.y = 0.04 + Math.sin(time * 1.2) * 0.012;
    }
  };

  return state;
}
