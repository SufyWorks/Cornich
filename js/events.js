// Things to do: time trials on the long roads, a hill climb up the mountain, delivery jobs across town, speed traps,
// stunt ramps and hidden tokens. Best times, top speeds, longest jumps and tokens found are saved with the profile,
// and everything pays.
import * as THREE from 'three';
import { heightAt, landDist } from './terrain.js';
import { roadDist } from './roads.js';
import { addRamp, surfaceH, solidAt } from './data.js';
import { bodyGeo, STYLES } from './traffic.js';

const rng = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(9001);
const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return (m ? m + ':' + (s < 10 ? '0' : '') : '') + s.toFixed(2); };
const money = n => '$' + Math.round(n).toLocaleString('en-US');

const CSS = `
#ev{position:fixed;inset:0;pointer-events:none;z-index:6;font-family:var(--font)}
#evTimer{position:absolute;left:50%;top:104px;transform:translateX(-50%);display:none;align-items:stretch;gap:2px}
#evTimer>div{background:var(--panel);padding:var(--s1) var(--s3);display:grid;align-content:center}
#evTimer .n{font:400 var(--t1)/1 var(--font);color:var(--grey)}
#evTimer .v{font:800 var(--t5)/1.1 var(--font);font-variant-numeric:tabular-nums}
#evTimer .name{background:var(--yellow);color:#000;font:900 var(--t3)/1 var(--font);font-style:italic;padding:var(--s1) var(--s3);display:flex;align-items:center;clip-path:polygon(0 0,100% 0,calc(100% - var(--cut)) 100%,0 100%)}
#evTimer .d.up{color:var(--led-r)} #evTimer .d.down{color:var(--led-g)}
#evCount{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%) skewX(-8deg);font:900 var(--t8)/1 var(--font);font-style:italic;text-shadow:0 4px 30px rgba(0,0,0,.6);opacity:0;transition:opacity .15s}
#evCard{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,90vw);background:var(--panel);padding:var(--s4);display:none;pointer-events:auto}
#evCard h2{margin:0 0 var(--s1);font:900 var(--t6)/1 var(--font);font-style:italic;transform:skewX(-8deg);transform-origin:left}
#evCard .rows{display:grid;grid-template-columns:1fr auto;gap:var(--s1) var(--s3);margin:var(--s3) 0;font-size:var(--t3)}
#evCard .rows b{font-variant-numeric:tabular-nums;text-align:right}
#evCard .medal{display:inline-block;padding:2px var(--s1);font-weight:800;color:#000}
#evCard button{height:44px;padding:0 var(--s3);border:0;background:var(--yellow);color:#000;font:800 var(--t3) var(--font)}
#evStart{position:absolute;left:50%;bottom:120px;transform:translateX(-50%);background:var(--panel);padding:var(--s2) var(--s3);display:none;min-width:320px}
#evStart h3{margin:0;font:900 var(--t4)/1.1 var(--font);font-style:italic} #evStart p{margin:4px 0 0;font-size:var(--t2);color:var(--grey)}
#evStart .k{margin-top:var(--s1);font-weight:700;font-size:var(--t2)}
#evToast{position:absolute;left:50%;top:22%;transform:translateX(-50%);background:var(--panel);padding:var(--s2) var(--s4);text-align:center;opacity:0;transition:opacity .3s}
#evToast b{display:block;font:900 var(--t5)/1.1 var(--font);font-style:italic} #evToast span{font-size:var(--t2);color:var(--grey)}
#evLights{position:absolute;left:50%;top:30%;transform:translateX(-50%);display:none;gap:10px;padding:12px 16px;background:var(--panel)}
#evLights i{width:34px;height:34px;border-radius:50%;background:#2a0b0b;box-shadow:inset 0 0 0 3px #111}
#evLights i.on{background:#ff2a1a;box-shadow:0 0 22px #ff2a1a,inset 0 0 0 3px #300}
#evLights.go i{background:#2fe05a;box-shadow:0 0 26px #2fe05a,inset 0 0 0 3px #031}
#evSplit{position:absolute;left:50%;top:178px;transform:translateX(-50%) skewX(-8deg);font:900 var(--t6)/1 var(--font);font-style:italic;font-variant-numeric:tabular-nums;text-shadow:0 2px 16px rgba(0,0,0,.6);opacity:0;transition:opacity .25s}
#evSplit.good{color:var(--led-g)} #evSplit.bad{color:var(--led-r)}
#evTab{position:absolute;left:var(--s2);top:96px;width:300px;pointer-events:auto;background:var(--panel);max-height:calc(100vh - 360px);display:flex;flex-direction:column}
#evTab .hd{display:grid;grid-template-columns:1fr auto auto;align-items:center;gap:2px var(--s1);width:100%;border:0;background:none;text-align:left;padding:var(--s1) var(--s2);cursor:pointer}
#evTab .hd b{font:900 var(--t3)/1 var(--font);font-style:italic} #evTab .hd span{grid-column:1;grid-row:2;font-size:var(--t1);color:var(--grey)} #evTab .hd i{font-style:normal;font-size:var(--t4);grid-row:1/3;grid-column:2} #evTab .hd kbd{grid-row:1/3;grid-column:3}
#evTab .list{overflow:auto;padding:0 var(--s2) var(--s2)}
#evTab .ev{padding:var(--s1) 0;border-top:1px solid rgba(255,255,255,.08)} #evTab .ev.on{box-shadow:inset 3px 0 0 var(--yellow);padding-left:var(--s1)}
#evTab .ev .t{display:flex;gap:var(--s1);align-items:center} #evTab .ev .t b{font-size:var(--t2)} #evTab em{font-style:normal;font-size:11px;font-weight:800;color:#000;padding:1px 6px}
#evTab .ev .m{font-size:var(--t1);color:var(--grey);font-variant-numeric:tabular-nums;margin:2px 0 6px}
#evTab .b{display:flex;gap:4px;flex-wrap:wrap} #evTab .b button{height:28px;padding:0 var(--s1);border:0;background:var(--panel-2);font-weight:700;font-size:var(--t1);cursor:pointer} #evTab .b button:hover{background:var(--yellow);color:#000}
#evTab .sum{display:grid;grid-template-columns:1fr auto;gap:2px var(--s2);font-size:var(--t1);margin:var(--s1) 0;padding-top:var(--s1);border-top:1px solid rgba(255,255,255,.08)} #evTab .sum b{text-align:right;font-variant-numeric:tabular-nums}
#evFlash{position:absolute;inset:0;background:#fff;opacity:0;transition:opacity .4s}
.evPin{position:absolute;transform:translate(-50%,-100%);text-align:center;white-space:nowrap}
.evPin b{display:inline-block;padding:2px var(--s1);background:#000;font-weight:700;font-size:var(--t2);box-shadow:inset 4px 0 0 var(--yellow)}
.evPin.job b{box-shadow:inset 4px 0 0 var(--led-b)} .evPin small{display:block;font-size:var(--t1);color:var(--grey)} .evPin i{display:block;width:2px;height:16px;margin:0 auto;background:var(--yellow)}
`;
const MEDAL = { gold: ['Gold', '#ffd60a'], silver: ['Silver', '#d9dde0'], bronze: ['Bronze', '#d39a5c'], none: ['Finished', '#ffffff'] };

