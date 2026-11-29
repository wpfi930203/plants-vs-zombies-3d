// 占位模型（程序化几何体）。Meshy 的 GLB 到了之后由 assets.js 自动替换。
// 约定：模型正面朝 +Z（因为相机在 +Z 上方），攻击/前进方向是 +X。
import * as THREE from 'three';

const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + '|' + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({
      color, roughness: 0.82, metalness: 0.02, ...opts,
    }));
  }
  return matCache.get(key);
}

function part(geo, material, pos = [0, 0, 0], rot = [0, 0, 0]) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function eyes(parent, { y = 1, z = 0.26, spread = 0.12, r = 0.07, x = 0 } = {}) {
  const white = mat(0xfdfdf5, { roughness: 0.35 });
  const black = mat(0x14140f, { roughness: 0.3 });
  for (const s of [-1, 1]) {
    const e = part(new THREE.SphereGeometry(r, 14, 12), white, [x + s * spread, y, z]);
    e.scale.set(1, 1.12, 0.7);
    parent.add(e);
    const pupil = part(new THREE.SphereGeometry(r * 0.46, 10, 8), black, [x + s * spread, y - 0.005, z + r * 0.5]);
    pupil.scale.set(1, 1, 0.6);
    parent.add(pupil);
  }
}

function leaves(parent, color, y = 0.14) {
  const m = mat(color);
  for (const s of [-1, 1]) {
    const leaf = part(new THREE.SphereGeometry(0.2, 12, 8), m, [s * 0.24, y, 0.02], [0, s * 0.5, s * 0.5]);
    leaf.scale.set(1.25, 0.32, 0.72);
    parent.add(leaf);
  }
}

function stem(parent, color, height = 0.55) {
  const s = part(new THREE.CylinderGeometry(0.055, 0.085, height, 8), mat(color), [0, height / 2, 0]);
  parent.add(s);
}

function grp() {
  const g = new THREE.Group();
  g.userData.limbs = {};
  return g;
}

/* ------------------------------------------------------------------ */
/* 植物                                                                */
/* ------------------------------------------------------------------ */

function peaShooterLike({ head = 0x5cab2e, stemC = 0x3f7d1f, snouts = 1 } = {}) {
  const g = grp();
  stem(g, stemC, 0.62);
  leaves(g, stemC);
  const headM = mat(head);
  const h = part(new THREE.SphereGeometry(0.33, 20, 16), headM, [0, 0.92, 0]);
  h.scale.set(1, 0.96, 1);
  g.add(h);

  // 炮管沿 +X
  for (let i = 0; i < snouts; i++) {
    const yy = 0.98 - i * 0.17;
    const tube = part(new THREE.CylinderGeometry(0.115, 0.145, 0.34, 12), mat(head), [0.28, yy, 0.04], [0, 0, -Math.PI / 2]);
    g.add(tube);
    const lip = part(new THREE.TorusGeometry(0.13, 0.035, 8, 14), mat(stemC), [0.45, yy, 0.04], [0, Math.PI / 2, 0]);
    g.add(lip);
  }

  eyes(g, { y: 1.02, z: 0.26, spread: 0.11, r: 0.072 });
  g.userData.limbs.head = h;
  g.userData.pose = 'plant';
  return g;
}

