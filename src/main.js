// 入口：装配世界、UI、资源、游戏循环
import * as THREE from 'three';
import { createWorld } from './scene.js';
import { Assets } from './assets.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';
import { PLANT_ORDER } from './config.js';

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

/* ---------------- 调试条 ---------------- */
let debugEl = null;
if (debugMode) {
  debugEl = document.createElement('div');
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
  if (ev.key >= '1' && ev.key <= '7') {
    const key = PLANT_ORDER[Number(ev.key) - 1];
    if (key) game.selectPlant(key);
  } else if (ev.key === 's' || ev.key === 'S') {
    game.toggleShovel();
  } else if (ev.key === 'Escape') {
    game.cancelSelection();
  }
});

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

/* ---------------- 资源与开始 ---------------- */
const startBtn = document.getElementById('start-btn');
startBtn.disabled = true;
ui.setLoadStatus('正在加载 3D 模型…');

assets.load((done, total) => {
  ui.setLoadStatus(`正在加载 3D 模型 ${done}/${total}`);
}).then(() => {
  const n = assets.count();
  ui.setLoadStatus(n > 0
    ? `已加载 ${n} 个 Meshy 模型，其余使用占位模型`
    : '当前使用程序化占位模型（Meshy 模型稍后接入）');
  ui.enableStart();
  if (autoStart) {
    ui.hideOverlay();
    game.reset();
    if (params.has('demo')) {
      const mode = params.get('demo');
      game.sun = 3000;
      let demo;
      if (mode === '2') {
        demo = [];
        for (let lane = 0; lane < 5; lane++) {
          demo.push(['sunflower', 0, lane], ['sunflower', 1, lane]);
          demo.push(['peashooter', 2, lane], ['peashooter', 3, lane]);
          demo.push(['snowpea', 4, lane]);
          demo.push(['wallnut', 6, lane]);
        }
      } else if (mode === '3') {
        // 验证樱桃炸弹与土豆地雷
        demo = [['sunflower', 1, 3], ['cherrybomb', 5, 0], ['potatomine', 2, 2]];
        const zb = game.spawnZombie('basic', 0);
        zb.x = 3.2;
        zb.group.position.x = 3.2;
        const zm = game.spawnZombie('basic', 2);
        zm.x = 6.0;
        zm.group.position.x = 6.0;
      } else if (mode === '4') {
        // 验证割草机
        demo = [['wallnut', 3, 1]];
        const z4 = game.spawnZombie('bucket', 1);
        z4.x = -6.4;
        z4.group.position.x = -6.4;
      } else {
        demo = [
          ['sunflower', 1, 0], ['sunflower', 1, 2], ['sunflower', 1, 4],
          ['peashooter', 3, 1], ['peashooter', 3, 3],
          ['snowpea', 4, 2],
          ['repeater', 4, 4],
          ['wallnut', 6, 0],
          ['potatomine', 6, 4],
        ];
      }
      for (const [type, col, lane] of demo) {
        game.sun = 3000;
        game.cooldowns[type] = 0;
        game.tryPlant(type, { col, lane });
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
            bubbles: true,
            cancelable: true,
          }));
          ok = game.sun === 125;
          debugEl.style.background = ok ? 'rgba(0,110,0,.85)' : 'rgba(150,0,0,.85)';
          debugEl.textContent = `selftest 点击阳光: ${ok ? 'PASS' : 'FAIL'}  sun 100 -> ${game.sun}  剩余阳光数=${game.suns.length}`;
        } else {
          game.sun = 500;
          game.selectPlant('peashooter');
          const pt = world.cellToScreen(2, 2);
          canvas.dispatchEvent(new PointerEvent('pointerdown', {
            clientX: pt.left + pt.x,
            clientY: pt.top + pt.y,
            bubbles: true,
            cancelable: true,
          }));
          ok = !!game.grid[2][2];
          debugEl.style.background = ok ? 'rgba(0,110,0,.85)' : 'rgba(150,0,0,.85)';
          debugEl.textContent = `selftest 点击种植(2,2): ${ok ? 'PASS' : 'FAIL'}  像素=(${pt.x.toFixed(0)}, ${pt.y.toFixed(0)})  sun=${game.sun}`;
        }
      }, 700);
    }
  }
}).catch((err) => {
  ui.setLoadStatus('模型加载失败，使用占位模型继续');
  ui.enableStart();
  showError(String(err));
});

ui.setStartHandler(() => {
  audio.init();
  ui.hideOverlay();
  game.reset();
});
