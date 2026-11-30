// 入口：装配世界、UI、资源、游戏循环
import * as THREE from 'three';
import { createWorld } from './scene.js';
import { Assets } from './assets.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';
import { PLANT_ORDER } from './config.js';
import { LEVELS, neededKeys } from './levels.js';

const params = new URLSearchParams(location.search);
const autoStart = params.has('autostart');
const debugMode = params.has('debug');

const errorBox = document.getElementById('error');
function showError(text) {
  errorBox.hidden = false;
  errorBox.textContent += text + '\n';
}
window.addEventListener('error', (e) => showError(`${e.message}\n${e.error && e.error.stack ? e.error.stack : ''}`));
window.addEventListener('unhandledrejection', (e) => showError(`Promise 错误: ${e.reason && e.reason.stack ? e.reason.stack : e.reason}`));

const canvas = document.getElementById('c');
const world = createWorld(canvas);
const ui = new UI();
ui.buildSeedBank();

const audio = new Audio();
const assets = new Assets();
const game = new Game({ world, ui, assets, audio });
if (params.has('debug')) window.__game = game;

/* ---------------- 调试条 ---------------- */
let debugEl = null;
if (debugMode) {
  debugEl = document.createElement('div');
  debugEl.id = 'debug';
  debugEl.style.cssText = 'position:absolute;left:50%;top:96px;transform:translateX(-50%);font:12px ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.65);padding:4px 10px;border-radius:6px;z-index:50;white-space:pre';
  document.getElementById('app').appendChild(debugEl);
}

/* ---------------- 输入 ---------------- */
canvas.addEventListener('pointermove', (ev) => game.pointerMove(ev));
canvas.addEventListener('pointerdown', (ev) => {
  audio.init();
  game.pointerDown(ev);
});
canvas.addEventListener('pointerleave', () => {
  world.highlight.visible = false;
  world.highlightRing.visible = false;
});

window.addEventListener('keydown', (ev) => {
  if (ev.repeat) return;
  if (ev.key >= '1' && ev.key <= '9') {
    const list = game.levelPlants || PLANT_ORDER;
    const key = list[Number(ev.key) - 1];
    if (key) game.selectPlant(key);
  } else if (ev.key === 's' || ev.key === 'S') {
    game.toggleShovel();
  } else if (ev.key === 'Escape') {
    game.cancelSelection();
  } else if (ev.key === 'Tab') {
    ev.preventDefault();
    toggleWaterView();
  }
});

function toggleWaterView() {
  if (!game.terrain || game.level.id !== 4) return;
  game.poolView = game.poolView === 'under' ? 'surface' : 'under';
  game.terrain.setPoolView(game.poolView);
  const cam = world.camera;
  if (game.poolView === 'under') {
    cam.position.copy(world.camBase).add(new THREE.Vector3(0, -4.2, 1.2));
    cam.lookAt(0, 0.2, 0);
    game.ui.hint('水下透视视角：水面变透明，能看到池底网格', 2200);
  } else {
    cam.position.copy(world.camBase);
    cam.lookAt(0, 0.55, 0.35);
    game.ui.hint('水面视角', 1400);
  }
}

document.getElementById('shovel').addEventListener('click', (e) => {
  e.stopPropagation();
  audio.init();
  game.toggleShovel();
});
document.getElementById('restart').addEventListener('click', (e) => {
  e.stopPropagation();
  game.reset();
});

ui.onSelectPlant((key) => {
  audio.init();
  game.selectPlant(key);
});

/* ---------------- 循环 ---------------- */
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);

  game.update(dt);

  for (const cloud of world.clouds.children) {
    cloud.position.x += cloud.userData.speed * dt;
    if (cloud.position.x > 24) cloud.position.x = -24;
  }

  if (debugEl && game.waves && debugEl.dataset.fixed !== '1') {
    debugEl.textContent = `t=${game.time.toFixed(1)}s  wave=${game.waveIndex + 1}/${game.waves.length}  zombies=${game.zombies.filter((z) => !z.dead).length}  suns=${game.suns.length}  sun=${Math.floor(game.sun)}  state=${game.state}`;
  }

  world.renderer.render(world.scene, world.camera);
}
loop();

