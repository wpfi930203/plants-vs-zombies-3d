// 场景搭建：草坪、房子、栅栏、灯光、相机取景
import * as THREE from 'three';
import { LAWN_W, LAWN_H, CELL, COLS, LANES, colX, laneZ, HOUSE_X, SPAWN_X } from './config.js';

export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fc7e8);
  scene.fog = new THREE.Fog(0x9fd0ea, 34, 62);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 220);
  const target = new THREE.Vector3(0, 0.25, 0.75);
  const dir = new THREE.Vector3(0, 1.6, 1).normalize();
  let distance = 20;
  camera.position.copy(target).addScaledVector(dir, distance);
  camera.lookAt(target);

  /* ---------------- 灯光 ---------------- */
  const hemi = new THREE.HemisphereLight(0xd8ecff, 0x53702c, 1.05);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0cc, 2.5);
  sun.position.set(6.5, 13, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 10;
  sun.shadow.camera.bottom = -10;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 40;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);
  sun.target.position.set(0, 0, 0);

  const fill = new THREE.DirectionalLight(0xbfd9ff, 0.5);
  fill.position.set(-8, 6, -6);
  scene.add(fill);

  /* ---------------- 地面 ---------------- */
  const dirt = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 34),
    new THREE.MeshStandardMaterial({ color: 0x5b7f36, roughness: 1 }),
  );
  dirt.rotation.x = -Math.PI / 2;
  dirt.position.y = -0.06;
  dirt.receiveShadow = true;
  scene.add(dirt);

  const lawnGroup = new THREE.Group();
  for (let l = 0; l < LANES; l++) {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(LAWN_W, 0.12, CELL),
      new THREE.MeshStandardMaterial({
        color: l % 2 === 0 ? 0x8cc74f : 0x6da53a,
        roughness: 0.95,
      }),
    );
    strip.position.set(0, -0.02, laneZ(l));
    strip.receiveShadow = true;
    lawnGroup.add(strip);
  }
  // 草坪四周深色边
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x5c8a34, roughness: 1 });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.BoxGeometry(LAWN_W + 0.5, 0.1, 0.3), edgeMat);
    e.position.set(0, -0.03, s * (LAWN_H / 2 + 0.08));
    e.receiveShadow = true;
    lawnGroup.add(e);
  }
  scene.add(lawnGroup);

  // 右侧栅栏（僵尸来的方向）
  const fence = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xb9a06b, roughness: 0.9 });
  for (let z = -LAWN_H / 2 - 1; z <= LAWN_H / 2 + 1; z += 1.2) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.25, 0.16), woodMat);
    post.position.set(SPAWN_X - 0.6, 0.6, z);
    post.castShadow = true;
    fence.add(post);
  }
  for (const y of [0.42, 0.86]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, LAWN_H + 2.4), woodMat);
    rail.position.set(SPAWN_X - 0.6, y, 0);
    rail.castShadow = true;
    fence.add(rail);
  }
  scene.add(fence);

  // 左侧房屋
  const house = new THREE.Group();
  house.position.set(-8.8, 0, 0);
  house.scale.setScalar(0.65);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe8d9b6, roughness: 0.92 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9c4b32, roughness: 0.85 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.1, 9.4), wallMat);
  body.position.y = 1.55;
  body.castShadow = true;
  body.receiveShadow = true;
  house.add(body);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.9, 1.7, 4), roofMat);
  roof.position.y = 3.9;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  house.add(roof);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.0, 1.2), new THREE.MeshStandardMaterial({ color: 0x6d4520, roughness: 0.8 }));
  door.position.set(1.72, 1.0, 0);
  house.add(door);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe8c65a, metalness: 0.8, roughness: 0.3 }));
  knob.position.set(1.82, 1.0, 0.4);
  house.add(knob);

  for (const z of [-3.2, 3.2]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 1.4), new THREE.MeshStandardMaterial({ color: 0x8fd3f4, emissive: 0x2b5a70, emissiveIntensity: 0.35, roughness: 0.2 }));
    win.position.set(1.73, 1.95, z);
    house.add(win);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.28, 1.58), new THREE.MeshStandardMaterial({ color: 0xf7f0dd }));
    frame.position.set(1.7, 1.95, z);
    house.add(frame);
  }
  scene.add(house);

  // 云
  const clouds = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.92 });
  for (let i = 0; i < 7; i++) {
    const c = new THREE.Group();
    const n = 3 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.8 + Math.random() * 0.6, 12, 10), cloudMat);
      puff.position.set(k * 0.9 - n * 0.45, Math.random() * 0.3, Math.random() * 0.5);
      puff.scale.y = 0.55;
      c.add(puff);
    }
    c.position.set(-14 + Math.random() * 30, 9 + Math.random() * 4, -14 - Math.random() * 10);
    c.userData.speed = 0.15 + Math.random() * 0.2;
    clouds.add(c);
  }
  scene.add(clouds);

  /* ---------------- 格子高亮 ---------------- */
  const highlight = new THREE.Mesh(
    new THREE.PlaneGeometry(CELL * 0.94, CELL * 0.94),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false }),
  );
  highlight.rotation.x = -Math.PI / 2;
  highlight.position.y = 0.06;
  highlight.visible = false;
  scene.add(highlight);

  const highlightRing = new THREE.Mesh(
    new THREE.RingGeometry(CELL * 0.42, CELL * 0.5, 4),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }),
  );
  highlightRing.rotation.x = -Math.PI / 2;
  highlightRing.rotation.z = Math.PI / 4;
  highlightRing.position.y = 0.07;
  highlightRing.visible = false;
  scene.add(highlightRing);

  /* ---------------- 取景 ---------------- */
  const framePoints = [];
  for (const x of [-10.0, LAWN_W / 2 + 0.65]) {
    for (const z of [-LAWN_H / 2 - 0.3, LAWN_H / 2 + 0.3]) {
      framePoints.push(new THREE.Vector3(x, 0, z));
    }
  }

  const camBase = new THREE.Vector3();

  function fit() {
    for (let iter = 0; iter < 24; iter++) {
      camera.position.copy(target).addScaledVector(dir, distance);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      let maxAbs = 0;
      for (const p of framePoints) {
        const v = p.clone().project(camera);
        maxAbs = Math.max(maxAbs, Math.abs(v.x), Math.abs(v.y));
      }
      if (maxAbs > 0.955 && maxAbs < 0.99) break;
      distance *= maxAbs > 0.955 ? 1.03 : 0.97;
    }
    camera.position.copy(target).addScaledVector(dir, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    camBase.copy(camera.position);
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // 宽屏时相机可以近一点：按纵横比调整距离基准
    fit();
    renderer.render(scene, camera);
  }

  window.addEventListener('resize', resize);
  resize();

  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function pointerToWorld(ev) {
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    return raycaster.ray.intersectPlane(groundPlane, hit) ? hit : null;
  }

  function pointerHits(ev, objects) {
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObjects(objects, true);
  }

  function worldToCell(p, laneCount = LANES) {    if (!p) return null;
    const c = Math.round((p.x - colX(0)) / CELL);
    const l = Math.round((p.z - laneZ(0)) / CELL);
    if (c < 0 || c >= COLS || l < 0 || l >= laneCount) return null;
    // 只接受落点离格子中心不太远的
    if (Math.abs(p.x - colX(c)) > CELL * 0.62) return null;
    if (Math.abs(p.z - laneZ(l)) > CELL * 0.62) return null;
    return { col: c, lane: l };
  }

  /** 格子中心投到画布像素坐标（用于自测/提示） */
  function cellToScreen(col, lane, y = 0.45) {
    const rect = canvas.getBoundingClientRect();
    const v = new THREE.Vector3(colX(col), y, laneZ(lane)).project(camera);
    return {
      x: (v.x * 0.5 + 0.5) * rect.width,
      y: (-v.y * 0.5 + 0.5) * rect.height,
      left: rect.left,
      top: rect.top,
    };
  }

  return {
    scene, camera, renderer, sun, clouds, highlight, highlightRing, camBase,
    resize, pointerToWorld, pointerHits, worldToCell, cellToScreen, fit,
  };
}
