// =====================================================================
//  audio.js - all sounds are made by code (no sound files needed!)
// =====================================================================
G.Audio = {
  ctx: null, master: null, enabled: true, voiceMode: 'On',
  engine: null, lastSpeak: {},

  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { this.enabled = false; return; }
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.6;
    this.master.connect(this.ctx.destination);
    // white noise buffer we reuse for jets, explosions, wind
    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  },

  noiseSource() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf; s.loop = true;
    return s;
  },

  // ---- continuous jet engine sound ----
  startEngine() {
    if (!this.ctx || this.engine) return;
    const c = this.ctx;
    const src = this.noiseSource();
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    const gain = c.createGain(); gain.gain.value = 0;
    src.connect(lp).connect(gain).connect(this.master);
    // turbine whine
    const osc = c.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 300;
    const og = c.createGain(); og.gain.value = 0;
    const obp = c.createBiquadFilter(); obp.type = 'bandpass'; obp.frequency.value = 2000; obp.Q.value = 4;
    osc.connect(obp).connect(og).connect(this.master);
    // afterburner rumble
    const ab = this.noiseSource();
    const abf = c.createBiquadFilter(); abf.type = 'lowpass'; abf.frequency.value = 160;
    const abg = c.createGain(); abg.gain.value = 0;
    ab.connect(abf).connect(abg).connect(this.master);
    // wind noise
    const w = this.noiseSource();
    const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 900; wf.Q.value = 0.7;
    const wg = c.createGain(); wg.gain.value = 0;
    w.connect(wf).connect(wg).connect(this.master);
    src.start(); osc.start(); ab.start(); w.start();
    this.engine = { src, lp, gain, osc, og, obp, ab, abg, w, wg, wf };
  },

  updateEngine(throttle, speed, inCockpit, rpm = 1) {
    if (!this.engine) return;
    const e = this.engine, t = this.ctx.currentTime;
    const ab = throttle > 0.86 ? (throttle - 0.86) / 0.14 : 0;
    const vol = inCockpit ? 0.6 : 1;
    e.gain.gain.setTargetAtTime((0.12 + throttle * 0.35) * vol * rpm, t, 0.1);
    e.lp.frequency.setTargetAtTime(250 + throttle * 900, t, 0.1);
    e.osc.frequency.setTargetAtTime((180 + throttle * 420) * rpm, t, 0.2);
    e.og.gain.setTargetAtTime(0.02 * rpm * vol, t, 0.2);
    e.abg.gain.setTargetAtTime(ab * 0.55 * vol, t, 0.15);
    e.wg.gain.setTargetAtTime(Math.min(speed / 400, 1) * 0.12, t, 0.2);
    e.wf.frequency.setTargetAtTime(500 + speed * 2, t, 0.2);
  },

  stopEngine() {
    if (!this.engine) return;
    const e = this.engine;
    try { e.src.stop(); e.osc.stop(); e.ab.stop(); e.w.stop(); } catch (x) {}
    this.engine = null;
  },

  // ---- one-shot sounds ----
  burst(freq, dur, vol, type = 'lowpass', q = 1) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const s = this.noiseSource();
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t); s.stop(t + dur);
  },
  tone(freq, dur, vol = 0.1, type = 'square', slideTo) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur);
  },

  explosion(dist = 0) {
    const v = Math.max(0.05, 1 - dist / 6000);
    this.burst(300, 1.6, 0.9 * v);
    this.burst(80, 2.2, 0.8 * v);
  },
  missileLaunch() { this.burst(1800, 1.2, 0.4, 'bandpass', 0.6); this.burst(200, 1.5, 0.4); },
  bombDrop() { this.tone(300, 0.3, 0.1, 'triangle', 120); },
  gun() { this.burst(700, 0.07, 0.35, 'bandpass', 1.5); },
  flare() { this.tone(900, 0.15, 0.06, 'square', 400); this.burst(2000, 0.2, 0.15, 'highpass'); },
  click() { this.tone(2400, 0.03, 0.08, 'square'); },
  clunk() { this.burst(200, 0.25, 0.4); this.tone(90, 0.2, 0.2, 'triangle'); },
  catapult() { this.burst(400, 3, 0.7); this.burst(1200, 2, 0.3, 'bandpass'); },
  thunder() { setTimeout(() => { this.burst(60, 4, 0.9); this.burst(150, 2.5, 0.5); }, 600 + Math.random() * 1500); },
  lockTone(on) { if (on) this.tone(1600, 0.08, 0.05, 'square'); },
  growl() { this.tone(G.rand(380, 460), 0.1, 0.035, 'sawtooth'); },
  warning() { this.tone(1000, 0.12, 0.08, 'square'); setTimeout(() => this.tone(700, 0.12, 0.08, 'square'), 140); },
  rwr() { this.tone(2000, 0.05, 0.04, 'sine'); },

  // ---- spoken voice (uses the computer's built-in voice) ----
  // interrupt = stop whatever is being said first (used for tutorial steps, so the
  // instructor never falls behind and keeps talking about a step you already finished)
  speak(text, kind = 'radio', interrupt = false) {
    if (this.voiceMode !== 'On' || !window.speechSynthesis) return;
    const now = performance.now();
    const plain = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!plain) return;
    if (!interrupt && this.lastSpeak[plain] && now - this.lastSpeak[plain] < 4000) return;
    this.lastSpeak[plain] = now;
    if (kind === 'betty' || interrupt) speechSynthesis.cancel();
    const voices = speechSynthesis.getVoices();
    const female = voices.find(v => /female|zira|samantha|susan|hazel/i.test(v.name));
    const male = voices.find(v => /male|david|mark|daniel|george/i.test(v.name));
    // Chrome's voice can get stuck on long speeches, so say it one sentence at a time
    const parts = plain.match(/[^.!?]+[.!?]*/g) || [plain];
    for (const part of parts) {
      const s = part.trim();
      if (!s) continue;
      const u = new SpeechSynthesisUtterance(s);
      u.rate = kind === 'betty' ? 1.1 : 1.15;
      u.pitch = kind === 'betty' ? 1.3 : 0.8;
      u.volume = 0.8;
      if (voices.length) u.voice = kind === 'betty' ? (female || voices[0]) : (male || voices[0]);
      speechSynthesis.speak(u);
    }
  },
  hush() { if (window.speechSynthesis) speechSynthesis.cancel(); },
};