export function buildPlaceholderPlant(type) {
  switch (type) {
    case 'sunflower': {
      const g = grp();
      stem(g, 0x4a8a22, 0.66);
      leaves(g, 0x4a8a22);
      const petal = mat(0xf7c948, { roughness: 0.7 });
      const center = part(new THREE.SphereGeometry(0.26, 18, 14), mat(0x7a4a1c), [0, 1.0, 0.05]);
      center.scale.set(1, 1, 0.55);
      g.add(center);
      const ring = new THREE.Group();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const p = part(new THREE.SphereGeometry(0.12, 10, 8), petal,
          [Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.02]);
        p.scale.set(1.15, 0.62, 0.4);
        p.rotation.z = a;
        ring.add(p);
      }
      ring.position.y = 1.0;
      g.add(ring);
      eyes(g, { y: 1.03, z: 0.24, spread: 0.1, r: 0.065 });
      g.userData.limbs.head = center;
      return g;
    }

    case 'wallnut': {
      const g = grp();
      const body = part(new THREE.SphereGeometry(0.44, 20, 16), mat(0xc99055), [0, 0.62, 0]);
      body.scale.set(1, 1.32, 0.92);
      g.add(body);
      const belly = part(new THREE.SphereGeometry(0.36, 18, 14), mat(0xdcae74), [0, 0.55, 0.1]);
      belly.scale.set(1, 1.2, 0.8);
      g.add(belly);
      // 顶部深色壳纹
      const cap = part(new THREE.SphereGeometry(0.3, 16, 12), mat(0x9c6a34), [0, 1.06, 0]);
      cap.scale.set(1, 0.42, 0.9);
      g.add(cap);
      eyes(g, { y: 0.82, z: 0.36, spread: 0.13, r: 0.075 });
      const mouth = part(new THREE.SphereGeometry(0.09, 10, 8), mat(0x5c3418), [0, 0.6, 0.4]);
      mouth.scale.set(1.3, 0.7, 0.4);
      g.add(mouth);
      g.userData.limbs.head = body;
      return g;
    }

    case 'potatomine': {
      const g = grp();
      const body = part(new THREE.SphereGeometry(0.4, 18, 14), mat(0xb5843f), [0, 0.22, 0]);
      body.scale.set(1, 0.62, 0.9);
      g.add(body);
      const dirt = part(new THREE.CylinderGeometry(0.5, 0.55, 0.1, 16), mat(0x6d4a25), [0, 0.04, 0]);
      g.add(dirt);
      eyes(g, { y: 0.26, z: 0.34, spread: 0.1, r: 0.06 });
      const bulb = part(new THREE.SphereGeometry(0.08, 10, 8), mat(0x4a1a14), [0, 0.44, 0]);
      g.add(bulb);
      g.userData.limbs.head = body;
      g.userData.limbs.bulb = bulb;
      return g;
    }

    case 'cherrybomb': {
      const g = grp();
      for (const s of [-1, 1]) {
        const c = part(new THREE.SphereGeometry(0.3, 18, 14), mat(0xd62f28), [s * 0.24, 0.34, 0]);
        c.scale.set(1, 0.94, 1);
        g.add(c);
        const stemC = part(new THREE.CylinderGeometry(0.028, 0.028, 0.3, 6), mat(0x4a8a22), [s * 0.2, 0.66, 0], [0, 0, s * 0.35]);
        g.add(stemC);
        eyes(g, { y: 0.4, z: 0.27, spread: 0.075, r: 0.05, x: s * 0.24 });
      }
      const fuse = part(new THREE.TorusGeometry(0.12, 0.022, 6, 12), mat(0x6b4a2a), [0, 0.8, 0]);
      g.add(fuse);
      return g;
    }

    case 'snowpea':
      return peaShooterLike({ head: 0x86d9f2, stemC: 0x4a9fc0 });

    case 'repeater':
      return peaShooterLike({ head: 0x4d9a26, stemC: 0x356b16, snouts: 2 });

    case 'peashooter':
    default:
      return peaShooterLike();
  }
}

/* ------------------------------------------------------------------ */
/* 僵尸                                                                */
/* ------------------------------------------------------------------ */

export function buildPlaceholderZombie(type = 'basic') {
  const g = grp();
  const skin = mat(0x9fb07a, { roughness: 0.9 });
  const shirt = mat(0x54607a, { roughness: 0.95 });
  const pants = mat(0x3a3550, { roughness: 0.95 });

  // 腿
  const legL = part(new THREE.CapsuleGeometry(0.1, 0.34, 6, 10), pants, [-0.14, 0.42, 0]);
  const legR = part(new THREE.CapsuleGeometry(0.1, 0.34, 6, 10), pants, [0.14, 0.42, 0]);
  g.add(legL, legR);

  // 躯干
  const torso = part(new THREE.CapsuleGeometry(0.22, 0.42, 8, 14), shirt, [0, 1.0, 0]);
  torso.scale.set(1, 1, 0.78);
  g.add(torso);

  // 手臂前伸（-X）
  const armL = part(new THREE.CapsuleGeometry(0.07, 0.42, 6, 8), skin, [-0.14, 1.16, 0.18], [0, 0, Math.PI / 2]);
  const armR = part(new THREE.CapsuleGeometry(0.07, 0.42, 6, 8), skin, [-0.14, 1.16, -0.18], [0, 0, Math.PI / 2]);
  g.add(armL, armR);

  // 头
  const head = new THREE.Group();
  head.position.set(0, 1.56, 0);
  const skull = part(new THREE.SphereGeometry(0.25, 18, 14), skin, [0, 0, 0]);
  skull.scale.set(1, 1.05, 0.92);
  head.add(skull);
  const jaw = part(new THREE.SphereGeometry(0.16, 12, 10), mat(0x8b9c68), [0.06, -0.16, 0.06]);
  jaw.scale.set(1, 0.6, 0.9);
  head.add(jaw);
  eyes(head, { y: 0.05, z: 0.21, spread: 0.1, r: 0.062 });
  const mouth = part(new THREE.BoxGeometry(0.13, 0.05, 0.03), mat(0x2a2418), [0.02, -0.12, 0.22]);
  head.add(mouth);
  g.add(head);

  let acc = null;
  if (type === 'cone') {
    const cone = part(new THREE.ConeGeometry(0.22, 0.4, 12), mat(0xe86a2a), [0, 0.34, 0]);
    const stripe = part(new THREE.CylinderGeometry(0.15, 0.17, 0.07, 12), mat(0xf3ead6), [0, 0.28, 0]);
    acc = new THREE.Group();
    acc.add(cone, stripe);
    head.add(acc);
  } else if (type === 'bucket') {
    const bucket = part(new THREE.CylinderGeometry(0.23, 0.2, 0.3, 14, 1, true), mat(0x9aa3ab, { metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide }), [0, 0.3, 0]);
    const rim = part(new THREE.TorusGeometry(0.23, 0.025, 8, 16), mat(0xc3ccd4, { metalness: 0.9, roughness: 0.3 }), [0, 0.45, 0], [Math.PI / 2, 0, 0]);
    acc = new THREE.Group();
    acc.add(bucket, rim);
    head.add(acc);
  }

  g.userData.limbs = { head, legL, legR, armL, armR, acc };
  g.userData.pose = 'zombie';
  return g;
}

