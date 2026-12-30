// Recorded sound effects (CC0: Kenney, OpenGameArt, Freesound/FSD50K), layered on top of the synthesised engine:
// crashes in three weights with breaking glass on hard hits, tyre squeal, a real horn, car doors, footsteps on stone
// and grass, splashes, a whoosh for teleports, and ambience that follows where you are and when: traffic downtown by
// day, waves and gulls on the seafront, birds in the parks and hills, crickets at night, rain and thunder in storms.
const THREE_clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function makeSFX(Sound) {
  let raw = null, buf = {}, ready = false, decoding = false, ctx = null, out = null;
  const loops = {};
  fetch('sfx/pack.b64.txt').then(r => r.text()).then(t => { raw = JSON.parse(t); }).catch(() => {});
  function boot() {
    if (ready || decoding || !raw) return ready;
    ctx = Sound.ctx; if (!ctx) return false;
    decoding = true; out = ctx.createGain(); out.gain.value = .9; out.connect(Sound.bus || ctx.destination);
    const names = Object.keys(raw); let left = names.length;
    for (const k of names) {
      const bin = atob(raw[k]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      ctx.decodeAudioData(u.buffer).then(b => { buf[k] = b; }).catch(() => {}).finally(() => { if (--left === 0) { ready = true; decoding = false; } });
    }
    return false;
  }
  function play(name, vol = 1, rate = 1, delay = 0, pan = 0) {
    if (!boot() || !buf[name]) return null;
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf[name]; s.playbackRate.value = rate; g.gain.value = vol;
    s.connect(g); if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(out); } else g.connect(out); s.start(ctx.currentTime + delay); return s;
  }
  // the body of a crash: a low thud you feel more than hear, plus a short burst of filtered noise (the crunch)
  function thump(vol, pan = 0, low = 60) {
    if (!boot()) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    o.type = 'sine'; o.frequency.setValueAtTime(low * 1.8, t); o.frequency.exponentialRampToValueAtTime(low * .55, t + .35); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + .5);
    o.connect(g); if (p) { p.pan.value = pan * .5; g.connect(p); p.connect(out); } else g.connect(out); o.start(t); o.stop(t + .55);
    const n = ctx.createBufferSource(), nb = ctx.createBuffer(1, ctx.sampleRate * .3, ctx.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const f = ctx.createBiquadFilter(), ng = ctx.createGain(); f.type = 'lowpass'; f.frequency.value = 900; ng.gain.value = vol * .7; n.buffer = nb; n.connect(f); f.connect(ng); if (p) ng.connect(p); else ng.connect(out); n.start(t);
  }
  const any = (prefix, n) => prefix + Math.floor(Math.random() * n);
  // a looping layer whose level is steered every frame
  function loop(name, level, rate = 1, start = 0, end = 0) {
    if (!boot() || !buf[name]) return;
    let L = loops[name];
    if (!L) { if (level < .002) return; const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf[name]; s.loop = true; if (end) { s.loopStart = start; s.loopEnd = end; } g.gain.value = 0; s.connect(g); g.connect(out); s.start(0, start); L = loops[name] = { s, g }; }
    L.g.gain.setTargetAtTime(level, ctx.currentTime, .12); L.s.playbackRate.setTargetAtTime(rate, ctx.currentTime, .1);
  }
  let birdT = 3, gullT = 4, stepAcc = 0, lastSea = false;
  return {
    get ready() { return boot(); },
    // kJ: the energy the crash absorbed. Light knocks are a dull thunk, big ones layer a crunch, a low thud, tearing metal
    // and, if the glass went, breaking glass and shards tinkling down afterwards. Panned to the side that was hit.
    crash(kJ, o = {}) {
      const pan = o.pan || 0, rate = THREE_clamp(1.08 - ((o.heavy || 1300) - 1200) / 4500, .8, 1.12), v = x => Math.min(1, x);
      if (kJ < 6) { play(any('metalL', 2), v(.22 + kJ * .05), rate * (.95 + Math.random() * .1), 0, pan); thump(.12 + kJ * .02, pan, 70); }
      else if (kJ < 25) { play(any('metalM', 2), v(.35 + kJ * .02), rate * (.92 + Math.random() * .12), 0, pan); play(any('metalL', 2), .35, rate, .02, pan); thump(.3 + kJ * .01, pan, 60); }
      else if (kJ < 70) { play('crash' + (1 + Math.floor(Math.random() * 2)), v(.55 + kJ * .005), rate * (.9 + Math.random() * .12), 0, pan); play(any('metalH', 3), .55, rate, .015, pan); thump(.55, pan, 52); }
      else { play('crash1', 1, rate * .9, 0, pan); play('crash2', .8, rate * .82, .05, pan); play(any('metalH', 3), .75, rate * .9, .02, pan); play(any('metalM', 2), .6, rate * .8, .12, pan); thump(.85, pan, 45); }
      if (o.car) play(any('metalM', 2), v(.25 + kJ * .006), rate * 1.05, .025, -pan * .5);
      if (o.glass) { play(any('glassH', 2), v(.55 + kJ * .004), 1, .02, pan); for (let i = 0; i < 3; i++) play('glassM0', .18 - i * .04, 1.25 + Math.random() * .4, .25 + i * .18 + Math.random() * .1, pan * .7); }
      return;
    },
    scrape(level) { loop('metalL0', level * .45, .55 + level * .45); },
    crashOld(imp) {
      if (imp < 2.5) return;
      if (imp > 9) { play('crash' + (1 + Math.floor(Math.random() * 2)), Math.min(1, .45 + imp / 30), .92 + Math.random() * .16); play(any('metalH', 3), .6); }
      else if (imp > 5) { play(any('metalH', 3), Math.min(1, .35 + imp / 14), .9 + Math.random() * .2); play(any('metalM', 2), .4); }
      else play(any('metalL', 2), .25 + imp / 12, .95 + Math.random() * .1);
      if (imp > 11) play(any('glassH', 2), Math.min(1, .3 + imp / 30), 1, .03); else if (imp > 7 && Math.random() < .4) play('glassM0', .3, 1, .02);
    },
    skid(v, surface) { loop('skid2', Math.min(.55, v * .55) * (surface === 'road' ? 1 : .25), .9 + v * .25, .1, 1.0); },
    horn(on) { if (on) loop('horn', .55, 1, .06, .42); else if (loops.horn) loops.horn.g.gain.setTargetAtTime(0, ctx.currentTime, .03); },
    door(open) { play(open ? 'doorOpen' : 'doorClose', .55, .95 + Math.random() * .1); },
    splash() { play(Math.random() < .5 ? 'splash1' : 'splash3', .8); },
    whoosh() { play('whoosh', .55, .9); },
    thunder(dist) { play('thunder', Math.max(.2, 1 - dist / 3000), .85 + Math.random() * .2, Math.min(4, dist / 900)); },
    start() { play('start', .5); },
    // footsteps: a step every so many metres walked, on stone or grass
    walk(dist, running, grass) { stepAcc += dist; const L = running ? 1.25 : .78; if (stepAcc > L) { stepAcc = 0; play(any(grass ? 'stepG' : 'stepC', 3), running ? .5 : .32, .95 + Math.random() * .1); } },
    // the world around you
    ambience(dt, w) {
      if (!boot()) return;
      const day = 1 - w.night;
      loop('traffic1', .22 * w.urban * (.35 + .65 * day) * (1 - w.inside * .6));
      loop('wave1', .42 * w.sea * (1 - w.inside * .7), 1);
      loop('crickets', .18 * w.night * (1 - w.urban * .7) * (1 - w.rain) * (1 - w.inside * .7));
      loop('rain', .5 * w.rain * (1 - w.inside * .4));
      loop('wind', Math.min(.35, .05 + w.wind * .3) * (1 - w.inside * .8), .9 + w.wind * .3);
      gullT -= dt; if (gullT < 0) { gullT = 5 + Math.random() * 9; if (w.sea > .2 && day > .5) play(Math.random() < .5 ? 'gull1' : 'gull3', .3 * w.sea, .95 + Math.random() * .1); }
      birdT -= dt; if (birdT < 0) { birdT = 4 + Math.random() * 8; if (w.green > .3 && day > .6 && w.rain < .2) play(Math.random() < .5 ? 'bird1' : 'bird2', .22 * w.green * (1 - w.inside * .7)); }
      if (w.inSea && !lastSea) this.splash(); lastSea = w.inSea;
    },
  };
}
