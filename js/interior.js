import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { normalFromNoise, shared } from './env.js';

import { STATIONS } from './audio.js';
export { STATIONS };
let grainN = null, leatherN = null;
const canvasTex = (w, h, draw, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
function woodTex() { return canvasTex(512, 128, (g, w, h) => { g.fillStyle = '#5a3018'; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(${120 + Math.random() * 60},${60 + Math.random() * 30},${20 + Math.random() * 15},${.25 + Math.random() * .4})`; g.lineWidth = 1 + Math.random() * 3; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * .02 + i) * 8 + Math.sin(x * .07 + i * 2) * 3); g.stroke(); } for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(40,18,6,.35)'; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 3 + Math.random() * 10, 2 + Math.random() * 5, 0, 0, 7); g.fill(); } }); }
function carbonTex() { const t = canvasTex(64, 64, (g) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const a = (x + y) % 2; const gr = g.createLinearGradient(x * 8, y * 8, x * 8 + (a ? 8 : 0), y * 8 + (a ? 0 : 8)); gr.addColorStop(0, '#1a1b1d'); gr.addColorStop(.5, '#3a3c40'); gr.addColorStop(1, '#141517'); g.fillStyle = gr; g.fillRect(x * 8, y * 8, 8, 8); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 2); return t; }

function dialTex(max, step, label, redFrom, isRpm) {
  return canvasTex(512, 512, (g, w) => {
    const c = w / 2; g.fillStyle = '#050607'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill();
    const a0 = Math.PI * .75, a1 = Math.PI * 2.25, R = c * .9;
    if (redFrom) { g.strokeStyle = '#b3261e'; g.lineWidth = 18; g.beginPath(); g.arc(c, c, R - 12, a0 + (a1 - a0) * redFrom / max, a1); g.stroke(); }
    for (let v = 0; v <= max + 1e-6; v += step / 4) {
      const a = a0 + (a1 - a0) * v / max, major = Math.abs(v / step - Math.round(v / step)) < 1e-6, l = major ? 34 : 16;
      g.strokeStyle = major ? '#f2f2f2' : '#9aa0a4'; g.lineWidth = major ? 6 : 3; g.beginPath(); g.moveTo(c + Math.cos(a) * R, c + Math.sin(a) * R); g.lineTo(c + Math.cos(a) * (R - l), c + Math.sin(a) * (R - l)); g.stroke();
      if (major) { g.fillStyle = '#f2f2f2'; g.font = `600 ${isRpm ? 44 : 36}px "Saira Semi Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(isRpm ? v / 1000 : v, c + Math.cos(a) * (R - 70), c + Math.sin(a) * (R - 70)); }
    }
    g.fillStyle = '#8c949a'; g.font = '30px "Saira Semi Condensed", sans-serif'; g.textAlign = 'center'; g.fillText(label, c, c + 120);
  });
}

