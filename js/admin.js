// Admin / test panel: drive any car without buying it, run timed acceleration and braking tests on a straight,
// tune power, grip, mass and downforce live, switch off damage, move anywhere, set time, weather and how busy the
// streets are, and watch the frame cost. Opens with F2 (or the ` key), or ?admin in the address.
import * as THREE from 'three';

const CSS = `
#adm{position:fixed;top:var(--s2);right:var(--s2);bottom:var(--s2);width:380px;z-index:15;display:none;flex-direction:column;background:rgba(0,0,0,.9);font:400 var(--t2)/1.35 var(--font);color:#fff;pointer-events:auto}
#adm.on{display:flex}
#adm header{display:flex;align-items:center;justify-content:space-between;padding:var(--s2) var(--s2) var(--s1) var(--s2)}
#adm header h2{margin:0;font:900 var(--t4)/1 var(--font);font-style:italic}
#adm header span{color:var(--grey-2);font-size:var(--t1)}
#adm nav{display:flex;gap:2px;padding:0 var(--s2)}
#adm nav button{flex:1;height:32px;border:0;background:var(--panel-2);font-weight:700;font-size:var(--t1)}
#adm nav button[aria-selected=true]{background:var(--yellow);color:#000}
#adm .body{flex:1;overflow:auto;padding:var(--s2)}
#adm section{display:none} #adm section.on{display:block}
#adm h3{margin:var(--s2) 0 var(--s1);font:700 var(--t1)/1 var(--font);color:var(--grey)}
#adm h3:first-child{margin-top:0}
#adm .cars{display:grid;grid-template-columns:1fr 1fr;gap:4px}
#adm .cars button{border:0;background:var(--panel-2);text-align:left;padding:var(--s1);display:grid;gap:2px}
#adm .cars button b{font-size:var(--t2)} #adm .cars button small{color:var(--grey-2);font-size:var(--t1)}
#adm .cars button[aria-pressed=true]{box-shadow:inset 4px 0 0 var(--yellow);background:rgba(255,214,10,.12)}
#adm .tele{display:grid;grid-template-columns:repeat(4,1fr);gap:2px;font-variant-numeric:tabular-nums}
#adm .tele div{background:var(--panel-2);padding:6px var(--s1)} #adm .tele small{display:block;color:var(--grey-2);font-size:11px} #adm .tele b{font-size:var(--t3)}
#adm .res{display:grid;grid-template-columns:1fr auto;gap:2px var(--s2);font-variant-numeric:tabular-nums}
#adm .res b{text-align:right}
#adm .row{display:flex;gap:4px;flex-wrap:wrap}
#adm .row button,#adm .btn{height:32px;padding:0 var(--s2);border:0;background:var(--panel-2);font-weight:700}
#adm .row button.go,#adm .btn.go{background:var(--yellow);color:#000}
#adm label.sl{display:grid;grid-template-columns:96px 1fr 44px;align-items:center;gap:var(--s1);margin:6px 0}
#adm label.sl output{text-align:right;font-variant-numeric:tabular-nums}
#adm input[type=range]{width:100%;accent-color:var(--yellow)}
#adm label.ck{display:flex;align-items:center;gap:var(--s1);margin:6px 0}
#adm input[type=checkbox]{accent-color:var(--yellow);width:16px;height:16px}
#adm select{background:#222;border:0;height:32px;padding:0 var(--s1)}
#adm .note{color:var(--grey-2);font-size:var(--t1);margin-top:var(--s1)}
#admLog{max-height:140px;overflow:auto;font-variant-numeric:tabular-nums}
`;

