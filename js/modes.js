// Game modes: Free Drive, Taxi, Delivery, Time Attack (the events), with Police Chase and Career to come.
// Under all of them runs a skill chain like Forza's: drifts, near misses, air, speed and clean driving chain together
// under a multiplier; a few calm seconds bank the chain as money, a crash throws it away.
import * as THREE from 'three';
import { heightAt } from './terrain.js';

const CSS = `
#modeGrid{display:grid;grid-template-columns:repeat(2,1fr);gap:var(--s1)}
#modeGrid button{position:relative;text-align:left;padding:10px 12px 10px 14px;border:0;background:var(--panel-2);color:var(--white);font:inherit;cursor:pointer;display:grid;gap:2px;min-height:64px}
#modeGrid button b{font:900 var(--t4) var(--font);font-style:italic;letter-spacing:.2px}
#modeGrid button span{font-size:var(--t1);color:var(--grey);line-height:1.3}
#modeGrid button[aria-pressed=true]{background:rgba(255,214,10,.14);box-shadow:inset 4px 0 0 var(--yellow)}
#modeGrid button:disabled{cursor:default;opacity:.55}
#modeGrid button em{position:static;justify-self:start;margin-bottom:2px;font-style:normal;font-size:10px;font-weight:700;padding:1px 6px;background:var(--line);color:var(--grey)}
#modeGrid button:focus-visible{outline:2px solid var(--yellow);outline-offset:2px}
#modeOverlay{position:fixed;inset:0;display:none;place-items:center;background:rgba(0,0,0,.45);z-index:60}
#modeOverlay.on{display:grid}
#modeOverlay .wrap{width:min(720px,92vw);padding:var(--s3);display:grid;gap:var(--s2)}
#modeOverlay h2{margin:0;font:900 var(--t5) var(--font);font-style:italic}
#modeOverlay p{margin:0;color:var(--grey);font-size:var(--t2)}
#skill{position:fixed;left:50%;top:21%;transform:translateX(-50%);text-align:center;pointer-events:none;z-index:20;opacity:0;transition:opacity .25s}
#skill.on{opacity:1}
#skill .now{font:900 34px var(--font);font-style:italic;color:var(--yellow);text-shadow:0 2px 12px rgba(0,0,0,.55);letter-spacing:.3px}
#skill .pts{font:700 22px var(--font);color:#fff;text-shadow:0 2px 8px rgba(0,0,0,.6)}
#skill .row{display:flex;gap:10px;justify-content:center;align-items:baseline}
#skill .mult{font:900 22px var(--font);font-style:italic;color:#000;background:var(--yellow);padding:0 8px;clip-path:polygon(6px 0,100% 0,calc(100% - 6px) 100%,0 100%)}
#skill .bar{width:220px;height:4px;margin:6px auto 0;background:rgba(255,255,255,.2)}
#skill .bar i{display:block;height:100%;background:var(--yellow);width:100%}
#skill .log{font-size:var(--t2);color:rgba(255,255,255,.85);text-shadow:0 1px 6px rgba(0,0,0,.7);min-height:18px}
#skill.broken .now{color:var(--led-r)}
#skill.banked .now{color:var(--led-g)}
#job{position:fixed;left:50%;top:var(--s2);transform:translateX(-50%);display:none;gap:0;z-index:5;pointer-events:none}
body.paused #job,body.paused #skill,body.cine #job{display:none!important}
#job .box:first-of-type{min-width:220px} #job .box b{white-space:nowrap}
#job.on{display:flex}
#job .tag{background:var(--yellow);color:#000;font:900 var(--t4) var(--font);font-style:italic;padding:10px 16px;display:flex;align-items:center;clip-path:polygon(0 0,100% 0,calc(100% - 10px) 100%,0 100%)}
#job .box{background:var(--panel);padding:8px 16px;display:grid;gap:2px;min-width:150px}
#job .box small{font-size:var(--t1);color:var(--grey)}
#job .box b{font:700 var(--t4) var(--font)}
#job .box b.warn{color:var(--led-r)}
#job .meter{width:120px;height:6px;background:rgba(255,255,255,.18);margin-top:6px}
#job .meter i{display:block;height:100%;background:var(--led-g);transition:width .2s}
#jobCard{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);display:none;z-index:40;min-width:340px;padding:var(--s3);gap:var(--s1)}
#jobCard.on{display:grid}
#jobCard h3{margin:0 0 4px;font:900 var(--t5) var(--font);font-style:italic}
#jobCard .stars{font-size:26px;color:var(--yellow);letter-spacing:4px}
#jobCard .r{display:flex;justify-content:space-between;gap:var(--s3);font-size:var(--t3)}
#jobCard .r span{color:var(--grey)}
#jobCard .r.total{border-top:1px solid var(--line);padding-top:8px;margin-top:4px;font-weight:900;font-size:var(--t4)}
#jobCard .hint{font-size:var(--t1);color:var(--grey-2);margin-top:6px}
`;