export function buildInterior(car, model, audio) {
  const S = car.spec, P = model.profile, body = model.body, cab = new THREE.Group(); body.add(cab);
  // with a detailed glTF car the model's own cabin is used; our trim, seats and panels go on a hidden layer and only the working controls stay
  const CK = S.cockpit && model.gltf ? S.cockpit : null, minimal = !!CK, shell = new THREE.Group(); cab.add(shell); shell.visible = !minimal; let layer = cab;
  grainN = grainN || normalFromNoise(256, 1.2, 6); leatherN = leatherN || normalFromNoise(256, 2.5, 7);
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, ...o });
  const dash = M(S.colors.dash, { roughness: .78, normalMap: grainN, normalScale: new THREE.Vector2(.25, .25) });
  const dashUp = M(new THREE.Color(S.colors.dash).multiplyScalar(.8), { roughness: .85, normalMap: grainN, normalScale: new THREE.Vector2(.3, .3) });
  const leather = M(S.colors.seat, { roughness: .55, normalMap: leatherN, normalScale: new THREE.Vector2(.35, .35) });
  const leather2 = M(new THREE.Color(S.colors.seat).multiplyScalar(.82), { roughness: .6, normalMap: leatherN, normalScale: new THREE.Vector2(.4, .4) });
  const piano = M(0x050506, { roughness: .07, metalness: .3 }), alu = M(0xb9bdc0, { metalness: 1, roughness: .28 }), chrome = M(0xe3e6e8, { metalness: 1, roughness: .1 });
  const rubber = M(0x101011, { roughness: .9 }), carpet = M(0x1d1e20, { roughness: 1, normalMap: leatherN, normalScale: new THREE.Vector2(.8, .8) });
  const stitch = new THREE.MeshBasicMaterial({ color: S.colors.stitch });
  const trim = S.wood ? M(0xffffff, { map: woodTex(), roughness: .2, metalness: .05 }) : M(0xffffff, { map: carbonTex(), roughness: .25, metalness: .4 });
  const ambient = new THREE.MeshBasicMaterial({ color: S.low ? 0xff3322 : 0xffb070 }); ambient.color.multiplyScalar(0);
  const act = [];
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = layer) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m; };
  const rbox = (w, h, d, r = .02) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - .001, h / 2 - .001, d / 2 - .001));
  const click = (m, label, fn, key) => { m.userData.act = fn; m.userData.label = label + (key ? `  [${key}]` : ''); act.push(m); return m; };
  const cz = CK ? CK.cz : P.cab1, cy = CK ? CK.cy : P.belt(P.cab1), floorY = CK ? CK.floorY : (S.low ? .2 : S.floorY || .26), DX = CK ? CK.DX : S.W * .205;
  const innerW = z => P.hw(z) * 1.9 - .22;
  layer = shell;
  // ---------- dashboard ----------
  { const s = new THREE.Shape(); const z0 = cz + .02;
    s.moveTo(z0, cy - .05); s.quadraticCurveTo(cz - .25, cy + .07, cz - .48, cy + .05); s.quadraticCurveTo(cz - .6, cy + .02, cz - .62, cy - .12);
    s.lineTo(cz - .58, cy - .3); s.quadraticCurveTo(cz - .5, floorY + .2, cz - .25, floorY + .14); s.lineTo(z0, floorY + .14); s.lineTo(z0, cy - .05);
    const w = innerW(cz - .3); const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelSize: .02, bevelThickness: .03, bevelSegments: 4, curveSegments: 16 });
    g.rotateY(-Math.PI / 2); g.translate(w / 2, 0, 0); g.computeVertexNormals();
    layer.add(new THREE.Mesh(g, dash));
    add(rbox(w + .02, .05, .36, .02), dashUp, 0, cy + .045, cz - .2);                                           // soft upper pad
    add(rbox(w - .02, .035, .02, .01), trim, 0, cy - .14, cz - .6);                                              // trim strip
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(w * .48, .004, .004), ambient, sx * w * .25, cy - .118, cz - .612);
  }
  // ---------- vents ----------
  const vent = (x, y, z, round) => {
    const g = new THREE.Group(); g.position.set(x, y, z); layer.add(g);
    if (round) {
      add(new THREE.TorusGeometry(.055, .012, 10, 32), alu, 0, 0, 0, 0, 0, 0, g);
      add(new THREE.CylinderGeometry(.052, .052, .04, 24, 1, true), M(0x070707, { side: THREE.DoubleSide }), 0, 0, .02, Math.PI / 2, 0, 0, g);
      for (let i = -2; i <= 2; i++) add(new THREE.BoxGeometry(.1 - Math.abs(i) * .012, .006, .02), piano, 0, i * .018, .005, 0, 0, 0, g);
      add(new THREE.CylinderGeometry(.012, .012, .02, 12), alu, 0, 0, -.005, Math.PI / 2, 0, 0, g);
    } else {
      add(rbox(.17, .075, .025, .012), chrome, 0, 0, .004, 0, 0, 0, g); add(rbox(.155, .062, .03, .01), M(0x080808), 0, 0, 0, 0, 0, 0, g);
      for (let i = -2; i <= 2; i++) add(new THREE.BoxGeometry(.15, .005, .022), piano, 0, i * .012, -.004, 0, 0, 0, g);
    }
    return g;
  };
  const vr = S.low;
  for (const sx of [-1, 1]) vent(sx * (innerW(cz - .55) / 2 - .1), cy - .07, cz - .615, vr);
  vent(.1, cy - .06, cz - .615, vr); vent(-.1, cy - .06, cz - .615, vr);
  layer = cab;
  // ---------- binnacle and gauges ----------
  const gaugeY = cy + .015, gaugeZ = cz - .5;
  add(new THREE.CylinderGeometry(.2, .2, .34, 24, 1, true, -Math.PI / 2, Math.PI), dashUp, DX, gaugeY + .01, gaugeZ + .04, 0, 0, Math.PI / 2).scale.set(.38, 1, 1);
  const needles = [];
  const pod = (x, tex, max, isRpm) => {
    const g = new THREE.Group(); g.position.set(DX + x, gaugeY, gaugeZ); g.rotation.x = .12; layer.add(g);
    add(new THREE.CylinderGeometry(.088, .09, .06, 32, 1, true), M(0x0a0a0a, { side: THREE.DoubleSide, roughness: .4 }), 0, 0, .03, Math.PI / 2, 0, 0, g);
    add(new THREE.TorusGeometry(.089, .006, 8, 40), chrome, 0, 0, 0, 0, 0, 0, g);
    const face = add(new THREE.CircleGeometry(.086, 40), new THREE.MeshBasicMaterial({ map: tex }), 0, 0, .058, 0, Math.PI, 0, g);
    const nd = new THREE.Group(); nd.position.z = .054; g.add(nd);
    const needle = add(new THREE.BoxGeometry(.004, .07, .002), new THREE.MeshBasicMaterial({ color: 0xff3b1f }), 0, .034, 0, 0, 0, 0, nd);
    add(new THREE.CylinderGeometry(.009, .009, .01, 16), M(0x111111, { metalness: .5, roughness: .3 }), 0, 0, -.003, Math.PI / 2, 0, 0, nd);
    needles.push({ nd, max, isRpm, face }); void needle; return g;
  };
  pod(.1, dialTex(S.vmax, 20, 'km/h', 0, false), S.vmax, false);
  pod(-.1, dialTex(Math.ceil(S.maxRpm / 1000) * 1000, 1000, 'x1000 /min', S.maxRpm - 500, true), Math.ceil(S.maxRpm / 1000) * 1000, true);
  const mfd = document.createElement('canvas'); mfd.width = 256; mfd.height = 192; const mfdTex = new THREE.CanvasTexture(mfd); mfdTex.colorSpace = THREE.SRGBColorSpace;
  add(new THREE.PlaneGeometry(.085, .064), new THREE.MeshBasicMaterial({ map: mfdTex }), DX, gaugeY - .005, gaugeZ + .052, .12, Math.PI, 0);
  // ---------- centre stack ----------
  const screen = document.createElement('canvas'); screen.width = 512; screen.height = 320; const scrTex = new THREE.CanvasTexture(screen); scrTex.colorSpace = THREE.SRGBColorSpace;
  const stackZ = cz - .6, stackY = cy - .15;
  add(rbox(.32, .23, .03, .015), piano, 0, stackY, stackZ + .01, .18);
  const scr = add(new THREE.PlaneGeometry(.285, .178), new THREE.MeshBasicMaterial({ map: scrTex, toneMapped: false }), 0, stackY + .002, stackZ - .0065, .18, Math.PI, 0);
  let tab = 'drive', station = 0, radioOn = false, acTemp = 21, fan = 2, vol = .6;
  click(scr, 'Touch screen', (uv) => {
    const x = uv.x * 512, y = (1 - uv.y) * 320;
    if (y < 48) { tab = ['drive', 'media', 'car', 'assist'][Math.min(3, Math.floor(x / 128))]; return; }
    if (tab === 'drive') { if (y > 220) car.driveMode = x < 256 ? 'comfort' : 'sport'; }
    else if (tab === 'media') { if (y > 250) { if (x < 128) station = (station + STATIONS.length - 1) % STATIONS.length; else if (x < 256) radioOn = !radioOn; else if (x < 384) station = (station + 1) % STATIONS.length; else vol = vol >= 1 ? .2 : vol + .2; audio.radio(radioOn ? STATIONS[station] : null, vol); } else if (y > 58) { station = Math.min(STATIONS.length - 1, Math.floor((y - 58) / 38)); radioOn = true; audio.radio(STATIONS[station], vol); } }
    else if (tab === 'car') { const row = Math.floor((y - 56) / 48); if (row === 0) car.interiorLight = !car.interiorLight; else if (row === 2) car.wipers = (car.wipers + 1) % 3; }
    else if (tab === 'assist') { const row = Math.floor((y - 56) / 48); if (row === 0) car.abs = !car.abs; else if (row === 1) car.tc = !car.tc; else if (row === 2) car.driveMode = car.driveMode === 'sport' ? 'comfort' : 'sport'; }
  });
  // buttons row and climate panel
  const btnTex = (t, col = '#d8dde0') => canvasTex(128, 64, (g) => { g.fillStyle = '#141516'; g.fillRect(0, 0, 128, 64); g.fillStyle = col; g.font = '600 26px "Saira Semi Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 64, 33); });
  const hazard = add(rbox(.05, .03, .02, .006), M(0xffffff, { map: btnTex('▲', '#ff4a3a'), emissive: 0xff2010, emissiveIntensity: 0 }), 0, stackY - .14, stackZ + .01, .18, Math.PI, 0);
  click(hazard, 'Hazard lights', () => { car.hazard = !car.hazard; }, 'X');
  const rowBtns = [['ESC', () => { car.tc = !car.tc; }, 'Traction control'], ['ABS', () => { car.abs = !car.abs; }, 'ABS'], ['SPORT', () => { car.driveMode = car.driveMode === 'sport' ? 'comfort' : 'sport'; }, 'Drive mode', 'T']];
  const btnMeshes = rowBtns.map(([t, fn, lab, key], i) => click(add(rbox(.055, .026, .02, .006), M(0xffffff, { map: btnTex(t), emissive: 0x2a7cff, emissiveIntensity: 0 }), -.09 + i * .06, stackY - .175, stackZ + .015, .18, Math.PI, 0), lab, fn, key));
  const knob = (x, label, fn) => { const k = add(new THREE.CylinderGeometry(.03, .032, .03, 28), alu, x, stackY - .235, stackZ + .025, Math.PI / 2 + .18, 0, 0); add(new THREE.TorusGeometry(.031, .004, 6, 28), M(0xff5a20, { emissive: 0xff3010, emissiveIntensity: .6 }), x, stackY - .235, stackZ + .009, .18, 0, 0); return click(k, label, fn); };
  const kT = knob(.09, 'Temperature', () => { acTemp = acTemp >= 26 ? 17 : acTemp + 1; kT.rotation.y += .4; });
  const kF = knob(-.09, 'Fan speed', () => { fan = (fan + 1) % 5; audio.fan(fan); kF.rotation.y += .5; });
  const kV = knob(0, 'Radio volume', () => { vol = vol >= 1 ? .2 : vol + .2; if (radioOn) audio.radio(STATIONS[station], vol); kV.rotation.y += .4; });
  // ---------- console, gear lever, handbrake ----------
  const conZ0 = cz - .62, conZ1 = -1.0 + (S.low ? .1 : 0);
  layer = shell;
  add(rbox(.24, .26, conZ0 - conZ1, .04), dash, 0, floorY + .12, (conZ0 + conZ1) / 2);
  add(rbox(.25, .02, conZ0 - conZ1 - .05, .01), trim, 0, floorY + .26, (conZ0 + conZ1) / 2 + .02);
  const armrest = add(rbox(.2, .08, .32, .035), leather, 0, floorY + .3, conZ1 + .2);
  add(new THREE.BoxGeometry(.004, .004, .3), stitch, .085, floorY + .342, conZ1 + .2); add(new THREE.BoxGeometry(.004, .004, .3), stitch, -.085, floorY + .342, conZ1 + .2);
  for (const sx of [-.05, .05]) add(new THREE.CylinderGeometry(.036, .036, .03, 20, 1, true), M(0x0b0b0b, { side: THREE.DoubleSide }), sx, floorY + .26, conZ1 + .48);
  layer = cab;
  const lever = new THREE.Group(); lever.position.set(0, floorY + .27, conZ0 - .22); layer.add(lever);
  const gearPlate = canvasTex(128, 256, () => {});
  const drawGate = () => { const g = gearPlate.image.getContext('2d'); g.fillStyle = '#121314'; g.fillRect(0, 0, 128, 256); const ls = car.manual ? ['+', 'M', '-'] : ['P', 'R', 'N', 'D']; ls.forEach((l, i) => { const on = car.manual ? false : car.mode === l && car.engineOn; g.fillStyle = on ? '#ffffff' : '#6c7378'; g.font = `600 ${on ? 52 : 44}px "Saira Semi Condensed", sans-serif`; g.textAlign = 'center'; g.fillText(l, 96, 60 + i * (car.manual ? 70 : 56)); }); gearPlate.needsUpdate = true; };
  const plate = add(new THREE.PlaneGeometry(.12, .2), M(0xffffff, { map: gearPlate, roughness: .3 }), 0, floorY + .272, conZ0 - .2, -Math.PI / 2);
  if (S.low) {
    add(new THREE.ConeGeometry(.045, .08, 16, 1, true), leather2, 0, .03, 0, 0, 0, 0, lever);
    add(new THREE.CylinderGeometry(.008, .008, .11, 8), alu, 0, .08, 0, 0, 0, 0, lever);
    const k = add(new THREE.SphereGeometry(.03, 20, 14), leather, 0, .14, 0, 0, 0, 0, lever); k.scale.y = 1.15;
    add(new THREE.TorusGeometry(.03, .004, 6, 20), M(S.colors.accent), 0, .14, 0, Math.PI / 2, 0, 0, lever);
  } else {
    add(rbox(.04, .09, .06, .015), leather, 0, .06, 0, -.15, 0, 0, lever);
    add(rbox(.045, .018, .065, .008), chrome, 0, .11, -.005, -.15, 0, 0, lever);
    add(rbox(.07, .03, .09, .01), piano, 0, .012, 0, 0, 0, 0, lever);
  }
  const gearZones = ['P', 'R', 'N', 'D'].map((gch, i) => { const z = add(new THREE.PlaneGeometry(.12, .05), new THREE.MeshBasicMaterial({ visible: false }), 0, floorY + .275, conZ0 - .2 - .075 + i * .05, -Math.PI / 2); return click(z, 'Gear ' + gch, () => { if (car.manual) { car.shift(i < 2 ? 1 : -1); return; } if (!car.setMode(gch)) audio.beep(); }); });
  void gearZones; void plate;
  click(lever.children[lever.children.length - 1], 'Gear lever (click: next gear)', () => { car.setMode(car.mode === 'D' ? 'N' : car.mode === 'N' ? 'R' : car.mode === 'R' ? 'P' : 'D'); });
  let hb;
  if (S.low) { hb = new THREE.Group(); hb.position.set(.07, floorY + .27, conZ1 + .55); layer.add(hb); const l = add(rbox(.035, .035, .25, .012), leather, 0, 0, .1, 0, 0, 0, hb); add(new THREE.CylinderGeometry(.012, .012, .02, 10), alu, 0, .01, .23, Math.PI / 2, 0, 0, hb); click(l, 'Handbrake', () => { car.parkBrake = !car.parkBrake; }, 'B'); }
  else { hb = add(rbox(.035, .015, .03, .006), M(0xffffff, { map: btnTex('(P)', '#ff5040'), emissive: 0xff2010, emissiveIntensity: 0 }), .085, floorY + .275, conZ0 - .42, -Math.PI / 2); click(hb, 'Electric parking brake', () => { car.parkBrake = !car.parkBrake; }, 'B'); }
  // ---------- steering wheel ----------
  const wheelPivot = new THREE.Group(); wheelPivot.position.set(DX, cy - .1, cz - .76); wheelPivot.rotation.x = .38; layer.add(wheelPivot);
  const wheel = new THREE.Group(); wheelPivot.add(wheel);
  { add(new THREE.CylinderGeometry(.035, .045, .32, 16), dash, DX, cy - .13, cz - .62, Math.PI / 2 + .38);
    const rimG = new THREE.TorusGeometry(.185, .024, 14, 64); const rim = add(rimG, M(0x161617, { roughness: .6, normalMap: leatherN, normalScale: new THREE.Vector2(.5, .5) }), 0, 0, 0, 0, 0, 0, wheel);
    if (S.low) { rim.scale.y = .95; add(new THREE.BoxGeometry(.012, .03, .05), M(S.colors.accent), 0, .185, 0, 0, 0, 0, wheel); }
    const hub = add(new THREE.CylinderGeometry(.07, .075, .06, 32), M(0x141415, { roughness: .5 }), 0, -.005, .01, Math.PI / 2, 0, 0, wheel);
    click(hub, 'Horn', () => { car.horn = true; audio.horn(true); setTimeout(() => { car.horn = false; audio.horn(false); }, 380); }, 'H');
    add(new THREE.TorusGeometry(.04, .006, 8, 24), chrome, 0, -.005, -.022, 0, 0, 0, wheel);
    for (const a of [0, Math.PI]) { const sp = add(rbox(.12, .045, .03, .012), M(0x1c1c1d), Math.cos(a) * .11, -.015, .005, 0, 0, 0, wheel); void sp; add(rbox(.05, .028, .012, .006), M(0xffffff, { map: btnTex(a ? 'MODE' : 'VOL') }), Math.cos(a) * .1, -.01, -.012, 0, Math.PI, 0, wheel); }
    add(rbox(.04, .08, .03, .012), M(0x1c1c1d), 0, -.13, .005, 0, 0, 0, wheel);
    // paddles: removed (automatic gearbox only)
    const pd = [];
    for (const [sx, dir] of []) { const p = add(rbox(.025, .07, .008, .004), alu, sx * .16, .03, .045, 0, 0, sx * .2, wheel); click(p, dir > 0 ? 'Paddle: shift up' : 'Paddle: shift down', () => { car.manual = true; if (car.mode !== 'D') car.setMode('D'); car.shift(dir); audio.click(); }, dir > 0 ? 'Shift' : 'Ctrl'); pd.push(p); }
  }
  const stalkL = new THREE.Group(), stalkR = new THREE.Group(); stalkL.position.set(DX + .055, cy - .14, cz - .72); stalkR.position.set(DX - .055, cy - .14, cz - .72); layer.add(stalkL, stalkR);
  click(add(new THREE.CylinderGeometry(.008, .011, .13, 10), piano, .065, 0, 0, 0, 0, Math.PI / 2, stalkL), 'Indicators', () => { car.indicator = (car.indicator + 1) % 3; }, 'Q / E');
  click(add(new THREE.CylinderGeometry(.008, .011, .13, 10), piano, -.065, 0, 0, 0, 0, Math.PI / 2, stalkR), 'Wipers', () => { car.wipers = (car.wipers + 1) % 3; }, 'K');
  // light switch on the dash by the driver's door, start button right of the column
  const lk = add(new THREE.CylinderGeometry(.03, .03, .025, 24), alu, DX + .29, cy - .2, cz - .6, Math.PI / 2 + .1, 0, 0); 
  const startBtn = add(new THREE.CylinderGeometry(.022, .022, .015, 24), M(0x202122, { emissive: 0xff2010, emissiveIntensity: 0, roughness: .3 }), DX - .3, cy - .17, cz - .6, Math.PI / 2 + .1, 0, 0);
  add(new THREE.TorusGeometry(.025, .004, 8, 28), chrome, DX - .3, cy - .17, cz - .606, .1, 0, 0);
  click(startBtn, 'Engine start / stop', () => toggleEngine(car, audio), 'I');
  layer = shell;
  // ---------- seats ----------
  const seat = (x, z, w, bucket, rear) => {
    const g = new THREE.Group(); g.position.set(x, floorY, z); layer.add(g);
    const roofAt = P.roofY(z - .25), backH = Math.min(bucket ? .62 : .58, roofAt - floorY - .38 - .06);
    add(rbox(w, .1, .5, .04), leather, 0, .16, .02, 0, 0, 0, g);
    add(rbox(w * .62, .05, .46, .02), leather2, 0, .225, .02, 0, 0, 0, g);
    for (const sx of [-1, 1]) add(rbox(w * .2, bucket ? .1 : .07, .46, .03), leather, sx * w * .4, .24, .02, 0, 0, sx * -.12, g);
    const back = new THREE.Group(); back.position.set(0, .22, -.24); back.rotation.x = -.2; g.add(back);
    add(rbox(w, backH, .12, .04), leather, 0, backH / 2, 0, 0, 0, 0, back);
    add(rbox(w * .6, backH * .88, .03, .015), leather2, 0, backH * .48, .06, 0, 0, 0, back);
    for (const sx of [-1, 1]) { add(rbox(w * .2, backH * .8, .16, .04), leather, sx * w * .42, backH * .45, .03, 0, sx * .25, 0, back); add(new THREE.BoxGeometry(.004, backH * .8, .004), stitch, sx * w * .3, backH * .48, .077, 0, 0, 0, back); }
    if (!rear || backH > .45) {
      if (bucket) add(rbox(w * .55, .16, .1, .04), leather, 0, backH + .06, -.01, 0, 0, 0, back);
      else { add(rbox(w * .45, .14, .09, .04), leather, 0, backH + .12, 0, 0, 0, 0, back); for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(.006, .006, .08, 8), chrome, sx * .05, backH + .03, 0, 0, 0, 0, back); }
    }
    return { g, top: floorY + .22 + backH };
  };
  const seatZ = S.seatZ !== undefined ? S.seatZ : S.low ? -.6 : -.38;
  if (!minimal) { seat(DX, seatZ, .5, S.low); seat(-DX, seatZ, .5, S.low); } // a model with its own cabin brings its own seats
  const rearZ = seatZ - (S.low ? .72 : .95);
  const rearRoom = P.roofY(rearZ) - floorY;
  if (rearRoom > .85 && !minimal) { if (S.doors4) seat(0, rearZ, innerW(rearZ) - .25, false, true); else { seat(DX * .9, rearZ, .42, true, true); seat(-DX * .9, rearZ, .42, true, true); } }
  // seat belt and buckle
  const belt = add(new THREE.BoxGeometry(.05, .64, .006), M(0x18181a), DX - .02, floorY + .62, seatZ - .08, -.1, 0, .72); belt.visible = false;
  car.belt = true;
  // ---------- door cards ----------
  for (const sx of [-1, 1]) {
    const zc = (cz + seatZ - .2) / 2, len = cz - (seatZ - .35), x = sx * (P.hw(zc) * .95 - .1);
    add(rbox(.05, cy - floorY - .1, len, .02), dash, x, (cy + floorY) / 2 - .02, zc);
    add(rbox(.07, .05, len * .5, .02), leather, x - sx * .045, cy - .27, zc - .05);
    add(rbox(.02, .08, len * .9, .01), trim, x - sx * .03, cy - .1, zc);
    add(new THREE.BoxGeometry(.003, .003, len * .85), ambient, x - sx * .042, cy - .155, zc);
    add(rbox(.02, .03, .12, .01), chrome, x - sx * .035, cy - .16, cz - .32);
    add(new THREE.CircleGeometry(.07, 24), M(0x0d0d0d, { roughness: .9, normalMap: leatherN }), x - sx * .028, floorY + .16, zc + .2, 0, sx * -Math.PI / 2, 0);
    add(rbox(.04, .015, .11, .006), piano, x - sx * .07, cy - .245, zc - .1);
  }
  // ---------- floor, pedals ----------
  add(new THREE.BoxGeometry(innerW(0), .03, cz - (-1.7)), carpet, 0, floorY, (cz - 1.7) / 2);
  const pedals = {};
  for (const [k, x, w] of [['brake', DX + .06, .1], ['gas', DX - .12, .06]]) {
    const p = new THREE.Group(); p.position.set(x, floorY + .3, cz - .35); layer.add(p); pedals[k] = p;
    add(rbox(w, .14, .015, .006), alu, 0, -.15, -.03, .5, 0, 0, p); add(new THREE.CylinderGeometry(.008, .008, .2, 8), M(0x222222), 0, -.06, 0, .3, 0, 0, p);
  }
  add(rbox(.08, .2, .015, .006), alu, DX + .25, floorY + .1, cz - .37, .9);
  // ---------- roof: headliner, visors, mirror, dome light ----------
  const rf = (P.roofY(-.3) - .025);
  { // headliner follows the inside of the roof so it never pokes through the body
    let rMax = -1; for (let z = P.cab0; z < P.cab1; z += .02) rMax = Math.max(rMax, P.roofY(z));
    let z0 = P.cab1, z1 = P.cab0; for (let z = P.cab0; z < P.cab1; z += .02) if (P.roofY(z) > rMax - .07) { z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const nz = 24, nx = 8, pos = [], idx = [];
    for (let j = 0; j <= nz; j++) { const z = z0 + (z1 - z0) * j / nz, y = P.roofY(z) - .045, w = P.hw(z) * .68 - .03;
      for (let i = 0; i <= nx; i++) { const u = i / nx * 2 - 1; pos.push(u * w, y - (1 - u * u) * -.012 - Math.abs(u) ** 4 * .05, z); } }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const hl = new THREE.Mesh(g, M(S.low ? 0x2a2a2c : 0x8d887f, { roughness: 1, side: THREE.DoubleSide })); layer.add(hl); cab.userData.hlFront = z1; }
  const domeMat = M(0xe6e2d6, { emissive: 0xffe8b0, emissiveIntensity: 0 }), dome = add(rbox(.18, .02, .1, .008), domeMat, 0, rf - .015, -.05);
  const domeLight = new THREE.PointLight(0xfff0d0, 0, 2.6, 2); domeLight.position.set(0, rf - .12, -.3); layer.add(domeLight);
  click(dome, 'Interior light', () => { car.interiorLight = !car.interiorLight; });
  const visors = [];
  const visorZ = (cab.userData.hlFront || P.cab1 - .55) + .02, roofFrontY = P.roofY(visorZ);
  for (const sx of [-1, 1]) { const vp = new THREE.Group(); vp.position.set(sx * DX, roofFrontY - .05, visorZ); layer.add(vp); const v = add(rbox(.34, .015, .16, .006), M(S.low ? 0x2a2a2c : 0x847f76, { roughness: 1 }), 0, 0, -.08, 0, 0, 0, vp); click(v, 'Sun visor', () => { vp.userData.down = !vp.userData.down; }); visors.push(vp); }
  const prevLayer = layer; layer = cab;
  const mY = CK ? CK.mirror[0] + .09 : roofFrontY, mZ = CK ? CK.mirror[1] + .45 : P.cab1;
  // one wide camera behind the cabin, looking back; the rear-view mirror shows its centre, the door mirrors its sides
  const rt = new THREE.WebGLRenderTarget(640, 200, { type: THREE.HalfFloatType }); /* HDR so the sky does not clip to white */ const mirrorCam = new THREE.PerspectiveCamera(26, 640 / 200, .5, 900);
  if (CK) mirrorCam.position.set(0, 1.25, -1.2); else mirrorCam.position.set(0, P.roofY(P.cab0 + .2) + .07, P.cab0 + .02);
  body.add(mirrorCam);
  const crop = (mesh, u0, u1) => { const uv = mesh.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0)); uv.needsUpdate = true; };
  for (const sm of model.sideMirrors || []) { sm.mesh.geometry = sm.mesh.geometry.clone(); sm.mesh.material = new THREE.MeshBasicMaterial({ map: rt.texture, color: 0xd8e0e6 }); sm.mesh.scale.x = -1; crop(sm.mesh, sm.sx > 0 ? .66 : 0, sm.sx > 0 ? 1 : .34); }
  add(rbox(.27, .08, .03, .02), M(0x111111, { roughness: .4 }), 0, mY - .09, mZ - .44);
  const mm = add(new THREE.PlaneGeometry(.25, .064), new THREE.MeshBasicMaterial({ map: rt.texture }), 0, mY - .09, mZ - .457, 0, Math.PI, 0); mm.scale.x = -1; crop(mm, .3, .7);
  add(new THREE.CylinderGeometry(.008, .008, .05, 8), M(0x111111), 0, mY - .04, mZ - .44);
  layer = prevLayer;
  // glovebox
  const glove = new THREE.Group(); glove.position.set(-DX, cy - .3, cz - .58); layer.add(glove);
  const gb = add(rbox(.36, .14, .02, .01), dash, 0, .07, 0, 0, 0, 0, glove); add(rbox(.08, .015, .02, .006), chrome, 0, .12, -.012, 0, 0, 0, glove);
  click(gb, 'Glovebox', () => { glove.userData.open = !glove.userData.open; audio.click(); });
  layer = cab;
  // airbags
  const airbags = [add(new THREE.SphereGeometry(.2, 20, 14), M(0xf2f2ee, { roughness: .9 }), 0, 0, -.12, 0, 0, 0, wheel), add(new THREE.SphereGeometry(.28, 20, 14), M(0xf2f2ee, { roughness: .9 }), -DX, cy, cz - .7)];
  for (const a of airbags) { a.visible = false; a.scale.setScalar(.01); }
  // ---------- wipers (outside) ----------
  const wipers = [];
  for (const wx of [.42, -.12]) {
    const p = new THREE.Group(); p.position.set(wx, P.belt(P.cab1) + .015, P.cab1 - .02); body.add(p); p.visible = !minimal;
    const tilt = new THREE.Group(); tilt.rotation.x = Math.atan2(P.roofY(P.cab1 - .5) - P.belt(P.cab1), .5); p.add(tilt);
    const holder = new THREE.Group(); tilt.add(holder);
    const arm = add(new THREE.BoxGeometry(.012, .012, .56), M(0x0c0c0c), 0, .012, -.28, 0, 0, 0, holder); void arm;
    wipers.push(holder);
  }
  // ---------- drawing ----------
  let tClock = 0, wipe = 0, chimeT = 0;
  function drawMFD() {
    const g = mfd.getContext('2d'), on = car.engineOn || car.ignition; g.fillStyle = '#050607'; g.fillRect(0, 0, 256, 192);
    if (!on) { g.fillStyle = '#3c4246'; g.font = '22px sans-serif'; g.textAlign = 'center'; g.fillText('START', 128, 104); mfdTex.needsUpdate = true; return; }
    g.textAlign = 'center'; g.fillStyle = '#ffffff'; g.font = '700 64px "Saira Semi Condensed", sans-serif';
    g.fillText(car.mode, 128, 76);
    g.font = '600 34px "Saira Semi Condensed", sans-serif'; g.fillText(Math.round(Math.abs(car.fwdSpeed) * 3.6), 128, 118);
    g.font = '18px "Saira Semi Condensed", sans-serif'; g.fillStyle = '#8f979c'; g.fillText((car.odo / 1000 | 0).toLocaleString() + ' km', 128, 146);
    const warn = []; if (car.parkBrake) warn.push(['(P)', '#ff4433']); if (car.damage > .45) warn.push(['ENGINE', '#ffaa22']); if (!car.tc) warn.push(['TC OFF', '#ffaa22']); if (!car.abs) warn.push(['ABS OFF', '#ffaa22']); if (car.lights === 2) warn.push(['HIGH', '#3f9cff']);
    g.font = '600 17px "Saira Semi Condensed", sans-serif'; warn.slice(0, 4).forEach(([t, c], i) => { g.fillStyle = c; g.fillText(t, 36 + i * 62, 180); });
    const blink = (performance.now() % 800) < 400;
    g.fillStyle = '#28d46a'; g.font = '700 26px sans-serif'; if ((car.indicator === 1 || car.hazard) && blink) g.fillText('◀', 20, 30); if ((car.indicator === 2 || car.hazard) && blink) g.fillText('▶', 236, 30);
    // fuel and temperature bars
    g.fillStyle = '#2a2e31'; g.fillRect(12, 60, 8, 90); g.fillRect(236, 60, 8, 90);
    g.fillStyle = car.fuel < .15 ? '#ffaa22' : '#e6e9eb'; g.fillRect(12, 60 + 90 * (1 - car.fuel), 8, 90 * car.fuel);
    const tt = Math.min(1, car.temp * 1.5); g.fillStyle = tt > .8 ? '#ff4433' : '#e6e9eb'; g.fillRect(236, 60 + 90 * (1 - tt), 8, 90 * tt);
    mfdTex.needsUpdate = true;
  }
  function drawScreen(env) {
    const g = screen.getContext('2d'), on = car.engineOn || car.ignition;
    g.fillStyle = on ? '#0b0e12' : '#020202'; g.fillRect(0, 0, 512, 320); if (!on) { scrTex.needsUpdate = true; return; }
    g.fillStyle = '#141a20'; g.fillRect(0, 0, 512, 48);
    ['Drive', 'Media', 'Car', 'Assists'].forEach((t, i) => { const sel = tab === t.toLowerCase() || (t === 'Assists' && tab === 'assist'); g.fillStyle = sel ? '#3a9bff' : '#8d979f'; g.font = `${sel ? 700 : 500} 21px "Saira Semi Condensed", sans-serif`; g.textAlign = 'center'; g.fillText(t, 64 + i * 128, 31); if (sel) g.fillRect(34 + i * 128, 44, 60, 3); });
    g.textAlign = 'left'; g.fillStyle = '#e8ecef';
    if (tab === 'drive') {
      g.font = '700 64px "Saira Semi Condensed", sans-serif'; g.fillText(Math.round(Math.abs(car.fwdSpeed) * 3.6), 28, 128); g.font = '18px sans-serif'; g.fillStyle = '#8d979f'; g.fillText('km/h', 30, 152);
      g.fillStyle = '#e8ecef'; g.font = '20px "Saira Semi Condensed", sans-serif';
      g.fillText(`${env.place}`, 220, 86); g.fillText(`${env.clock}   ${env.weather}   ${env.temp}°C`, 220, 116); g.fillText(`Trip ${(car.trip / 1000).toFixed(1)} km   Fuel ${Math.round(car.fuel * 100)}%`, 220, 146);
      g.fillText(`A/C ${acTemp}°C   Fan ${fan}`, 220, 176);
      ['comfort', 'sport'].forEach((m, i) => { const sel = car.driveMode === m; g.fillStyle = sel ? '#2a7cff' : '#1c232a'; g.fillRect(20 + i * 246, 228, 226, 70); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 24px "Saira Semi Condensed", sans-serif'; g.fillText(m === 'comfort' ? 'Comfort' : 'Sport', 133 + i * 246, 272); g.textAlign = 'left'; });
    } else if (tab === 'media') {
      STATIONS.forEach((s, i) => { const sel = i === station && radioOn; g.fillStyle = sel ? '#1a3352' : '#141a20'; g.fillRect(16, 58 + i * 38, 480, 33); g.fillStyle = sel ? '#7cc0ff' : '#dfe4e8'; g.font = '19px "Saira Semi Condensed", sans-serif'; g.fillText(`${s.freq}   ${s.name}`, 34, 81 + i * 38); });
      ['⏮', radioOn ? 'Off' : 'On', '⏭', 'Vol ' + Math.round(vol * 100)].forEach((t, i) => { g.fillStyle = '#1c232a'; g.fillRect(8 + i * 126, 254, 118, 58); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 22px "Saira Semi Condensed", sans-serif'; g.fillText(t, 67 + i * 126, 291); });
      g.textAlign = 'left';
    } else {
      const rows = tab === 'car' ? [['Interior light', car.interiorLight ? 'On' : 'Off'], ['Headlights', car.lights ? 'Auto (on)' : 'Auto (off)'], ['Wipers', ['Off', 'Slow', 'Fast'][car.wipers]]]
        : [['ABS', car.abs ? 'On' : 'Off'], ['Traction control', car.tc ? 'On' : 'Off'], ['Drive mode', car.driveMode === 'sport' ? 'Sport' : 'Comfort'], ['Damage', Math.round(car.damage * 100) + '%']];
      rows.forEach(([l, v], i) => { g.fillStyle = '#141a20'; g.fillRect(16, 58 + i * 48, 480, 42); g.fillStyle = '#dfe4e8'; g.font = '20px "Saira Semi Condensed", sans-serif'; g.fillText(l, 34, 86 + i * 48); g.textAlign = 'right'; g.fillStyle = '#7cc0ff'; g.fillText(v, 478, 86 + i * 48); g.textAlign = 'left'; });
    }
    scrTex.needsUpdate = true;
  }
  function update(dt, inp, cockpit, env) {
    wheel.rotation.z = -car.delta * S.ratio;
    for (const n of needles) { const v = n.isRpm ? car.rpm : Math.abs(car.fwdSpeed) * 3.6; const a = Math.PI * .75 + Math.PI * 1.5 * Math.min(1, v / n.max); n.nd.rotation.z = a + Math.PI / 2; }
    pedals.gas.rotation.x = -(car.throttle || 0) * .3; pedals.brake.rotation.x = -(car.braking ? .3 : 0);
    stalkL.rotation.z = car.indicator === 1 ? .2 : car.indicator === 2 ? -.2 : 0; stalkR.rotation.z = car.wipers ? -.12 * car.wipers : 0;
    lk.rotation.y = car.lights * .6;
    startBtn.material.emissiveIntensity = car.engineOn ? 0 : (performance.now() % 1600 < 800 ? 1.4 : .3); startBtn.material.emissive.setHex(car.engineOn ? 0x20ff50 : 0xff2010); if (car.engineOn) startBtn.material.emissiveIntensity = .9;
    hazard.material.emissiveIntensity = car.hazard && (performance.now() % 800) < 400 ? 2 : 0;
    btnMeshes[0].material.emissiveIntensity = car.tc ? .0 : 1.2; btnMeshes[0].material.emissive.setHex(0xffaa22);
    btnMeshes[1].material.emissiveIntensity = car.abs ? 0 : 1.2; btnMeshes[1].material.emissive.setHex(0xffaa22);
    btnMeshes[2].material.emissiveIntensity = car.driveMode === 'sport' ? 1.2 : 0; 
    if (S.low) hb.rotation.x = car.parkBrake ? -.35 : 0; else hb.material.emissiveIntensity = car.parkBrake ? 1.5 : 0;
    belt.visible = false;
    for (const v of visors) v.rotation.x += ((v.userData.down ? 1.35 : 0) - v.rotation.x) * Math.min(1, dt * 8);
    glove.rotation.x += ((glove.userData.open ? 1.1 : 0) - glove.rotation.x) * Math.min(1, dt * 6);
    domeLight.intensity = car.interiorLight ? 1.2 : 0; domeMat.emissiveIntensity = car.interiorLight ? 1.5 : 0;
    ambient.color.setHex(S.low ? 0xff3322 : 0xffb070).multiplyScalar(car.engineOn ? .2 + shared.uNight.value * 1.6 : 0);
    for (const n of needles) n.face.material.color.setScalar(car.engineOn || car.ignition ? 1 : .35);
    layer = cab;
  // airbags
    if (car.airbag) for (const a of airbags) { a.visible = true; a.scale.setScalar(Math.min(1, a.scale.x + dt * 18)); }
    else for (const a of airbags) if (a.visible) { a.scale.setScalar(Math.max(.01, a.scale.x - dt * 3)); if (a.scale.x <= .011) a.visible = false; } // packed away again after a repair
    // wipers
    if (car.wipers) wipe += dt * (car.wipers === 1 ? 2.2 : 4.4); else wipe = wipe % (Math.PI * 2) > .06 ? wipe + dt * 3 : 0;
    const sw = (1 - Math.cos(wipe)) / 2; for (const w of wipers) w.rotation.y = Math.PI / 2 * .96 - sw * 1.5;
    tClock -= dt; if (cockpit && tClock <= 0) { tClock = .1; drawMFD(); drawScreen(env); drawGate(); }
  }
  drawMFD(); drawGate();
  const eyeAt = (x, z) => { z -= .07; return new THREE.Vector3(x, Math.min(floorY + (S.low ? .85 : S.eyeH || .91), P.roofY(z) - .15), z); };   // sat back a little, like a real driving position
  const eyes = CK ? [{ name: 'Driver', p: new THREE.Vector3(DX, CK.eyeY, CK.eyeZ) }, { name: 'Passenger', p: new THREE.Vector3(CK.pass ? -CK.pass : -DX, CK.eyeY - (CK.pass ? .05 : 0), CK.eyeZ - (CK.pass ? .35 : 0)) }] : [{ name: 'Driver', p: eyeAt(DX, seatZ - .02) }, { name: 'Passenger', p: eyeAt(-DX, seatZ - .02) }];
  if (!CK && rearRoom > .85) eyes.push({ name: 'Rear left', p: eyeAt(DX * .9, rearZ - .02) }, { name: 'Rear right', p: eyeAt(-DX * .9, rearZ - .02) });
  if (minimal) for (let i = act.length - 1; i >= 0; i--) { let o = act[i], hidden = false; while (o) { if (o === shell) hidden = true; o = o.parent; } if (hidden) act.splice(i, 1); }
  return { act, update, mirrorCam, rt, eyes, cab, wipers };
}

export function toggleEngine(car, audio) {
  if (car.engineOn) { car.engineOn = false; car.ignition = false; audio.engineStop(); return; }
  if (car.starting > 0) return;
  if (car.fuel <= 0) { audio.beep(); return; }
  if (car.dead) { car.starting = 1.4; car.ignition = true; audio.crank(false); setTimeout(() => { car.starting = 0; }, 1400); return; }
  car.starting = .9; car.ignition = true; audio.crank(true);
  setTimeout(() => { car.starting = 0; car.engineOn = true; car.rpm = car.spec.idle * 1.8; }, 900);
}