/* ------------------------------------------------------------------ */
/* 僵尸配件（没有单独的锥桶/铁桶模型时，戴在复用僵尸头上）              */
/* ------------------------------------------------------------------ */

export function buildZombieHat(type) {
  const g = new THREE.Group();
  if (type === 'cone') {
    const cone = part(new THREE.ConeGeometry(0.24, 0.42, 12), mat(0xe86a2a), [0, 0.2, 0]);
    const stripe = part(new THREE.CylinderGeometry(0.16, 0.18, 0.08, 12), mat(0xf3ead6), [0, 0.14, 0]);
    g.add(cone, stripe);
  } else if (type === 'bucket') {
    const bucket = part(
      new THREE.CylinderGeometry(0.25, 0.21, 0.32, 14, 1, true),
      mat(0x9aa3ab, { metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide }),
      [0, 0.16, 0],
    );
    const rim = part(
      new THREE.TorusGeometry(0.25, 0.026, 8, 16),
      mat(0xc3ccd4, { metalness: 0.9, roughness: 0.3 }),
      [0, 0.32, 0],
      [Math.PI / 2, 0, 0],
    );
    g.add(bucket, rim);
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* GLB 归一化                                                          */
/* ------------------------------------------------------------------ */

/**
 * 把 AI 导出的 GLB 收进一个 Group：底面对齐 y=0、水平居中、按目标高度缩放。
 * @param {THREE.Object3D} root
 * @param {number} targetHeight
 * @param {number} faceRotY 正面朝向修正（弧度）
 * @param {number} tiltX 绕 X 轴的修正（弧度）
 * @param {boolean} mirror 沿 X 镜像（模型的炮口在左侧时用，让炮口朝 +X 而脸仍朝镜头）
 */
export function normalizeModel(root, targetHeight = 1.3, faceRotY = 0, tiltX = 0, mirror = false) {
  const holder = new THREE.Group();
  const yaw = new THREE.Group();
  const tilt = new THREE.Group();
  const mir = new THREE.Group();

  yaw.rotation.y = faceRotY;
  tilt.rotation.x = tiltX;
  if (mirror) mir.scale.x = -1;

  mir.add(root);
  tilt.add(mir);
  yaw.add(tilt);
  holder.add(yaw);

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.material && o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
      // 镜像会翻转三角形绕序，双面渲染避免看到内壁
      if (mirror && o.material) {
        o.material = Array.isArray(o.material)
          ? o.material.map((m) => { const c = m.clone(); c.side = THREE.DoubleSide; return c; })
          : (() => { const c = o.material.clone(); c.side = THREE.DoubleSide; return c; })();
      }
    }
  });

  const box = new THREE.Box3().setFromObject(holder);
  const size = new THREE.Vector3();
  box.getSize(size);
  const h = size.y || 1;
  const s = targetHeight / h;
  yaw.scale.setScalar(s);

  // 缩放后重新量一次，做底面对齐与居中
  const box2 = new THREE.Box3().setFromObject(holder);
  const c = new THREE.Vector3();
  box2.getCenter(c);
  yaw.position.x -= c.x;
  yaw.position.z -= c.z;
  yaw.position.y -= box2.min.y;

  holder.userData.animated = false;
  return holder;
}
