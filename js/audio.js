// All sound is synthesised with Web Audio, no sample files: an engine built from individual
// cylinder firings, tyre, wind and crash effects, and background music (real tracks, or your own files)
// plus the player's own music.

// ---------------- engine DSP (runs in an AudioWorklet, or a ScriptProcessor if worklets are unavailable) ----------------
const ENGINE_DSP = `
class EngineDSP {
  constructor(sr) {
    this.sr = sr; this.rnd = 1234567; this.t = 0;
    this.rpm = 800; this.load = 0; this.on = 0; this.gain = 0; this.muffle = 0; this.cut = 0;
    this.cfg({ cyl: 4, sport: .3, whine: 0, pipe: .0028, diesel: 0, maxRpm: 6500, turbo: 0, muff: [110, 380, 1100], lope: .15 });
  }
  cfg(c) {
    Object.assign(this, c);
    // each cylinder fires a little differently: that unevenness is what makes a V8 burble and a four sound busy
    this.uneven = []; let s = 97 + this.cyl * 13; for (let i = 0; i < 16; i++) { s = (s * 16807) % 2147483647; this.uneven.push(((s / 2147483647) - .5) * (this.lope || .15) * 2); }
    this.d1 = new Float32Array(4096); this.d2 = new Float32Array(8192); this.i1 = 0; this.i2 = 0;
    this.ph = 0; this.cylN = 0; this.p = 0; this.pa = 0; this.pAge = 1; this.pTau = .002; this.jit = 1;
    this.l1 = 0; this.l2 = 0; this.lo = 0; this.lo2 = 0; this.mf = 0; this.dc = 0; this.dcx = 0; this.nb = 0; this.nb2 = 0; this.wph = 0; this.tph = 0;
    this.boost = 0; this.bov = 0; this.bovF = 0; this.pop = 0; this.lastLoad = 0; this.tick = 0; this.rlim = 0;
    this.R = [0, 1, 2, 3, 4, 5].map(() => ({ x1: 0, x2: 0, y1: 0, y2: 0, b0: 0, b2: 0, a1: 0, a2: 0 }));
  }
  noise() { this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff; return this.rnd / 0x3fffffff - 1; }
  setBP(st, f, q) { f = Math.min(f, this.sr * .45); const w = 2 * Math.PI * f / this.sr, al = Math.sin(w) / (2 * q), a0 = 1 + al; st.b0 = al / a0; st.b2 = -al / a0; st.a1 = -2 * Math.cos(w) / a0; st.a2 = (1 - al) / a0; }
  bq(st, x) { const y = st.b0 * x + st.b2 * st.x2 - st.a1 * st.y1 - st.a2 * st.y2; st.x2 = st.x1; st.x1 = x; st.y2 = st.y1; st.y1 = y; return y; }
  process(out, n) {
    const sr = this.sr, rpm = Math.max(300, this.rpm), load = this.load, rn = Math.min(1, rpm / this.maxRpm), sp = this.sport, M = this.muff;
    const fFire = rpm / 60 * this.cyl / 2;
    // the muffler and pipe body: three fixed resonances per car, a fourth that follows the firing frequency (the "note")
    this.setBP(this.R[0], M[0], 1.4); this.setBP(this.R[1], M[1], 2); this.setBP(this.R[2], M[2], 2.6); this.setBP(this.R[3], fFire * 2, 3 + sp * 3);
    this.setBP(this.R[4], 520 + rpm * .16 + load * 500, 1.1);                 // intake roar
    this.setBP(this.R[5], 2400 + this.boost * 5200, 9);                        // turbo whistle
    const bright = 1 - Math.exp(-2 * Math.PI * (380 + 2600 * load * (.5 + .5 * rn) + rpm * .22 + sp * 900) / sr);
    const mcut = 1 - Math.exp(-2 * Math.PI * 520 / sr), loopLP = 1 - Math.exp(-2 * Math.PI * (2600 + sp * 2500) / sr);
    const D1 = Math.max(24, Math.min(4000, Math.round(this.pipe * sr))), D2 = Math.max(48, Math.min(8000, Math.round(this.pipe * 2.7 * sr)));
    const overrun = this.on && load < .05 && rpm > this.maxRpm * .45;
    const crackle = overrun && !this.diesel ? (sp > .5 ? 22 : 3) / sr : 0;
    // turbo: spools with load and revs, with lag; lifting off a spooled turbo vents it through the blow-off valve
    const bTarget = this.turbo * Math.min(1, load * 1.3) * Math.min(1, rn * 1.6);
    if (this.turbo && this.lastLoad - load > .35 && this.boost > .35) { this.bov = this.boost * this.turbo; this.bovF = 1; }
    this.lastLoad += (load - this.lastLoad) * .5;
    const limiter = this.on && rn > .975 && load > .3;
    const target = this.on ? (.34 + load * .5 + rn * .28) : 0;
    for (let i = 0; i < n; i++) {
      this.gain += (target - this.gain) * .0006;
      this.boost += (bTarget - this.boost) * (bTarget > this.boost ? 1.6 : 6) / sr;
      if (limiter) { this.rlim += 14 / sr; if (this.rlim > 1) this.rlim -= 1; } else this.rlim = 0;
      // firing: one pulse per cylinder event, with cycle-to-cycle jitter (more at idle, less when loaded)
      this.ph += fFire / sr * this.jit;
      if (this.ph >= 1) {
        this.ph -= 1; this.cylN = (this.cylN + 1) % this.cyl;
        const idle = 1 - Math.min(1, rpm / 1600);
        this.jit = 1 + this.noise() * (.012 + .05 * idle) * (1 - load * .7);
        const misfire = (this.cut > 0) || (limiter && this.rlim < .5);
        this.pa = misfire ? 0 : (.28 + .72 * load + .12 * rn) * (1 + this.uneven[this.cylN]) * (1 + this.noise() * (.06 + .1 * idle));
        if (this.diesel) this.pa *= 1.15;
        this.pAge = 0; this.pTau = Math.min(.0042, .55 / fFire);
        this.tick = .5 + .5 * rn;
      }
      this.pAge += 1 / sr;
      const a = this.pAge, pulse = this.pa * (1 - Math.exp(-a / .00028)) * Math.exp(-a / this.pTau);
      let x = pulse + this.noise() * pulse * (.18 + this.diesel * .7);
      if (this.diesel && a < .0012) x += this.noise() * this.pa * this.diesel * .6;   // diesel knock
      if (crackle && Math.random() < crackle) this.pop = .8 + Math.random() * .9;
      if (this.pop > .01) { x += this.pop * this.noise() * (Math.random() < .5 ? 1 : .3); this.pop *= .985; }
      // exhaust: a header pipe and a longer tail pipe, each a delay line whose end reflects back, softened in the loop
      const r1 = this.d1[(this.i1 - D1 + 4096) & 4095], r2 = this.d2[(this.i2 - D2 + 8192) & 8191];
      this.l1 += (r1 - this.l1) * loopLP; this.l2 += (r2 - this.l2) * loopLP;
      const h = x - this.l1 * (.42 + sp * .14); this.d1[this.i1] = h; this.i1 = (this.i1 + 1) & 4095;
      const t2 = h + this.l2 * (.3 + sp * .1); this.d2[this.i2] = t2; this.i2 = (this.i2 + 1) & 8191;
      let y = t2 * .35 + this.bq(this.R[0], t2) * 2.2 + this.bq(this.R[1], t2) * 1.1 * (.5 + load) + this.bq(this.R[2], t2) * .5 * (.3 + load + sp * .5) + this.bq(this.R[3], t2) * (.9 + sp * .8);
      // intake: noise breathing with each firing, louder and higher with throttle and revs
      this.nb = this.noise() * (.4 + pulse * 2);
      y += this.bq(this.R[4], this.nb) * load * (.25 + rn * .55) * (1 + this.turbo * .3);
      // valvetrain and injectors: a fine tick on each event
      this.tick *= .9975; y += this.noise() * this.tick * .018 * (.4 + rn);
      // tone: open up with throttle, close down on overrun
      this.lo += (y - this.lo) * bright; this.lo2 += (this.lo - this.lo2) * bright; y = this.lo2;
      if (this.whine > 0) { this.wph += rpm * 2.4 / sr; if (this.wph > 1) this.wph -= 1; y += Math.sin(this.wph * 6.2832) * this.whine * .1 * rn * (.4 + load); }
      if (this.turbo) {
        y += this.bq(this.R[5], this.noise()) * this.boost * this.boost * .32;
        this.tph += (2400 + this.boost * 5200) / sr; if (this.tph > 1) this.tph -= 1; y += Math.sin(this.tph * 6.2832) * this.boost * this.boost * .025;
        if (this.bov > .005) { this.nb2 += (this.noise() - this.nb2) * (.25 + this.bovF * .6); y += (this.noise() - this.nb2) * this.bov * .5; this.bov *= .99984; this.bovF *= .9997; }
      }
      // cabin: the bass comes through the body, the rest is muffled
      this.mf += (y - this.mf) * mcut; y = y * (1 - this.muffle) + this.mf * this.muffle * 1.6;
      this.dc = y - this.dcx + .996 * this.dc; this.dcx = y; y = Math.tanh(this.dc * 1.25) * this.gain;
      out[i] = y * .3;
    }
    if (this.cut > 0) this.cut -= n / sr;
  }
}`;
const WORKLET = ENGINE_DSP + `
class EngineProc extends AudioWorkletProcessor {
  constructor() { super(); this.d = new EngineDSP(sampleRate); this.port.onmessage = e => { const m = e.data; if (m.cfg) this.d.cfg(m.cfg); else Object.assign(this.d, m); }; }
  process(i, o) { this.d.process(o[0][0], o[0][0].length); for (let c = 1; c < o[0].length; c++) o[0][c].set(o[0][0]); return true; }
}
registerProcessor('engine-proc', EngineProc);`;

