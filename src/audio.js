export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.engineNodes = null;
    this.rainNode = null;
    this.musicNodes = [];
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.enabled = false; return; }
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.7;
    this.master.connect(this.ctx.destination);
    this.startAmbience();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolume(v) {
    if (this.master) this.master.gain.value = v;
  }

  noiseBuffer(seconds = 1) {
    const ctx = this.ctx;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  startAmbience() {
    const ctx = this.ctx;
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer(2);
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'lowpass';
    rainFilter.frequency.value = 900;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.045;
    rainSrc.connect(rainFilter).connect(rainGain).connect(this.master);
    rainSrc.start();
    this.rainNode = rainGain;

    const padFreqs = [55, 82.4, 110, 164.8];
    const padGain = ctx.createGain();
    padGain.gain.value = 0.05;
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 240;
    padGain.connect(padFilter).connect(this.master);
    for (const f of padFreqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      const detune = ctx.createOscillator();
      detune.frequency.value = 0.07;
      const detuneGain = ctx.createGain();
      detuneGain.gain.value = 2.5;
      detune.connect(detuneGain).connect(osc.detune);
      osc.connect(padGain);
      osc.start();
      detune.start();
      this.musicNodes.push(osc, detune);
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 120;
    lfo.connect(lfoGain).connect(padFilter.frequency);
    lfo.start();
    this.musicNodes.push(lfo);
  }

  blip(freq, dur, type = 'square', gain = 0.08, slide = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(g).connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  gunshot(kind) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const params = {
      pistol: { dur: 0.16, freq: 1600, gain: 0.35 },
      smg: { dur: 0.09, freq: 2200, gain: 0.22 },
      shotgun: { dur: 0.3, freq: 700, gain: 0.5 },
      dmr: { dur: 0.24, freq: 1000, gain: 0.45 }
    }[kind] || { dur: 0.15, freq: 1500, gain: 0.3 };

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(0.5);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(params.freq * 4, t);
    filter.frequency.exponentialRampToValueAtTime(params.freq, t + params.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(params.gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + params.dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + params.dur + 0.05);

    const thump = ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(120, t);
    thump.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(params.gain * 0.8, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    thump.connect(tg).connect(this.master);
    thump.start(t);
    thump.stop(t + 0.16);
  }

  hit() { this.blip(2200, 0.05, 'square', 0.1, -800); }
  headshot() { this.blip(3200, 0.08, 'square', 0.14, -1600); }
  hurt() { this.blip(160, 0.2, 'sawtooth', 0.18, -80); }
  reload() { this.blip(500, 0.07, 'square', 0.08); setTimeout(() => this.blip(700, 0.07, 'square', 0.08), 160); }
  pickup() { this.blip(880, 0.09, 'sine', 0.12, 440); }
  cash() { this.blip(1320, 0.07, 'sine', 0.1); setTimeout(() => this.blip(1760, 0.09, 'sine', 0.1), 90); }
  deny() { this.blip(220, 0.15, 'square', 0.12, -60); }
  uiClick() { this.blip(600, 0.04, 'square', 0.06); }
  hackTick() { this.blip(1400, 0.03, 'sine', 0.05); }
  explosion() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(1);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(400, t);
    filter.frequency.exponentialRampToValueAtTime(60, t + 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.6, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 0.9);
  }
  missionComplete() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((f, i) => setTimeout(() => this.blip(f, 0.25, 'triangle', 0.14), i * 140));
  }
  bossAlarm() {
    this.blip(440, 0.4, 'sawtooth', 0.15, 220);
    setTimeout(() => this.blip(440, 0.4, 'sawtooth', 0.15, 220), 500);
  }

  engineStart() {
    if (!this.ctx || this.engineNodes) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 70;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300;
    const g = ctx.createGain();
    g.gain.value = 0.0;
    osc.connect(filter).connect(g).connect(this.master);
    osc.start();
    this.engineNodes = { osc, g, filter };
  }

  engineUpdate(speed, throttle) {
    if (!this.engineNodes) return;
    const { osc, g, filter } = this.engineNodes;
    const target = Math.abs(speed);
    osc.frequency.value = 55 + target * 2.4;
    filter.frequency.value = 250 + target * 14;
    g.gain.value = 0.03 + Math.min(0.06, Math.abs(throttle) * 0.05);
  }

  engineStop() {
    if (!this.engineNodes) return;
    try { this.engineNodes.osc.stop(); } catch (e) { }
    this.engineNodes = null;
  }
}