export function makeAdmin(ctx) {
  const el = document.createElement('div'); el.id = 'adm';
  el.innerHTML = `<style>${CSS}</style><header><div><h2>Test bench</h2><span>Admin · F2 to close</span></div><button class="btn" data-x="close">Close</button></header>
  <nav><button data-t="cars" aria-selected="true">Cars</button><button data-t="tune" aria-selected="false">Tuning</button><button data-t="world" aria-selected="false">World</button><button data-t="perf" aria-selected="false">Stats</button></nav>
  <div class="body">
    <section data-t="cars" class="on">
      <h3>Drive any car (not added to your garage)</h3><div class="cars" id="admCars"></div>
      <h3>Live</h3><div class="tele" id="admTele"></div>
      <h3>Timed tests on the highway straight</h3>
      <div class="row"><button class="go" data-x="launch">Launch: 0–100, 0–200, ¼ mile, top speed</button><button data-x="brake">Braking 100–0</button></div>
      <div class="res" id="admRes" style="margin-top:8px"></div>
      <div class="note">The car is placed on a straight, the throttle and brakes are driven for you, results land here. Press any driving key to abort.</div>
      <h3>Log</h3><div id="admLog" class="res"></div>
    </section>
    <section data-t="tune">
      <h3>Live tuning for the car you're in</h3><div id="admTune"></div>
      <div class="row" style="margin-top:8px"><button data-x="resetTune">Reset this car</button></div>
      <h3>Driving aids</h3>
      <label class="ck"><input type="checkbox" id="admTC"> Traction control</label>
    </section>
    <section data-t="world">
      <h3>Cheats</h3>
      <label class="ck"><input type="checkbox" id="admGod"> No damage</label>
      <div class="row"><button data-x="repair">Repair</button><button data-x="cash">+$100,000</button><button data-x="unlock">Own every car</button><button data-x="flip">Upright</button></div>
      <h3>Go to</h3><div class="row" id="admGo"></div>
      <h3>Time and weather</h3>
      <label class="sl">Hour <input type="range" id="admHour" min="0" max="24" step=".25"><output></output></label>
      <label class="ck"><input type="checkbox" id="admFreeze"> Stop the clock</label>
      <select id="admWx"></select>
      <h3>Streets</h3>
      <label class="sl">Traffic <input type="range" id="admTraffic" min="0" max="1" step=".05"><output></output></label>
      <label class="sl">People <input type="range" id="admPeds" min="0" max="1" step=".05"><output></output></label>
    </section>
    <section data-t="perf"><h3>Frame</h3><div class="res" id="admPerf"></div><div class="note">Triangles and draw calls are for the last frame, all passes included.</div></section>
  </div>`;
  document.body.appendChild(el);
  const $ = s => el.querySelector(s), A = { on: false, god: false, auto: null, test: null };
  const SPECS = ctx.SPECS, base = {};
  for (const k in SPECS) base[k] = { torque: SPECS[k].torque, mu: SPECS[k].mu, mass: SPECS[k].mass, ClA: SPECS[k].ClA, brake: SPECS[k].brake, vmax: SPECS[k].vmax };
  const log = (a, b) => { const l = $('#admLog'); l.insertAdjacentHTML('afterbegin', `<span>${a}</span><b>${b}</b>`); };

  // tabs
  el.querySelectorAll('nav button').forEach(b => b.onclick = () => { el.querySelectorAll('nav button').forEach(x => x.setAttribute('aria-selected', x === b)); el.querySelectorAll('section').forEach(s => s.classList.toggle('on', s.dataset.t === b.dataset.t)); });
  // cars
  const renderCars = () => { const cur = ctx.car().spec.key; $('#admCars').innerHTML = Object.values(SPECS).map(s => `<button data-car="${s.key}" aria-pressed="${s.key === cur}"><b>${s.name}</b><small>${s.drive || ''} · ${Math.round(s.torque * s.peak / 9549 * 1.341 * .93)} hp · ${s.mass} kg</small></button>`).join(''); };
  $('#admCars').onclick = e => { const b = e.target.closest('button[data-car]'); if (!b) return; ctx.spawn(b.dataset.car); setTimeout(() => { renderCars(); renderTune(); }, 400); };
  // tuning
  const TUNE = [['Power', 'torque', .3, 3, .05], ['Grip', 'mu', .5, 2, .02], ['Mass', 'mass', .5, 1.6, .02], ['Downforce', 'ClA', 0, 4, .05], ['Brakes', 'brake', .4, 2.5, .05], ['Top speed', 'vmax', .5, 1.6, .02]];
  const renderTune = () => { const S = ctx.car().spec, B = base[S.key];
    $('#admTune').innerHTML = TUNE.map(([n, k, lo, hi, st]) => { const f = B[k] ? S[k] / B[k] : (k === 'ClA' ? S[k] : 1); return `<label class="sl">${n} <input type="range" data-k="${k}" min="${lo}" max="${hi}" step="${st}" value="${f}"><output>${k === 'ClA' && !B[k] ? f.toFixed(2) : '×' + f.toFixed(2)}</output></label>`; }).join('');
    $('#admTC').checked = ctx.car().tc !== false; };
  $('#admTune').oninput = e => { const i = e.target; if (!i.dataset.k) return; const S = ctx.car().spec, B = base[S.key], k = i.dataset.k, f = +i.value;
    S[k] = B[k] ? B[k] * f : f; if (k === 'mass') ctx.car().m = S.mass; i.nextElementSibling.textContent = k === 'ClA' && !B[k] ? f.toFixed(2) : '×' + f.toFixed(2); };
  $('#admTC').onchange = e => { ctx.car().tc = e.target.checked; };
  // world
  const hour = $('#admHour'), wx = $('#admWx');
  wx.innerHTML = Object.entries(ctx.WEATHERS).map(([k, w]) => `<option value="${k}">${w.name}</option>`).join('');
  hour.oninput = () => { ctx.atmo().time = +hour.value; hour.nextElementSibling.textContent = ctx.atmo().clockText(); };
  $('#admFreeze').onchange = e => { ctx.atmo().daySpeed = e.target.checked ? 0 : (A.daySpeed || ctx.atmo().daySpeed || 1); };
  wx.onchange = () => ctx.setWeather(wx.value);
  const tr = $('#admTraffic'), pe = $('#admPeds'); tr.oninput = () => { ctx.density.traffic = +tr.value; tr.nextElementSibling.textContent = Math.round(tr.value * 100) + '%'; }; pe.oninput = () => { ctx.density.peds = +pe.value; pe.nextElementSibling.textContent = Math.round(pe.value * 100) + '%'; };
  $('#admGod').onchange = e => { A.god = e.target.checked; };
  const gos = () => ctx.places(); const renderGo = () => { $('#admGo').innerHTML = gos().map((p, i) => `<button data-go="${i}">${p.n}</button>`).join(''); };
  $('#admGo').onclick = e => { const b = e.target.closest('button[data-go]'); if (!b) return; const p = gos()[+b.dataset.go]; ctx.teleport(p.x, p.z, p.n); };
  el.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (!b) return; const x = b.dataset.x;
    if (x === 'close') toggle(false); if (x === 'repair') ctx.repair(); if (x === 'cash') { ctx.profile().cash += 100000; ctx.save(); log('Cash', '+$100,000'); }
    if (x === 'unlock') { ctx.unlockAll(); log('Garage', 'every car owned'); } if (x === 'flip') ctx.recover();
    if (x === 'launch') startTest('launch'); if (x === 'brake') startTest('brake'); if (x === 'resetTune') { const S = ctx.car().spec; Object.assign(S, base[S.key]); ctx.car().m = S.mass; renderTune(); } });
  // launch/brake tests
  const startTest = kind => { ctx.quiet(true); const st = ctx.straight(); const car = ctx.car(); car.place(st.x, st.z, st.yaw, st.h); car.vel.set(0, 0, 0); if (car.w) car.w.set(0, 0, 0); car.damage = 0; ctx.repair();
    A.test = { kind, t: 0, d: 0, phase: kind === 'brake' ? 'build' : 'go', r: {}, x: st.x, z: st.z, top: 0, hold: .8 }; $('#admRes').innerHTML = '<span>Running…</span><b></b>'; ctx.snapCamera(); };
  const tickTest = dt => { const T = A.test; if (!T) return; const car = ctx.car(), v = Math.abs(car.fwdSpeed) * 3.6;
    if (T.hold > 0) { T.hold -= dt; A.auto = { throttle: 0, brake: 1, steer: 0 }; return; }
    T.t += dt; T.d += Math.abs(car.fwdSpeed) * dt; T.top = Math.max(T.top, v);
    if (T.kind === 'launch') { A.auto = { throttle: 1, brake: 0, steer: 0 };
      if (v >= 100 && !T.r.t100) T.r.t100 = T.t; if (v >= 200 && !T.r.t200) T.r.t200 = T.t; if (T.d >= 402.3 && !T.r.q) { T.r.q = T.t; T.r.qv = v; }
      if (T.t > 30 || T.d > 2600) finish(); }
    else { if (T.phase === 'build') { A.auto = { throttle: 1, brake: 0, steer: 0 }; if (v >= 100) { T.phase = 'stop'; T.d = 0; T.t = 0; } if (T.t > 25) finish(); } else { A.auto = { throttle: 0, brake: 1, steer: 0 }; if (v < .5) { T.r.stop = T.d; T.r.stopT = T.t; finish(); } } } };
  const finish = () => { const T = A.test, car = ctx.car(), r = T.r, n = car.spec.name; A.auto = null; A.test = null; ctx.quiet(false); const rows = [];
    if (T.kind === 'launch') { rows.push(['0–100 km/h', r.t100 ? r.t100.toFixed(2) + ' s' : '–'], ['0–200 km/h', r.t200 ? r.t200.toFixed(2) + ' s' : '–'], ['¼ mile', r.q ? `${r.q.toFixed(2)} s @ ${Math.round(r.qv)} km/h` : '–'], ['Top speed seen', Math.round(T.top) + ' km/h']); log(n, `0–100 ${r.t100 ? r.t100.toFixed(2) : '–'} s · ${Math.round(T.top)} km/h`); }
    else { rows.push(['100–0 km/h', r.stop ? r.stop.toFixed(1) + ' m' : '–'], ['Time', r.stopT ? r.stopT.toFixed(2) + ' s' : '–']); log(n, `100–0 ${r.stop ? r.stop.toFixed(1) : '–'} m`); }
    $('#admRes').innerHTML = rows.map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join(''); };
  // live readout
  let tT = 0, t0 = null;
  const tick = dt => {
    tickTest(dt);
    { const c = ctx.car(), k = Math.abs(c.fwdSpeed) * 3.6; if (k < 1) t0 = { t: 0 }; else if (t0 && !t0.done) { t0.t += dt; if (k >= 100) { t0.done = t0.t; if (!A.test && A.on && t0.t > 1.5) log(c.spec.name, `0–100 driven ${t0.done.toFixed(2)} s`); } } }
    if (!A.on) return; tT -= dt; if (tT > 0) return; tT = .12;
    const car = ctx.car(), S = car.spec, kmh = Math.abs(car.fwdSpeed) * 3.6;
    const cells = [['km/h', Math.round(kmh)], ['rpm', Math.round(car.rpm || 0)], ['gear', car.mode === 'D' ? 'D' + (car.gear || '') : car.mode], ['damage', Math.round((car.damage || 0) * 100) + '%'],
      ['lat g', (car.latG || 0).toFixed(2)], ['lon g', (car.lonG || 0).toFixed(2)], ['power', Math.round(S.torque * S.peak / 9549 * 1.341 * .93) + ' hp'], ['mass', Math.round(S.mass) + ' kg'],
      ['drive', S.drive || '–'], ['grip', (S.mu || 1).toFixed(2)], ['downforce', (S.ClA || 0).toFixed(2)], ['vmax', S.vmax + ''],];
    $('#admTele').innerHTML = cells.map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join('');
    if (el.querySelector('section[data-t=perf]').classList.contains('on')) { const i = ctx.renderer.info, st = ctx.stats();
      $('#admPerf').innerHTML = [['FPS', (window.__stats && window.__stats.fps || 0).toFixed(0)], ['Draw calls', i.render.calls], ['Triangles', (i.render.triangles / 1e6).toFixed(2) + ' M'], ['Geometries', i.memory.geometries], ['Textures', i.memory.textures], ...Object.entries(st)].map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join(''); }
  };
  const toggle = on => { A.on = on === undefined ? !A.on : on; el.classList.toggle('on', A.on); if (A.on) { renderCars(); renderTune(); renderGo(); hour.value = ctx.atmo().time % 24; hour.nextElementSibling.textContent = ctx.atmo().clockText(); wx.value = ctx.atmo().weather;
      tr.value = ctx.density.traffic; pe.value = ctx.density.peds; tr.oninput(); pe.oninput(); if (document.pointerLockElement) document.exitPointerLock(); } };
  if (/[?&]admin\b/.test(location.search)) setTimeout(() => toggle(true), 1500);
  A.toggle = toggle; A.tick = tick; A.abort = () => { if (A.test) { A.test = null; A.auto = null; ctx.quiet(false); $('#admRes').innerHTML = '<span>Aborted</span><b></b>'; } };
  return A;
}