// ---------------- radio stations ----------------
// background music: one track from Open Lo-Fi (CC0), music/sea-glass-evening.b64.txt, looped
export const TRACKS = [['sea-glass-evening', 'Sea Glass Evening']];   // one looping background track (Opus 40 kbps, ~1.3 MB)
export const STATIONS = [
  { id: 'bg', name: 'Background music', freq: '', kind: 'tracks' },
  { id: 'mine', name: 'Your music', freq: 'USB', kind: 'files' },
];
const WORDS = {
  arabic: [['Layali', 'Ya', 'Habibi', 'Ahwak', 'Ana', 'Albi', 'Shou', 'Bhebbak', 'Sahar', 'Nour'], ['el Bahr', 'el Leil', 'w Inta', 'Ya Amar', 'el Leil', 'rooftops', 'Ya Rouhi', 'Jamil']],
  lofi: [['rain on', 'late', 'quiet', 'slow', 'warm', 'blue', 'dusty', 'sleepy'], ['rooftops', 'balconies', 'tapes', 'coffee', 'tram lines', 'mornings', 'radiators', 'letters']],
  synth: [['Neon', 'Coastal', 'Midnight', 'Chrome', 'Electric', 'Crimson', 'Ocean'], ['Drive', 'Coastline', 'Run', 'Horizon', 'Pulse', 'Highway', 'Lights']],
  jazz: [['Blue', 'Autumn in', 'Gemmayze', 'Late night', 'Soft', 'Cedar'], ['Steps', 'Waltz', 'Stairs', 'Blues', 'Shuffle', 'Avenue']],
};
const ARTISTS = { arabic: ['Rima K.', 'Fadi & the Band', 'Nadine S.', 'Wael M.'], lofi: ['tape loop', 'cedarwood', 'mar mikhael kid', 'soft hands'], synth: ['RADIO 88', 'Night Shift', 'COASTLINE', 'Vector Bay'], jazz: ['Sami Trio', 'The Gemmayze Four', 'Karim Quartet', 'Lina Haddad'] };

