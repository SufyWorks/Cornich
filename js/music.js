// Race music, made live with the Web Audio API: a driving synthwave track at 126 bpm, A minor (Am F C G).
// It builds during the countdown (pad and filtered hats), drops on GO (kick, bass, snare), and opens up for the
// final checkpoints (arpeggio, brighter filter). It ends on a chord hit at the finish. Nothing is downloaded.
export function makeMusic(Sound) {
  let ctx = null, out = null, timer = null, step = 0, next = 0, level = 0, lift = 0, on = false, filt = null;
  const BPM = 126, S16 = 60 / BPM / 4;
  const CH = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];            // Am F C G (midi)
  const BASS = [45, 41, 36, 43], hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const env = (g, t, a, d, v) => { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0008, t + a + d); };
  let noise = null;
  function boot() {
    if (ctx) return true; ctx = Sound.ctx; if (!ctx) return false;
    out = ctx.createGain(); out.gain.value = 0; filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 900; filt.Q.value = .7;
    filt.connect(out); out.connect(Sound.bus || ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  const kick = t => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + .12); env(g, t, .002, .28, .9); o.connect(g); g.connect(out); o.start(t); o.stop(t + .35); };
  const hit = (t, type, f, dur, v, q = 1) => { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; b.type = type; b.frequency.value = f; b.Q.value = q; env(g, t, .001, dur, v); s.connect(b); b.connect(g); g.connect(filt); s.start(t, Math.random() * .5); s.stop(t + dur + .05); };
  const tone = (t, type, m, dur, v, dest = filt, det = 0) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = hz(m); o.detune.value = det; env(g, t, .005, dur, v); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + .05); };
  const pad = (t, chord, dur, v) => { for (const m of chord) for (const det of [-9, 9]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * .3); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(g); g.connect(filt); o.start(t); o.stop(t + dur + .05); } };
  function schedule() {
    while (next < ctx.currentTime + .15) {
      const t = next, s = step % 16, bar = Math.floor(step / 16) % 4, ch = CH[bar];
      if (s === 0) pad(t, ch, S16 * 16, .028 + .012 * lift);
      if (level >= 1) { if (s % 4 === 0) kick(t); if (s === 4 || s === 12) hit(t, 'bandpass', 1800, .16, .5, .8);
        if (s % 2 === 0) tone(t, 'sawtooth', BASS[bar] + (s % 4 === 2 ? 12 : 0), S16 * 1.6, .16); }
      if (s % 2 === 1 || level >= 1) hit(t, 'highpass', 7000, s % 4 === 2 ? .09 : .035, level >= 1 ? .14 : .08);
      if (level >= 2) tone(t, 'square', ch[s % 3] + 12 + (s >= 8 ? 12 : 0), S16 * .9, .045 + .02 * lift);
      next += S16; step++;
    }
  }
  const api = {
    // 0: countdown (pad and hats), 1: racing, 2: the closing stretch
    start() { if (!boot()) return; if (on) return; on = true; Sound.duckMusic && Sound.duckMusic(true); level = 0; lift = 0; step = 0; next = ctx.currentTime + .05; out.gain.setTargetAtTime(.32, ctx.currentTime, .4); filt.frequency.setTargetAtTime(700, ctx.currentTime, .2); timer = setInterval(schedule, 40); },
    set(l) { if (!on) return; level = l; filt.frequency.setTargetAtTime(l >= 2 ? 5200 : l >= 1 ? 2600 : 700, ctx.currentTime, .3); if (l >= 2) lift = 1; },
    stop(sting) { if (!on) return; on = false; Sound.duckMusic && Sound.duckMusic(false); clearInterval(timer); const t = ctx.currentTime; out.gain.setTargetAtTime(0, t + (sting ? .9 : .05), sting ? .5 : .15);
      if (sting) { filt.frequency.setTargetAtTime(6000, t, .05); kick(t + .02); for (const m of [57, 60, 64, 69, 72]) tone(t + .02, 'sawtooth', m, 1.6, .05, filt, (Math.random() - .5) * 14); hit(t + .02, 'highpass', 5000, .9, .22, .5); } },
    get playing() { return on; },
  };
  return api;
}