/* ---------------- 关卡 / 资源 / 开始 ---------------- */
const startLevel = Math.max(0, Math.min(LEVELS.length - 1, Number(params.get('level') || 1) - 1));
let progress = {};
// 测试模式：?unlock=1 或 ?debug=1 时全部关卡可选
const testMode = params.has('unlock') || params.has('debug');
const selectProgress = () => (testMode ? Object.fromEntries(LEVELS.map((_, i) => [i, true])) : progress);
try { progress = JSON.parse(localStorage.getItem('pvz3d.progress') || '{}'); } catch (e) { progress = {}; }

function unlockAll() {
  LEVELS.forEach((_, i) => { progress[i] = true; });
  try { localStorage.setItem('pvz3d.progress', JSON.stringify(progress)); } catch (e) { /* ignore */ }
  ui.showLevelSelect(LEVELS, selectProgress(), pickLevel, unlockAll);
  ui.hint('已解锁全部关卡（测试模式）', 1800);
}

async function pickLevel(i) {
  audio.init();
  ui.hideOverlay();
  ui.setLoadStatus('加载关卡资源…');
  await assets.ensure(neededKeys(LEVELS[i]));
  game.reset(i);
}

// 初始覆盖层上的「开始游戏」→ 打开关卡选择
ui.setStartHandler(() => {
  audio.init();
  ui.showLevelSelect(LEVELS, selectProgress(), pickLevel, unlockAll);
});

document.getElementById('levels').addEventListener('click', (e) => {
  e.stopPropagation();
  if (game.state === 'playing') game.state = 'idle';
  ui.showLevelSelect(LEVELS, selectProgress(), pickLevel, unlockAll);
});

ui.setLoadStatus('正在加载 3D 模型…');

function plantAt(t, c, l) {
  game.sun = 5000;
  game.cooldowns[t] = 0;
  game.tryPlant(t, { col: c, lane: l });
}

function autoBoard() {
  const L = game.levelPlants;
  const has = (t) => L.includes(t);
  const shooter = has('mangrove') ? 'mangrove' : (has('peashooter') ? 'peashooter' : 'kernelpult');
  const sun = has('sunflower') ? 'sunflower' : (has('gyrosun') ? 'gyrosun' : null);

  for (let lane = 0; lane < game.laneCount; lane++) {
    const isPool = game.terrain && game.terrain.isWater(1, lane);

    if (isPool) {
      // 泳池行：灯笼鱼草放深一点（col1），水面射手中排，肉盾最后
      if (sun) plantAt(sun, 0, lane);
      if (has('anglerkelp')) plantAt('anglerkelp', 1, lane);
      for (const c of [2, 3, 4]) {
        if (has('lilypad')) plantAt('lilypad', c, lane);
        plantAt(shooter, c, lane);
      }
      if (has('lilypad') && has('wallnut')) {
        plantAt('lilypad', 6, lane);
        plantAt('wallnut', 6, lane);
      }
      continue;
    }

    // 陆地行
    if (has('springnut') && game.terrain && game.terrain.slope) {
      // 斜坡关：滚石坚果种在坡上（col1），阳光放在坡顶
      plantAt('springnut', 1, lane);
      if (sun) plantAt(sun, 0, lane);
      for (const c of [2, 3, 4]) plantAt(shooter, c, lane);
      if (has('wallnut')) plantAt('wallnut', 6, lane);
      continue;
    }

    if (sun) {
      plantAt(sun, 0, lane);
      plantAt(sun, 1, lane);
    }
    for (const c of [2, 3, 4]) plantAt(shooter, c, lane);

    if (has('springnut')) plantAt('springnut', 5, lane);
    if (has('kernelpult') && shooter !== 'kernelpult') plantAt('kernelpult', 5, lane);
    if (has('mangrove') && shooter !== 'mangrove') plantAt('mangrove', 5, lane);
    if (has('wallnut')) plantAt('wallnut', 6, lane);
  }
}

