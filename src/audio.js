// 轻量音效：WebAudio 合成，无需音频资源
export class Audio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { this.enabled = false; }
  }

  tone({ freq = 440, dur = 0.12, type = 'sine', gain = 0.12, slide = 0, delay = 0 }) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise({ dur = 0.2, gain = 0.16, delay = 0 }) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this.ctx.destination);
    src.start(t0);
  }

  play(name) {
    switch (name) {
      case 'shoot': this.tone({ freq: 720, dur: 0.07, type: 'square', gain: 0.05, slide: -220 }); break;
      case 'hit': this.tone({ freq: 260, dur: 0.06, type: 'triangle', gain: 0.06, slide: -80 }); break;
      case 'plant': this.tone({ freq: 320, dur: 0.1, type: 'sine', gain: 0.09, slide: 120 }); break;
      case 'sun': this.tone({ freq: 880, dur: 0.1, type: 'sine', gain: 0.1 }); this.tone({ freq: 1320, dur: 0.12, type: 'sine', gain: 0.07, delay: 0.05 }); break;
      case 'chomp': this.noise({ dur: 0.09, gain: 0.05 }); break;
      case 'boom': this.noise({ dur: 0.5, gain: 0.22 }); this.tone({ freq: 90, dur: 0.5, type: 'sawtooth', gain: 0.16, slide: -60 }); break;
      case 'mower': this.tone({ freq: 140, dur: 0.9, type: 'sawtooth', gain: 0.12, slide: 120 }); break;
      case 'lose': this.tone({ freq: 220, dur: 0.5, type: 'sawtooth', gain: 0.16, slide: -160 }); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => this.tone({ freq: f, dur: 0.22, type: 'sine', gain: 0.12, delay: i * 0.12 })); break;
      case 'wave': this.tone({ freq: 160, dur: 0.35, type: 'square', gain: 0.1, slide: 60 }); break;
    }
  }
}