export const MODES = [
  { id: 'free', name: 'Free Drive', desc: 'The whole coast and mountain' },
  { id: 'taxi', name: 'Taxi', desc: 'Fares along the coast' },
  { id: 'delivery', name: 'Delivery', desc: 'Fragile, urgent, heavy' },
  { id: 'attack', name: 'Time Attack', desc: 'Races and time trials' },
  { id: 'police', name: 'Police Chase', desc: 'Run, or chase', soon: true },
  { id: 'career', name: 'Career', desc: 'Start with nothing', soon: true },
];

const STOPS = [['Marina', .012], ['Marina beach', .07], ['Cliff road lay-by', .14], ['The cove', .215], ['Lighthouse point', .29], ['Porto harbour', .365],
  ['Porto upper town', .41], ['Olive grove', .47], ['First hairpin', .55], ['Forest spring', .655], ['Fir lodge', .765], ['Ridge lookout', .875], ['The summit', .985]];
const NAMES = ['Rami', 'Nour', 'Karim', 'Layla', 'Hadi', 'Maya', 'Ziad', 'Rania', 'Omar', 'Lina', 'Sami', 'Dana', 'Elie', 'Joelle', 'Tarek', 'Yara', 'Fadi', 'Hala'];
const RIDERS = [
  { kind: 'commuter', label: 'Late for work', note: 'Fast. Every second left is tip.', time: 1, tip: 'time' },
  { kind: 'tourist', label: 'Tourist', note: 'No rush. Keep it smooth and don\'t crash.', time: 1.7, tip: 'comfort' },
  { kind: 'thrill', label: 'Thrill-seeker', note: 'Drift, jump, go flat out. Skill pays double tip.', time: 1.15, tip: 'skill' },
  { kind: 'nervous', label: 'Nervous flyer', note: 'Gentle. Slides and jumps scare them.', time: 1.45, tip: 'comfort', scare: 1.8 },
];
const CARGO = [
  { name: 'Glassware for the summit cafe', fragile: 2.2, time: 1.15, pay: 1.25 },
  { name: 'Fresh fish for the market', fragile: .7, time: .78, pay: 1.35 },
  { name: 'Olive oil, twelve crates', fragile: 1.1, time: 1.05, pay: 1 },
  { name: 'Building supplies', fragile: .5, time: 1.2, pay: 1.1 },
  { name: 'A wedding cake', fragile: 3, time: 1.1, pay: 1.7 },
];