async function boot() {
  if (!autoStart) {
    ui.setLoadStatus('');
    ui.showLevelSelect(LEVELS, selectProgress(), pickLevel, unlockAll);
    return;
  }

  ui.hideOverlay();
  ui.setLoadStatus('加载关卡资源…');
  try {
    await assets.ensure(neededKeys(LEVELS[startLevel]));
  } catch (e) {
    showError(String(e));
  }
  const n = assets.count();
  ui.setLoadStatus(n > 0 ? `已加载 ${n} 个模型` : '使用程序化占位模型');

  {    ui.hideOverlay();
    try { game.reset(startLevel); } catch (e) { document.title = 'RESET_ERR ' + e.message; showError('reset: ' + e.stack); }

    if (params.has('demo')) {
      const mode = params.get('demo');
      if (mode === '3') {
        plantAt('sunflower', 1, Math.min(3, game.laneCount - 1));
        const z = game.spawnZombie('basic', Math.min(0, game.laneCount - 1));
        z.x = 3.2; z.group.position.x = 3.2;
      } else if (mode === '4') {
        plantAt('wallnut', 3, Math.min(1, game.laneCount - 1));
        const z = game.spawnZombie('bucket', Math.min(1, game.laneCount - 1));
        z.x = -6.4; z.group.position.x = -6.4;
      } else {
        autoBoard();
      }
    }

    const skip = Number(params.get('t') || 0);
    if (skip > 0) {
      for (let i = 0; i < skip * 60; i++) game.update(1 / 60);
    }

    if (params.has('selftest') && debugEl) {
      debugEl.dataset.fixed = '1';
      const mode2 = params.get('selftest');
      setTimeout(() => {
        let ok = false;
        if (mode2 === 'sun') {
          game.sun = 100;
          game.spawnSkySun();
          const s = game.suns[game.suns.length - 1];
          s.state = 'idle';
          s.idle = 0;
          s.y = 0.42;
          s.x = 0;
          s.z = 0;
          s.mesh.position.set(0, 0.42, 0);
          const p = s.mesh.position.clone().project(world.camera);
          const rect = canvas.getBoundingClientRect();
          canvas.dispatchEvent(new PointerEvent('pointerdown', {
            clientX: rect.left + (p.x * 0.5 + 0.5) * rect.width,
            clientY: rect.top + (-p.y * 0.5 + 0.5) * rect.height,
            bubbles: true, cancelable: true,
          }));
          ok = game.sun === 125;
          debugEl.style.background = ok ? 'rgba(0,110,0,.85)' : 'rgba(150,0,0,.85)';
          debugEl.textContent = `selftest 点击阳光: ${ok ? 'PASS' : 'FAIL'}  sun 100 -> ${game.sun}`;
        } else {
          const t = game.levelPlants[1] || game.levelPlants[0];
          game.sun = 5000;
          game.selectPlant(t);
          const pt = world.cellToScreen(2, Math.min(2, game.laneCount - 1));
          canvas.dispatchEvent(new PointerEvent('pointerdown', {
            clientX: pt.left + pt.x, clientY: pt.top + pt.y,
            bubbles: true, cancelable: true,
          }));
          ok = !!game.grid[Math.min(2, game.laneCount - 1)][2];
          debugEl.style.background = ok ? 'rgba(0,110,0,.85)' : 'rgba(150,0,0,.85)';
          debugEl.textContent = `selftest 点击种植(2,2) [${t}]: ${ok ? 'PASS' : 'FAIL'}  sun=${game.sun}`;
        }
      }, 700);
    }
  }
}

boot().catch((err) => {
  showError(String(err));
  ui.showLevelSelect(LEVELS, selectProgress(), pickLevel, unlockAll);
});