export function makeEvents(ctx) {
  const { scene, R, camera } = ctx, P = ctx.profile();
  P.ev = P.ev || {}; P.ev.best = P.ev.best || {}; P.ev.tokens = P.ev.tokens || []; P.ev.traps = P.ev.traps || {}; P.ev.jumps = P.ev.jumps || {}; P.ev.done = P.ev.done || {};
  const save = () => ctx.save();
  const root = document.createElement('div'); root.id = 'ev'; root.innerHTML = `<style>${CSS}</style><div id="evTimer"><span class="name"></span><div><span class="n">Time</span><span class="v t">0.00</span></div><div><span class="n">Checkpoint</span><span class="v c">0/0</span></div><div><span class="n">Best</span><span class="v d">–</span></div></div>
    <div id="evCount"></div><div id="evLights"><i></i><i></i><i></i><i></i><i></i></div><div id="evSplit"></div><div id="evStart"></div><div id="evToast"><b></b><span></span></div><div id="evFlash"></div><div id="evCard"></div><div id="evPins"></div>`;
  document.body.appendChild(root);
  const $ = s => root.querySelector(s), group = new THREE.Group(); scene.add(group);
  const toast = (big, small, t = 2.6) => { const e = $('#evToast'); e.querySelector('b').textContent = big; e.querySelector('span').textContent = small || ''; e.style.opacity = 1; clearTimeout(toast.h); toast.h = setTimeout(() => e.style.opacity = 0, t * 1000); };
  const flash = () => { const f = $('#evFlash'); f.style.transition = 'none'; f.style.opacity = .55; requestAnimationFrame(() => { f.style.transition = 'opacity .5s'; f.style.opacity = 0; }); };
  const pay = (n, why) => { P.cash += n; save(); ctx.onCash && ctx.onCash(n, why); };

  // ---------- shared visuals ----------
  const glow = (c, o = .9) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
  const beamGeo = new THREE.CylinderGeometry(2.2, 2.2, 140, 20, 1, true).translate(0, 70, 0), ringGeo = new THREE.TorusGeometry(1, .09, 8, 48);
  const startMarker = (x, z, y, col) => { const g = new THREE.Group(); const b = new THREE.Mesh(beamGeo, glow(col, .16)); b.renderOrder = 3; const r = new THREE.Mesh(new THREE.RingGeometry(6.5, 7.5, 48), glow(col, .85)); r.rotation.x = -Math.PI / 2; r.position.y = .25;
    g.add(b, r); g.position.set(x, y, z); group.add(g); return g; };

  // ---------- routes from the road network ----------
  const roadPts = (r, a, b, step = 6) => { const C = r.C, n = C.length, o = []; const i0 = Math.floor(n * a), i1 = Math.floor(n * b), d = i1 > i0 ? 1 : -1; for (let i = i0; d > 0 ? i <= i1 : i >= i1; i += d * Math.max(1, Math.round(step / 2))) o.push({ x: C[i].x, z: C[i].z, h: C[i].h }); return o; };
  const longest = (type, k = 0) => R.roads.filter(r => r.C && r.type === type).sort((p, q) => q.C.length - p.C.length)[k];
  const routeDefs = [];
  const add = (id, name, desc, pts, avgGold) => { if (!pts || pts.length < 10) return; let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const cps = []; let acc = 0; for (let i = 1; i < pts.length; i++) { acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); if (acc > 140 || i === pts.length - 1) { acc = 0; cps.push(pts[i]); } }
    const gold = L / (avgGold / 3.6); routeDefs.push({ lane: id === 'climb' ? 1.8 : id === 'hwy' ? 3.8 : 3.4, id, name, desc, start: pts[0], dir: pts[3], cps, pts, L, target: { gold, silver: gold * 1.18, bronze: gold * 1.4 } }); };
  { const b = longest('blvd', 0), b2 = longest('blvd', 1), mtn = R.roads.find(r => r.C && r.e && r.e.name === 'mountain'), hwy = R.roads.find(r => r.C && r.type === 'hwy'), b3 = longest('blvd', 4);
    if (b) add('east', 'East Boulevard', 'A flat-out run down the eastern boulevard', roadPts(b, .02, .98), 118);
    if (b2) add('coast', 'Coast Run', 'Along the west coast, sea on one side', roadPts(b2, .98, .02), 112);
    if (mtn) { const C = mtn.C; let top = 0; for (let i = 0; i < C.length; i++) if (C[i].h > C[top].h) top = i; add('climb', 'Mountain Hill Climb', 'From the foot of the mountain to the top, every hairpin', roadPts(mtn, 0, top / C.length), 78); }
    if (hwy) add('hwy', 'Highway Sprint', 'Three kilometres of viaduct, as fast as you dare', roadPts(hwy, .02, .47, 10), 175);
    if (b3) add('sea', 'Seafront Dash', 'A short blast past the palms and the beach clubs', roadPts(b3, .02, .98), 105); }
  for (const r of routeDefs) r.marker = startMarker(r.start.x, r.start.z, r.start.h, 0xffd60a);

  // ---------- checkpoint gates (one shared set, shown during a run) ----------
  const gateMat = glow(0xffd60a, .85), nextMat = glow(0xffffff, .35), gates = [];
  for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(ringGeo, i ? nextMat : gateMat); m.visible = false; group.add(m); gates.push(m); }
  const finishMat = glow(0x2fe05a, .9);
  let run = null;
  const placeGate = (m, p, q, rad) => { m.position.set(p.x, p.h + rad * .55, p.z); m.scale.setScalar(rad); m.rotation.set(0, Math.atan2(q.x - p.x, q.z - p.z), 0); m.visible = true; };
  const showGates = () => { const d = run.def, k = run.k; for (let i = 0; i < 2; i++) { const p = d.cps[k + i]; if (!p) { gates[i].visible = false; continue; } const prev = d.cps[k + i - 1] || d.start;
      placeGate(gates[i], p, { x: p.x + (p.x - prev.x), z: p.z + (p.z - prev.z) }, 9.5); gates[i].material = i === 0 ? (k + i === d.cps.length - 1 ? finishMat : gateMat) : nextMat; } };
  const timerEl = $('#evTimer');
  // ---------- the racing line: distance along the route, and how fast it can be taken at each point ----------
  const prep = d => {
    if (d.prof) return d.prof; const pts = d.pts, n = pts.length, s = new Float32Array(n), v = new Float32Array(n);
    for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 2)], b = pts[i], c = pts[Math.min(n - 1, i + 2)]; const a1 = Math.atan2(b.x - a.x, b.z - a.z), a2 = Math.atan2(c.x - b.x, c.z - b.z), da = Math.abs(Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1))), ds = Math.max(1, Math.hypot(c.x - a.x, c.z - a.z));
      const R = da > 1e-4 ? ds / da : 1e4; v[i] = Math.min(62, Math.sqrt(10 * R)); }
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * 8 * (s[i + 1] - s[i])));          // brake for what's coming
    v[0] = 0; for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] * v[i - 1] + 2 * 5 * (s[i] - s[i - 1])));     // accelerate out
    let T = 0; for (let i = 1; i < n; i++) T += (s[i] - s[i - 1]) / Math.max(1, (v[i] + v[i - 1]) / 2);
    return d.prof = { s, v, T, L: s[n - 1] };
  };
  const along = (d, sv, off, out) => { const pr = d.prof, pts = d.pts, n = pts.length; let i = 0;
    if (sv <= 0) { const a = pts[0], b = pts[1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, fx = (b.x - a.x) / l, fz = (b.z - a.z) / l; out.x = a.x + fx * sv - fz * off; out.z = a.z + fz * sv + fx * off; out.h = a.h; out.yaw = Math.atan2(fx, fz); out.i = 0; return out; }
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pr.s[m] <= sv) lo = m; else hi = m; } i = lo;
    const a = pts[i], b = pts[Math.min(n - 1, i + 1)], f = Math.min(1, (sv - pr.s[i]) / ((pr.s[i + 1] - pr.s[i]) || 1)), l = Math.hypot(b.x - a.x, b.z - a.z) || 1, fx = (b.x - a.x) / l, fz = (b.z - a.z) / l;
    out.x = a.x + (b.x - a.x) * f - fz * off; out.z = a.z + (b.z - a.z) * f + fx * off; out.h = a.h + (b.h - a.h) * f; out.yaw = Math.atan2(fx, fz); out.i = i; out.v = pr.v[i] + (pr.v[Math.min(n - 1, i + 1)] - pr.v[i]) * f; return out; };
  const nearestS = (d, x, z, hint) => { const pts = d.pts, pr = d.prof; let best = 1e9, bi = hint; for (let i = Math.max(0, hint - 15); i < Math.min(pts.length, hint + 40); i++) { const q = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2; if (q < best) { best = q; bi = i; } } return { s: pr.s[bi], i: bi }; };
  // ---------- rival cars and the ghost ----------
  const RIVALS = [{ name: 'Karim', paint: 0xc81e2a, style: 'sedan', f: 1.04 }, { name: 'Lina', paint: 0xf2f2ef, style: 'hatch', f: 1.13 }, { name: 'Omar', paint: 0x1f4fa8, style: 'sedan', f: 1.24 }];
  const rivalMesh = RIVALS.map(r => { const m = new THREE.Mesh(bodyGeo(STYLES[r.style]), new THREE.MeshStandardMaterial({ vertexColors: true, color: r.paint, roughness: .25, metalness: .45 })); m.castShadow = true; m.visible = false; group.add(m);
    const lt = new THREE.Mesh(new THREE.BoxGeometry(1.4, .1, .06), glow(0xff2020, .9)); lt.position.set(0, .82, -STYLES[r.style].L / 2 - .02); m.add(lt); return m; });
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x66e0ff, transparent: true, opacity: .32, depthWrite: false }), ghost = new THREE.Mesh(bodyGeo(STYLES.hatch), ghostMat); ghost.visible = false; ghost.renderOrder = 4; group.add(ghost);
  const obstacles = [], T0 = {};
  const lanesFor = d => d.id === 'climb' ? [-1.5, 1.5, 0] : d.id === 'hwy' ? [3, 6, 9] : [2.2, 5.4, 3.8];
  const fireworks = (x, y, z) => { const cols = [[1, .85, .2], [1, .3, .3], [.4, .8, 1], [.6, 1, .5], [1, .5, 1]]; for (let k = 0; k < 7; k++) setTimeout(() => { if (!ctx.fx) return; const c = cols[k % cols.length], bx = x + (Math.random() - .5) * 30, by = y + 25 + Math.random() * 20, bz = z + (Math.random() - .5) * 30;
      for (let i = 0; i < 70; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.28, r = Math.sqrt(1 - u * u), sp = 9 + Math.random() * 5; ctx.fx.sparks.emit(bx, by, bz, Math.cos(a) * r * sp, u * sp, Math.sin(a) * r * sp, 1.4 + Math.random() * .6, .35, -.1, c[0], c[1], c[2], 1, .96, 4); }
      ctx.sfx && ctx.sfx('pop'); }, k * 330); };
  const burst = (p, col) => { if (!ctx.fx) return; for (let i = 0; i < 46; i++) { const a = i / 46 * 6.28, r = 9.5; ctx.fx.sparks.emit(p.x + Math.cos(a) * r * .1, p.h + 5 + Math.sin(a) * r * .55, p.z, Math.cos(a) * 6, Math.sin(a) * 6 + 2, (Math.random() - .5) * 3, .7, .22, -.1, col[0], col[1], col[2], 1, .97, 3); } };

  const startRun = (def, mode = 'race') => {
    if (card.close) card.close();   // a results card from the last run never sits over the new one
    if (job) endJob(false); if (run) endRun(false);
    prep(def); const car = ctx.car(), lanes = lanesFor(def), me = def.id === 'climb' ? 1.5 : def.lane || 3.4;
    const S = along(def, 0, me, {}); car.place(S.x, S.z, S.yaw, S.h); car.vel.set(0, 0, 0); if (car.w) car.w.set(0, 0, 0); if (car.setMode) car.setMode('D');
    const k0 = def.prof.T / (def.target.gold * 1);   // rivals' pace relative to the racing line, calibrated to the gold time
    run = { def, mode, t: 0, k: 0, state: 'count', count: 3.6, off: 0, si: 0, rec: [], recT: 0, splits: [], pos: 1,
      rivals: mode === 'race' ? RIVALS.map((r, i) => ({ ...r, i, s: [22, 15, 8][i], lane: lanes[i], lat: lanes[i], v: 0, k: k0 / r.f, hitT: 0, done: 0, ob: { x: 0, z: 0, y: 0, yaw: 0, hw: .92, hl: 2.3, mass: 1450, vel: { x: 0, z: 0 } } })) : [] };
    const gh = P.ev.ghost && P.ev.ghost[def.id]; run.ghost = mode === 'trial' && gh ? gh : null;
    ctx.freeze(true); showGates(); def.marker.visible = false; ctx.traffic && ctx.traffic(.25);
    timerEl.style.display = 'flex'; timerEl.querySelector('.name').textContent = def.name + (mode === 'race' ? '' : ' · Time trial'); ctx.snapCamera && ctx.snapCamera();
    $('#evLights').style.display = 'flex'; $('#evLights').className = ''; ctx.music && ctx.music.start(); ctx.onRun && ctx.onRun(true); renderTab();
  };
  const endRun = finished => {
    const d = run.def, R = run; ctx.freeze(false); for (const g of gates) g.visible = false; d.marker.visible = true; timerEl.style.display = 'none'; $('#evSplit').style.opacity = 0; $('#evLights').style.display = 'none';
    for (const m of rivalMesh) m.visible = false; ghost.visible = false; obstacles.length = 0; ctx.traffic && ctx.traffic(1); ctx.music && ctx.music.stop(finished); ctx.onRun && ctx.onRun(false);
    if (finished) {
      const t = R.t, best = P.ev.best[d.id], medal = t <= d.target.gold ? 'gold' : t <= d.target.silver ? 'silver' : t <= d.target.bronze ? 'bronze' : 'none', nb = !best || t < best;
      const first = !P.ev.done[d.id], posPay = [5000, 2500, 1200, 500][R.pos - 1], payout = (R.mode === 'race' ? posPay : ({ gold: 4000, silver: 2500, bronze: 1500, none: 600 })[medal]) * (first ? 2 : 1);
      if (nb) { P.ev.best[d.id] = t; P.ev.splits = P.ev.splits || {}; P.ev.splits[d.id] = R.splits; P.ev.ghost = P.ev.ghost || {}; P.ev.ghost[d.id] = { t, p: R.rec }; }
      P.ev.done[d.id] = Math.max(P.ev.done[d.id] || 0, ({ gold: 3, silver: 2, bronze: 1, none: .5 })[medal]); if (R.mode === 'race' && R.pos === 1) P.ev.wins = (P.ev.wins || 0) + 1; pay(payout, d.name);
      const [mn, mc] = MEDAL[medal], car = ctx.car(), fin = d.cps[d.cps.length - 1];
      fireworks(fin.x, fin.h, fin.z);
      const rows = R.mode === 'race' ? [['Position', `<span class="medal" style="background:${R.pos === 1 ? '#ffd60a' : R.pos === 2 ? '#d9dde0' : R.pos === 3 ? '#d39a5c' : '#fff'}">${['1st', '2nd', '3rd', '4th'][R.pos - 1]}</span>`], ['Time', fmt(t)], ['Best', nb ? 'New best' : fmt(best)], ['Medal time', `<span class="medal" style="background:${mc}">${mn}</span>`]]
        : [['Time', fmt(t)], ['Result', `<span class="medal" style="background:${mc}">${mn}</span>`], ['Best', nb ? 'New best' : fmt(best)], ['Gold time', fmt(d.target.gold)]];
      rows.push(['Top speed', Math.round(R.top || 0) + ' km/h'], ['Damage', Math.round(car.damage * 100) + '%'], ['Paid', money(payout) + (first ? ' (first finish x2)' : '')]);
      card(R.mode === 'race' ? (R.pos === 1 ? 'You win' : d.name) : d.name, rows); ctx.sfx && ctx.sfx('finish');
    }
    run = null; renderTab();
  };
  const card = (title, rows) => { const c = $('#evCard'); c.innerHTML = `<h2>${title}</h2><div class="rows">${rows.map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('')}</div><button>Carry on <kbd>Enter</kbd></button>`; c.style.display = 'block';
    if (card.close) card.close();
    const close = card.close = () => { c.style.display = 'none'; removeEventListener('keydown', onk, true); card.close = null; }, onk = e => { if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyG') { e.preventDefault(); e.stopPropagation(); close(); } };
    c.querySelector('button').onclick = close; addEventListener('keydown', onk, true); };
  const showSplit = (txt, good) => { const s = $('#evSplit'); s.textContent = txt; s.className = good === undefined ? '' : good ? 'good' : 'bad'; s.style.opacity = 1; clearTimeout(showSplit.h); showSplit.h = setTimeout(() => s.style.opacity = 0, 2200); };
  // per frame, while a run is on
  const PS = {};
  const tickRun = (dt, car, onFoot, x, z, kmh) => {
    const d = run.def, R = run;
    if (R.state === 'count') { const before = R.count; R.count -= dt; const lit = Math.min(5, Math.floor((3.6 - R.count) / .55)), L = $('#evLights'); L.querySelectorAll('i').forEach((el, i) => el.classList.toggle('on', i < lit));
      if (Math.floor((3.6 - before) / .55) !== Math.floor((3.6 - R.count) / .55) && lit <= 5 && R.count > 0) ctx.sfx && ctx.sfx('beep');
      if (R.count <= 0) { R.state = 'go'; ctx.freeze(false); L.className = 'go'; ctx.sfx && ctx.sfx('go'); ctx.music && ctx.music.set(1); setTimeout(() => { if (L) L.style.display = 'none'; }, 900); } }
    else {
      R.t += dt; R.top = Math.max(R.top || 0, kmh); const p = d.cps[R.k];
      R.recT += dt; if (R.recT > .1) { R.recT = 0; R.rec.push([Math.round(x * 10) / 10, Math.round(car.pos.y * 10) / 10, Math.round(z * 10) / 10, Math.round(car.yaw * 100) / 100]); }
      if (Math.hypot(p.x - x, p.z - z) < 13) {
        R.splits[R.k] = R.t; const bs = P.ev.splits && P.ev.splits[d.id] && P.ev.splits[d.id][R.k];
        burst(p, R.k === d.cps.length - 1 ? [.3, 1, .4] : [1, .84, .1]); ctx.sfx && ctx.sfx('cp');
        if (R.mode === 'race') showSplit(['1st', '2nd', '3rd', '4th'][R.pos - 1] + (bs ? `  ${R.t - bs >= 0 ? '+' : '−'}${Math.abs(R.t - bs).toFixed(2)}` : ''), R.pos === 1);
        else if (bs) showSplit(`${R.t - bs >= 0 ? '+' : '−'}${Math.abs(R.t - bs).toFixed(2)}`, R.t - bs < 0); else showSplit(fmt(R.t));
        R.k++; if (R.k >= d.cps.length - 3) ctx.music && ctx.music.set(2);
        if (R.k >= d.cps.length) { endRun(true); return; } showGates(); }
      const dist = Math.hypot(p.x - x, p.z - z); R.off = dist > 220 ? R.off + dt : 0; if (R.off > 6 || car.dead) { toast(car.dead ? 'Wrecked' : 'Off route', 'Run cancelled'); endRun(false); return; }
      if (onFoot) { endRun(false); return; }
    }
    // where the player is along the route, and the rivals
    const me = nearestS(d, x, z, R.si); R.si = me.i; const mys = R.state === 'count' ? 0 : me.s;
    obstacles.length = 0; let ahead = 0;
    R.rivals.forEach((rv, i) => {
      const m = rivalMesh[i];
      if (R.state !== 'count' && !rv.done) {
        along(d, Math.max(0, rv.s), rv.lat, PS); const gap = rv.s - mys;
        const rubber = gap > 60 ? .9 : gap < -60 ? 1.08 : 1;                                     // a little rubber band keeps it close
        let target = Math.max(4, (PS.v || 30) * rv.k * rubber); if (rv.hitT > 0) { rv.hitT -= dt; target *= .45; }
        // pull out to overtake the player when close behind
        const dxp = x - PS.x, dzp = z - PS.z, alongP = dxp * Math.sin(PS.yaw) + dzp * Math.cos(PS.yaw), sideP = dxp * Math.cos(PS.yaw) - dzp * Math.sin(PS.yaw);
        // racecraft: pull out to pass you when close behind, and leave a car's width when side by side
        const halfW = d.id === 'climb' ? 3 : d.id === 'hwy' ? 7 : 8.5, myLat = rv.lat - sideP;
        let want = rv.lane;
        if (alongP > -6 && alongP < 16 && Math.abs(sideP) < 2.7) want = myLat + (sideP > 0 ? -2.7 : 2.7);
        want = Math.max(-halfW + 1.2, Math.min(halfW - 1.2, want)); if (Math.abs(want - myLat) < 2.5) want = myLat + (want >= myLat ? 2.7 : -2.7);
        rv.lat += (want - rv.lat) * Math.min(1, dt * (Math.abs(sideP) < 2.7 && Math.abs(alongP) < 8 ? 3 : 1.5));
        if (alongP > 2 && alongP < 9 && Math.abs(sideP) < 1.9) target = Math.min(target, Math.hypot(car.vel.x, car.vel.z) * .9);
        // never drive into you: side by side it keeps a gap, behind it waits
        if (Math.abs(alongP) < 5.2 && Math.abs(sideP) < 2.05) { const push = (2.05 - Math.abs(sideP)) * (sideP > 0 ? -1 : 1); rv.lat += push; if (alongP > 0) target = Math.min(target, Math.hypot(car.vel.x, car.vel.z) * .85); }
        rv.v += Math.max(-9 * dt, Math.min(5.5 * dt, target - rv.v)); rv.s += rv.v * dt;
        if (rv.s >= d.prof.L) { rv.done = R.t; rv.v = 0; }
      }
      along(d, rv.s, rv.lat, PS); m.position.set(PS.x, PS.h + .02, PS.z); m.rotation.set(0, PS.yaw, 0); m.visible = true;
      const o = rv.ob; o.x = PS.x; o.z = PS.z; o.y = PS.h; o.yaw = PS.yaw; o.vel.x = Math.sin(PS.yaw) * rv.v; o.vel.z = Math.cos(PS.yaw) * rv.v; obstacles.push(o);
      if (o.hit) { const dv = o.dv || { x: 0, z: 0 }, fx = Math.sin(PS.yaw), fz = Math.cos(PS.yaw); rv.v = Math.max(0, rv.v + (dv.x * fx + dv.z * fz)); rv.lat += (dv.x * fz - dv.z * fx) * .25; o.hit = 0; rv.hitT = .8; o.dv = null; o.dw = 0; }   // shoved by the real impulse
      if (rv.done ? true : rv.s > mys) ahead++;
    });
    if (R.rivals.length) { R.pos = 1 + ahead; timerEl.querySelector('.d').textContent = `${R.pos}/4`; timerEl.querySelectorAll('.n')[2].textContent = 'Position'; }
    else { const b = P.ev.best[d.id]; timerEl.querySelector('.d').textContent = b ? fmt(b) : '–'; timerEl.querySelectorAll('.n')[2].textContent = 'Best'; }
    // ghost of the best run
    if (R.ghost && R.state !== 'count') { const G = R.ghost.p, f = R.t / .1, i = Math.floor(f); if (i < G.length - 1) { const a = G[i], b = G[i + 1], u = f - i; ghost.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - .35, a[2] + (b[2] - a[2]) * u); ghost.rotation.set(0, a[3] + Math.atan2(Math.sin(b[3] - a[3]), Math.cos(b[3] - a[3])) * u, 0); ghost.visible = true; } else ghost.visible = false; }
    timerEl.querySelector('.t').textContent = fmt(R.t); timerEl.querySelector('.c').textContent = `${R.k}/${d.cps.length}`;
  };
  // ---------- the events tab: every event, your best, medals, and a button to go there ----------
  const tab = document.createElement('div'); tab.id = 'evTab'; root.appendChild(tab);
  const medalChip = id => { const m = P.ev.done[id] || 0; return m >= 3 ? '<em style="background:#ffd60a">Gold</em>' : m >= 2 ? '<em style="background:#d9dde0">Silver</em>' : m >= 1 ? '<em style="background:#d39a5c">Bronze</em>' : m ? '<em style="background:#fff">Done</em>' : ''; };
  const renderTab = () => {
    const open = !!P.ev.tabOpen, best = id => P.ev.best[id] ? fmt(P.ev.best[id]) : '–';
    const topTrap = Math.max(0, ...Object.values(P.ev.traps || {})), topJump = Math.max(0, ...Object.values(P.ev.jumps || {}));
    tab.className = open ? 'open' : '';
    tab.innerHTML = `<button class="hd" data-a="toggle" aria-expanded="${open}"><b>Events</b><span>${routeDefs.length} races · ${P.ev.tokens.length}/${tokens.length} tokens</span><i>${open ? '–' : '+'}</i><kbd>L</kbd></button>
      ${open ? `<div class="list">${routeDefs.map(d => `<div class="ev${run && run.def === d ? ' on' : ''}"><div class="t"><b>${d.name}</b>${medalChip(d.id)}</div><div class="m">${(d.L / 1000).toFixed(1)} km · best ${best(d.id)} · gold ${fmt(d.target.gold)}</div>
        <div class="b"><button data-a="race" data-id="${d.id}">Race</button><button data-a="trial" data-id="${d.id}">Time trial${P.ev.ghost && P.ev.ghost[d.id] ? ' + ghost' : ''}</button><button data-a="go" data-id="${d.id}">Go there</button></div></div>`).join('')}
        <div class="sum"><span>Race wins</span><b>${P.ev.wins || 0}</b><span>Deliveries</span><b>${P.ev.jobs || 0}</b><span>Top speed trap</span><b>${Math.round(topTrap)} km/h</b><span>Longest jump</span><b>${topJump.toFixed(1)} m</b></div>
        <div class="b"><button data-a="job">${job ? 'Cancel delivery job' : 'New delivery job'}</button>${run ? '<button data-a="quit">Quit the run</button>' : ''}</div></div>` : ''}`;
  };
  tab.addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a, d = routeDefs.find(r => r.id === b.dataset.id);
    if (a === 'toggle') { P.ev.tabOpen = !P.ev.tabOpen; save(); }
    else if (a === 'race' || a === 'trial') ctx.fade(() => startRun(d, a), d.name);
    else if (a === 'go') ctx.fade(() => { prep(d); const S = along(d, -14, d.id === 'climb' ? 1.5 : d.lane || 3.4, {}), car = ctx.car(); car.place(S.x, S.z, S.yaw, S.h); car.vel.set(0, 0, 0); }, d.name);
    else if (a === 'job') { if (job) endJob(false, ''); else newJob(); } else if (a === 'quit' && run) { endRun(false); toast('Run cancelled', ''); }
    renderTab(); b.blur(); });
  // ---------- delivery jobs ----------
  let job = null;
  const jobSpots = []; for (const r of R.roads) if (r.C && (r.type === 'street' || r.type === 'blvd')) for (let i = 10; i < r.C.length - 10; i += 40) { const c = r.C[i], k = ctx.district(c.x, c.z); if (k !== 'villa') jobSpots.push({ x: c.x, z: c.z, h: c.h, k }); }
  const ITEMS = ['a box of manakish', 'flowers for a wedding', 'a crate of oranges', 'a late passport', 'a cake', 'spare parts', 'a parcel marked fragile', 'a client in a hurry'];
  const jobMarker = startMarker(0, 0, 0, 0x2f7bff); jobMarker.visible = false;
  const newJob = () => {
    if (run) return; const car = ctx.car(); const near = jobSpots.filter(s => { const d = Math.hypot(s.x - car.pos.x, s.z - car.pos.z); return d > 120 && d < 600; });
    const a = near[Math.floor(rng() * near.length)]; if (!a) { toast('No jobs here', 'Drive into the city'); return; }
    const far = jobSpots.filter(s => { const d = Math.hypot(s.x - a.x, s.z - a.z); return d > 700 && d < 1800 && s.k !== a.k; }); const b = far[Math.floor(rng() * far.length)] || jobSpots[Math.floor(rng() * jobSpots.length)];
    job = { a, b, item: ITEMS[Math.floor(rng() * ITEMS.length)], stage: 'pickup', t: 0, limit: 0, dmg0: 0 };
    jobMarker.position.set(a.x, a.h, a.z); jobMarker.visible = true; toast('New job', `Pick up ${job.item} (blue marker)`, 3.5);
  };
  const endJob = (ok, why) => {
    jobMarker.visible = false; timerEl.style.display = 'none';
    if (ok) { const car = ctx.car(), late = Math.max(0, job.t - job.limit), dmg = Math.max(0, car.damage - job.dmg0), base = 700 + Math.hypot(job.b.x - job.a.x, job.b.z - job.a.z) * 1.1, pay_ = Math.round((base * (1 - Math.min(.6, late / 60)) * (1 - Math.min(.8, dmg * 2))) / 10) * 10;
      P.ev.jobs = (P.ev.jobs || 0) + 1; pay(pay_, 'Delivery'); card('Delivered', [['Cargo', job.item], ['Time', fmt(job.t) + (late ? ' (late)' : '')], ['Damage', Math.round(dmg * 100) + '%'], ['Paid', money(pay_)], ['Jobs done', P.ev.jobs]]); }
    else if (why) toast('Job cancelled', why);
    job = null;
  };

  // ---------- speed traps on the long straights ----------
  const traps = []; {
    const cand = []; for (const r of R.roads) { if (!r.C || r.C.length < 60 || !['blvd', 'hwy', 'country'].includes(r.type)) continue; for (let i = 20; i < r.C.length - 20; i += 15) { const a = r.C[i - 15], b = r.C[i + 15], c = r.C[i]; const t1 = Math.atan2(c.x - a.x, c.z - a.z), t2 = Math.atan2(b.x - c.x, b.z - c.z); if (Math.abs(Math.atan2(Math.sin(t1 - t2), Math.cos(t1 - t2))) < .03) cand.push({ r, c, i }); } }
    for (const q of cand) { if (traps.length >= 8) break; if (traps.some(t => Math.hypot(t.x - q.c.x, t.z - q.c.z) < 450)) continue; traps.push({ id: 'trap' + traps.length, x: q.c.x, z: q.c.z, h: q.c.h, lx: q.c.lx, lz: q.c.lz, W: q.r.W, cool: 0 }); }
    const post = new THREE.MeshStandardMaterial({ color: 0x2a2c2f, roughness: .5, metalness: .6 }), cam = new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: .4 });
    for (const t of traps) { const g = new THREE.Group(), o = t.W / 2 + 1.2; const p = new THREE.Mesh(new THREE.CylinderGeometry(.12, .14, 5.5, 8), post); p.position.set(t.lx * o, 2.75, t.lz * o);
      const box = new THREE.Mesh(new THREE.BoxGeometry(.7, .55, .9), cam); box.position.set(t.lx * o, 5.4, t.lz * o); const lamp = new THREE.Mesh(new THREE.BoxGeometry(.5, .2, .05), glow(0xffd60a, .9)); lamp.position.set(t.lx * o, 5.75, t.lz * o);
      g.add(p, box, lamp); g.position.set(t.x, t.h, t.z); group.add(g); t.flash = lamp; }
  }
  // ---------- tokens ----------
  const tokens = []; {
    const tokMat = new THREE.MeshStandardMaterial({ color: 0xffd60a, emissive: 0xffb000, emissiveIntensity: .7, metalness: .9, roughness: .25 });
    const tg = new THREE.TorusGeometry(.7, .16, 10, 28), tries = 4000;
    for (let k = 0; k < tries && tokens.length < 30; k++) {
      const x = -1700 + rng() * 3400, z = -1700 + rng() * 3100, h = heightAt(x, z), rd = roadDist(R, x, z);
      if (landDist(x, z) < 8 || rd > 40 || rd < 7 || ctx.occupied(x, z) || h < 1) continue;
      if (tokens.some(t => Math.hypot(t.x - x, t.z - z) < 160)) continue;
      const id = 't' + tokens.length, y = surfaceH(x, z, h + 2) + 1.4, m = new THREE.Mesh(tg, tokMat); m.position.set(x, y, z); m.castShadow = true; group.add(m);
      tokens.push({ id, x, y, z, m, got: P.ev.tokens.includes(id) }); m.visible = !tokens[tokens.length - 1].got;
    }
  }
  // ---------- stunt ramps on open ground ----------
  const ramps = []; {
    const rampMat = new THREE.MeshStandardMaterial({ color: 0x9a9a96, roughness: .8 }), stripe = new THREE.MeshStandardMaterial({ color: 0xffd60a, roughness: .6 });
    for (let k = 0; k < 6000 && ramps.length < 10; k++) {
      const x = -1750 + rng() * 3500, z = -1750 + rng() * 3200, h = heightAt(x, z);
      if (h < 1.2 || landDist(x, z) < 15 || ctx.occupied(x, z)) continue;
      const ang = rng() * Math.PI * 2, fx = Math.sin(ang), fz = Math.cos(ang);
      let ok = true, lo = 1e9, hi = -1e9;
      for (let d = -60; d <= 80 && ok; d += 4) for (const s of [-4, -2, 0, 2, 4]) { const px = x + fx * d + fz * s, pz = z + fz * d - fx * s, ph = heightAt(px, pz); if (d > -14) { lo = Math.min(lo, ph); hi = Math.max(hi, ph); } if ((d > -14 && roadDist(R, px, pz) < 8) || ctx.occupied(px, pz) || landDist(px, pz) < 6 || solidAt(px, pz, ph + 1, .5)) ok = false; }   // a clear run-up and landing: no trees, walls or water
      if (!ok || hi - lo > 2.2) continue; if (ramps.some(r => Math.hypot(r.x - x, r.z - z) < 300)) continue;
      // approach is ~roadDist 8..40 from a road so it can be found
      if (roadDist(R, x - fx * 30, z - fz * 30) > 45) continue;
      const len = 11, wid = 5, ht = 2.6, y0 = Math.min(heightAt(x - fx * len / 2, z - fz * len / 2), heightAt(x + fx * len / 2, z + fz * len / 2)) - .05;
      addRamp(x, z, fx, fz, len, wid, ht, y0);
      const sh = new THREE.Shape([new THREE.Vector2(-len / 2, 0), new THREE.Vector2(len / 2, 0), new THREE.Vector2(len / 2, ht), new THREE.Vector2(len / 2 - .4, ht)]);
      const g = new THREE.ExtrudeGeometry(sh, { depth: wid, bevelEnabled: false }); g.translate(0, 0, -wid / 2); g.rotateY(-Math.PI / 2);
      const m = new THREE.Mesh(g, rampMat); m.position.set(x, y0, z); m.rotation.y = ang; m.castShadow = m.receiveShadow = true; group.add(m);
      for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(.25, .08, len * 1.02), stripe); st.position.set(s * (wid / 2 - .2), ht / 2 + .05, 0); st.rotation.x = -Math.atan2(ht, len); m.add(st); st.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0); }
      ramps.push({ id: 'r' + ramps.length, x, z, fx, fz, top: y0 + ht, len });
    }
  }
  let air = null;

  // ---------- map: what shows up in the list and on the big map ----------
  const landmarks = () => [...routeDefs.map(d => ({ n: d.name + (P.ev.best[d.id] ? ` · ${fmt(P.ev.best[d.id])}` : ''), x: d.start.x, z: d.start.z, kind: 'event' })),
    ...(job ? [{ n: job.stage === 'pickup' ? 'Job: pick up' : 'Job: deliver', x: (job.stage === 'pickup' ? job.a : job.b).x, z: (job.stage === 'pickup' ? job.a : job.b).z, kind: 'job' }] : [])];

  // ---------- floating labels over event starts ----------
  const pins = new Map(), pv = new THREE.Vector3();
  const updatePins = (show) => {
    const list = [...routeDefs.filter(d => !run).map(d => ({ id: d.id, n: d.name, x: d.start.x, z: d.start.z, h: d.start.h, cls: '' })), ...(job ? [{ id: 'job', n: job.stage === 'pickup' ? 'Pick up' : 'Deliver here', x: (job.stage === 'pickup' ? job.a : job.b).x, z: (job.stage === 'pickup' ? job.a : job.b).z, h: (job.stage === 'pickup' ? job.a : job.b).h, cls: 'job' }] : [])];
    const seen = new Set();
    for (const l of list) { seen.add(l.id); let el = pins.get(l.id); if (!el) { el = document.createElement('div'); el.className = 'evPin ' + l.cls; el.innerHTML = '<b></b><small></small><i></i>'; $('#evPins').appendChild(el); pins.set(l.id, el); }
      el.querySelector('b').textContent = l.n; const d = Math.hypot(l.x - camera.position.x, l.z - camera.position.z); pv.set(l.x, l.h + 12, l.z).project(camera);
      if (!show || d > (l.cls === 'job' ? 3000 : 650) || d < 12 || pv.z > 1 || Math.abs(pv.x) > 1.05 || Math.abs(pv.y) > 1.05) { el.style.opacity = 0; continue; }
      el.style.opacity = 1; el.style.left = ((pv.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - pv.y) / 2 * innerHeight) + 'px'; el.querySelector('small').textContent = d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km'; }
    for (const [id, el] of pins) if (!seen.has(id)) { el.remove(); pins.delete(id); }
  };

  // ---------- per frame ----------
  let near = null, tT = 0;
  const update = (dt, st) => {
    const car = ctx.car(), onFoot = st.onFoot, x = car.pos.x, z = car.pos.z, kmh = Math.abs(car.fwdSpeed) * 3.6;
    tT += dt; for (const t of tokens) if (!t.got) { t.m.rotation.y = tT * 1.8; t.m.position.y = t.y + Math.sin(tT * 2 + t.x) * .15; }
    for (const d of routeDefs) d.marker.children[0].material.opacity = .1 + .06 * Math.sin(tT * 2);
    updatePins(st.show);
    if (st.paused) return;
    // event start prompt
    near = null; const sp = $('#evStart');
    if (!run && !onFoot) for (const d of routeDefs) if (Math.hypot(d.start.x - x, d.start.z - z) < 9) near = d;
    if (near && kmh < 25) { const b = P.ev.best[near.id]; sp.innerHTML = `<h3>${near.name}</h3><p>${near.desc} · ${(near.L / 1000).toFixed(1)} km${b ? ' · Best ' + fmt(b) : ''} · Gold ${fmt(near.target.gold)}</p><div class="k"><kbd>G</kbd> Race three rivals · time trial in the Events tab (<kbd>L</kbd>)</div>`; sp.style.display = 'block'; } else sp.style.display = 'none';
    // a run
    if (run) tickRun(dt, car, onFoot, x, z, kmh);
    // a job
    if (job) {
      job.t += dt; const tgt = job.stage === 'pickup' ? job.a : job.b, d = Math.hypot(tgt.x - x, tgt.z - z);
      if (d < 10 && kmh < 20 && !onFoot) {
        if (job.stage === 'pickup') { job.stage = 'drop'; job.t = 0; job.limit = Math.hypot(job.b.x - job.a.x, job.b.z - job.a.z) / 11 + 25; job.dmg0 = car.damage; jobMarker.position.set(job.b.x, job.b.h, job.b.z); toast('Picked up', `Deliver ${job.item} · ${fmt(job.limit)} to do it`, 3); ctx.sfx && ctx.sfx('cp'); }
        else { endJob(true); }
      }
      if (job && job.stage === 'drop') { timerEl.style.display = 'flex'; timerEl.querySelector('.name').textContent = 'Delivery'; const left = job.limit - job.t; timerEl.querySelector('.t').textContent = left >= 0 ? fmt(left) : '+' + fmt(-left); timerEl.querySelector('.n').textContent = 'Time left';
        timerEl.querySelector('.c').textContent = (d / 1000).toFixed(2) + ' km'; timerEl.querySelector('.d').textContent = (P.ev.jobs || 0) + ' done'; }
    } else if (!run) timerEl.querySelector('.n').textContent = 'Time';
    // speed traps
    if (!onFoot) for (const t of traps) { t.cool -= dt; if (t.cool > 0) continue; if (Math.hypot(t.x - x, t.z - z) < t.W / 2 + 2 && kmh > 60) { t.cool = 4; flash(); const best = P.ev.traps[t.id] || 0; if (kmh > best) { P.ev.traps[t.id] = kmh; const bonus = Math.round(Math.max(0, kmh - Math.max(best, 80)) * 12 / 10) * 10; if (bonus) pay(bonus, 'Speed trap'); save(); toast(`${Math.round(kmh)} km/h`, `Speed trap · new best${bonus ? ' · ' + money(bonus) : ''}`); } else toast(`${Math.round(kmh)} km/h`, `Speed trap · best ${Math.round(best)} km/h`); ctx.sfx && ctx.sfx('trap'); } }
    // tokens
    const fx = onFoot ? st.walker : car.pos;
    for (const t of tokens) if (!t.got && Math.hypot(t.x - fx.x, t.z - fx.z) < 3 && Math.abs(t.y - fx.y) < 4) { t.got = true; t.m.visible = false; P.ev.tokens.push(t.id); pay(500, 'Token'); toast(`Token ${P.ev.tokens.length} of ${tokens.length}`, '$500'); ctx.sfx && ctx.sfx('token'); }
    // jumps
    if (!onFoot) { const g = surfaceH(x, z, car.pos.y + .3), h = car.pos.y - g;
      if (!air && h > 1.6) { const r = ramps.find(r => Math.hypot(r.x - x, r.z - z) < 14); if (r) air = { r, x, z, t: 0, top: car.pos.y }; }
      if (air) { air.t += dt; air.top = Math.max(air.top, car.pos.y); if (h < .7 && air.t > .25) { const dist = Math.hypot(x - air.x, z - air.z), best = P.ev.jumps[air.r.id] || 0;
          if (dist > 8) { const nb = dist > best; if (nb) { P.ev.jumps[air.r.id] = dist; const bonus = Math.round((dist - best) * 25 / 10) * 10; if (bonus > 0) pay(bonus, 'Jump'); save(); } toast(`${dist.toFixed(1)} m`, `${air.t.toFixed(2)} s in the air${nb ? ' · new best' : ' · best ' + best.toFixed(1) + ' m'}`); }
          air = null; } if (air && air.t > 8) air = null; } }
  };
  const key = code => {
    if (code === 'KeyG') { if ($('#evCard').style.display === 'block') return false; if (run) { endRun(false); toast('Run cancelled', ''); return true; } if (near) { startRun(near, 'race'); return true; } return false; }
    if (code === 'KeyL') { P.ev.tabOpen = !P.ev.tabOpen; save(); renderTab(); return true; }
    if (code === 'KeyJ') { if (job) endJob(false, 'Press J for a new one'); else newJob(); renderTab(); return true; }
    return false;
  };
  renderTab();
  return { update, key, landmarks, obstacles, renderTab, get running() { return !!run || !!job; }, get busy() { return !!run && run.state === 'count'; }, routes: routeDefs, tokens, traps, ramps,
    startRun: (id, mode) => { const d = routeDefs.find(d => d.id === id); if (d) startRun(d, mode); }, get run() { return run; }, newJob, stats: () => ({ routes: routeDefs.length, tokens: tokens.length, found: P.ev.tokens.length, traps: traps.length, ramps: ramps.length }) };
}