const RADIO_TRIM = .42;   // the generated music is dense; keep it under the engine
const MUSIC_TRIM = .5;    // mastered tracks: full range, sitting under the engine
export const Sound = (function () {
  let ctx = null, verb, verbIn, rollG, rollF, gravG, gravF, gustG, gustF, master, engineBus, sfx, radioBus, radioOut, musicBus, noiseBuf, skidG, skidF, windG, windF, hornNodes = null, fanG;
  let eng = null, engMode = null, workletReady = null;
  const S = { master: .8, engine: .8, radio: .6 };
  const R = { urls: {}, tok: 0, tIdx: Math.floor(Math.random() * 10),  st: null, vol: .6, timer: null, step: 0, next: 0, song: null, files: [], fileIdx: 0, el: null, elSrc: null, onTrack: null };

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch (e) { return; }
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3.5; comp.attack.value = .004; comp.release.value = .2; comp.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = S.master * .8; master.connect(comp);
    engineBus = ctx.createGain(); engineBus.gain.value = S.engine; engineBus.connect(master);
    sfx = ctx.createGain(); sfx.gain.value = 1; sfx.connect(master);
    // the radio plays through little car speakers: no deep bass, a bit of mid presence
    radioBus = ctx.createGain(); radioBus.gain.value = S.radio * R.vol * RADIO_TRIM;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 70;
    const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2500; pk.gain.value = 2; pk.Q.value = .8;
    radioOut = ctx.createGain(); radioOut.gain.value = 1;
    radioBus.connect(hp); hp.connect(pk); pk.connect(radioOut); radioOut.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = S.radio * R.vol * MUSIC_TRIM; musicBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loopNoise = (type, f, q) => { const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; n.connect(fl); fl.connect(g); g.connect(sfx); n.start(); return [g, fl]; };
    // space: a short generated room (early reflections off walls and the road, a soft tail) fed from the engine and effects
    verb = ctx.createConvolver(); { const L = Math.round(ctx.sampleRate * 1.3), ir = ctx.createBuffer(2, L, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < L; i++) { const t = i / ctx.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.exp(-t / .32) * (t < .004 ? t / .004 : 1) * .5; }
        for (const [dt, a] of [[.011, .5], [.019, .38], [.029, .3], [.043, .22], [.061, .16]]) { const k = Math.round((dt + c * .0023) * ctx.sampleRate); d[k] += a; d[k + 1] -= a * .4; } }
      verb.buffer = ir; }
    verbIn = ctx.createGain(); verbIn.gain.value = .07; const verbOut = ctx.createGain(); verbOut.gain.value = .55; const vhp = ctx.createBiquadFilter(); vhp.type = 'highpass'; vhp.frequency.value = 160;
    engineBus.connect(verbIn); sfx.connect(verbIn); verbIn.connect(vhp); vhp.connect(verb); verb.connect(verbOut); verbOut.connect(master);
    [rollG, rollF] = loopNoise('bandpass', 420, .9); [gravG, gravF] = loopNoise('lowpass', 900, .6); [gustG, gustF] = loopNoise('bandpass', 900, 1.4);
    [skidG, skidF] = loopNoise('bandpass', 1150, 7); [windG, windF] = loopNoise('lowpass', 420, .7); [fanG] = loopNoise('lowpass', 900, .4);
    try {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      workletReady = ctx.audioWorklet ? ctx.audioWorklet.addModule(url).then(() => true, () => false) : Promise.resolve(false);
    } catch (e) { workletReady = Promise.resolve(false); }
  }

  // ---------- engine ----------
  let carCfg = { cyl: 4, sport: .3, whine: 0, pipe: .0028, diesel: 0, maxRpm: 6500, turbo: 0, muff: [110, 380, 1100], lope: .15 };
  function engineStart() {
    if (!ctx || eng || engMode === 'pending') return;
    engMode = 'pending';
    workletReady.then(ok => {
      const out = ctx.createGain(); out.gain.value = 1; out.connect(engineBus);
      if (ok) { const node = new AudioWorkletNode(ctx, 'engine-proc', { numberOfInputs: 0, outputChannelCount: [1] }); node.connect(out); node.port.postMessage({ cfg: carCfg }); eng = { node, out, send: m => node.port.postMessage(m) }; }
      else { // fallback: the same DSP in a ScriptProcessor
        const DSP = new Function(ENGINE_DSP + '; return EngineDSP;')(); const dsp = new DSP(ctx.sampleRate); dsp.cfg(carCfg);
        const sp = ctx.createScriptProcessor(1024, 0, 1); sp.onaudioprocess = e => dsp.process(e.outputBuffer.getChannelData(0), 1024); sp.connect(out);
        eng = { node: sp, out, send: m => { if (m.cfg) dsp.cfg(m.cfg); else Object.assign(dsp, m); } };
      }
      engMode = 'on';
    });
  }

  // ---------- radio: a small sequencer ----------
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);
  let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function env(g, t, a, peak, dcy, sus = 0) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(Math.max(.0001, sus || .0001), t + a + dcy); }
  function osc(type, f, t, dur, peak, dest, a = .005, dcy = null, detune = 0) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    env(g, t, a, peak, dcy ?? dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + a + (dcy ?? dur) + .05); return o;
  }
  function noiseHit(t, type, f, q, peak, dcy, dest) {
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain();
    env(g, t, .001, peak, dcy); n.connect(fl); fl.connect(g); g.connect(dest); n.start(t, Math.random() * 1.5); n.stop(t + dcy + .05);
  }
  const DR = {
    kick(t, v, d) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + .13); env(g, t, .002, v, .32); o.connect(g); g.connect(d); o.start(t); o.stop(t + .4); },
    snare(t, v, d) { noiseHit(t, 'highpass', 1400, .7, v * .7, .16, d); osc('triangle', 190, t, .08, v * .5, d); },
    clap(t, v, d) { for (const k of [0, .011, .022]) noiseHit(t + k, 'bandpass', 1300, 1.2, v * .55, .09, d); },
    hat(t, v, d, open) { noiseHit(t, 'highpass', 7500, .8, v * .3, open ? .22 : .035, d); },
    ride(t, v, d) { noiseHit(t, 'bandpass', 5200, .9, v * .2, .45, d); osc('square', 3150, t, .3, v * .015, d); },
    doum(t, v, d) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(78, t + .2); env(g, t, .003, v, .3); o.connect(g); g.connect(d); o.start(t); o.stop(t + .35); noiseHit(t, 'lowpass', 400, .7, v * .3, .06, d); },
    tek(t, v, d) { noiseHit(t, 'bandpass', 2700, 2.5, v * .6, .05, d); osc('sine', 820, t, .03, v * .2, d); },
    shaker(t, v, d) { noiseHit(t, 'highpass', 6000, .7, v * .12, .05, d); },
  };
  const INS = {
    bass(t, n, dur, v, d) { osc('triangle', hz(n), t, dur, v * .9, d, .01, dur * .9); const o = osc('sawtooth', hz(n), t, dur, v * .25, d, .01, dur * .5); void o; },
    sub(t, n, dur, v, d) { osc('sine', hz(n), t, dur, v, d, .01, dur * .95); },
    pluck(t, n, dur, v, d) { // oud-like: bright attack, fast filter fall, a small pitch scoop
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o2.type = 'triangle';
      o.frequency.setValueAtTime(hz(n) * 1.012, t); o.frequency.exponentialRampToValueAtTime(hz(n), t + .03); o2.frequency.setValueAtTime(hz(n), t);
      f.type = 'lowpass'; f.Q.value = 3; f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(500, t + .25);
      env(g, t, .002, v * .45, Math.min(.9, dur * 1.2)); o.connect(f); o2.connect(f); f.connect(g); g.connect(d); o.start(t); o2.start(t); o.stop(t + 1); o2.stop(t + 1);
    },
    epiano(t, n, dur, v, d) { // two-operator FM, a little like a Rhodes
      const c = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(); c.frequency.value = hz(n); m.frequency.value = hz(n);
      mg.gain.setValueAtTime(hz(n) * 1.4, t); mg.gain.exponentialRampToValueAtTime(hz(n) * .05, t + .6); m.connect(mg); mg.connect(c.frequency);
      env(g, t, .004, v * .28, dur * 1.1 + .3); c.connect(g); g.connect(d); c.start(t); m.start(t); c.stop(t + dur * 1.1 + .4); m.stop(t + dur * 1.1 + .4);
    },
    piano(t, n, dur, v, d) { osc('triangle', hz(n), t, dur, v * .25, d, .002, Math.min(1.5, dur + .4)); osc('sine', hz(n) * 2, t, dur, v * .08, d, .002, .4); },
    pad(t, n, dur, v, d) { for (const dt of [-9, 7]) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(n); o.detune.value = dt; f.type = 'lowpass'; f.frequency.value = 1400; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .07, t + .25); g.gain.setValueAtTime(v * .07, t + dur - .1); g.gain.linearRampToValueAtTime(0, t + dur + .3); o.connect(f); f.connect(g); g.connect(d); o.start(t); o.stop(t + dur + .4); } },
    saw(t, n, dur, v, d) { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(n); f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(700, t + dur); env(g, t, .004, v * .16, dur); o.connect(f); f.connect(g); g.connect(d); o.start(t); o.stop(t + dur + .1); },
    lead(t, n, dur, v, d) { const o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(n); lfo.frequency.value = 5.5; lg.gain.value = 6; lfo.connect(lg); lg.connect(o.detune); f.type = 'lowpass'; f.frequency.value = 2400; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .12, t + .03); g.gain.setValueAtTime(v * .12, t + dur * .8); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(f); f.connect(g); g.connect(d); o.start(t); lfo.start(t); o.stop(t + dur + .05); lfo.stop(t + dur + .05); },
    strings(t, n, dur, v, d) { const o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(n); lfo.frequency.value = 6; lg.gain.value = 9; lfo.connect(lg); lg.connect(o.detune); f.type = 'lowpass'; f.frequency.value = 2600; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * .08, t + .08); g.gain.setValueAtTime(v * .08, t + dur * .85); g.gain.linearRampToValueAtTime(0, t + dur + .1); o.connect(f); f.connect(g); g.connect(d); o.start(t); lfo.start(t); o.stop(t + dur + .15); lfo.stop(t + dur + .15); },
  };
  // chords from scale degrees
  function chord(st, deg, size = 4) { const sc = st.scale, out = []; for (let k = 0; k < size; k++) { const i = deg + k * 2; out.push(st.root + sc[i % 7] + 12 * Math.floor(i / 7)); } return out; }
  function newSong(st) {
    seed = (Math.random() * 2147483646 + 1) | 0;
    const W = WORDS[st.kind], title = W[0][Math.floor(rnd() * W[0].length)] + ' ' + W[1][Math.floor(rnd() * W[1].length)];
    const artist = ARTISTS[st.kind][Math.floor(rnd() * ARTISTS[st.kind].length)];
    // a melody motif for the verse and one for the chorus, re-used with small changes
    const motif = () => Array.from({ length: 16 }, (_, i) => (rnd() < (i % 4 === 0 ? .9 : .45)) ? Math.floor(rnd() * 5) - 1 + (i % 8 === 0 ? 0 : 0) : null);
    const bars = 48 + Math.floor(rnd() * 3) * 8;
    return { title, artist, verse: motif(), chorus: motif(), bars, bpm: st.bpm * (.96 + rnd() * .08), root: st.root + [0, 0, 2, -2, 3][Math.floor(rnd() * 5)] };
  }
  function scheduleStep(st, song, step, t, sixteenth) {
    const d = radioBus, bar = Math.floor(step / 16), s = step % 16, beat = s % 4 === 0;
    const sect = bar < 4 ? 'intro' : bar >= song.bars - 4 ? 'outro' : (Math.floor((bar - 4) / 8) % 2 ? 'chorus' : 'verse');
    const P = st.prog, pl = P.reduce((a, c) => a + c[1], 0); let pb = bar % pl, deg = 0; for (const [dg, len] of P) { if (pb < len) { deg = dg; break; } pb -= len; }
    const stx = { ...st, root: song.root }, ch = chord(stx, deg), full = sect === 'verse' || sect === 'chorus', loud = sect === 'chorus' ? 1 : .8;
    const sw = st.swing && s % 2 === 1 ? st.swing * sixteenth * 2 : 0; t += sw;
    const mel = (sect === 'chorus' ? song.chorus : song.verse)[s];
    const melNote = off => { const i = deg + 2 + off + 7; return song.root + 12 + st.scale[((i % 7) + 7) % 7] + 12 * Math.floor(i / 7) - 12; };
    if (st.kind === 'arabic') {
      // maqsum: doum tek - tek doum - tek -
      if ([0, 7, 10].includes(s) && sect !== 'intro') DR.doum(t, .7, d);
      if ([3, 6, 12, 14].includes(s)) DR.tek(t, sect === 'intro' ? .3 : .6, d);
      if (s % 2 === 0 && full) DR.shaker(t, .5, d);
      if (s === 0 && full) DR.kick(t, .5, d);
      if ([0, 7, 10].includes(s) && sect !== 'intro') INS.bass(t, ch[0] - 24, sixteenth * 3, .5, d);
      if (s === 0) INS.strings(t, ch[0], sixteenth * 16, sect === 'intro' ? .5 : .6, d), INS.strings(t, ch[2], sixteenth * 16, .45, d);
      if (mel !== null && sect !== 'intro' && sect !== 'outro') { INS.pluck(t, melNote(mel), sixteenth * 2, loud, d); if (rnd() < .2) INS.pluck(t + sixteenth * .4, melNote(mel + 1), sixteenth, .5, d); }
    } else if (st.kind === 'lofi') {
      if ((s === 0 || s === 10) && sect !== 'intro') DR.kick(t, .55, d);
      if ((s === 4 || s === 12) && sect !== 'intro') DR.snare(t, .35, d);
      if (s % 2 === 0) DR.hat(t, .35, d);
      if (s === 0) for (const n of ch) INS.epiano(t + Math.random() * .02, n, sixteenth * 14, .7, d);
      if (s === 0 || s === 10) INS.sub(t, ch[0] - 24, sixteenth * 5, .5, d);
      if (mel !== null && sect === 'chorus' && s % 2 === 0) INS.epiano(t, melNote(mel) + 12, sixteenth * 2, .4, d);
    } else if (st.kind === 'synth') {
      if (beat && sect !== 'intro') DR.kick(t, .7, d);
      if ((s === 4 || s === 12) && sect !== 'intro') { DR.snare(t, .5, d); DR.clap(t, .3, d); }
      if (s % 2 === 1 && full) DR.hat(t, .35, d, s === 14);
      INS.saw(t, ch[s % 3] + (s % 6 < 3 ? 12 : 0), sixteenth * .9, .55, d);           // 16th arpeggio
      if (s % 2 === 0 && sect !== 'intro') INS.bass(t, ch[0] - 24 + (s % 4 ? 12 : 0), sixteenth * 1.6, .55, d);
      if (s === 0) INS.pad(t, ch[0], sixteenth * 16, .7, d), INS.pad(t, ch[1], sixteenth * 16, .6, d), INS.pad(t, ch[2], sixteenth * 16, .6, d);
      if (mel !== null && sect === 'chorus' && s % 2 === 0) INS.lead(t, melNote(mel) + 12, sixteenth * 2.5, .8, d);
    } else if (st.kind === 'jazz') {
      if (s % 4 === 0 || (s % 4 === 3 && rnd() < .5)) DR.ride(t, s % 4 === 0 ? .6 : .35, d);
      if (s === 4 || s === 12) DR.hat(t, .3, d);
      if (s === 0 && rnd() < .3) DR.kick(t, .25, d);
      if (s % 4 === 0) { const walk = [ch[0], ch[1], ch[2], ch[1] + (rnd() < .5 ? 1 : -1)][s / 4]; INS.bass(t, walk - 24, sixteenth * 3.6, .55, d); }
      if ((s === 2 || s === 9) && rnd() < .8) for (const n of ch.slice(1)) INS.piano(t, n, sixteenth * 2, .6, d);
      if (mel !== null && sect === 'chorus') INS.piano(t, melNote(mel) + 12, sixteenth * 2, .7, d);
    }
    if (st.kind === 'lofi' && s === 0) noiseHit(t, 'bandpass', 3000, .5, .02, sixteenth * 16, d); // vinyl hiss
  }
  function tick() {
    const st = R.st; if (!st || !ctx) return;
    if (!R.song) { R.song = newSong(st); R.step = 0; R.next = Math.max(R.next, ctx.currentTime + .1); if (R.onTrack) R.onTrack(st, R.song); }
    const six = 60 / R.song.bpm / 4;
    while (R.next < ctx.currentTime + .25) {
      scheduleStep(st, R.song, R.step, R.next, six); R.next += six; R.step++;
      if (R.step >= R.song.bars * 16) { R.song = null; R.next += .9; return; }   // a short gap, then the next song
    }
  }
  function stopRadio() {
    if (R.timer) clearInterval(R.timer); R.timer = null; R.song = null;
    if (R.el) { R.el.pause(); }
    if (ctx) { radioOut.gain.cancelScheduledValues(ctx.currentTime); radioOut.gain.setTargetAtTime(0, ctx.currentTime, .05); }
  }
  function el() {
    if (!R.el) { R.el = new Audio(); R.elSrc = ctx.createMediaElementSource(R.el); R.elSrc.connect(musicBus); R.el.addEventListener('ended', () => { if (!R.st) return; if (R.st.kind === 'files') playFile(R.fileIdx + 1); else if (R.st.kind === 'tracks') playTrack(R.tIdx + 1); }); }
    return R.el;
  }
  // tracks are fetched when first needed (and the next one while the current plays), then kept as blob URLs
  const trackURL = i => { const k = TRACKS[i][0]; if (!R.urls[k]) R.urls[k] = fetch('music/' + k + '.b64.txt').then(r => r.text()).then(t => { const b = atob(t.trim()), u = new Uint8Array(b.length); for (let n = 0; n < b.length; n++) u[n] = b.charCodeAt(n); return URL.createObjectURL(new Blob([u], { type: 'audio/webm' })); }); return R.urls[k]; };
  function playTrack(i) {
    const n = TRACKS.length; R.tIdx = ((i % n) + n) % n; const my = ++R.tok, idx = R.tIdx;
    trackURL(idx).then(url => { if (my !== R.tok || !R.st || R.st.kind !== 'tracks') return; const e = el(); e.src = url; e.play().catch(() => {}); if (R.onTrack) R.onTrack(R.st, { title: TRACKS[idx][1], artist: 'Open Lo-Fi' }); trackURL((idx + 1) % n); }).catch(() => {});
  }
  function playFile(i) {
    if (!R.files.length) return false;
    R.fileIdx = (i + R.files.length) % R.files.length; el();
    const f = R.files[R.fileIdx]; R.el.src = f.url; R.el.play().catch(() => {});
    if (R.onTrack) R.onTrack(R.st, { title: f.name, artist: `track ${R.fileIdx + 1} of ${R.files.length}` });
    return true;
  }

  return {
    get ctx() { return ctx; }, get bus() { return sfx; },
    S, init, STATIONS,
    get ready() { return !!ctx; },
    get station() { return R.st; },
    get song() { return R.song; },
    set onTrack(f) { R.onTrack = f; },
    setVolumes(m, e, r) { S.master = m; S.engine = e; S.radio = r; if (ctx) { master.gain.value = m * .8; engineBus.gain.value = e; radioBus.gain.value = r * R.vol * RADIO_TRIM; musicBus.gain.value = r * R.vol * MUSIC_TRIM; } },
    car(spec) { // engine character per car
      const k = spec.key;
      const P = {
        sedan: { sport: .22, pipe: .0029, turbo: .55, muff: [105, 360, 1050], lope: .12 },
        hatch: { sport: .5, pipe: .0025, turbo: .85, muff: [125, 420, 1250], lope: .12 },
        sport: { sport: 1, pipe: .0017, turbo: 0, muff: [150, 540, 1650], lope: .1 },
        suv: { sport: .45, pipe: .0036, turbo: 0, muff: [82, 265, 840], lope: .34 },
        pickup: { sport: .2, pipe: .0042, turbo: 1, muff: [92, 300, 900], lope: .15, diesel: .8 },
        hyper: { sport: 1, pipe: .0016, turbo: .75, muff: [160, 600, 1800], lope: .08, whine: .55 },
      }[k] || { sport: .3, pipe: .0029, turbo: 0, muff: [110, 380, 1100], lope: .15 };
      carCfg = { cyl: spec.cyl, maxRpm: spec.maxRpm, diesel: 0, whine: 0, ...P };
      if (eng) eng.send({ cfg: carCfg });
    },
    set cyl(n) { carCfg.cyl = n; if (eng) eng.send({ cfg: carCfg }); },
    engine(rpm, load, on) {
      if (!ctx) return;
      if (on && !eng) engineStart();
      if (eng) eng.send({ rpm, load: Math.max(0, Math.min(1, load)), on: on ? 1 : 0 });
    },
    engineStop() { if (eng) eng.send({ on: 0 }); },
    crank(success) {
      init(); if (!ctx) return;
      const t = ctx.currentTime, dur = success ? .85 : 1.35;
      // starter motor whirr plus compression pulses
      const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(190, t + dur);
      lp.type = 'bandpass'; lp.frequency.value = 900; lp.Q.value = 1.5; const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 7.5; lg.gain.value = .05; lfo.connect(lg); lg.connect(g.gain);
      g.gain.setValueAtTime(.06, t); g.gain.setValueAtTime(.06, t + dur - .1); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(lp); lp.connect(g); g.connect(sfx); o.start(t); lfo.start(t); o.stop(t + dur + .05); lfo.stop(t + dur + .05);
      for (let k = 0; k < dur * 7.5; k++) { const tt = t + k / 7.5; const c = ctx.createOscillator(), cg = ctx.createGain(); c.frequency.setValueAtTime(60, tt); c.frequency.exponentialRampToValueAtTime(35, tt + .1); env(cg, tt, .005, .12, .1); c.connect(cg); cg.connect(sfx); c.start(tt); c.stop(tt + .15); }
    },
    horn(on) {
      init(); if (!ctx) return;
      if (on && !hornNodes) {
        const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(.1, ctx.currentTime, .01); const lp = ctx.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 1000; lp.Q.value = .6;
        const a = ctx.createOscillator(), b = ctx.createOscillator(); a.type = b.type = 'sawtooth'; a.frequency.value = 415; b.frequency.value = 494;
        const sh = ctx.createWaveShaper(), cv = new Float32Array(256); for (let i = 0; i < 256; i++) cv[i] = Math.tanh((i / 128 - 1) * 3); sh.curve = cv;
        a.connect(sh); b.connect(sh); sh.connect(lp); lp.connect(g); g.connect(sfx); a.start(); b.start(); hornNodes = { a, b, g };
      } else if (!on && hornNodes) { const h = hornNodes; hornNodes = null; h.g.gain.setTargetAtTime(0, ctx.currentTime, .02); setTimeout(() => { h.a.stop(); h.b.stop(); }, 150); }
    },
    tick(hi) { if (!ctx) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = hi ? 2400 : 1700; g.gain.setValueAtTime(.04, t); g.gain.exponentialRampToValueAtTime(.0001, t + .03); o.connect(g); g.connect(sfx); o.start(t); o.stop(t + .04); },
    click() { this.bell(1760, .05, .05); },
    // a soft two-partial bell for menus and rewards (the old square-wave beeps sounded like a cheap toy)
    bell(f, d = .2, v = .08, when = 0) { if (!ctx) return; const t = ctx.currentTime + when;
      for (const [m, a] of [[1, 1], [2.76, .28], [5.4, .08]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + d * (m === 1 ? 2.2 : 1)); o.connect(g); g.connect(sfx); o.start(t); o.stop(t + d * 2.3 + .05); } },
    beep() { this.bell(880, .18, .07); },
    chime() { this.bell(1046, .3, .07); this.bell(784, .4, .07, .18); },
    crash(strength) {
      if (!ctx) return; const t = ctx.currentTime, v = Math.min(1, strength / 16);
      // body thump
      const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(32, t + .28); env(og, t, .002, .35 + v * .5, .35); o.connect(og); og.connect(sfx); o.start(t); o.stop(t + .4);
      // crumpling metal: noise through a few random resonances
      for (let k = 0; k < 4; k++) noiseHit(t + k * .012 * Math.random(), 'bandpass', 380 + Math.random() * 2400, 3 + Math.random() * 6, (.25 + v * .45) * (1 - k * .15), .12 + v * .35 + Math.random() * .1, sfx);
      noiseHit(t, 'lowpass', 1200, .7, .3 + v * .4, .2 + v * .3, sfx);
      // glass on hard hits
      if (strength > 11) for (let k = 0; k < 9; k++) { const tt = t + .03 + Math.random() * .35; osc('sine', 2800 + Math.random() * 4200, tt, .1, .03 + Math.random() * .03, sfx, .001, .08 + Math.random() * .12); }
    },
    skid(v) { if (!skidG) return; const t = ctx.currentTime; skidG.gain.setTargetAtTime(v * .08, t, .06); skidF.frequency.setTargetAtTime(950 + v * 450 + Math.sin(t * 13) * 40, t, .05); },
    wind(speed, inside) { if (!windG) return; const t = ctx.currentTime, k = inside ? .35 : 1, g = .7 + .3 * Math.sin(t * .9) * Math.sin(t * 2.3 + 1);
      windG.gain.setTargetAtTime(Math.min(.09, speed * speed / 36000) * k, t, .25); windF.frequency.setTargetAtTime(280 + speed * 13, t, .3);
      gustG.gain.setTargetAtTime(Math.min(.035, speed * speed / 90000) * g * k, t, .3); gustF.frequency.setTargetAtTime(900 + speed * 22 * g, t, .4); },
    fan(level) { if (fanG) fanG.gain.setTargetAtTime(level * .012, ctx.currentTime, .2); },
    thunder(dist) {
      if (!ctx) return; const t = ctx.currentTime, n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220 / dist + 60; const g = ctx.createGain();
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.9 / dist, t + .08); g.gain.exponentialRampToValueAtTime(.3 / dist, t + .6); g.gain.exponentialRampToValueAtTime(.0001, t + 3.5);
      n.connect(lp); lp.connect(g); g.connect(sfx); n.start(t); n.stop(t + 3.6);
    },
    rain(v) { if (!ctx) return; if (!this._rain) { const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1200; const g = ctx.createGain(); g.gain.value = 0; n.connect(f); f.connect(g); g.connect(sfx); n.start(); this._rain = g; } this._rain.gain.setTargetAtTime(v * .09, ctx.currentTime, .4); },
    scrape(v) { if (!ctx) return; if (!this._scr) { const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 4; const g = ctx.createGain(); g.gain.value = 0; n.connect(f); f.connect(g); g.connect(sfx); n.start(); this._scr = g; } this._scr.gain.setTargetAtTime(v * .22, ctx.currentTime, .03); },
    shift() { if (!ctx) return; const t = ctx.currentTime; noiseHit(t, 'bandpass', 600, 2, .05, .06, sfx); const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + .08); g.gain.setValueAtTime(.08, t); g.gain.exponentialRampToValueAtTime(.0001, t + .1); o.connect(g); g.connect(sfx); o.start(t); o.stop(t + .12); },
    // tyres on the road: a broadband roar that rises with speed on asphalt, a crunching rumble on gravel and grass
    roll(speed, surface, inside) {
      if (!rollG) return; const t = ctx.currentTime, k = inside ? .45 : 1, v = Math.min(1, speed / 45);
      rollG.gain.setTargetAtTime(surface === 'road' ? v * v * .11 * k : 0, t, .15); rollF.frequency.setTargetAtTime(240 + speed * 11, t, .2);
      gravG.gain.setTargetAtTime(surface === 'road' ? 0 : Math.min(.16, speed / 120) * (.55 + Math.random() * .9) * k, t, .03); gravF.frequency.setTargetAtTime(500 + speed * 18 + Math.random() * 400, t, .03);
    },
    // a suspension hit: a thud through the body, a rattle of loose trim on the big ones
    bump(strength) {
      if (!ctx || strength < .15) return; const t = ctx.currentTime, v = Math.min(1, strength);
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(34, t + .18); env(g, t, .003, .25 + v * .45, .22); o.connect(g); g.connect(sfx); o.start(t); o.stop(t + .3);
      noiseHit(t, 'lowpass', 500, .7, .12 + v * .25, .12, sfx);
      if (v > .5) for (let k = 0; k < 5; k++) noiseHit(t + .02 + Math.random() * .12, 'bandpass', 1800 + Math.random() * 2500, 6, .03 + v * .03, .04, sfx);
    },
    // how much room the sound has: open road, between houses (more slap-back), or inside the car (none)
    space(k) { if (verbIn) verbIn.gain.setTargetAtTime(k, ctx.currentTime, .4); },
    // race music takes over: the background track fades out for the race and back in after
    duckMusic(d) { if (!ctx) return; const t = ctx.currentTime; musicBus.gain.cancelScheduledValues(t); musicBus.gain.setTargetAtTime(d ? 0 : S.radio * R.vol * MUSIC_TRIM, t, d ? .4 : 1.2); },
    shiftCut(up) { if (eng && up) eng.send({ cut: .085 }); },
    muffle(inside) { if (eng && this._mu !== inside) { this._mu = inside; eng.send({ muffle: inside ? .55 : 0 }); } },
    // ---- radio ----
    radio(st, vol = .6) {
      init(); if (!ctx) return;
      stopRadio(); R.tok++; R.vol = vol; radioBus.gain.value = S.radio * vol * RADIO_TRIM; musicBus.gain.value = S.radio * vol * MUSIC_TRIM;
      if (!st) { R.st = null; return; }
      R.st = st; radioOut.gain.cancelScheduledValues(ctx.currentTime); radioOut.gain.setTargetAtTime(1, ctx.currentTime, .05);
      if (st.kind === 'tracks') { playTrack(R.tIdx); return; }
      if (st.kind === 'files') { if (!playFile(R.fileIdx)) { if (R.onTrack) R.onTrack(st, { title: 'No songs yet', artist: 'Add your own music in Menu > Sound' }); } return; }
      R.next = ctx.currentTime + .1; R.song = null; tick(); R.timer = setInterval(tick, 40);
    },
    addFiles(list) {
      init(); for (const f of list) if (/^audio\//.test(f.type) || /\.(mp3|m4a|aac|ogg|oga|wav|flac|opus|webm)$/i.test(f.name)) R.files.push({ name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) });
      return R.files.length;
    },
    get files() { return R.files; },
    skipTrack(dir = 1) { if (!R.st) return; if (R.st.kind === 'tracks') playTrack(R.tIdx + dir); else if (R.st.kind === 'files') playFile(R.fileIdx + dir); else { R.song = null; R.next = ctx.currentTime + .15; } },
  };
})();