export function makeModes(ctx) {
  const $ = s => document.querySelector(s), P = ctx.profile();
  P.modes = P.modes || {}; for (const k of ['taxi', 'delivery']) P.modes[k] = P.modes[k] || { done: 0, earned: 0, best: 0 }; P.modes.skill = P.modes.skill || { best: 0, banked: 0 };
  const money = n => '$' + Math.round(n).toLocaleString('en-US');
  let seed = (Date.now() % 100000) + 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  { const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); }
  document.body.insertAdjacentHTML('beforeend', `
    <div id="skill" aria-live="polite"><div class="now"></div><div class="row"><span class="pts"></span><span class="mult"></span></div><div class="bar"><i></i></div><div class="log"></div></div>
    <div id="job" aria-live="polite"><div class="tag"></div><div class="box"><small class="who"></small><b class="to"></b></div><div class="box"><small>Distance</small><b class="dist"></b></div><div class="box"><small>Time</small><b class="time"></b></div><div class="box"><small class="mlabel"></small><div class="meter"><i></i></div></div></div>
    <div id="jobCard" class="glass" role="dialog" aria-label="Job result"></div>
    <div id="modeOverlay" role="dialog" aria-label="Choose a mode"><div class="wrap glass"><h2>Choose a mode</h2><p>Skill points from drifts, near misses and jumps count in every mode.</p><div id="modeGrid2"></div><p><kbd>N</kbd> opens this any time. <kbd>Esc</kbd> closes it.</p></div></div>`);

  // ---------- the road network as a graph, for routes and distances ----------
  const V = [], adj = [], vid = (x, z, h = 0) => { V.push({ x, z, h }); adj.push([]); return V.length - 1; }, link = (a, b) => { const d = Math.hypot(V[a].x - V[b].x, V[a].z - V[b].z); adj[a].push([b, d]); adj[b].push([a, d]); };
  const nodeV = new Map(), roadsF = ctx.R.roads.filter(r => r.e && r.e.follow && r.C && r.C.length > 1);
  const nv = n => { if (!n) return -1; if (!nodeV.has(n)) nodeV.set(n, vid(n.x, n.z, n.h || 0)); return nodeV.get(n); };
  for (const r of roadsF) { let prev = nv(r.a); const step = Math.max(1, Math.round(r.C.length / Math.max(2, r.C.length / 4)));
    r.gv = []; for (let i = 0; i < r.C.length; i += 4) { const v = vid(r.C[i].x, r.C[i].z, r.C[i].h); r.gv.push([i, v]); if (prev >= 0) link(prev, v); prev = v; }
    const last = vid(r.C[r.C.length - 1].x, r.C[r.C.length - 1].z, r.C[r.C.length - 1].h); r.gv.push([r.C.length - 1, last]); link(prev, last); const nb = nv(r.b); if (nb >= 0) link(last, nb); void step; }
  const GC = 40, grid = new Map(); V.forEach((p, i) => { const k = Math.floor(p.x / GC) + ',' + Math.floor(p.z / GC); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); });
  const nearestV = (x, z) => { let b = -1, bd = 1e18; for (let r = 0; r <= 3 && b < 0; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const l = grid.get((Math.floor(x / GC) + i) + ',' + (Math.floor(z / GC) + j)); if (l) for (const v of l) { const d = (V[v].x - x) ** 2 + (V[v].z - z) ** 2; if (d < bd) { bd = d; b = v; } } }
    if (b < 0) V.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; b = i; } }); return { v: b, d: Math.sqrt(bd) }; };
  const dijkstra = src => { const dist = new Float64Array(V.length).fill(1e18), nxt = new Int32Array(V.length).fill(-1), done = new Uint8Array(V.length), heap = [[0, src]]; dist[src] = 0;
    while (heap.length) { let mi = 0; for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[mi][0]) mi = i; const [d, u] = heap[mi]; heap[mi] = heap[heap.length - 1]; heap.pop(); if (done[u]) continue; done[u] = 1;
      for (const [w, l] of adj[u]) if (d + l < dist[w]) { dist[w] = d + l; nxt[w] = u; heap.push([dist[w], w]); } }
    return { dist, nxt }; };
  // stops: along the corniche, the old road and the ridge road, and at the end of every spur
  const cor = ctx.R.corniche, C = cor ? cor.C : [];
  const roadside = (c, name, r) => { const W = (r && r.W) || 7, o = W / 2 + 3.6, hl = Math.abs(heightAt(c.x + c.lx * o, c.z + c.lz * o) - c.h), hr = Math.abs(heightAt(c.x - c.lx * o, c.z - c.lz * o) - c.h), sd = hl < hr ? 1 : -1;
    const x = c.x + c.lx * o * sd * .55, z = c.z + c.lz * o * sd * .55; return { name, x, z, h: c.h, v: nearestV(x, z).v }; };
  const stops = STOPS.map(([name, f]) => roadside(C[Math.min(C.length - 1, Math.round(f * (C.length - 1)))], name, cor));
  const named = (nm, list) => { const rs = roadsF.filter(r => r.e.name === nm); if (!rs.length) return; const all = rs.flatMap(r => r.C.map(c => [c, r])); for (const [label, f] of list) { const [c, r] = all[Math.min(all.length - 1, Math.round(f * (all.length - 1)))]; stops.push(roadside(c, label, r)); } };
  named('oldroad', [['Valley farm', .25], ['Old road spring', .62], ['Chestnut bend', .88]]);
  named('ridge', [['Ridge pass', .3], ['Eagle rock', .55], ['Valley lookout', .82]]);
  for (const r of roadsF.filter(r => r.e.name === 'spur')) { const c = r.C[r.C.length - 1], p = ctx.places && ctx.places.find(q => Math.hypot(q.x - c.x, q.z - c.z) < 60); stops.push(roadside(r.C[Math.max(0, r.C.length - 3)], p ? p.name : 'Road end', r)); }
  // how long a quick, clean driver takes along a route: a speed limit at every point from the bend radius (grip) and
  // the climb, then the accelerations a road car manages between them (starting and stopping at rest)
  const driveTime = (from, to) => {
    const rt = routeTo(to), path = []; let w = from.v, n = 0; while (w >= 0 && n++ < 5000) { path.push(V[w]); if (w === to.v) break; w = rt.nxt[w]; }
    path.reverse();   // walked from the drop-off back to the pickup; drive it the other way so climbs count as climbs
    if (path.length < 3) return Math.hypot(to.x - from.x, to.z - from.z) / 15;
    const N = path.length, lim = new Float64Array(N), ds = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const a = path[Math.max(0, i - 2)], b = path[i], c = path[Math.min(N - 1, i + 2)], ab = Math.hypot(b.x - a.x, b.z - a.z), bc = Math.hypot(c.x - b.x, c.z - b.z), ac = Math.hypot(c.x - a.x, c.z - a.z);
      const cross = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)), R = cross > 1e-6 ? ab * bc * ac / (2 * cross) : 1e4;
      const grade = ac > 1 ? (c.h - a.h) / ac : 0;
      lim[i] = Math.min(31, Math.sqrt(7.2 * R)) * (1 - Math.min(.45, Math.max(0, grade) * 2.4));
      if (i) ds[i] = Math.hypot(b.x - path[i - 1].x, b.z - path[i - 1].z);
    }
    lim[0] = lim[N - 1] = 2;
    for (let i = 1; i < N; i++) lim[i] = Math.min(lim[i], Math.sqrt(lim[i - 1] ** 2 + 2 * 3.4 * ds[i]));
    for (let i = N - 2; i >= 0; i--) lim[i] = Math.min(lim[i], Math.sqrt(lim[i + 1] ** 2 + 2 * 6.5 * ds[i + 1]));
    let t = 0; for (let i = 1; i < N; i++) t += ds[i] / Math.max(1.5, (lim[i] + lim[i - 1]) / 2);
    return t;
  };
  const routeFrom = new Map(); const routeTo = stop => { if (!routeFrom.has(stop.v)) routeFrom.set(stop.v, dijkstra(stop.v)); return routeFrom.get(stop.v); };

  // ---------- beacons ----------
  const beamGeo = new THREE.CylinderGeometry(1.6, 1.6, 90, 20, 1, true); beamGeo.translate(0, 45, 0);
  const ringGeo = new THREE.RingGeometry(5.2, 6.4, 48); ringGeo.rotateX(-Math.PI / 2);
  const beacon = col => { const g = new THREE.Group(); const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .18, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    const r = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .9, depthWrite: false, toneMapped: false }); g.add(new THREE.Mesh(beamGeo, m)); const ring = new THREE.Mesh(ringGeo, r); ring.position.y = .3; g.add(ring); g.visible = false; ctx.scene.add(g); return g; };
  const pickBeacon = beacon(0xffd60a), dropBeacon = beacon(0x2f7bff);
  const showBeacon = (b, s) => { b.position.set(s.x, heightAt(s.x, s.z), s.z); b.visible = true; };

  // ---------- skill chain ----------
  const SK = { el: $('#skill'), chain: 0, mult: 1, t: 0, items: [], cur: null, drift: 0, driftT: 0, driftGrace: 0, airT: 0, fastT: 0, cleanT: 0, lastDmg: 0, lastV: null, msgT: 0, rideSkill: 0, near: new Map() };
  const skillName = (k, t) => k === 'drift' ? (t > 7 ? 'Ultimate Drift' : t > 4 ? 'Awesome Drift' : t > 2 ? 'Great Drift' : 'Drift') : k === 'air' ? (t > 1.6 ? 'Huge Air' : t > .9 ? 'Great Air' : 'Air') : k === 'near' ? 'Near Miss' : k === 'speed' ? 'Speed' : k === 'clean' ? 'Clean Driving' : k;
  const addSkill = (name, pts) => { pts = Math.round(pts); SK.chain += pts * SK.mult; SK.rideSkill += pts * SK.mult; SK.mult = Math.min(9, SK.mult + 1); SK.t = 3.2; SK.items.unshift(`${name} +${(pts * SK.mult).toLocaleString('en-US')}`); SK.items.length = Math.min(SK.items.length, 2); ctx.sfx && ctx.sfx('cp'); };
  const bank = () => { if (SK.chain < 50) { SK.chain = 0; SK.mult = 1; return; } const cash = Math.round(SK.chain / 10); P.cash += cash; P.modes.skill.banked += SK.chain; P.modes.skill.best = Math.max(P.modes.skill.best, SK.chain); ctx.save(); ctx.onCash && ctx.onCash(cash, 'Skill chain');
    flash('Banked', `${SK.chain.toLocaleString('en-US')} pts`, 'banked'); SK.chain = 0; SK.mult = 1; SK.items = []; };
  const breakChain = () => { if (SK.chain > 0) flash('Chain broken', `-${SK.chain.toLocaleString('en-US')}`, 'broken'); SK.chain = 0; SK.mult = 1; SK.items = []; SK.drift = 0; SK.driftT = 0; SK.cur = null; };
  let flashT = 0; const flash = (big, small, cls) => { flashT = 1.6; SK.el.className = 'on ' + cls; SK.el.querySelector('.now').textContent = big; SK.el.querySelector('.pts').textContent = small; SK.el.querySelector('.mult').style.display = 'none'; SK.el.querySelector('.log').textContent = ''; SK.el.querySelector('.bar i').style.width = '0%'; };
  const updateSkill = (dt, car, traffic) => {
    const v = Math.hypot(car.vel.x, car.vel.z), fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), grounded = car.wheels.some(w => w.contact);
    // a crash: damage jumped or the car stopped dead
    const dmg = car.damage || 0, decel = SK.lastV !== null ? (SK.lastV - v) / Math.max(dt, 1e-3) : 0; SK.lastV = v;
    SK.crashCool = Math.max(0, (SK.crashCool || 0) - dt);
    if ((dmg - SK.lastDmg > .006 || decel > 36) && SK.crashCool <= 0) { const hit = Math.max(dmg - SK.lastDmg, .02); SK.lastDmg = dmg; SK.crashCool = 1.2; breakChain(); SK.cleanT = 0; ride.crash(hit); return; }   // one crash counts once, not every frame of contact
    SK.lastDmg = dmg;
    // drift: the car sliding sideways at speed
    let slip = 0; if (v > 1) { const c = (car.vel.x * fx + car.vel.z * fz) / v; slip = Math.acos(Math.max(-1, Math.min(1, c))); }
    const drifting = grounded && v > 9 && slip > .2 && slip < 1.7;
    if (drifting) { SK.drift += v * Math.min(slip, 1) * dt * 14; SK.driftT += dt; SK.driftGrace = .45; SK.cur = 'drift'; SK.t = Math.max(SK.t, 2.2); ride.slide(dt); }
    else if (SK.driftT > 0) { SK.driftGrace -= dt; if (SK.driftGrace <= 0) { if (SK.driftT > .5) addSkill(skillName('drift', SK.driftT), SK.drift); SK.drift = 0; SK.driftT = 0; SK.cur = null; } }
    // air
    if (!grounded) { SK.airT += dt; if (SK.airT > .3) SK.cur = 'air'; }
    else if (SK.airT > 0) { if (SK.airT > .35) { addSkill(skillName('air', SK.airT), 180 + SK.airT * 420); ride.landing(SK.airT); } SK.airT = 0; if (SK.cur === 'air') SK.cur = null; }
    // speed: holding it over 180 km/h
    if (v > 50) { SK.fastT += dt; if (SK.fastT > 2.5) { addSkill('Speed', 260); SK.fastT = 0; ride.fast(); } } else SK.fastT = Math.max(0, SK.fastT - dt);
    // clean driving: a minute without a crash, while moving
    if (v > 12) { SK.cleanT += dt; if (SK.cleanT > 60) { addSkill('Clean Driving', 500); SK.cleanT = 0; } }
    // near misses: a traffic car passing within two metres at a fair closing speed, with no contact
    if (traffic) for (const t of traffic) { if (t.state === 'wreck') continue; const dx = t.x - car.pos.x, dz = t.z - car.pos.z, d = Math.hypot(dx, dz); let st = SK.near.get(t);
      if (d < 9) { if (!st) SK.near.set(t, st = { min: d, rel: 0 }); st.min = Math.min(st.min, d); const tv = t.v || 0; st.rel = Math.max(st.rel, Math.abs(v - tv * (Math.sin(t.yaw) * fx + Math.cos(t.yaw) * fz))); }
      else if (st) { if (st.min < 2.6 && st.min > 1.1 && st.rel > 7 && !t.ob?.hit) addSkill('Near Miss', 350); SK.near.delete(t); } }
    // chain timer and HUD
    if (!SK.cur) { SK.t -= dt; if (SK.t <= 0 && SK.chain > 0) bank(); }
    const show = SK.chain > 0 || SK.cur;
    if (flashT > 0) { flashT -= dt; if (flashT <= 0) SK.el.className = ''; return; }
    if (!show) { SK.el.className = ''; return; }
    SK.el.className = 'on';
    const live = SK.cur === 'drift' ? Math.round(SK.drift) : SK.cur === 'air' ? Math.round(180 + SK.airT * 420) : 0;
    SK.el.querySelector('.now').textContent = SK.cur ? skillName(SK.cur, SK.cur === 'drift' ? SK.driftT : SK.airT) : 'Skill chain';
    SK.el.querySelector('.pts').textContent = (SK.chain + live * SK.mult).toLocaleString('en-US');
    const m = SK.el.querySelector('.mult'); m.style.display = SK.mult > 1 ? '' : 'none'; m.textContent = 'x' + SK.mult;
    SK.el.querySelector('.bar i').style.width = (SK.cur ? 100 : Math.max(0, SK.t / 3.2 * 100)) + '%';
    SK.el.querySelector('.log').textContent = SK.items.join('   ');
  };

  // ---------- taxi and delivery ----------
  let mode = 'free', job = null, cardT = 0;
  const jobEl = $('#job'), cardEl = $('#jobCard');
  const ride = {   // what the passenger or the cargo feels
    crash(a) { if (!job || job.stage !== 'go') return; job.hits++; job.meter -= (job.cargo ? 40 * job.cargo.fragile : 28 * (job.rider.scare || 1)) * Math.min(1.5, .4 + a * 20); },
    landing(t) { if (!job || job.stage !== 'go') return; if (job.cargo) job.meter -= 10 * t * job.cargo.fragile; else if (job.rider.kind === 'thrill') job.meter = Math.min(100, job.meter + 8); else job.meter -= 9 * t * (job.rider.scare || 1); },
    slide(dt) { if (!job || job.stage !== 'go') return; if (job.cargo) job.meter -= dt * 3.2 * job.cargo.fragile; else if (job.rider.kind === 'thrill') job.meter = Math.min(100, job.meter + dt * 4); else if (job.rider.kind === 'nervous') job.meter -= dt * 7; },
    fast() { if (!job || job.stage !== 'go' || job.cargo) return; if (job.rider.kind === 'nervous') job.meter -= 6; },
  };
  const newJob = () => {
    const car = ctx.car(), here = nearestV(car.pos.x, car.pos.z).v, fromHere = dijkstra(here);
    // the pickup: somewhere within a couple of kilometres by road
    const near = stops.filter(s => fromHere.dist[s.v] > 80 && fromHere.dist[s.v] < 2200); const a = near.length ? near[Math.floor(rnd() * near.length)] : stops.reduce((b, s) => fromHere.dist[s.v] < fromHere.dist[b.v] ? s : b, stops[0]);
    const ra = routeTo(a), cand = stops.filter(s => s !== a && ra.dist[s.v] > 1000 && ra.dist[s.v] < (mode === 'taxi' ? 5200 : 6500)), b = cand.length ? cand[Math.floor(rnd() * cand.length)] : stops.find(s => s !== a);
    const dist = ra.dist[b.v];
    job = { a, b, dist, stage: 'pickup', t: 0, limit: 0, meter: 100, hits: 0, still: 0, wrong: 0 };
    if (mode === 'taxi') { job.rider = RIDERS[Math.floor(rnd() * RIDERS.length)]; job.name = NAMES[Math.floor(rnd() * NAMES.length)]; job.ideal = driveTime(b, a); job.limit = Math.round(job.ideal * 1.4 * job.rider.time + 20); }
    else { job.cargo = CARGO[Math.floor(rnd() * CARGO.length)]; job.ideal = driveTime(b, a); job.limit = Math.round(job.ideal * 1.42 * job.cargo.time + 20); }
    showBeacon(pickBeacon, a); dropBeacon.visible = false;
    ctx.say(mode === 'taxi' ? `Fare waiting at ${a.name}. Follow the blue line on the map.` : `Load waiting at ${a.name}. Follow the blue line on the map.`, 3.5);
  };
  const arrive = () => {
    if (job.stage === 'pickup') {
      job.stage = 'go'; job.t = job.limit; job.meter = 100; SK.rideSkill = 0; pickBeacon.visible = false; showBeacon(dropBeacon, job.b); ctx.sfx && ctx.sfx('go');
      ctx.say(mode === 'taxi' ? `${job.name}: ${job.rider.note} To ${job.b.name}.` : `${job.cargo.name}. To ${job.b.name}.`, 4.5); return;
    }
    // delivered
    const km = job.dist / 1000, left = Math.max(0, job.t), m = Math.max(0, job.meter) / 100; let rows = [], total = 0;
    if (mode === 'taxi') {
      const fare = Math.round(140 + km * 420), timeTip = Math.round(left * (job.rider.tip === 'time' ? 14 : 4)), styleTip = job.rider.tip === 'skill' ? Math.round(SK.rideSkill / 6) : job.rider.tip === 'comfort' ? Math.round(fare * .6 * m) : Math.round(fare * .25 * m);
      total = Math.round(fare * (.55 + .45 * m)) + timeTip + styleTip; rows = [['Fare', money(fare * (.55 + .45 * m))], ['Time left', `${Math.round(left)} s · ${money(timeTip)}`], [job.rider.tip === 'skill' ? 'Thrill tip' : 'Comfort tip', money(styleTip)]];
    } else {
      const base = Math.round((160 + km * 450) * job.cargo.pay), timeB = Math.round(left * 6);
      total = Math.round(base * m) + timeB; rows = [['Load', `${Math.round(m * 100)}% intact · ${money(base * m)}`], ['Time left', `${Math.round(left)} s · ${money(timeB)}`]];
    }
    const stars = Math.max(1, Math.min(5, Math.round(1 + m * 3 + (left > job.limit * .25 ? 1 : 0))));
    finish(true, mode === 'taxi' ? `${job.name} paid` : 'Delivered', rows, total, stars);
  };
  const finish = (ok, title, rows, total, stars) => {
    const rec = P.modes[mode]; if (ok) { P.cash += total; rec.done++; rec.earned += total; rec.best = Math.max(rec.best, total); ctx.save(); ctx.sfx && ctx.sfx('finish'); }
    cardEl.innerHTML = `<h3>${title}</h3>${ok ? `<div class="stars" aria-label="${stars} of 5 stars">${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}</div>` : ''}${rows.map(([a, b]) => `<div class="r"><span>${a}</span><b>${b}</b></div>`).join('')}${ok ? `<div class="r total"><span>Paid</span><b>${money(total)}</b></div>` : ''}<div class="hint">Next ${mode === 'taxi' ? 'fare' : 'load'} coming up. <kbd>N</kbd> to change mode.</div>`;
    cardEl.classList.add('on'); cardT = 4.5; job = null; pickBeacon.visible = dropBeacon.visible = false; jobEl.classList.remove('on');
  };
  const fmtT = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const updateJob = (dt, car) => {
    if (cardT > 0) { cardT -= dt; if (cardT <= 0) { cardEl.classList.remove('on'); if (mode === 'taxi' || mode === 'delivery') newJob(); } return; }
    if (!job) return;
    const v = Math.hypot(car.vel.x, car.vel.z), tgt = job.stage === 'pickup' ? job.a : job.b, rt = routeTo(tgt), nc = nearestV(car.pos.x, car.pos.z), dist = Math.hypot(tgt.x - car.pos.x, tgt.z - car.pos.z);
    const routeD = rt.dist[nc.v] + nc.d; job.routeD = routeD; job.carV = nc.v;
    // which way does the route go from here? look a few graph steps ahead
    let w = nc.v; for (let k = 0; k < 4 && rt.nxt[w] >= 0; k++) w = rt.nxt[w];
    const hx = V[w].x - car.pos.x, hz = V[w].z - car.pos.z, hl = Math.hypot(hx, hz) || 1, along = (car.vel.x * hx + car.vel.z * hz) / hl;
    job.wrong = v > 5 && routeD > 60 && along < -2 ? job.wrong + dt : 0;
    if (job.stage === 'go') { job.t -= dt; if (job.t <= 0) { finish(false, mode === 'taxi' ? `${job.name} got out` : 'Too late', [['The clock ran out', '']], 0, 0); return; }
      if (job.meter <= 0) { finish(false, mode === 'taxi' ? `${job.name} got out` : 'Load destroyed', [[mode === 'taxi' ? 'They\'d had enough' : 'Nothing left to deliver', '']], 0, 0); return; } }
    if (dist < 7.5 && v < 3) { job.still += dt; if (job.still > .5) { job.still = 0; arrive(); return; } } else job.still = 0;
    // HUD
    jobEl.classList.add('on'); jobEl.querySelector('.tag').textContent = mode === 'taxi' ? 'Taxi' : 'Delivery';
    jobEl.querySelector('.who').textContent = job.stage === 'pickup' ? 'Pick up at' : mode === 'taxi' ? `${job.name} · ${job.rider.label}` : job.cargo.name;
    jobEl.querySelector('.to').textContent = tgt.name;
    const de = jobEl.querySelector('.dist'), rd = Math.max(dist, routeD); de.textContent = job.wrong > 1.2 ? 'Turn around' : rd > 950 ? (rd / 1000).toFixed(1) + ' km' : Math.round(rd) + ' m'; de.className = 'dist' + (job.wrong > 1.2 ? ' warn' : '');
    const te = jobEl.querySelector('.time'); te.textContent = job.stage === 'go' ? fmtT(job.t) : '—'; te.className = 'time' + (job.stage === 'go' && job.t < 15 ? ' warn' : '');
    jobEl.querySelector('.mlabel').textContent = mode === 'taxi' ? (job.rider.kind === 'thrill' ? 'Excitement' : 'Comfort') : 'Load';
    const mi = jobEl.querySelector('.meter i'); mi.style.width = Math.max(0, job.meter) + '%'; mi.style.background = job.meter > 55 ? 'var(--led-g)' : job.meter > 25 ? 'var(--yellow)' : 'var(--led-r)';
  };

  // ---------- the mode menu ----------
  const statLine = id => id === 'taxi' && P.modes.taxi.done ? `${P.modes.taxi.done} fares · best ${money(P.modes.taxi.best)}` : id === 'delivery' && P.modes.delivery.done ? `${P.modes.delivery.done} loads · best ${money(P.modes.delivery.best)}` : '';
  const cards = sel => MODES.map(m => `<button data-mode="${m.id}" aria-pressed="${m.id === sel}" ${m.soon ? 'disabled' : ''}>${m.soon ? '<em>Coming soon</em>' : ''}<b>${m.name}</b><span>${statLine(m.id) || m.desc}</span></button>`).join('');
  let startSel = 'free';
  const renderStart = (panel, initial) => {
    startSel = MODES.some(m => m.id === initial && !m.soon) ? initial : 'free';
    let g = $('#modeGrid'); if (!g) { g = document.createElement('div'); g.id = 'modeGrid'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Game mode'); panel.insertBefore(g, panel.querySelector('#spawn')); }
    g.innerHTML = cards(startSel);
    g.onclick = e => { const b = e.target.closest('button[data-mode]'); if (!b || b.disabled) return; startSel = b.dataset.mode; ctx.onPick && ctx.onPick(startSel); g.innerHTML = cards(startSel); };
  };
  const overlay = $('#modeOverlay');
  const openMenu = () => { const g = $('#modeGrid2'); g.innerHTML = `<div id="modeGridIn" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${cards(mode)}</div>`; overlay.classList.add('on'); ctx.pause && ctx.pause(true); const f = g.querySelector('button[aria-pressed=true]'); f && f.focus(); };
  const closeMenu = () => { overlay.classList.remove('on'); ctx.pause && ctx.pause(false); };
  overlay.addEventListener('click', e => { const b = e.target.closest('button[data-mode]'); if (b && !b.disabled) { closeMenu(); start(b.dataset.mode); } else if (e.target === overlay) closeMenu(); });
  // the overlay's cards share the start screen's look
  { const st = document.createElement('style'); st.textContent = '#modeGridIn button{position:relative;text-align:left;padding:10px 12px 10px 14px;border:0;background:var(--panel-2);color:var(--white);font:inherit;cursor:pointer;display:grid;gap:2px;min-height:72px}#modeGridIn button b{font:900 var(--t4) var(--font);font-style:italic}#modeGridIn button span{font-size:var(--t1);color:var(--grey);line-height:1.3}#modeGridIn button[aria-pressed=true]{background:rgba(255,214,10,.14);box-shadow:inset 4px 0 0 var(--yellow)}#modeGridIn button:disabled{cursor:default;opacity:.55}#modeGridIn button em{position:static;justify-self:start;margin-bottom:2px;font-style:normal;font-size:10px;font-weight:700;padding:1px 6px;background:var(--line);color:var(--grey)}#modeGridIn button:focus-visible{outline:2px solid var(--yellow);outline-offset:2px}'; document.head.appendChild(st); }

  const start = id => {
    if (MODES.find(m => m.id === id)?.soon) return;
    job = null; cardT = 0; cardEl.classList.remove('on'); jobEl.classList.remove('on'); pickBeacon.visible = dropBeacon.visible = false;
    mode = id; P.modes.last = id; ctx.save();
    if (id === 'taxi' || id === 'delivery') newJob();
    else if (id === 'attack') { ctx.say('Time Attack: pick a race or a time trial in the Events panel', 4); ctx.openEvents && ctx.openEvents(); }
    else ctx.say('Free Drive: speed traps, jumps and tokens all along the road', 3.5);
  };

  return {
    renderStart, start, openMenu, closeMenu, get menuOpen() { return overlay.classList.contains('on'); }, get selected() { return startSel; }, get mode() { return mode; },
    update(dt, s) {
      if (s.paused) return; const car = ctx.car(); if (!car) return;
      if (!s.onFoot && !s.inRun) updateSkill(dt, car, s.traffic); else if (s.inRun) { SK.el.className = ''; }
      if (mode === 'taxi' || mode === 'delivery') updateJob(dt, car);
    },
    route: () => { if (!job || job.carV === undefined) return []; const rt = routeTo(job.stage === 'pickup' ? job.a : job.b), o = []; let w = job.carV, n = 0; while (w >= 0 && n++ < 400) { o.push(V[w]); w = rt.nxt[w]; } return o; },
    pins: () => job ? [{ x: (job.stage === 'pickup' ? job.a : job.b).x, z: (job.stage === 'pickup' ? job.a : job.b).z, col: job.stage === 'pickup' ? '#ffd60a' : '#2f7bff', n: (job.stage === 'pickup' ? 'Pick up: ' : 'Drop off: ') + (job.stage === 'pickup' ? job.a : job.b).name }] : [],
    debug: () => ({ mode, job: job && { stage: job.stage, a: job.a.name, b: job.b.name, t: job.t, limit: job.limit, ideal: job.ideal, meter: job.meter, dist: job.dist, routeD: job.routeD }, chain: SK.chain, mult: SK.mult, cash: P.cash, stops: stops.map(s => [s.name, Math.round(s.x), Math.round(s.z)]) }),
  };
}
