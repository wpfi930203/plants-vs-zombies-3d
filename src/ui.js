// HUD：阳光、种子卡、进度条、横幅、开始/结束界面
import { PLANTS, PLANT_ORDER } from './config.js';

export class UI {
  constructor() {
    this.sunEl = document.getElementById('sun-count');
    this.bankEl = document.getElementById('seedbank');
    this.progressEl = document.getElementById('progress-fill');
    this.waveEl = document.getElementById('wave-text');
    this.levelEl = document.getElementById('level-chip');
    this.bannerEl = document.getElementById('banner');
    this.hintEl = document.getElementById('hint');
    this.overlay = document.getElementById('overlay');
    this.panel = this.overlay.querySelector('.panel');
    this.shovelEl = document.getElementById('shovel');
    this.cards = new Map();
    this._lastSun = null;
    this._lastProgress = -1;
    this._bannerTimer = null;
    this._hintTimer = null;
    this.selected = null;
    this.shovelActive = false;
    this.handlers = {};
  }

  buildSeedBank(plants = PLANT_ORDER) {
    this.bankEl.innerHTML = '';
    this.cards = new Map();
    for (const key of plants) {
      const def = PLANTS[key];
      if (!def) continue;
      const btn = document.createElement('button');
      btn.className = 'card';
      btn.dataset.plant = key;
      btn.type = 'button';
      btn.title = `${def.name} · ${def.cost} 阳光 — ${def.desc}`;
      btn.innerHTML = `
        <span class="icon">${def.icon}</span>
        <span class="name">${def.name}</span>
        <span class="cost">${def.cost}</span>
        <span class="cooldown"></span>
        <span class="cooldown-text"></span>
      `;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.onSelect && this.onSelect(key);
      });
      this.bankEl.appendChild(btn);
      this.cards.set(key, {
        el: btn,
        cool: btn.querySelector('.cooldown'),
        text: btn.querySelector('.cooldown-text'),
        disabled: false,
        cooling: false,
      });
    }
  }

  onSelectPlant(fn) { this.onSelect = fn; }

  setSun(n) {
    if (n === this._lastSun) return;
    const gained = this._lastSun !== null && n > this._lastSun;
    this._lastSun = n;
    this.sunEl.textContent = String(Math.floor(n));
    if (gained) {
      const box = this.sunEl.parentElement;
      box.classList.remove('bump');
      void box.offsetWidth;
      box.classList.add('bump');
    }
  }

  sync(state) {
    this.setSun(state.sun);

    if (state.waveLabel && state.waveLabel !== this._lastWaveLabel) {
      this._lastWaveLabel = state.waveLabel;
      this.waveEl.textContent = state.waveLabel;
    }

    if (state.levelLabel && state.levelLabel !== this._lastLevelLabel) {
      this._lastLevelLabel = state.levelLabel;
      this.levelEl.textContent = state.levelLabel;
    }

    // 选中的卡
    if (state.selected !== this.selected) {
      this.selected = state.selected;
      for (const [key, c] of this.cards) {
        c.el.classList.toggle('selected', key === state.selected);
      }
    }
    // 铲子
    if (state.shovel !== this.shovelActive) {
      this.shovelActive = state.shovel;
      this.shovelEl.classList.toggle('selected', state.shovel);
    }

    for (const [key, c] of this.cards) {
      const ratio = state.cooldowns[key] || 0;      // 0 = 就绪, 1 = 刚种下
      const affordable = state.sun >= PLANTS[key].cost;
      const cooling = ratio > 0.001;

      if (cooling !== c.cooling) {
        c.cooling = cooling;
        c.el.classList.toggle('cooling', cooling);
      }
      if (cooling) {
        c.cool.style.transform = `scaleY(${ratio.toFixed(3)})`;
        const secs = Math.ceil(ratio * PLANTS[key].cooldown);
        if (c.text.textContent !== String(secs)) c.text.textContent = String(secs);
      }

      const disabled = !affordable || cooling;
      if (disabled !== c.disabled) {
        c.disabled = disabled;
        c.el.classList.toggle('disabled', disabled);
      }
    }

    const p = Math.round(state.progress * 1000) / 1000;
    if (p !== this._lastProgress) {
      this._lastProgress = p;
      this.progressEl.style.width = `${Math.min(100, p * 100)}%`;
    }
  }

  banner(text, ms = 1800) {
    this.bannerEl.textContent = text;
    this.bannerEl.classList.add('show');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => this.bannerEl.classList.remove('show'), ms);
  }

  hint(text, ms = 2200) {
    this.hintEl.textContent = text;
    this.hintEl.classList.add('show');
    clearTimeout(this._hintTimer);
    this._hintTimer = setTimeout(() => this.hintEl.classList.remove('show'), ms);
  }

  hideOverlay() {
    this.overlay.classList.add('hidden');
  }

  showEnd({ title, lines = [], button = '再来一局', tone = 'win', onRestart }) {
    this.overlay.classList.remove('hidden');
    this.panel.innerHTML = `
      <h1 style="color:${tone === 'win' ? '#ffe14d' : '#ff8f7a'}">${title}</h1>
      <ul class="tips">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>
      <button class="primary-btn" id="end-btn">${button}</button>
    `;
    this.panel.querySelector('#end-btn').addEventListener('click', () => {
      this.overlay.classList.add('hidden');
      onRestart && onRestart();
    });
  }

  showLevelSelect(levels, progress, onPick, onUnlock) {
    this.overlay.classList.remove('hidden');
    const cards = levels.map((lv, i) => {
      const done = !!progress[i];
      const locked = i > 0 && !progress[i - 1];
      return `
        <button class="level-card ${locked ? 'locked' : ''}" data-i="${i}" ${locked ? 'disabled' : ''}>
          <span class="lv-code">${lv.code}</span>
          <span class="lv-name">${lv.name}</span>
          <span class="lv-tip">${lv.tip}</span>
          <span class="lv-state">${done ? '✅ 已通关' : (locked ? '🔒 未解锁' : '▶ 可挑战')}</span>
        </button>`;
    }).join('');
    this.panel.innerHTML = `
      <h1>植物大战僵尸 <span class="accent">3D</span></h1>
      <p class="sub">选择关卡</p>
      <div class="level-grid">${cards}</div>
      ${onUnlock ? '<button class="ghost-btn" id="unlock-all" style="margin:6px 0 2px">🔓 测试模式：解锁全部关卡</button>' : ''}
      <p class="fine">通关后自动解锁下一关 · 数字键 1-7 选植物 · S 铲子 · Tab 切换水下视角（泳池关）</p>
    `;
    this.panel.querySelectorAll('.level-card').forEach((btn) => {
      btn.addEventListener('click', () => onPick(Number(btn.dataset.i)));
    });
    const ub = this.panel.querySelector('#unlock-all');
    if (ub && onUnlock) ub.addEventListener('click', onUnlock);
  }

  setLoadStatus(text) {    const el = document.getElementById('load-status');
    if (el) el.textContent = text;
  }

  setStartHandler(fn) {
    const btn = document.getElementById('start-btn');
    btn.addEventListener('click', () => {
      btn.disabled = true;
      fn();
    });
  }

  enableStart() {
    const btn = document.getElementById('start-btn');
    if (btn) { btn.disabled = false; }
  }
}
