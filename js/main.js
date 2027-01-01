import { releasePrefetch } from './prefetch.js';   // first: starts every download at once
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadScanned, placeScanned } from './scanned.js';
import { planVillages, buildVillages, loadVillageTextures, paved } from './village.js';
import { TEX } from './mats.js';
import { loadScanTrees, setScanCamera } from './scantrees.js';
import { makeTufts } from './grass.js';
import { makeModes } from './modes.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OcclusionPass } from './occlusion.js';
import { makeAtmosPass, TrailPass } from './post.js';
import { W, loadData, terrainH, ground, surfaceH, placeName, PLACES, DISTRICTS, deckH, solidAt, blockCover, SIZE, setRoads, waterAt, inBounds } from './data.js';
import { generate as genTerrain, buildTerrainMeshes, buildWater as buildSea, buildVegetation, T as TER, landDist, heightAt } from './terrain.js';
import { buildLampCones } from './lightcones.js';
import { shared, normalFromNoise } from './env.js';
import { buildRoads, nearestRoad, roadDist, PLACES2 } from './roads.js';
import { addBeamCones } from './lightcones.js';
import { Atmosphere, WEATHERS } from './sky.js';
import { Vehicle, SPECS } from './vehicle.js';
import { loadAsset, measureAsset } from './carassets.js';
import { buildCarModel } from './carmodel.js';
import { upgradeCar, makeProbe } from './carlook.js';
import { buildCity, occupied, isPark, loadWallTextures, district } from './buildings.js';
import { makeSFX } from './sfx.js';
import { setImpostorRenderer, loadTreeModels } from './trees.js';
import { makeLife } from './traffic.js';
import { makeEvents } from './events.js';
import { makeAdmin } from './admin.js';
import { makeMusic } from './music.js';
import { buildInterior, toggleEngine, STATIONS } from './interior.js';
import { FX } from './fx.js';
import { loadTextures } from './mats.js';
import { applyDamage, zoneOf, repair, damageUpdate } from './damage.js';
import { Sound } from './audio.js';
import { Walker } from './walker.js';
import { loadProfile, saveProfile, money, hp, repairCost, applyLook, PAINTS, RIMS, TINTS, COST, ORDER } from './shop.js';

const $ = id => document.getElementById(id);
const say = (t, s = 2.6) => { $('msg').textContent = t; $('msg').classList.add('on'); msgT = s; };
let msgT = 0;

// ---------- settings ----------
const DEF = { arcade: true, quality: 'medium', exposure: 1, fov: 70, sens: 1, master: .7, engine: .7, radio: .5, weather: 'auto', timeSpeed: 1, units: 'kmh', abs: true, tc: true, spawn: 'marina', bgm: true };
let SET = { ...DEF }; try { SET = { ...DEF, ...JSON.parse(localStorage.getItem('corniche2-settings') || '{}') }; } catch (e) {}
const saveSet = () => { try { localStorage.setItem('corniche2-settings', JSON.stringify(SET)); } catch (e) {} };
// each level changes what gets drawn, not just the resolution
const QUAL = {
  low:    { vfog: false, mblur: false, pr: .75, shadow: 0,    shadowR: 0,   bloom: false, grass: 0,  detail: 280, trees: .5,  traffic: 6,  lamps: 0, mirror: 0,   far: 2600 },
  medium: { vfog: true, mblur: true, pr: 1,   shadow: 1024, shadowR: 70,  bloom: true,  grass: 24, detail: 400, trees: .75, traffic: 10, lamps: 4, mirror: 320, far: 3600 },
  high:   { vfog: true, mblur: true, pr: 1.25, shadow: 2048, shadowR: 95, bloom: true,  grass: 40, detail: 520, trees: 1,   traffic: 15, lamps: 8, mirror: 512, far: 4800 },
  ultra:  { vfog: true, mblur: true, pr: 2,   shadow: 4096, shadowR: 130, bloom: true,  grass: 56, detail: 720, trees: 1.4, traffic: 20, lamps: 8, mirror: 768, far: 6500 },
};

// ---------- renderer ----------
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('err').style.display = 'grid'; $('load').style.display = 'none'; throw e; }
// soft, contact-hardening sun shadows (PCSS): a blocker search sets the blur, so shadows are crisp where a wheel or
// a wall meets the ground and soften with distance from it. shadow.radius carries the world size of a texel (cm).
{
  const C = THREE.ShaderChunk, a = C.shadowmap_pars_fragment.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'), b = C.shadowmap_pars_fragment.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )');
  if (a > 0 && b > a) C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, a) + `#if defined( SHADOWMAP_TYPE_PCF )
      {
        vec2 ts = vec2(1.) / shadowMapSize; float zR = shadowCoord.z;
        float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853;
        mat2 rot = mat2(cos(ign), sin(ign), -sin(ign), cos(ign));
        vec2 P[12]; P[0]=vec2(-.326,-.406); P[1]=vec2(-.840,-.074); P[2]=vec2(-.696,.457); P[3]=vec2(-.203,.621); P[4]=vec2(.962,-.195); P[5]=vec2(.473,-.480);
        P[6]=vec2(.519,.767); P[7]=vec2(.185,-.893); P[8]=vec2(.507,.064); P[9]=vec2(.896,.412); P[10]=vec2(-.322,-.933); P[11]=vec2(-.792,-.598);
        float bSum = 0., bN = 0.;
        for (int i = 0; i < 12; i++) { float d = unpackRGBAToDepth(texture2D(shadowMap, shadowCoord.xy + rot * P[i] * ts * 7.)); if (d < zR) { bSum += d; bN += 1.; } }
        if (bN < .5) shadow = 1.;
        else {
          float dzm = (zR - bSum / bN) * 899.; // metres between blocker and receiver (shadow camera spans 1..900 m)
          float rad = clamp(1.1 + dzm * .045 / max(shadowRadius * .01, .001), 1.1, 9.);
          float s = 0.;
          for (int i = 0; i < 12; i++) s += texture2DCompare(shadowMap, shadowCoord.xy + rot * P[i] * ts * rad, zR);
          for (int i = 0; i < 12; i++) s += texture2DCompare(shadowMap, shadowCoord.xy + rot * (P[i].yx * vec2(-.55, .55)) * ts * rad, zR);
          shadow = s / 24.;
        }
      }
		` + C.shadowmap_pars_fragment.slice(b);
}
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(SET.fov, 1, .05, 12000);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const atmosPass = makeAtmosPass(composer, camera); composer.addPass(atmosPass);
const trails = new TrailPass(); composer.addPass(trails);
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), .28, .55, .9); composer.addPass(bloom);
composer.addPass(new OutputPass());
// colour grade: contrast, saturation, split toning and a soft vignette, driven by time of day and weather
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uSat: { value: 1 }, uCon: { value: 1 }, uShadow: { value: new THREE.Color(1, 1, 1) }, uHigh: { value: new THREE.Color(1, 1, 1) }, uVig: { value: .25 },
    uLift: { value: new THREE.Vector3() }, uGamma: { value: new THREE.Vector3(1, 1, 1) }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uGrain: { value: .02 }, uT: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  // colour grading after tone mapping: lift/gamma/gain per channel (CDL style), saturation and contrast around mid-grey,
  // split toning (cool shadows, warm highlights), a soft filmic toe, vignette and fine grain
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat, uCon, uVig, uGrain, uT; uniform vec3 uShadow, uHigh, uLift, uGamma, uGain; varying vec2 vUv;
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = pow(max(c * uGain + uLift * (1. - c), 0.), 1. / uGamma);
      float l = dot(c, vec3(.2126, .7152, .0722));
      c = mix(vec3(l), c, uSat); c = (c - .45) * uCon + .45;
      c *= mix(uShadow, uHigh, smoothstep(.0, .75, l));
      c = c * c * (3.2 - 2.2 * c) * .25 + c * .75;  // a gentle S toe/shoulder
      vec2 d = vUv - .5; c *= 1. - uVig * smoothstep(.25, .85, length(d * vec2(1.1, 1.)));
      float gr = fract(sin(dot(vUv * 1000. + uT, vec2(12.9898, 78.233))) * 43758.5453) - .5; c += gr * uGrain * (1. - l * .6);
      gl_FragColor = vec4(clamp(c, 0., 1.), 1.); }`,
});
composer.addPass(grade);
const smaa = new SMAAPass(innerWidth, innerHeight); composer.addPass(smaa);   // edges stay clean after the post passes (the MSAA of the canvas doesn't reach them)
function updateGrade() {
  const G = atmo.grade; if (!G) return; const u = grade.uniforms;
  const B = G.blue || 0;
  u.uSat.value = 1.0 + B * .14 + G.golden * G.day * .16 - G.cloud * .12 - G.night * .08 - G.haze * .1;
  u.uCon.value = 1.06 + G.day * (1 - G.cloud) * .05 + G.night * .04;
  u.uShadow.value.setRGB(1 - G.night * .03, 1, 1 + G.night * .08 + G.cloud * .03);             // cool shadows
  u.uHigh.value.setRGB(1 + G.golden * G.day * .06 + G.night * .05, 1 + G.golden * G.day * .015, 1 - G.golden * G.day * .05 - G.night * .03); // warm highlights
  u.uVig.value = .22 + G.night * .12;
  // a Mediterranean grade: teal in the shadows, warm gain by day, moonlit blue at night, dusty amber in a khamsin
  u.uLift.value.set(-.004 + G.haze * .01 - B * .006, .004 + B * .004, .016 + G.night * .02 - G.haze * .01 + B * .03);
  u.uGain.value.set(1.02 + G.golden * G.day * .07 + G.haze * .04 - B * .05, 1.0 + G.haze * .01, .97 - G.golden * G.day * .03 - G.haze * .06 + G.night * .03);
  u.uGamma.value.set(1, 1.01, 1.02 + G.night * .04); u.uGrain.value = .012 + G.night * .02; u.uT.value = (u.uT.value + .37) % 100;
}
function applyQuality() {
  const Q = QUAL[SET.quality];
  renderer.setPixelRatio(Math.min(devicePixelRatio, Q.pr) * dynScale);
  renderer.shadowMap.enabled = Q.shadow > 0;
  if (atmo) { atmo.sun.castShadow = Q.shadow > 0; if (Q.shadow) { atmo.sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (atmo.sun.shadow.map) { atmo.sun.shadow.map.dispose(); atmo.sun.shadow.map = null; } } }
  bloom.enabled = Q.bloom; smaa.enabled = Q.pr < 1.9;
  if (atmo && Q.shadowR) { const sc = atmo.sun.shadow.camera; sc.left = sc.bottom = -Q.shadowR; sc.right = sc.top = Q.shadowR; sc.updateProjectionMatrix(); atmo.sun.shadow.radius = 2 * Q.shadowR / Q.shadow * 100; }
  for (const c of cars) if (c.interior && Q.mirror) c.interior.rt.setSize(Q.mirror, Math.round(Q.mirror * .3125));
  resize();
}
// dynamic resolution: when frames run slow the image drops resolution a little instead of stuttering
let dynScale = 1, dynT = 0, dynAcc = 0, dynN = 0;
function dynRes(rdt) {
  if (window.__film) return;
  if (!started || paused || rdt > .5) return; dynAcc += rdt; dynN++; dynT += rdt; if (dynT < 1.5) return;
  const avg = dynAcc / dynN; dynT = dynAcc = dynN = 0; let n = dynScale;
  if (avg > 1 / 42) n = Math.max(.55, dynScale - .12); else if (avg < 1 / 57) n = Math.min(1, dynScale + .06);
  if (Math.abs(n - dynScale) > .01) { dynScale = n; renderer.setPixelRatio(Math.min(devicePixelRatio, QUAL[SET.quality].pr) * dynScale); resize(); }
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setSize(w, h); composer.setPixelRatio(renderer.getPixelRatio()); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);

const MODELS = {}, MODELP = {}; let conceptP = null;
function ensureModel(key) {
  if (MODELS[key]) return Promise.resolve(MODELS[key]);
  if (!MODELP[key]) MODELP[key] = (key === 'hyper' ? loadB64GLTF('data/concept.b64.txt') : loadAsset(key, GLTFLoader)).then(g => {
    MODELS[key] = g; if (SPECS[key] && SPECS[key].asset && g) Object.assign(SPECS[key], measureAsset(key, g)); return g;
  }).catch(e => { console.warn('Car model unavailable, using the built-in one', key, e); MODELS[key] = null; return null; });
  return MODELP[key];
}
async function loadB64GLTF(url) { const txt = await (await fetch(url)).text(), bin = atob(txt.trim()), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Promise((res, rej) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(u.buffer, '', res, rej)); }
let PROF = loadProfile(), walker = null, onFoot = false, sites = null, footCam = 3, earnAcc = 0, garageSel = 0, plock = false;
let life = null, events = null, admin = null, evFreeze = false; const density = { traffic: .75, peds: .8 };
let atmo, groundMesh, occ = null, city = null, roadNet = null, sea = null, veg = null, scanned = null, tufts = null, village = null, vplan = null, modes = null, modePause = false, lampFX = null, fx, cars = [], cur = 0, camMode = 'chase', seat = 0, paused = false, started = false;

// ---------- events, traffic and the test bench: what they need from the game ----------
function blip(f, d = .09, v = .18) { try { Sound.bell(f, Math.max(.08, d), v * .5); } catch (e) {} }
const evSfx = n => { if (n === 'beep') blip(660, .14); else if (n === 'go') blip(1320, .35); else if (n === 'cp') { blip(990, .07); setTimeout(() => blip(1480, .09), 70); } else if (n === 'finish') [880, 1100, 1320, 1760].forEach((f, i) => setTimeout(() => blip(f, .14), i * 110)); else if (n === 'token') { blip(1568, .08); setTimeout(() => blip(2093, .12), 80); } else if (n === 'trap') blip(440, .25, .12); else if (n === 'pop') { blip(180 + Math.random() * 120, .2, .1); setTimeout(() => blip(2400 + Math.random() * 800, .05, .05), 40); } };
const evCtx = { get scene() { return scene; }, get R() { return roadNet; }, camera, car: () => cars[cur], profile: () => PROF, save: () => saveProfile(PROF), freeze: b => { evFreeze = b; }, snapCamera: () => updateCamera(0, true),
  district, occupied, sfx: evSfx, onCash: (n, why) => { say(`${why}: +${money(n)}`, 2); }, get fx() { return fx; }, get music() { return raceMusic || (raceMusic = makeMusic(Sound)); },
  traffic: k => { trafficScale = k; }, fade: (act, label) => fadeTeleport(act, label), onRun: on => { if (on && radioIdx >= 0) { radioWas = radioIdx; } } };
let raceMusic = null, trafficScale = 1, radioWas = -1, lastGear = 0, lastVy = 0;
function highwayStraight() { const r = roadNet.roads.find(r => r.C && r.type === 'hwy'); if (!r) return findSpawn(0, 0); const C = r.C; let best = 0, bi = 0;
  for (let i = 0; i < C.length - 450; i += 10) { const a = C[i], b = C[i + 200], c = C[i + 440]; const d1 = Math.atan2(b.x - a.x, b.z - a.z), d2 = Math.atan2(c.x - b.x, c.z - b.z), s = -Math.abs(Math.atan2(Math.sin(d1 - d2), Math.cos(d1 - d2))) - Math.abs(c.h - a.h) * .01; if (i === 0 || s > best) { best = s; bi = i; } }
  const a = C[bi], b = C[bi + 5]; return { x: a.x + a.lx * 3, z: a.z + a.lz * 3, h: a.h, yaw: Math.atan2(b.x - a.x, b.z - a.z) }; }
const admCtx = { SPECS, WEATHERS, renderer, car: () => cars[cur], profile: () => PROF, save: () => saveProfile(PROF), atmo: () => atmo, setWeather: k => { atmo.auto = false; atmo.setWeather(k); }, density,
  spawn: k => { if (onFoot) { walker.root.visible = false; } switchCar(k, true); }, repair: () => { const v = cars[cur]; repair(v); v.dead = false; v.engineOn = true; v.ignition = true; }, recover: () => recover(cars[cur]),
  unlockAll: () => { for (const k of ORDER) if (!PROF.owned.find(o => o.key === k)) PROF.owned.push({ key: k }); saveProfile(PROF); }, teleport: (x, z, n) => startTele(findSpawn(x, -z), n),
  places: () => landmarkList(), straight: () => highwayStraight(), quiet: b => { if (b) { admCtx._d = density.traffic; density.traffic = 0; if (life) life.cars.length = 0; } else if (admCtx._d !== undefined) density.traffic = admCtx._d; }, snapCamera: () => updateCamera(0, true), stats: () => ({ ...(life ? life.stats() : {}), ...(events ? events.stats() : {}) }) };

// ---------- build ----------
async function build() {
  const bar = $('bar'), txt = $('loadTxt');
  const setPct = p => { bar.style.width = p + '%'; $('pct').textContent = Math.round(p) + '%'; };
  await loadData(p => setPct(p * 66));
  txt.textContent = 'Loading materials'; await loadTextures(renderer, p => setPct(66 + p * 5));
  const step = async (t, pct, fn) => { txt.textContent = t; setPct(pct); await new Promise(r => setTimeout(r, 30)); return fn(); };
  atmo = await step('Lighting the sky', 72, () => new Atmosphere(scene, renderer));
  atmo.exposure = SET.exposure; atmo.auto = SET.weather === 'auto'; if (!atmo.auto) atmo.setWeather(SET.weather, true);
  atmo.onThunder = d => { Sound.thunder(d); SFX.thunder(d); };
  await step('Shaping the coast and the mountain', 74, () => genTerrain());
  roadNet = await step('Building the roads and bridges', 80, () => { const R = buildRoads(scene); setRoads(R); return R; });
  await loadVillageTextures(renderer);
  vplan = await step('Laying out the villages and the harbour', 82, () => planVillages(roadNet));
  groundMesh = await step('Laying the ground', 84, () => buildTerrainMeshes(scene));
  sea = await step('Filling the sea and the river', 87, () => buildSea(scene, normalFromNoise(256, 3, 5)));
  await loadWallTextures();
  setImpostorRenderer(renderer);
  await loadTreeModels();
  try { txt.textContent = 'Loading the scanned rocks'; await loadScanned(); W.scannedRocks = true; } catch (e) { console.warn('scanned assets', e); }
  try { txt.textContent = 'Loading the scanned trees'; setScanCamera(camera); await loadScanTrees(); } catch (e) { console.warn('scanned trees', e); }
  city = await step('Building the villages', 89, () => buildCity(scene, roadNet));
  village = buildVillages(scene, vplan); shared.uUrban.value = village.mask; if (village.cobble && TEX.paversC) TEX.paversC.value = village.cobble;
  try { occ = new OcclusionPass(renderer, camera, city.chunks); composer.insertPass(occ, 1); } catch (e) { console.warn('occlusion culling off', e); occ = null; }
  { const M = city.mask, urban = (x, z) => { const i = Math.floor((x + 2000) / 4), j = Math.floor((z + 2000) / 4); return i >= 0 && j >= 0 && i < 1000 && j < 1000 ? M[j * 1000 + i] : 0; };
    let k = 0; veg = await step('Planting pines and palms', 92, () => buildVegetation(scene, roadNet, (x, z) => occupied(x, z) || paved(x, z) || (urban(x, z) > 100 && (k++ % 9)) ? -1 : roadDist(roadNet, x, z), (x, z) => isPark(x, z) && Math.abs(x) < 1290 && z > -990 && !occupied(x, z), city.trees)); }
  scanned = await step('Placing rocks and cliffs', 93, () => W.scannedRocks ? placeScanned(scene, roadNet, veg, vplan ? vplan.props : []) : null);
  { const g = (QUAL[SET.quality] || QUAL.high).grass; if (g > 0) tufts = makeTufts(scene, roadNet, { count: g * 260, radius: 48 + g * .5 }); }
  await step('Putting cars on the road', 94, () => { life = makeLife(scene, roadNet, { district, maxCars: Math.max(18, QUAL[SET.quality].traffic * 3), maxPeds: 70, onHit: () => {} }); });
  events = makeEvents(evCtx); admin = makeAdmin(admCtx);
  modes = makeModes({ get scene() { return scene; }, R: roadNet, places: PLACES2, car: () => cars[cur], profile: () => PROF, save: () => saveProfile(PROF), say: (t, d) => say(t, d), sfx: evSfx,
    onCash: (n, why) => say(`${why}: +${money(n)}`, 2), pause: b => { modePause = b; }, openEvents: () => { if (events) { events.renderTab(); toggleMap(true); } }, onPick: id => { SET.mode = id; saveSet(); } });
  lampFX = buildLampLight(scene, roadNet.lamps);
  fx = new FX(scene);
  // the car you start in is loaded now; the others when you first pick them
  await step('Bringing your car out', 97, () => ensureModel(ORDER.includes(PROF.drive) ? PROF.drive : 'hatch'));
  await step('Parking the cars', 98, () => {
    const sp = findSpawn(0, 0);
    const startKey = ORDER.includes(PROF.drive) ? PROF.drive : 'hatch'; let o0 = PROF.owned.find(o => o.key === startKey); if (!o0) PROF.owned.push(o0 = { key: startKey });
    makeCar(o0, sp.x, sp.z, sp.yaw);
    walker = new Walker(scene);
  });
  buildMinimap();
  applyQuality();
  { const km = roadNet.roads.reduce((s, r) => s + (r.len || 0), 0) / 1000; txt.textContent = `${km.toFixed(1)} km of road, ${village ? village.count : 0} houses`; }
  updateAmbient(); setPct(100); renderSpawns(); if (modes) modes.renderStart($('panel'), SET.mode || 'free'); $('start').hidden = false; $('start').focus(); releasePrefetch(); $('load').classList.add('ready'); camMode = 'attract';
  buildRpmSegments();
  renderCarList();
  updateCamera(0, true); atmo.update(0, camera.position, cars[0].pos);
  requestAnimationFrame(loop);
}
function findSpawn(X, Y) { // the nearest road lane to the spot asked for, facing along the road
  const q = roadNet && nearestRoad(roadNet, X, -Y);
  if (q) return { x: q.x, z: q.z, yaw: q.yaw, h: q.h };   // always onto a street, however far, at that street's height
  const L = SIZE / 2 - 60; return { x: Math.max(-L, Math.min(L, X)), z: Math.max(-L, Math.min(L, -Y)), yaw: 0 };
}

// ---------- street light: a cone of lit air under each lamp and a soft pool of light on the road ----------
const sstepN = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function buildLampLight(scene, lamps) {
  const cones = buildLampCones(scene, lamps.heads);
  const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { uI: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2. - 1.; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform float uI; varying vec2 vU; void main(){ float r = length(vU); float a = pow(max(0., 1. - r), 2.2) * uI; gl_FragColor = vec4(vec3(1., .74, .42) * a * .55, 1.); }' });
  const im = new THREE.InstancedMesh(g, mat, lamps.heads.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
  lamps.heads.forEach((h, i) => { const y = surfaceH(h.x, h.z, h.y - 3) + .05; const r = Math.min(13, (h.y - y) * 1.35); M.compose(v.set(h.x, y, h.z), q, s.set(r * 2, 1, r * 2)); im.setMatrixAt(i, M); });
  im.frustumCulled = false; im.renderOrder = 2; scene.add(im);
  return { cones, pools: mat };
}

// ---------- impacts ----------
// One collision lasts several physics substeps; its absorbed energy is gathered and the damage, the sound and the
// debris are worked out once, from the total energy and where on the car it landed.
function onImpact(car, imp, p, local, n, kind, scrape, E = 0) {
  if (scrape > 3 && imp < 3) { car.scrapeT = .15; car.scrapeV = scrape; if (Math.random() < .35) fx.sparksAt(p, n, scrape, 3); }
  if (E < 300) return;
  const C = car.crashEv;
  if (C && simClock - C.t < .09 && C.n.dot(n) > .5) { C.E += E; C.t = simClock; C.vn = Math.max(C.vn, imp); if (E > C.peak) { C.peak = E; C.local = local.clone(); C.p.copy(p); } C.kind = kind === 'car' ? 'car' : C.kind; return; }
  if (C) finishCrash(car);
  car.crashEv = { E, t: simClock, t0: simClock, peak: E, local: local.clone(), p: p.clone(), n: n.clone(), kind, vn: imp };
}
function finishCrash(car) {
  const C = car.crashEv; car.crashEv = null; if (!C || C.E < 1500) return;
  const res = admin && admin.god ? { kJ: C.E / 1000, zone: zoneOf(car, C.local) } : applyDamage(car, C.E, C.local, C.n, C.kind);
  if (car !== cars[cur]) return;
  const kJ = C.E / 1000, Z = res.zone || zoneOf(car, C.local);
  SFX.crash(kJ, { pan: THREE.MathUtils.clamp(C.local.x / 1.2, -1, 1) * (camMode === 'cockpit' ? -1 : -.6), glass: res.glass, car: C.kind === 'car', heavy: car.spec.mass });
  if (kJ > 12) fx.debris(C.p, C.n, Math.sqrt(kJ) * 2); else fx.sparksAt(C.p, C.n, Math.sqrt(kJ) * 3, 14);
  if (res.glass) fx.glass(C.p, C.n, kJ);
  const word = kJ > 150 ? 'Massive' : kJ > 70 ? 'Heavy' : kJ > 25 ? 'Hard' : kJ > 8 ? 'Solid' : 'Light';
  if (kJ > 8) say(`${word} hit to the ${Z.label}${res.airbag ? ', airbags out' : ''}${car.dead ? '. The engine is dead.' : car.damage > .7 ? '. The engine is smoking.' : ''}`, 2.6);
  camShake = Math.min(1, Math.sqrt(kJ) / 11); shakeT = 0; shakeDir = Math.random() * 6.28;
}
let simClock = 0;
let camShake = 0, shakeT = 0, shakeDir = 0;

// ---------- input ----------
const KEYMAP = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'hb', ShiftLeft: 'run', ShiftRight: 'run', ControlLeft: 'sink', ControlRight: 'sink' };
const keys = new Set(); let radioIdx = -1;
addEventListener('keydown', e => {
  if (!started) { if (e.code === 'Enter' && !$('start').hidden) go(); return; }
  if (intro) { if (intro.t > .4) endIntro(); return; }
  if (tele) return;
  Sound.init();
  if (modes && modes.menuOpen) { if (e.code === 'Escape' || e.code === 'KeyN') modes.closeMenu(); return; }
  if (e.code === 'Escape') { if (mapOn) { toggleMap(false); return; } setPause(!paused); return; }
  if (e.code === 'KeyN' && !paused && !mapOn && modes) { modes.openMenu(); return; }
  if (e.code === 'KeyM' && !paused) { toggleMap(!mapOn); return; }
  if (mapOn) return;
  if ((e.code === 'F2' || e.code === 'Backquote') && admin) { e.preventDefault(); admin.toggle(); return; }
  if (paused) return;
  if (admin && admin.auto && KEYMAP[e.code]) admin.abort();
  if (e.code === 'Tab') { e.preventDefault(); $('keys').classList.toggle('off'); return; }
  if (KEYMAP[e.code]) { keys.add(KEYMAP[e.code]); e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === 'KeyF') { if (onFoot) enterNearest(); else exitCar(); return; }
  if (events && ((!onFoot && (e.code === 'KeyG' || e.code === 'KeyJ')) ) && events.key(e.code)) return;
  if (e.code === 'KeyG') { useSite(); return; }
  if (e.code.startsWith('Digit') && +e.code.slice(5) >= 1 && +e.code.slice(5) <= ORDER.length) { switchCar(ORDER[+e.code.slice(5) - 1]); return; }
  if (onFoot) {
    if (e.code === 'KeyV') { walker.flying = !walker.flying; walker.vel.y = walker.flying ? 2 : 0; say(walker.flying ? 'Flying: Space to climb, Ctrl to drop, Shift to go fast, V to land' : 'Landing', 2.5); }
    if (e.code === 'KeyC') { footCam = footCam === 3 ? 1 : 3; say(footCam === 1 ? 'First person' : 'Third person', 1.2); }
    if (e.code === 'KeyH') { const c = nearestCar(30); if (c) { c.horn = true; Sound.horn(true); setTimeout(() => { c.horn = false; Sound.horn(false); }, 350); } }
    return;
  }
  const v = cars[cur];
  switch (e.code) {
    case 'KeyI': toggleEngine(v, Sound); break;
    case 'KeyC': camMode = camMode === 'chase' ? 'cockpit' : 'chase'; look.yaw = look.pitch = lookT.yaw = lookT.pitch = 0; say(camMode === 'chase' ? 'Third person' : 'First person. Move the mouse to look around; aim the dot at a control and click it.', 2.5); break;
    case 'KeyQ': v.indicator = v.indicator === 1 ? 0 : 1; break;
    case 'KeyE': v.indicator = v.indicator === 2 ? 0 : 2; break;
    case 'KeyZ': v.hazard = !v.hazard; break;
    case 'KeyK': v.wipers = (v.wipers + 1) % 3; say(['Wipers off', 'Wipers slow', 'Wipers fast'][v.wipers], 1.2); break;
    case 'KeyH': v.horn = true; Sound.horn(true); SFX.horn(true); break;
    case 'KeyB': v.parkBrake = !v.parkBrake; say(v.parkBrake ? 'Parking brake on' : 'Parking brake off', 1.2); break;
    case 'KeyP': say(v.setMode('P') ? 'Park' : 'Stop the car before selecting Park', 1.5); break;
    case 'KeyT': v.driveMode = v.driveMode === 'sport' ? 'comfort' : 'sport'; say(v.driveMode === 'sport' ? 'Sport mode: sharper throttle, faster shifts' : 'Comfort mode', 1.6); break;
    case 'ShiftLeft': case 'ShiftRight': case 'KeyR': if (e.code === 'KeyR') { if (e.shiftKey && Sound.station) { Sound.skipTrack(1); break; } radioIdx = radioIdx + 1 >= STATIONS.length ? -1 : radioIdx + 1; Sound.radio(radioIdx < 0 ? null : STATIONS[radioIdx], .6); SET.bgm = radioIdx >= 0; saveSet(); if (radioIdx < 0) say('Music off. R turns it back on.', 2); renderRadio(); break; }
      break;
    case 'Backspace': case 'KeyX': if (v.dead || v.damage > .6) { repair(v); v.engineOn = true; v.ignition = true; v.mode = 'D'; v.parkBrake = false; recover(v); say('Towed and repaired', 1.6); } else { recover(v); say('Back on your wheels', 1.2); } break;
  }
});
addEventListener('keyup', e => { if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]); if (e.code === 'KeyH') { cars[cur].horn = false; Sound.horn(false); SFX.horn(false); } });
addEventListener('blur', () => keys.clear());
// swap the car you're driving for any model, right where you are (all cars are free while testing)
let switching = false;
function switchCar(key, test = false) {
  if (switching) return; const old = cars[cur];
  if (!onFoot && old && old.spec.key === key) { say(`Already in the ${old.spec.name}`, 1.2); return; }
  switching = true;
  let o = PROF.owned.find(x => x.key === key); if (!o) { o = { key }; if (!test) { PROF.owned.push(o); saveProfile(PROF); } }
  const F = focus(), yaw = onFoot ? walker.yaw : old.yaw, x = F.pos.x, z = F.pos.z, vel = onFoot ? null : old.vel.clone();
  if (MODELS[key] === undefined) { say('Bringing the car out…', 1.5); ensureModel(key).then(() => { switching = false; switchCar(key, test); }); return; }
  for (const c of cars) disposeCar(c);
  cars.length = 0; cur = 0;
  const c = makeCar(o, x, z, yaw); if (vel) { c.vel.copy(vel); c.vel.y = 0; }
  c.engineOn = true; c.ignition = true; c.rpm = c.spec.idle * 1.5; c.parkBrake = false; c.mode = 'D';
  if (onFoot) { onFoot = false; walker.root.visible = false; walker.flying = false; document.body.classList.remove('foot'); camMode = 'chase'; }
  seat = 0; buildCluster(); Sound.car(c.spec); updateCamera(0, true); applyQuality();
  if (!test) { PROF.drive = key; saveProfile(PROF); } carStrip(key); switching = false;
}
function disposeCar(c) {
  scene.remove(c.model.root);
  if (c.interior && c.interior.rt) c.interior.rt.dispose();
  if (!c.model.gltf) c.model.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
}
function carStrip(key) {
  const el = $('carStrip'); el.innerHTML = ORDER.map((k, i) => `<span class="${k === key ? 'on' : ''}"><kbd>${i + 1}</kbd>${SPECS[k].name}</span>`).join('');
  el.classList.add('on'); clearTimeout(carStrip.t); carStrip.t = setTimeout(() => el.classList.remove('on'), 2600);
}
function makeCar(o, x, z, yaw) {
  const S = SPECS[o.key], car = new Vehicle(S); car.manual = false; car.abs = SET.abs; car.tc = SET.tc;
  car.model = buildCarModel(S, MODELS); scene.add(car.model.root);
  applyLook(car.model, o);
  car.model.sporty = /hyper|sedan/.test(o.key); upgradeCar(car.model, { L: S.L, W: S.W, r: car.wheelR || S.r || (car.spec && car.spec.r) });
  car.interior = buildInterior(car, car.model, Sound);
  car.place(x, z, yaw); car.own = o; car.arcade = SET.arcade !== false;
  car.engineOn = true; car.ignition = true; car.rpm = S.idle; car.parkBrake = false; car.mode = 'D'; car.gear = 1;   // ready to drive: no starting ritual
  car.onImpact = (imp, p, local, n, kind, scrape, E) => onImpact(car, imp, p, local, n, kind, scrape, E);
  cars.push(car); return car;
}
// ---------- on foot, money, showroom and body shop ----------
const focus = () => onFoot ? walker : cars[cur];
function nearestCar(maxD) { let best = null, bd = maxD; for (const c of cars) { const d = Math.hypot(c.pos.x - walker.pos.x, c.pos.z - walker.pos.z); if (d < bd) { bd = d; best = c; } } return best; }
function exitCar() {
  const v = cars[cur];
  if (Math.abs(v.fwdSpeed) > 2.5) { say('Slow down and stop before getting out', 1.6); return; }
  v.parkBrake = true; if (v.mode === 'D' || v.mode === 'R') v.setMode('P');
  const lx = Math.cos(v.yaw), lz = -Math.sin(v.yaw), off = v.spec.W / 2 + .7;
  let x = v.pos.x + lx * off, z = v.pos.z + lz * off;
  if (Math.abs(surfaceH(x, z, v.pos.y + 1) - v.pos.y) > .8) { x = v.pos.x - lx * off; z = v.pos.z - lz * off; }
  walker.place(x, z, v.yaw); walker.pitch = 0; walker.root.visible = footCam === 3;
  SFX.door(true); setTimeout(() => SFX.door(false), 650);
  onFoot = true; camMode = 'foot'; document.body.classList.add('foot'); keys.clear(); updateCamera(0, true);
  say(`On foot. Mouse to look (click to capture it), WASD to walk, Shift to run, Space to jump. F gets you back in.`, 4);
}
function enterNearest() {
  const c = nearestCar(4.2);
  if (!c) { say('Walk up to a car to get in', 1.4); return; }
  SFX.door(true); setTimeout(() => SFX.door(false), 700);
  cur = cars.indexOf(c); onFoot = false; walker.root.visible = false; camMode = 'chase'; orbit.yaw = 0; seat = 0;
  document.body.classList.remove('foot'); if (document.pointerLockElement) document.exitPointerLock();
  buildCluster(); Sound.car(c.spec); keys.clear(); updateCamera(0, true);
  say(`In the ${c.spec.name}. Press W to drive.`, 2);
}
const atSite = k => sites && Math.hypot(sites[k].x - focus().pos.x, sites[k].z - focus().pos.z) < 14;
function useSite() {
  for (const k of ['dealer', 'garage']) if (atSite(k)) { if (!onFoot && Math.abs(cars[cur].fwdSpeed) > 3) { say('Stop first', 1.2); return; } openTab(k); return; }
  say(`The showroom (Saifi Motors) and the body shop (Mar Mikhael) are on the map. Drive there and press G.`, 3.5);
}
function openTab(tab) {
  setPause(true);
  document.querySelectorAll('#menu nav button[data-tab]').forEach(x => x.setAttribute('aria-selected', x.dataset.tab === tab));
  document.querySelectorAll('#settings section').forEach(sec => sec.classList.toggle('on', sec.dataset.tab === tab));
}
function earn(dt) {
  const v = cars[cur]; if (onFoot || !v.engineOn || paused || tele) return;
  const sp = Math.abs(v.fwdSpeed); earnAcc += sp * dt * .12 * (sp > 30 ? 1.6 : 1);
  if (earnAcc >= 10) { const n = Math.floor(earnAcc / 10) * 10; earnAcc -= n; PROF.cash += n; PROF.km = (PROF.km || 0) + n / 120; if (Math.random() < .08) saveProfile(PROF); }
}
function awayNote(k) {
  const s = sites[k], d = Math.hypot(s.x - focus().pos.x, s.z - focus().pos.z);
  return `<div class="away">You're ${(d / 1000).toFixed(1)} km from ${s.name}. Go there to ${k === 'dealer' ? 'buy' : 'change paint, wheels or windows'}.<button data-go="${k}">Take me there</button></div>`;
}
const hex = n => '#' + n.toString(16).padStart(6, '0');
function renderShops() {
  document.querySelectorAll('.cashv').forEach(e => { e.textContent = money(PROF.cash); });
  const hereD = true, hereG = true;   // free testing: everything works from anywhere
  $('dealerAway').innerHTML = hereD ? '' : awayNote('dealer');
  $('dealerList').innerHTML = ORDER.map(k => {
    const S = SPECS[k], owned = cars[cur] && cars[cur].spec.key === k, poor = false;
    return `<div class="car"><div class="sw" style="background:${hex(S.paint)}"></div><b>${S.name}</b><small>${S.type}</small><small>${S.desc}</small>
      <dl><dt>Power</dt><dd>${hp(S)} hp</dd><dt>Top speed</dt><dd>${S.vmax} km/h</dd><dt>Drive</dt><dd>${S.drive === 'AWD' ? 'All wheels' : S.drive === 'FWD' ? 'Front wheels' : 'Rear wheels'}</dd><dt>Weight</dt><dd>${S.mass.toLocaleString()} kg</dd></dl>
      <div class="price">Free while testing</div><div class="row"><button data-buy="${k}" ${owned ? 'disabled' : ''}>${owned ? 'Driving it now' : 'Drive it (' + (ORDER.indexOf(k) + 1) + ')'}</button></div></div>`;
  }).join('');
  $('garageAway').innerHTML = hereG ? '' : awayNote('garage');
  garageSel = Math.min(garageSel, cars.length - 1);
  const c = cars[garageSel], o = c.own, dis = hereG ? '' : 'disabled', rc = repairCost(c);
  const pick = (list, key, cost, sw) => `<div class="pick">${list.map(([n, val], i) => `<button data-set="${key}" data-i="${i}" aria-pressed="${o[key] === val}" ${dis}>${sw ? `<i style="background:${sw(val)}"></i>` : ''}${n}</button>`).join('')}</div>`;
  $('garageBody').innerHTML = `<div class="pick">${cars.map((x, i) => `<button data-sel="${i}" aria-pressed="${i === garageSel}">${x.spec.name}</button>`).join('')}</div>
    <h4>Paint<small>free</small></h4>${pick(PAINTS, 'paint', COST.paint, hex)}
    <h4>Wheels<small>free</small></h4>${pick(RIMS, 'rim', COST.rims, hex)}
    <h4>Windows<small>free</small></h4>${pick(TINTS, 'tint', COST.tint, t => `rgba(10,12,14,${t})`)}
    <h4>Bodywork<small>${rc ? 'free repair' : 'no damage'}</small></h4><div class="pick"><button data-fix="1" ${dis} ${rc ? '' : 'disabled'}>Repair ${c.spec.name} (damage ${Math.round(c.damage * 100)}%)</button></div>`;
}
$('settings').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.go && sites) { const s = sites[b.dataset.go]; setPause(false); startTele({ x: s.x, z: s.z, yaw: s.yaw }, s.name); return; }
  if (b.dataset.buy) { setPause(false); switchCar(b.dataset.buy); return; }
  if (b.dataset.sel) { garageSel = +b.dataset.sel; renderShops(); return; }
  const c = cars[garageSel];
  if (b.dataset.set) {
    const key = b.dataset.set, list = key === 'paint' ? PAINTS : key === 'rim' ? RIMS : TINTS, cost = key === 'paint' ? COST.paint : key === 'rim' ? COST.rims : COST.tint, val = list[+b.dataset.i][1];
    if (c.own[key] === val) return;
    c.own[key] = val; applyLook(c.model, c.own); saveProfile(PROF); Sound.click(); renderShops(); return;
  }
  if (b.dataset.fix) { repair(c); renderShops(); renderCarList(); say(`${c.spec.name} repaired`, 2); }
});
// the sea: walking or driving into it puts you back on dry land
let seaT = 0;
function flashFade() { const f = $('fade'); f.style.transition = 'none'; f.style.opacity = 1; requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transition = 'opacity .7s'; f.style.opacity = 0; })); }
// leaving the playable area: fade to black, then set the car (or you) down on the nearest street
let fading = false;
function fadeTeleport(act, msg) {
  if (fading) return; fading = true; SFX.whoosh(); const f = $('fade'); f.style.transition = 'opacity .35s'; f.style.opacity = 1;
  setTimeout(() => { act(); updateCamera(0, true); requestAnimationFrame(() => { f.style.transition = 'opacity .6s'; f.style.opacity = 0; fading = false; }); if (msg) say(msg, 2.2); }, 380);
}
function inSea(x, z, y) { const w = waterAt(x, z); return w > terrainH(x, z) + .6 && y < w + .2 && !deckH(x, z); }
function seaCheck(dt) {
  if (!started || paused || tele || intro) return;
  if (onFoot) {
    const w = walker;
    if (!inBounds(w.pos.x, w.pos.z)) { fadeTeleport(() => { const p = findSpawn(w.pos.x, -w.pos.z); w.place(p.x, p.z, p.yaw); }, 'Back on the road'); return; }
    if (!inSea(w.pos.x, w.pos.z, w.pos.y) && w.onGround) { w.safeT = (w.safeT || 0) + dt; if (w.safeT > .4) { w.safe = { x: w.pos.x, z: w.pos.z }; w.safeT = 0; } }
    if (!w.flying && inSea(w.pos.x, w.pos.z, w.pos.y)) { seaT += dt; if (seaT > .35) { seaT = 0; const p = w.safe || findSpawn(w.pos.x, -w.pos.z); flashFade(); w.place(p.x, p.z, w.yaw + Math.PI); updateCamera(0, true); say('Too deep to swim here. Back on land.', 2); } } else seaT = 0;
    return;
  }
  const v = cars[cur];
  const out = !inBounds(v.pos.x, v.pos.z) || v.pos.y < terrainH(v.pos.x, v.pos.z) - 6;
  if (out || inSea(v.pos.x, v.pos.z, v.pos.y)) { seaT += dt; if (seaT > (out ? 0 : .5)) { seaT = 0; fadeTeleport(() => { recover(v); v.vel.set(0, 0, 0); v.w.set(0, 0, 0); }, out ? 'Back on the road' : 'The car went into the sea. Back on the street.'); } } else seaT = 0;
}
function rememberSpot() { if (!started || !walker) return; const F = focus(); PROF.last = { x: F.pos.x, z: F.pos.z, w: 'template' }; }
addEventListener('beforeunload', () => { rememberSpot(); saveProfile(PROF); });
setInterval(() => { rememberSpot(); saveProfile(PROF); }, 15000);
function recover(v) { const sp = findSpawn(v.pos.x, -v.pos.z); v.place(sp.x, sp.z, sp.yaw, sp.h); say('Car put back on the road', 1.5); }

const canvas = $('c'), mouse = new THREE.Vector2(-2, -2), ray = new THREE.Raycaster();
let look = { yaw: 0, pitch: 0 }, lookT = { yaw: 0, pitch: 0 }, orbit = { yaw: 0, pitch: 0, dist: 3.4, idle: 0 }, drag = null, hover = null;
canvas.addEventListener('contextmenu', e => e.preventDefault());
// mouse lock: one click puts the mouse in charge of the view; Esc frees it
const locked = () => document.pointerLockElement === canvas;
function lockMouse() { if (!started || paused || mapOn || intro || locked() || !canvas.requestPointerLock) return; try { const r = canvas.requestPointerLock({ unadjustedMovement: true }); if (r && r.catch) r.catch(() => { try { canvas.requestPointerLock(); } catch (e) {} }); } catch (e) { try { canvas.requestPointerLock(); } catch (e2) {} } }
let hintShown = 0; function lockHint(on) { const el = $('lockHint'); if (on && hintShown >= 2) on = false; if (on) { hintShown++; clearTimeout(lockHint.t); lockHint.t = setTimeout(() => el.classList.remove('on'), 3500); } el.classList.toggle('on', on); }
document.addEventListener('pointerlockchange', () => { document.body.classList.toggle('locked', locked()); lockHint(started && !locked() && !paused && !mapOn); });
let lookIdle = 9;
canvas.addEventListener('pointerdown', e => {
  Sound.init();
  if (e.button === 0 && camMode === 'cockpit' && hover) { hover.object.userData.act(hover.uv); Sound.click(); return; }
  if (e.button === 0 && !locked()) { lockMouse(); return; }
  if (locked()) return;
  drag = { x: e.clientX, y: e.clientY, b: e.button }; canvas.setPointerCapture(e.pointerId);
});
function mouseLook(dx, dy) { // dx, dy in screen pixels (already scaled by sensitivity)
  lookIdle = 0;
  if (camMode === 'foot') { walker.yaw -= dx * .0024; walker.pitch = THREE.MathUtils.clamp(walker.pitch - dy * .0024, -1.3, 1.2); }
  else if (camMode === 'cockpit') { lookT.yaw = THREE.MathUtils.clamp(lookT.yaw - dx * .0026, -2.4, 2.4); lookT.pitch = THREE.MathUtils.clamp(lookT.pitch - dy * .0026, -1.0, .75); }
  else { orbit.yaw -= dx * .0035; orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + dy * .0025, -.25, 1.3); orbit.idle = 0; }
}
canvas.addEventListener('pointermove', e => {
  mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  $('tip').style.left = e.clientX + 'px'; $('tip').style.top = e.clientY + 'px';
  if (locked()) { if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) mouseLook(e.movementX * SET.sens, e.movementY * SET.sens); return; }
  if (!drag) return;
  const dx = (e.clientX - drag.x) * SET.sens, dy = (e.clientY - drag.y) * SET.sens; drag.x = e.clientX; drag.y = e.clientY;
  mouseLook(dx * 1.6, dy * 1.6);
});
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', e => { orbit.dist = THREE.MathUtils.clamp(orbit.dist * (e.deltaY > 0 ? 1.1 : .9), 1.5, 20); }, { passive: true });
let steerSmooth = 0, gpPrev = {};
let thrSmooth = 0;
function readInput(dt) {
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null;
  let steer = (keys.has('left') ? 1 : 0) - (keys.has('right') ? 1 : 0), thr = keys.has('up') ? 1 : 0, brk = keys.has('down') ? 1 : 0, hb = keys.has('hb'), analog = false;
  if (gp) {
    const sx = gp.axes[0] || 0; if (Math.abs(sx) > .07) { steer = -Math.sign(sx) * Math.pow(Math.abs(sx), 1.5); analog = true; }
    const rt = gp.buttons[7] ? gp.buttons[7].value : 0, lt = gp.buttons[6] ? gp.buttons[6].value : 0; if (rt > .04) thr = rt; if (lt > .04) brk = lt;
    if (gp.buttons[0] && gp.buttons[0].pressed) hb = true;
    const v = cars[cur], b = gp.buttons;
    if (b[3] && b[3].pressed && !gpPrev[3]) { camMode = camMode === 'chase' ? 'cockpit' : 'chase'; }
    gpPrev = { 3: b[3] && b[3].pressed, 4: b[4] && b[4].pressed, 5: b[5] && b[5].pressed };
  }
  if (!analog) { const rate = steer === 0 ? 6 : (Math.sign(steer) !== Math.sign(steerSmooth) ? 7 : 4); steerSmooth += THREE.MathUtils.clamp(steer - steerSmooth, -rate * dt, rate * dt); steer = steerSmooth; }
  if (!analog) { thrSmooth += THREE.MathUtils.clamp(thr - thrSmooth, -6 * dt, 2.2 * dt); thr = thrSmooth; }   // a keyboard press squeezes the pedal down over ~0.45 s instead of slamming it
  if (admin && admin.auto) return { ...admin.auto, handbrake: false, analog: true, autoGear: true };
  if (evFreeze) return { steer: 0, throttle: 0, brake: 0, handbrake: true, analog: false, autoGear: true };   // hold still on the handbrake (the brake pedal at rest would select reverse)
  return { steer, throttle: thr, brake: brk, handbrake: hb, analog, autoGear: true };
}

// ---------- camera ----------
const cq = new THREE.Quaternion(), ce = new THREE.Euler(), cl = new THREE.Quaternion(), clE = new THREE.Euler(); let cockGlance = 0;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), headOff = new THREE.Vector3(), chase = { yaw: null, look: new THREE.Vector3(), fov: 60 };
function updateCamera(dt, snap) {
  if (snap) snapCam = true;
  if (camMode === 'attract') { attractT += dt * .035; const cx = 0, cz = 0, r = 260; camera.position.set(cx + Math.cos(attractT) * r, 230, cz + Math.sin(attractT) * r); camera.lookAt(cx, 20, cz); camera.fov = 55; camera.updateProjectionMatrix(); return; }
  if (camMode === 'free' || camMode === 'tele' || camMode === 'intro') return;
  if (camMode === 'foot') { footCamera(dt, snap); return; }
  const v = cars[cur], M = v.model; M.root.updateMatrixWorld(true);
  if (camMode === 'cockpit') {
    const eye = v.interior.eyes[seat].p.clone();
    // head moves gently with g-forces, but never back into the seat
    headOff.lerp(new THREE.Vector3(THREE.MathUtils.clamp(-v.latG * .045, -.06, .06), THREE.MathUtils.clamp(-Math.abs(v.lonG) * .012, -.02, 0), THREE.MathUtils.clamp(-v.lonG * .035, -.03, .05)), 1 - Math.exp(-dt * 6));
    eye.add(headOff);
    camera.position.copy(eye.applyMatrix4(M.body.matrixWorld));
    // the driver's head keeps the horizon steadier than the body: only part of the body's pitch and roll reaches the eyes
    M.body.getWorldQuaternion(cq); ce.setFromQuaternion(cq, 'YXZ'); ce.x *= .6; ce.z *= .45; cq.setFromEuler(ce);
    // glance into corners, and drift back to the road when the mouse has been still for a while
    lookIdle += dt; const fast = Math.abs(v.fwdSpeed) > 4;
    if (lookIdle > 2.2 && fast) { lookT.yaw *= Math.exp(-dt * 1.6); lookT.pitch *= Math.exp(-dt * 1.6); }
    const glance = THREE.MathUtils.clamp(v.w.y * .1, -.18, .18) * Math.min(1, Math.abs(v.fwdSpeed) / 8) * (seat === 0 ? 1 : 0);
    cockGlance += (glance - cockGlance) * (1 - Math.exp(-dt * 3));
    const k = snap ? 1 : 1 - Math.exp(-dt * 16); look.yaw += (lookT.yaw - look.yaw) * k; look.pitch += (lookT.pitch - look.pitch) * k;
    camera.quaternion.copy(cq).multiply(cl.setFromEuler(clE.set(look.pitch - .035, Math.PI + look.yaw + cockGlance, 0, 'YXZ')));
    camera.fov = SET.fov + Math.min(5, Math.abs(v.fwdSpeed) * .05); camera.near = .03;
    if (!M.glass.userData.inside) { M.glass.userData.inside = true; M.glass.userData.o = M.glass.opacity; M.glass.userData.e = M.glass.envMapIntensity; M.glass.opacity = Math.min(M.glass.opacity, .22); M.glass.envMapIntensity = .25; }
  } else {
    if (M.glass.userData.inside) { M.glass.userData.inside = false; M.glass.opacity = M.glass.userData.o; M.glass.envMapIntensity = M.glass.userData.e ?? 1; }
    orbit.idle += dt; if (orbit.idle > 1.5 && !drag) { orbit.yaw *= Math.pow(.02, dt); orbit.pitch *= Math.pow(.05, dt); }
    // reactive chase camera: it rides on springs behind the car, so you feel what the car does.
    // Accelerating pulls it back, braking lets it close in, corners swing it out and lean the horizon,
    // bumps and landings bounce it, and at speed the view widens and buzzes faintly.
    const sp = Math.abs(v.fwdSpeed), kmh = sp * 3.6;
    const back = v.mode === 'R' && v.fwdSpeed < -1 ? Math.PI : 0;
    if (snap || chase.yaw === null) { Object.assign(chase, { yaw: v.yaw + back, y: v.pos.y, vy: 0, fov: SET.fov, dz: 0, vdz: 0, lat: 0, vlat: 0, roll: 0, t: 0 }); }
    chase.t += dt;
    // heading lags behind the nose (a little more at speed), so the car slides across the frame in a corner
    { let d = v.yaw + back - chase.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); chase.yaw += d * (1 - Math.exp(-dt * (4.2 - Math.min(1.6, sp * .02)))); }
    // springs: distance from longitudinal g, sideways offset from lateral g, height from the body's vertical motion
    const spring = (x, vx, target, k, c) => { const a = (target - x) * k - vx * c; vx += a * dt; return [x + vx * dt, vx]; };
    [chase.dz, chase.vdz] = spring(chase.dz, chase.vdz, THREE.MathUtils.clamp(v.lonG * 1.4, -1.2, 1.6), 30, 9);
    [chase.lat, chase.vlat] = spring(chase.lat, chase.vlat, THREE.MathUtils.clamp(-v.latG * .9, -1.1, 1.1), 22, 8);
    [chase.y, chase.vy] = spring(chase.y, chase.vy, v.pos.y, 90, 13);
    chase.roll += (THREE.MathUtils.clamp(v.latG * .035, -.05, .05) - chase.roll) * (1 - Math.exp(-dt * 5));
    const size = v.spec.L || 4.4, dist = orbit.dist + size * .55 + chase.dz + Math.min(1.2, sp * .012), yaw = chase.yaw + orbit.yaw + Math.PI;
    const pitch = .16 + orbit.pitch * .6, hgt = 1.1 + size * .12 + Math.sin(pitch) * dist;
    const rx = Math.cos(chase.yaw), rz = -Math.sin(chase.yaw);   // the car's right, for the sideways swing
    camera.position.set(v.pos.x + Math.sin(yaw) * dist * Math.cos(pitch) + rx * chase.lat, chase.y + hgt, v.pos.z + Math.cos(yaw) * dist * Math.cos(pitch) + rz * chase.lat);
    // road buzz: faint above 90 km/h, stronger when the tyres are sliding
    const buzz = Math.max(0, kmh - 90) / 260 * .05 + (v.skid || 0) * .03;
    if (buzz > 0) { const t = chase.t; camera.position.x += Math.sin(t * 47) * Math.sin(t * 13.1) * buzz; camera.position.y += Math.sin(t * 53 + 1.3) * Math.sin(t * 9.7) * buzz; }
    camera.position.y = Math.max(camera.position.y, surfaceH(camera.position.x, camera.position.z, camera.position.y) + .5);
    chase.look.set(v.pos.x + Math.sin(chase.yaw + orbit.yaw) * 3 - rx * chase.lat * .4, chase.y + .9 + size * .05, v.pos.z + Math.cos(chase.yaw + orbit.yaw) * 3 - rz * chase.lat * .4);
    // field of view opens with speed and kicks wider under hard acceleration
    chase.fov += (SET.fov + Math.min(14, sp * .16) + THREE.MathUtils.clamp(v.lonG * 4, -2, 5) - chase.fov) * (1 - Math.exp(-dt * 3));
    camera.lookAt(chase.look); camera.rotateZ(-chase.roll); camera.fov = chase.fov; camera.near = .1;
  }
  if (camShake > .001) { // a short damped jolt instead of random jitter
    shakeT += dt; const a = camShake * Math.exp(-shakeT * 8) * (camMode === 'cockpit' ? .04 : .1), o = Math.sin(shakeT * 34);
    camera.position.x += Math.cos(shakeDir) * a * o; camera.position.z += Math.sin(shakeDir) * a * o; camera.position.y += a * .6 * Math.sin(shakeT * 27 + 1);
    if (shakeT > .6) camShake = 0;
  }
  camera.updateProjectionMatrix();
}

const footEuler = new THREE.Euler(0, 0, 0, 'YXZ'), fcp = new THREE.Vector3();
function footCamera(dt, snap) {
  const e = walker.eye; camera.near = .05; camera.fov = SET.fov;
  if (footCam === 1) { walker.root.visible = false; camera.position.copy(e); camera.quaternion.setFromEuler(footEuler.set(walker.pitch, walker.yaw + Math.PI, 0)); }
  else {
    walker.root.visible = true;
    const fx = Math.sin(walker.yaw), fz = Math.cos(walker.yaw), cp = Math.cos(walker.pitch), d = 3.3;
    const head = new THREE.Vector3(e.x, e.y - .05, e.z);
    let t = 1; // pull the camera in when a wall is behind you
    for (let k = 1; k <= 12; k++) { const u = k / 12, x = head.x - fx * d * cp * u, z = head.z - fz * d * cp * u, y = head.y - Math.sin(walker.pitch) * d * u + .25 * u; if (solidAt(x, z, y, .2)) { t = Math.max(.15, (k - 1) / 12); break; } }
    fcp.set(head.x - fx * d * cp * t + Math.cos(walker.yaw) * -.35, head.y - Math.sin(walker.pitch) * d * t + .25 * t, head.z - fz * d * cp * t - Math.sin(walker.yaw) * -.35);
    fcp.y = Math.max(fcp.y, surfaceH(fcp.x, fcp.z, fcp.y + 1) + .3);
    if (snap) camera.position.copy(fcp); else camera.position.lerp(fcp, 1 - Math.pow(.0005, dt));
    camera.lookAt(head.x + fx * 4 * cp, head.y + Math.sin(walker.pitch) * 4, head.z + fz * 4 * cp);
  }
  camera.updateProjectionMatrix();
}

// ---------- minimap ----------
let mapCanvas, mapScale = 4;
function buildMinimap() {
  const S = 4, w = Math.ceil((W.XMAX - W.XMIN) / S), h = Math.ceil((W.ZMAX - W.ZMIN) / S);
  mapCanvas = document.createElement('canvas'); mapCanvas.width = w; mapCanvas.height = h;
  const g = mapCanvas.getContext('2d');
  { const img = g.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = W.XMIN + (i + .5) * S, z = W.ZMIN + (j + .5) * S, y = heightAt(x, z), wa = waterAt(x, z), k = (j * w + i) * 4;
      let c;
      if (wa > y + .3) { const dpt = Math.min(1, (wa - y) / 25); c = [22 - dpt * 10, 58 - dpt * 20, 74 - dpt * 18]; }
      else if (y < 2.6 && landDist(x, z) < 160) c = [92, 86, 70];
      else { const t = Math.min(1, y / 320); c = [30 + t * 52, 38 + t * 40, 32 + t * 40]; }
      img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255; }
    g.putImageData(img, 0, 0); }
  g.strokeStyle = 'rgba(255,255,255,0)'; g.lineWidth = 1;
  for (let m = 0; m <= 0; m += 100) { const p = m / S; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.moveTo(0, p); g.lineTo(w, p); g.stroke(); }
  if (roadNet) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    const draw = (r, col, extra) => { g.strokeStyle = col; g.lineWidth = Math.max(1.5, (r.W + extra) / S); g.beginPath(); r.C.forEach((c, i) => { const x = (c.x - W.XMIN) / S, y = (c.z - W.ZMIN) / S; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); };
    for (const r of roadNet.roads) if (r.C && r.type !== 'hwy') draw(r, '#c9ccd1', 2);
    for (const p of roadNet.plates) { g.fillStyle = '#c9ccd1'; g.beginPath(); p.poly.forEach((q, i) => { const x = (q[0] - W.XMIN) / S, y = (q[1] - W.ZMIN) / S; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.fill(); }
    for (const r of roadNet.roads) if (r.C && r.type === 'hwy') draw(r, '#ffd60a', 2);
  }
}
function drawMinimap() {
  const mc = $('map'), g = mc.getContext('2d'), R = mc.width / 2, v = focus();
  g.save(); g.clearRect(0, 0, mc.width, mc.height); g.beginPath(); g.rect(0, 0, mc.width, mc.height); g.clip();
  g.fillStyle = '#0d0f12'; g.fillRect(0, 0, mc.width, mc.height);
  g.translate(R, R); g.rotate(v.yaw + Math.PI);
  const s = mapScale / 4; g.scale(1 / s * 1, 1 / s * 1);
  g.drawImage(mapCanvas, -(v.pos.x - W.XMIN) / 4, -(v.pos.z - W.ZMIN) / 4);
  for (const [n, X, Y] of PLACES) { const x = (X - v.pos.x) / 4, y = (-Y - v.pos.z) / 4; g.fillStyle = '#ffcf5a'; g.beginPath(); g.arc(x, y, 3.5 * s, 0, 7); g.fill(); }
  if (modes) { const rt = modes.route(); if (rt.length > 1) { g.strokeStyle = '#2f7bff'; g.lineWidth = 5 * s; g.lineJoin = g.lineCap = 'round'; g.beginPath(); rt.forEach((p, i) => { const x = (p.x - v.pos.x) / 4, y = (p.z - v.pos.z) / 4; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); } }
  if (modes) for (const p of modes.pins()) { const x = (p.x - v.pos.x) / 4, y = (p.z - v.pos.z) / 4, d = Math.hypot(x, y), lim = (R - 12) * s; const k = d > lim ? lim / d : 1; g.fillStyle = p.col; g.strokeStyle = '#000'; g.lineWidth = 2 * s; g.beginPath(); g.arc(x * k, y * k, 6 * s, 0, 7); g.fill(); g.stroke(); }
  for (const c of cars) if (c !== v) { g.fillStyle = '#f3f1ea'; g.beginPath(); g.arc((c.pos.x - v.pos.x) / 4, (c.pos.z - v.pos.z) / 4, 4 * s, 0, 7); g.fill(); }
  g.restore();
  g.fillStyle = '#ffd60a'; g.beginPath(); g.moveTo(R, R - 10); g.lineTo(R + 7, R + 7); g.lineTo(R, R + 3); g.lineTo(R - 7, R + 7); g.closePath(); g.fill();
  // north marker
  const a = -(v.yaw + Math.PI) - Math.PI / 2, ca = Math.cos(a + Math.PI), sa = Math.sin(a + Math.PI), sc = (R - 11) / Math.max(Math.abs(ca), Math.abs(sa)), nx = R + ca * sc, ny = R + sa * sc;
  g.fillStyle = '#f3f1ea'; g.font = '900 14px "Barlow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', nx, ny);
}

// ---------- HUD ----------
const rpmSegs = []; let dialMax = 260;
function buildRpmSegments() { buildCluster(); }
function buildCluster() { // steering-wheel shift lights: five green, five red, five blue
  const seg = $('rpmSeg'); seg.innerHTML = ''; rpmSegs.length = 0;
  for (let i = 0; i < 15; i++) { const e = document.createElement('i'); seg.appendChild(e); rpmSegs.push(e); }
  // the dial: a tick every 1000 rpm (half-ticks between), numbers, and the red line from 500 rpm under the limit
  const sp = cars[cur] && cars[cur].spec, max = sp ? sp.maxRpm : 7000; tachMax = Math.ceil((max + 400) / 1000) * 1000;
  const P = (deg, r) => [100 + r * Math.cos(deg * Math.PI / 180), 100 + r * Math.sin(deg * Math.PI / 180)], A = rpm => 135 + 270 * rpm / tachMax;
  let g = ''; for (let k = 0; k <= tachMax / 500; k++) { const rpm = k * 500, a = A(rpm), major = k % 2 === 0, [x1, y1] = P(a, major ? 69 : 73), [x2, y2] = P(a, 78);
    g += `<line class="tk${major ? '' : ' min'}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
    if (major) { const [tx, ty] = P(a, 58); g += `<text class="num" x="${tx.toFixed(1)}" y="${ty.toFixed(1)}">${rpm / 1000}</text>`; } }
  $('tTicks').innerHTML = g;
  const [rx0, ry0] = P(A(max - 500), 80), [rx1, ry1] = P(A(tachMax), 80); $('tRed').setAttribute('d', `M${rx0.toFixed(1)} ${ry0.toFixed(1)}A80 80 0 0 1 ${rx1.toFixed(1)} ${ry1.toFixed(1)}`);
}
let tachMax = 8000, tachRpm = 0;
let lastBlink = false, hudT = 0, hudLit = -1;
function updatePrompt() {
  const el = $('prompt'); let t = '';
  if (started && !paused && !mapOn && !tele && !intro && sites) {
    for (const k of ['dealer', 'garage']) if (atSite(k) && (onFoot || Math.abs(cars[cur].fwdSpeed) < 3)) t = `<kbd>G</kbd> ${k === 'dealer' ? 'Browse cars at' : 'Customize at'} ${sites[k].name}`;
    if (!t && onFoot) { const c = nearestCar(4.2); if (c) t = `<kbd>F</kbd> Get in the ${c.spec.name}`; }
  }
  el.innerHTML = t; el.style.display = t ? 'block' : 'none';
}
function hud(dt, inp) {
  const v = cars[cur], kmh = Math.abs(v.fwdSpeed) * 3.6, mph = SET.units === 'mph';
  $('spd').textContent = Math.round(mph ? kmh / 1.609 : kmh); $('unit').textContent = mph ? 'mph' : 'km/h';
  $('gear').textContent = v.engineOn ? v.mode : v.starting ? '…' : 'OFF';
  const f = THREE.MathUtils.clamp((v.rpm / v.spec.maxRpm - .45) / .5, 0, 1), lit = v.engineOn ? Math.round(f * rpmSegs.length) : 0;
  if (lit !== hudLit) { hudLit = lit; rpmSegs.forEach((r, i) => r.classList.toggle('on', i < lit)); }
  $('rpmSeg').classList.toggle('flash', lit >= rpmSegs.length);
  { tachRpm += ((v.engineOn ? v.rpm : 0) - tachRpm) * Math.min(1, dt * 18); const f2 = Math.max(0, Math.min(1, tachRpm / tachMax));
    $('tNeedle').setAttribute('transform', `rotate(${(270 * f2).toFixed(2)} 100 100)`); $('tFill').setAttribute('stroke-dashoffset', (377 * (1 - f2)).toFixed(1));
    $('tach').classList.toggle('hot', tachRpm > v.spec.maxRpm - 500); }
  $('tags').innerHTML = [v.driveMode === 'sport' ? '<b>Sport</b>' : '', !v.tc ? '<b>TC off</b>' : '', v.parkBrake ? '<i>Parking brake</i>' : '', v.damage > .05 ? `<i>Damage ${Math.round(v.damage * 100)}%</i>` : ''].filter(Boolean).join('');
  const blink = v.blinkOn;
  $('sigL').style.opacity = (v.indicator === 1 || v.hazard) && blink ? 1 : .14; $('sigR').style.opacity = (v.indicator === 2 || v.hazard) && blink ? 1 : .14;
  if (blink !== lastBlink) { Sound.tick(blink); lastBlink = blink; }
  hudT -= dt;
  if (hudT <= 0) {
    hudT = .25; const FF = focus(), p = placeName(FF.pos.x, FF.pos.z);
    const ce = $('cash'), ct = money(PROF.cash); if (ce.textContent !== ct) { if (ce.textContent) { ce.classList.remove('up'); void ce.offsetWidth; ce.classList.add('up'); } ce.textContent = ct; }
    updatePrompt(); $('zone').textContent = 'Corniche'; $('near').textContent = '';
    $('clock').textContent = atmo.clockText(); $('wx').textContent = atmo.weather === 'clear' ? '' : WEATHERS[atmo.weather].name; updateAmbient();
    drawMinimap();
  }
  if (!onFoot && !v.engineOn && !v.starting && !v.dead && v.fuel > 0 && (inp.throttle > 0 || inp.brake > 0)) { v.engineOn = true; v.ignition = true; v.rpm = v.spec.idle * 1.6; v.parkBrake = false; if (v.mode === 'P' || v.mode === 'N') v.setMode('D'); Sound.crank(true); }
  if (!onFoot && v.dead && (inp.throttle > 0 || inp.brake > 0) && performance.now() - (v._deadHint || 0) > 4000) { v._deadHint = performance.now(); say('The engine is wrecked. Press X to get towed and repaired.', 3); }
  msgT -= dt; if (msgT <= 0) $('msg').classList.remove('on');
  $('cross').style.display = camMode === 'cockpit' ? 'block' : 'none';
}
// ambient light for the glass UI: the colour of the sky at this hour, greyer in bad weather
const AMB = [[0, [70, 92, 200], [44, 52, 150]], [5.5, [255, 140, 110], [120, 110, 220]], [7, [255, 190, 132], [130, 172, 255]], [12, [196, 222, 255], [140, 190, 255]],
  [17, [255, 192, 122], [150, 162, 255]], [18.7, [255, 122, 82], [172, 102, 222]], [20, [92, 112, 222], [52, 62, 172]], [24, [70, 92, 200], [44, 52, 150]]];
function updateAmbient() {
  const t = ((atmo.time % 24) + 24) % 24; let i = 0; while (i < AMB.length - 2 && AMB[i + 1][0] <= t) i++;
  const [t0, a0, b0] = AMB[i], [t1, a1, b1] = AMB[i + 1], f = (t - t0) / (t1 - t0), grey = Math.min(.7, (atmo.cur.rain || 0) * .9);
  const mix = (p, q) => p.map((v, k) => Math.round((v + (q[k] - v) * f) * (1 - grey) + 175 * grey)).join(',');
  const r = document.documentElement.style; r.setProperty('--amb-a', mix(a0, a1)); r.setProperty('--amb-b', mix(b0, b1));
}
function updateHover() {
  hover = null; const tip = $('tip');
  if (camMode !== 'cockpit' || drag) { tip.style.display = 'none'; canvas.style.cursor = 'default'; return; }
  ray.setFromCamera(locked() ? new THREE.Vector2(0, 0) : mouse, camera); const hits = ray.intersectObjects(cars[cur].interior.act, false);
  if (hits.length && hits[0].distance < 1.7) { hover = hits[0]; tip.textContent = hover.object.userData.label; tip.style.display = 'block'; canvas.style.cursor = 'pointer'; if (locked()) { tip.style.left = innerWidth / 2 + 'px'; tip.style.top = innerHeight / 2 + 'px'; } }
  else { tip.style.display = 'none'; canvas.style.cursor = 'default'; }
}

// ---------- menu ----------
// ---------- radio ----------
Sound.onTrack = (st, song) => { if (started && !intro) say(st.kind === 'tracks' ? `♪ ${song.title}` : `${st.name}: ${song.title}, ${song.artist}`, 2.5); renderRadio(); };
function renderRadio() {
  const el = $('radioList'); if (!el) return; const cur = Sound.station;
  el.innerHTML = `<button data-st="-1" aria-pressed="${!cur}">Off</button>` + STATIONS.map((s, i) => `<button data-st="${i}" aria-pressed="${cur === s}">${s.name}</button>`).join('');
  const n = Sound.files.length; $('myMusic').textContent = n ? `${n} song${n > 1 ? 's' : ''} added: ${Sound.files.slice(0, 4).map(f => f.name).join(', ')}${n > 4 ? '…' : ''}` : 'No songs added yet. They stay on your computer and are only played here.';
}
$('radioList').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; radioIdx = +b.dataset.st; Sound.radio(radioIdx < 0 ? null : STATIONS[radioIdx], .6); SET.bgm = radioIdx >= 0; saveSet(); renderRadio(); });
$('musicFiles').addEventListener('change', e => { const n = Sound.addFiles(e.target.files); e.target.value = ''; renderRadio(); if (n) { radioIdx = STATIONS.findIndex(s => s.kind === 'files'); Sound.radio(STATIONS[radioIdx], .6); renderRadio(); } });
$('radioSkip').onclick = () => Sound.skipTrack(1);
$('addMusic').onclick = () => $('musicFiles').click();
function setPause(p) { paused = p; document.body.classList.toggle('paused', p); $('menu').classList.toggle('on', p); keys.clear(); lockHint(!p && started && !locked()); if (p) { if (document.pointerLockElement) document.exitPointerLock(); renderCarList(); renderShops(); renderRadio(); syncSettings(); $('resume').focus(); saveProfile(PROF); } }
$('resume').onclick = () => setPause(false);
$('modeBtn').onclick = () => { setPause(false); if (modes) modes.openMenu(); };
document.querySelectorAll('#menu nav button[data-tab]').forEach(b => b.onclick = () => {
  document.querySelectorAll('#menu nav button[data-tab]').forEach(x => x.setAttribute('aria-selected', x === b));
  document.querySelectorAll('#settings section').forEach(sec => sec.classList.toggle('on', sec.dataset.tab === b.dataset.tab));
});
function renderCarList() {
  $('carList').innerHTML = cars.map((v, i) => `<div class="car"><div class="sw" style="background:#${v.spec.paint.toString(16).padStart(6, '0')}"></div><b>${v.spec.name}</b><small>${v.spec.type}</small><small>${v.spec.desc}</small><small>${placeName(v.pos.x, v.pos.z).district}, damage ${Math.round(v.damage * 100)}%</small><div class="row"><button data-car="${i}" ${i === cur ? 'disabled' : ''}>${i === cur ? 'Driving now' : 'Drive this car'}</button><button data-repair="${i}" class="ghost">Repair</button><button data-custom="${i}" class="ghost">Customize</button></div></div>`).join('');
}
$('carList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.custom) { garageSel = +b.dataset.custom; openTab('garage'); return; }
  if (b.dataset.repair) { const v = cars[+b.dataset.repair]; repair(v); recover(v); renderCarList(); renderShops(); say(`${v.spec.name} repaired and back on the road`, 2); return; }
  const old = cars[cur]; old.engineOn = false; old.ignition = false; Sound.engineStop(); old.parkBrake = true; old.setMode('P');
  if (onFoot) { onFoot = false; walker.root.visible = false; document.body.classList.remove('foot'); camMode = 'chase'; }
  cur = +b.dataset.car; seat = 0; buildCluster(); Sound.car(cars[cur].spec); setPause(false); say(`You're in the ${cars[cur].spec.name}. Press W to drive.`, 3);
});
function syncSettings() {
  for (const k of ['quality', 'weather', 'units']) $('s_' + k).value = SET[k];
  for (const k of ['exposure', 'fov', 'sens', 'master', 'engine', 'radio', 'timeSpeed']) $('s_' + k).value = SET[k];
  $('s_time').value = atmo.time.toFixed(1); $('s_arcade').checked = SET.arcade !== false; $('s_mblur').checked = SET.mblur !== false; $('s_abs').checked = SET.abs; $('s_tc').checked = SET.tc;
}
$('settings').addEventListener('input', e => {
  const t = e.target, k = t.id.slice(2);
  if (k === 'time') { atmo.time = +t.value; atmo.envT = 0; return; }
  SET[k] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value; saveSet();
  if (k === 'quality') applyQuality();
  if (k === 'exposure') atmo.exposure = SET.exposure;
  if (k === 'weather') { atmo.auto = SET.weather === 'auto'; if (!atmo.auto) atmo.setWeather(SET.weather); }
  if (k === 'timeSpeed') atmo.daySpeed = SET.timeSpeed / 60;
  if (['master', 'engine', 'radio'].includes(k)) Sound.setVolumes(SET.master, SET.engine, SET.radio);
  if (k === 'abs') for (const c of cars) c.abs = SET.abs;
  if (k === 'tc') for (const c of cars) c.tc = SET.tc;
  if (k === 'arcade') for (const c of cars) c.arcade = SET.arcade;
});


// ---------- big map with teleport ----------
let mapOn = false;
const bm = { cx: 0, cz: 0, mpp: 4, drag: null, moved: false };
function landmarkList() {
  const L = [...SPAWNS.filter(s => s[0] !== 'last').map(s => ({ n: s[1], x: s[2], z: -s[3] })), ...PLACES.map(([n, X, Y]) => ({ n, x: X, z: -Y })), ...(events ? events.landmarks() : []), ...(modes ? modes.pins() : [])];
  return L;
}
function toggleMap(on) {
  mapOn = on; $('bigmap').classList.toggle('on', on); keys.clear(); if (on) { if (events) events.renderTab(); requestAnimationFrame(() => { $('bmSide').scrollTop = 0; }); }
  if (on) {
    if (document.pointerLockElement) document.exitPointerLock(); // the map needs a free cursor
    const v = focus(), r = $('mapWrap').getBoundingClientRect();
    $('bigmap').style.setProperty('--mx', (r.left + r.width / 2) + 'px'); $('bigmap').style.setProperty('--my', (r.top + r.height / 2) + 'px');
    bm.cx = v.pos.x; bm.cz = v.pos.z; bm.mpp = .9; sizeMap(); renderLandmarkList(); drawBig(); $('bmClose').focus({ preventScroll: true });
    const t0 = performance.now(); const zoom = now => { if (!mapOn) return; const t = Math.min(1, (now - t0) / 700), e = 1 - Math.pow(1 - t, 3); bm.mpp = .9 + (3.2 - .9) * e; drawBig(); if (t < 1) requestAnimationFrame(zoom); }; requestAnimationFrame(zoom);
  }
}
function sizeMap() { const c = $('bm'); c.width = innerWidth * Math.min(2, devicePixelRatio); c.height = innerHeight * Math.min(2, devicePixelRatio); }
addEventListener('resize', () => { if (mapOn) { sizeMap(); drawBig(); } });
function renderLandmarkList() {
  const v = focus();
  $('bmList').innerHTML = landmarkList().map((l, i) => `<li><button data-lm="${i}">${l.n}<small>${(Math.hypot(l.x - v.pos.x, l.z - v.pos.z) / 1000).toFixed(1)} km</small></button></li>`).join('');
}
$('bmList').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const l = landmarkList()[+b.dataset.lm]; teleport(l.x, l.z, l.n); });
$('bmClose').onclick = () => toggleMap(false);
$('mapWrap').addEventListener('click', () => { if (started && !paused) toggleMap(true); });
const toScreen = (x, z, c) => [(x - bm.cx) / bm.mpp * (c.width / innerWidth) + c.width / 2, (z - bm.cz) / bm.mpp * (c.width / innerWidth) + c.height / 2];
const toWorld = (sx, sy, c) => { const k = c.width / innerWidth; return [(sx * k - c.width / 2) / k * bm.mpp + bm.cx, (sy * k - c.height / 2) / k * bm.mpp + bm.cz]; };
function drawBig() {
  const c = $('bm'), g = c.getContext('2d'), k = c.width / innerWidth;
  { // keep the world filling the view when it can: no big empty margin beyond the edge of the map
    const hw = innerWidth / 2 * bm.mpp, hh = innerHeight / 2 * bm.mpp, cl = (v, a, b, h) => b - a > 2 * h ? Math.min(b - h, Math.max(a + h, v)) : (a + b) / 2;
    bm.cx = cl(bm.cx, W.XMIN, W.XMAX + 380 * bm.mpp, hw); bm.cz = cl(bm.cz, W.ZMIN, W.ZMAX, hh); }
  g.fillStyle = '#0d0f12'; g.fillRect(0, 0, c.width, c.height);
  const [x0, y0] = toScreen(W.XMIN, W.ZMIN, c), s = 4 / bm.mpp * k;
  g.imageSmoothingEnabled = bm.mpp > 1.5; g.drawImage(mapCanvas, x0, y0, mapCanvas.width * s, mapCanvas.height * s);
  // district names
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (bm.mpp > 1.6) { g.font = `600 ${13 * k}px "Barlow", sans-serif`; g.fillStyle = 'rgba(255,255,255,.55)';
    for (const [n, a, b, cc, d] of DISTRICTS) { const [sx, sy] = toScreen((a + cc) / 2, -(b + d) / 2, c); g.fillText(n, sx, sy); } }
  // landmarks
  const placed = [];   // labels never overlap: a label that would sit on another moves below its marker, or is left off
  for (const l of landmarkList()) {
    const [sx, sy] = toScreen(l.x, l.z, c);
    g.fillStyle = '#e3cfa3'; g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 2 * k;
    g.save(); g.translate(sx, sy); g.rotate(Math.PI / 4); g.fillRect(-5 * k, -5 * k, 10 * k, 10 * k); g.strokeRect(-5 * k, -5 * k, 10 * k, 10 * k); g.restore();
    g.font = `600 ${14 * k}px "Barlow", sans-serif`; const tw = g.measureText(l.n).width / 2 + 4 * k, th = 10 * k;
    const ty = [sy - 16 * k, sy + 18 * k].find(y => !placed.some(p => Math.abs(p[0] - sx) < p[2] + tw && Math.abs(p[1] - y) < th * 2));
    if (ty !== undefined) { placed.push([sx, ty, tw]); g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 4 * k; g.fillText(l.n, sx, ty); g.shadowBlur = 0; }
  }
  // cars
  cars.forEach((v, i) => {
    const [sx, sy] = toScreen(v.pos.x, v.pos.z, c);
    g.save(); g.translate(sx, sy); g.rotate(-v.yaw + Math.PI);
    g.fillStyle = i === cur ? '#ffd60a' : '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 2 * k;
    g.beginPath(); g.moveTo(0, -12 * k); g.lineTo(8 * k, 9 * k); g.lineTo(0, 4 * k); g.lineTo(-8 * k, 9 * k); g.closePath(); g.fill(); g.stroke(); g.restore();
  });
  if (onFoot) { const [sx, sy] = toScreen(walker.pos.x, walker.pos.z, c); g.fillStyle = '#fff'; g.strokeStyle = '#123'; g.lineWidth = 2 * k; g.beginPath(); g.arc(sx, sy, 6 * k, 0, 7); g.fill(); g.stroke(); }
  // scale bar
  const m = bm.mpp * 120 > 900 ? 1000 : bm.mpp * 120 > 400 ? 500 : bm.mpp * 120 > 180 ? 200 : 100, px = m / bm.mpp * k;
  g.fillStyle = '#fff'; g.fillRect(24 * k, c.height - 30 * k, px, 4 * k); g.textAlign = 'left'; g.font = `500 ${13 * k}px "Barlow", sans-serif`; g.fillText(m >= 1000 ? '1 km' : m + ' m', 24 * k, c.height - 44 * k);
}
let tele = null, attractT = 2.2;
function teleport(x, z, label) {
  if (tele) return;
  const sp = findSpawn(x, -z), c = $('bm'), g = c.getContext('2d'), [sx, sy] = toScreen(sp.x, sp.z, c), k = c.width / innerWidth, t0 = performance.now();
  // ping on the map, then close it and fly there
  const ping = now => { const t = (now - t0) / 420; drawBig(); g.strokeStyle = '#ffb547'; g.lineWidth = 3 * k;
    for (const d of [0, .35]) { const u = Math.min(1, Math.max(0, t - d)); g.globalAlpha = 1 - u; g.beginPath(); g.arc(sx, sy, (8 + u * 46) * k, 0, 7); g.stroke(); } g.globalAlpha = 1;
    if (t < 1.3) requestAnimationFrame(ping); else { toggleMap(false); startTele(sp, label); } };
  requestAnimationFrame(ping);
}
function startTele(sp, label) {
  SFX.whoosh();
  camMode === 'cockpit' && (tele_prevCam = 'cockpit');
  tele = { t: 0, sp, label, from: camera.position.clone(), fromQ: camera.quaternion.clone(), moved: false };
  camMode = 'tele'; document.body.classList.add('cine');
}
let tele_prevCam = 'chase';
function updateTele(dt) {
  const T = tele; T.t += dt; const v = focus(), fade = $('fade');
  const up = new THREE.Vector3(0, 160, 0);
  if (T.t < 1) { // rise straight up, tilting down
    const e = T.t * T.t * (3 - 2 * T.t); camera.position.copy(T.from).addScaledVector(up, e);
    camera.lookAt(T.from.x + Math.sin(v.yaw) * 30, T.from.y - 20 * e, T.from.z + Math.cos(v.yaw) * 30); fade.style.opacity = Math.max(0, (T.t - .55) / .45) * .9;
  } else {
    if (!T.moved) { T.moved = true; v.place(T.sp.x, T.sp.z, T.sp.yaw, T.sp.h); orbit.yaw = 0; camMode = onFoot ? 'foot' : 'chase'; updateCamera(0, true); T.endPos = camera.position.clone(); T.endQ = camera.quaternion.clone(); camMode = 'tele';
      T.start = T.endPos.clone().add(up).add(new THREE.Vector3(-Math.sin(v.yaw) * 40, 0, -Math.cos(v.yaw) * 40)); }
    const u = Math.min(1, (T.t - 1) / 1.5), e = 1 - Math.pow(1 - u, 3);
    camera.position.lerpVectors(T.start, T.endPos, e);
    const look = new THREE.Vector3(v.pos.x, v.pos.y + .8 * e, v.pos.z); const m = new THREE.Matrix4().lookAt(camera.position, look, new THREE.Vector3(0, 1, 0)); const q = new THREE.Quaternion().setFromRotationMatrix(m);
    camera.quaternion.copy(q).slerp(T.endQ, e * e);
    fade.style.opacity = Math.max(0, .9 - u * 2.2);
    if (u >= 1) { tele = null; camMode = onFoot ? 'foot' : tele_prevCam === 'cockpit' ? 'cockpit' : 'chase'; tele_prevCam = 'chase'; document.body.classList.remove('cine'); fade.style.opacity = 0; say(`Teleported to ${T.label || placeName(v.pos.x, v.pos.z).district}`, 2.5); }
  }
}
{
  const c = $('bm');
  c.addEventListener('pointerdown', e => { bm.drag = { x: e.clientX, y: e.clientY }; bm.moved = false; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', e => { if (!bm.drag) return; const dx = e.clientX - bm.drag.x, dy = e.clientY - bm.drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) bm.moved = true; bm.cx -= dx * bm.mpp; bm.cz -= dy * bm.mpp; bm.drag = { x: e.clientX, y: e.clientY }; drawBig(); });
  c.addEventListener('pointerup', e => { if (bm.drag && !bm.moved) { const [x, z] = toWorld(e.clientX, e.clientY, c); teleport(x, z); } bm.drag = null; });
  c.addEventListener('wheel', e => { e.preventDefault(); const [x, z] = toWorld(e.clientX, e.clientY, c); const f = e.deltaY > 0 ? 1.18 : 1 / 1.18; bm.mpp = THREE.MathUtils.clamp(bm.mpp * f, .4, 9); const [x2, z2] = toWorld(e.clientX, e.clientY, c); bm.cx += x - x2; bm.cz += z - z2; drawBig(); }, { passive: false });
}

// ---------- floating markers over nearby landmarks ----------
const pinEls = new Map(); const pv = new THREE.Vector3();
function updatePins() {
  const box = $('pins'), cam = camera.position;
  for (const l of PLACES.map(([n, X, Y]) => ({ n, x: X, z: -Y }))) {   // only real landmarks get pins in the world (none yet); spawn spots stay on the map
    const d = Math.hypot(l.x - cam.x, l.z - cam.z); let el = pinEls.get(l.n);
    const show = d < 650 && d > 25 && !paused && !mapOn && started;
    if (!show) { if (el) el.style.opacity = 0; continue; }
    if (!el) { el = document.createElement('div'); el.className = 'pin'; el.innerHTML = `<b></b><small></small><i></i>`; el.querySelector('b').textContent = l.n; box.appendChild(el); pinEls.set(l.n, el); }
    pv.set(l.x, terrainH(l.x, l.z) + 42, l.z).project(camera);
    if (pv.z > 1 || Math.abs(pv.x) > 1.1 || Math.abs(pv.y) > 1.1) { el.style.opacity = 0; continue; }
    el.style.opacity = 1; el.style.left = ((pv.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - pv.y) / 2 * innerHeight) + 'px';
    el.querySelector('small').textContent = d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km';
  }
}

// ---------- loop ----------
const __camF = new THREE.Vector3();
let last = performance.now(), frame = 0, fpsN = 0, fpsT = 0, lampT = 0;
window.__stats = { fps: 0 };
function loop(now) {
  requestAnimationFrame(loop);
  if (window.__film) return;   // filming: frames are advanced one at a time by __game.shoot
  // a test hook: run the simulation several fixed steps per frame (a slow machine can still play a minute of game)
  const R = window.__simReps | 0;
  if (R) { for (let i = 0; i < R; i++) { last = now - 1000 / 60; tick(now, i === R - 1 && !window.__noRender); } return; }
  tick(now, true);
}
function tick(now, draw) {
  const rdt = Math.max(0, (now - last) / 1000), dt = Math.min(.05, rdt);   // never negative (a frame stamp older than the last one)
  last = now; frame++; rdtLast = rdt;
  fpsN++; fpsT += rdt; if (fpsT > 1) { window.__stats.fps = fpsN / fpsT; fpsN = fpsT = 0; }
  dynRes(rdt);
  shared.uTime.value += dt;
  if (paused || mapOn || !started || tele || intro || onFoot) thrSmooth = 0;   // the pedal is released whenever you're not driving
  const inp = paused || mapOn || !started || tele || intro || onFoot ? { steer: 0, throttle: 0, brake: 0, handbrake: onFoot, autoGear: true } : readInput(dt);
  const v = cars[cur], F = focus();
  if (onFoot && !paused && !mapOn && !tele) {
    const others = cars.map(c => ({ x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: c.yaw, hl: c.spec.L / 2, hw: c.spec.W / 2 }));
    walker.update(dt, { f: keys.has('up'), b: keys.has('down'), l: keys.has('left'), r: keys.has('right'), run: keys.has('run'), jump: keys.has('hb'), sink: keys.has('sink') }, others);
  }
  earn(dt); seaCheck(dt); damageUpdate(dt);
  simClock += dt; for (const c of cars) if (c && c.crashEv && simClock - c.crashEv.t > .09) finishCrash(c);
  { const pc = cars[cur]; SFX.scrape(!onFoot && pc && pc.scrapeT > 0 ? Math.min(1, (pc.scrapeV || 0) / 14) : 0); if (pc && pc.scrapeT > 0) pc.scrapeT -= dt; }
  { const pv = cars[cur], sp = onFoot || !pv ? 0 : Math.abs(pv.fwdSpeed), n = shared.uNight.value; trails.decay = paused || tele || snapCam ? 0 : THREE.MathUtils.clamp((sp - 14) / 20, 0, 1) * (.35 + .5 * n) * (SET.trails === false ? 0 : 1); if (trails.decay <= .01) trails.clear = true; }
  if (life && started && !paused) { const pv = cars[cur], fx = Math.sin(pv.yaw), fz = Math.cos(pv.yaw), pp = onFoot ? walker.pos : pv.pos;
    camera.getWorldDirection(__camF); life.update(dt, { x: pp.x, z: pp.z, speed: onFoot ? 0 : Math.abs(pv.fwdSpeed), fx, fz, inCar: !onFoot }, __camF, density.traffic * trafficScale); Vehicle.obstacles = onFoot ? [] : (events && events.obstacles.length ? [...life.obstacles, ...events.obstacles] : life.obstacles); }
  if (events && started) events.update(dt, { onFoot, paused: paused || mapOn || tele || intro, show: !paused && !mapOn && !tele && !intro, walker: walker && walker.pos });
  if (modes && started) modes.update(dt, { paused: paused || mapOn || tele || intro || modePause, onFoot, inRun: events && events.running && !!(events.routes && document.querySelector('#evTimer') && document.querySelector('#evTimer').style.display === 'flex'), traffic: life && life.cars });
  if (admin) admin.tick(dt);
  v.handbrake = inp.handbrake; v.wet = atmo.wet;
  cars.forEach(c => { if (c !== v) { c.handbrake = true; c.wet = atmo.wet; } c.update(dt, c === v ? inp : { steer: 0, throttle: 0, brake: 0, autoGear: false }); syncModel(c); });
  v.interior.update(dt, inp, camMode === 'cockpit', { place: placeName(v.pos.x, v.pos.z).district, clock: atmo.clockText(), weather: WEATHERS[atmo.weather].name, temp: Math.round(19 + 7 * atmo.day - atmo.cur.rain * 6) });
  if (tele) updateTele(dt); if (intro) updateIntro(dt);
  updateCamera(dt);
  atmo.update(paused ? 0 : dt, camera.position, F.pos);
  fx.update(dt, cars, atmo.day, { cam: camera.position, rain: atmo.cur.rain, wet: shared.uWet.value, sun: atmo.cur.sun, cur });
  // night: street lamps, landmark lights
  const night = shared.uNight.value;
  if (roadNet) roadNet.lamps.headM.emissiveIntensity = .05 + night * 3.4;
  if (lampFX) { const on = sstepN(.25, .6, night); lampFX.pools.uniforms.uI.value = on; lampFX.cones.mat.uniforms.uI.value = on * airGlow(.16, .5); }
  if (groundMesh && frame % 20 === 0) groundMesh.update(camera.position.x, camera.position.z);
  if (veg && veg.update && frame % 10 === 5) veg.update(camera.position.x, camera.position.z);
  if (scanned && frame % 12 === 7) scanned.update(camera.position.x, camera.position.z);
  if (tufts && frame % 4 === 1) tufts.update(camera.position.x, camera.position.z);
  if (city && frame % 20 === 10) city.update(camera.position.x, camera.position.z);
  if (village && frame % 30 === 15) village.update(camera.position.x, camera.position.z);
  if (city) city.tick(dt, shared.uNight.value, atmo.time);
  { const cp = camera.position, M = city && city.mask, i = Math.floor((cp.x + 2000) / 4), j = Math.floor((cp.z + 2000) / 4), urb = M && i >= 0 && j >= 0 && i < 1000 && j < 1000 ? M[j * 1000 + i] / 255 : 0;
    let urban = 0; if (M) { for (let a = -6; a <= 6; a += 3) for (let b = -6; b <= 6; b += 3) { const ii = i + a * 6, jj = j + b * 6; if (ii >= 0 && jj >= 0 && ii < 1000 && jj < 1000) urban += M[jj * 1000 + ii] / 255; } urban /= 25; }
    const ld = landDist(cp.x, cp.z), sea = 1 - Math.min(1, Math.max(0, (ld - 40) / 300)), C = atmo.cur || {};
    if (onFoot && walker) { const wx = walker.pos.x, wz = walker.pos.z, d = walker._lx === undefined ? 0 : Math.hypot(wx - walker._lx, wz - walker._lz); walker._lx = wx; walker._lz = wz; if (walker.onGround && d < 2) SFX.walk(d, keys.has('run'), urb < .3); }
    SFX.ambience(dt, { night: shared.uNight.value, urban: Math.min(1, urban * 1.6), sea, green: (1 - urban) * (1 - sea * .5), rain: C.rain || 0, wind: (onFoot ? 0 : cars[cur].speed / 40) + (C.turb || 0) / 14, inside: camMode === 'cockpit' ? 1 : 0, inSea: !onFoot && inSea(cars[cur].pos.x, cars[cur].pos.z, cars[cur].pos.y) }); }
  // sound
  Sound.engine(v.rpm, v.throttle * (v.engineOn ? 1 : 0), v.engineOn);
  { const inside = camMode === 'cockpit', surf = ground(v.pos.x, v.pos.z)[0] === 0 ? 'road' : 'off';
    Sound.roll(onFoot ? 0 : v.speed, surf, inside); Sound.space(inside || onFoot ? (onFoot ? .1 : 0) : paved(v.pos.x, v.pos.z) ? .22 : .07);
    if (v.gear !== lastGear) { if (lastGear && v.mode === 'D' && v.engineOn) { Sound.shiftCut(v.gear > lastGear); Sound.shift(); } lastGear = v.gear; }
    const vy = v.vel.y, dvy = vy - lastVy; lastVy = vy; if (!onFoot && dvy > 2.2 && dt < .1) Sound.bump((dvy - 2) / 6); }
  Sound.skid(Math.min(1, v.skid * (v.speed > 3 ? 1 : 0))); SFX.skid(onFoot ? 0 : Math.min(1, v.skid * (v.speed > 3 ? 1 : 0)), ground(v.pos.x, v.pos.z)[0] === 0 ? 'road' : 'off'); Sound.wind(onFoot ? 0 : v.speed, camMode === 'cockpit'); Sound.muffle(camMode === 'cockpit' || (onFoot && Math.hypot(v.pos.x - walker.pos.x, v.pos.z - walker.pos.z) > 25)); Sound.rain(atmo.cur.rain * (camMode === 'cockpit' ? .6 : 1));
  v.scrapeT = (v.scrapeT || 0) - dt; Sound.scrape(v.scrapeT > 0 ? Math.min(1, v.speed / 15) : 0);
  if (v.shiftT > 0 && !v._shifted) { v._shifted = true; } if (v.shiftT <= 0) v._shifted = false;
  updateHover(); hud(dt, inp); if (frame % 2 === 0) updatePins();
  if (!draw) return;
  if (camMode === 'cockpit' && QUAL[SET.quality].mirror) { const I = v.interior; v.model.body.updateMatrixWorld(true); const sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(I.rt); renderer.render(scene, I.mirrorCam); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = sm; }
  // emissive bloom: only bright things bloom by day; at night lamps, windows, signs and lights glow more and wider
  { const n = shared.uNight.value; bloom.strength = .14 + n * .44 + airGlow(0, .12); bloom.radius = .45 + n * .25; bloom.threshold = .96 - n * .26; }
  updateGrade();
  { const Q = QUAL[SET.quality]; atmosPass.uniforms.tDepth.value = composer.readBuffer.depthTexture;
    atmosPass.update(atmo, { ao: Q.vfog, ssr: Q.mblur, wet: shared.uWet.value, size: renderer.getDrawingBufferSize(__sz), fog: Q.vfog, motionBlur: Q.mblur && SET.mblur !== false && camMode !== 'free', mbScale: .8, snap: snapCam, dt: rdtLast, speed: onFoot ? 0 : cars[cur].speed }); snapCam = false; }
  if (SET.quality !== 'low') { if (!carProbe) { carProbe = makeProbe(renderer); carProbe.cam.coordinateSystem = renderer.coordinateSystem; carProbe.cam.updateCoordinateSystem(); } carProbe.update(scene, cars[cur]); }
  { const c = cars[cur]; if (c && !onFoot) { if (!cabinLight) { cabinLight = new THREE.PointLight(0xfff0e0, 0, 2.2, 1.6); scene.add(cabinLight); } cabinLight.position.set(0, 1.05, -.1).applyQuaternion(c.q).add(c.pos).sub(new THREE.Vector3(0, c.spec.cgH, 0)); cabinLight.intensity = camMode === 'cockpit' ? .9 * (1 - .6 * shared.uNight.value) : 0; } }
  if (occ && city) { occ.enabled = SET.occlusion !== false; occ.apply(camera); city.cull(); }
  composer.render();
}
let carProbe = null, cabinLight = null;
const SFX = makeSFX(Sound);
// how much light the air scatters: a little on a clear night, a lot in fog, rain or dust
function airGlow(base, extra) { const C = atmo.cur; return base + extra * Math.min(1, C.fog * 600 + C.rain * .6 + (C.turb > 9 ? .5 : 0)); }
let snapCam = true, rdtLast = 1 / 60; const __sz = new THREE.Vector2();
const tmpQ = new THREE.Quaternion();
function syncModel(c) {
  const M = c.model, S = c.spec;
  M.root.quaternion.copy(c.q);
  M.root.position.copy(c.cgLocal).negate().applyQuaternion(c.q).add(c.pos);
  for (let k = 0; k < 4; k++) { const w = c.wheels[k], mw = M.wheels[k]; mw.pivot.position.y = w.mount.y - w.s; mw.pivot.rotation.y = (w.front ? c.delta : 0) + w.toe; mw.spin.rotation.x = w.spin; }
  const blink = (performance.now() % 800) < 400, L = M.lights, on = (m, x) => { m.emissiveIntensity = m.userData.broken ? 0 : x; };
  const night = shared.uNight.value;
  // headlights are automatic: on after dusk and in rain or fog, while the engine runs
  c.lights = c.engineOn && (night > .18 || (atmo.cur.rain || 0) > .25 || (atmo.cur.fog || 0) > .0015) ? 1 : 0;
  on(L.head, c.lights ? 2.5 : 0); on(L.drl, c.engineOn ? 2 : 0); if (L.shared) on(L.tail, c.braking && c.engineOn ? 4 : c.lights || (c.engineOn && night > .3) ? .9 : 0); else { on(L.tail, c.lights || (c.engineOn && night > .3) ? .9 : 0); on(L.brake, c.braking && c.engineOn ? 4 : 0); } on(L.rev, c.mode === 'R' && c.engineOn ? 2.5 : 0);
  const l = (c.indicator === 1 || c.hazard) && blink, r = (c.indicator === 2 || c.hazard) && blink; on(L.indL, l ? 3 : 0); on(L.indR, r ? 3 : 0);
  c.blinkOn = l || r;
  const hl = L.head.userData.broken ? 0 : c.lights === 0 ? 0 : c.lights === 1 ? 260 : 650;
  { const bc = addBeamCones(M); if (bc) { const on = c === cars[cur] && !!c.lights; for (const k of bc.cones) k.visible = on; bc.mat.uniforms.uI.value = airGlow(.2, .5) * (.1 + .9 * shared.uNight.value); } }
  for (const b of M.beams) { b.intensity = c === cars[cur] ? hl : 0; b.distance = c.lights === 2 ? 180 : 90; b.angle = c.lights === 2 ? .38 : .5; }
  M.tailGlow.intensity = c.braking && c.engineOn && night > .3 ? 6 : 0;
  void S; void tmpQ;
}

let intro = null;
function startIntro() {
  const v = cars[cur], fy = v.yaw, fx = Math.sin(fy), fz = Math.cos(fy), P = (a, b, h) => new THREE.Vector3(v.pos.x + a, v.pos.y + h, v.pos.z + b);
  const startPos = camera.position.clone(); camMode = 'chase'; orbit.yaw = 0; updateCamera(0, true); const end = camera.position.clone(), endQ = camera.quaternion.clone(); camera.position.copy(startPos);
  // over the sea, sweep in along the coast, drop behind the car
  const pts = [startPos, P(-fx * 260 - fz * 160, -fz * 260 + fx * 160, 120), P(-fx * 90 + fz * 40, -fz * 90 - fx * 40, 38), P(-fx * 22, -fz * 22, 9), end];
  intro = { t: 0, dur: 9, curve: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), endQ, look0: P(fx * 400, fz * 400, 40) };
  camMode = 'intro'; document.body.classList.add('cine');
  $('introSub').textContent = `${v.spec.name}, ${atmo.clockText()}, ${WEATHERS[atmo.weather].name.toLowerCase()}`;
  $('intro').classList.add('on');
}
function updateIntro(dt) {
  const I = intro; I.t += dt; const u = Math.min(1, I.t / I.dur), e = u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2, v = cars[cur];
  camera.position.copy(I.curve.getPoint(e));
  const look = I.look0.clone().lerp(new THREE.Vector3(v.pos.x, v.pos.y + .8, v.pos.z), Math.min(1, e * 1.6));
  camera.lookAt(look); if (u > .85) camera.quaternion.slerp(I.endQ, (u - .85) / .15);
  if (u >= .72) $('intro').classList.remove('on');
  if (u >= 1) endIntro();
}
function endIntro() {
  if (!intro) return; intro = null; $('intro').classList.remove('on'); document.body.classList.remove('cine');
  camMode = 'chase'; updateCamera(0, true);
  say('Press W to drive. C changes the view, M opens the map, N changes the game mode.', 6);
}
// ---------- where to start ----------
const SPAWNS = [['marina', 'Marina, the start', -1860, -1140], ['last', 'Where you left off'], ['cove', 'The cove', -260, -1040], ['lighthouse', 'Lighthouse headland', 400, -1360], ['porto', 'Porto harbour', 1170, -1000], ['summit', 'The summit', 1180, 1480]];
function renderSpawns() {
  const list = SPAWNS.filter(s => s[0] !== 'last' || (PROF.last && PROF.last.w === 'template')); SET.spawn = 'marina';
  $('spawnList').innerHTML = list.map(s => `<button data-sp="${s[0]}" aria-pressed="${s[0] === SET.spawn}">${s[1]}</button>`).join('');
  $('spawn').hidden = false;
}
$('spawnList').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; SET.spawn = b.dataset.sp; saveSet(); renderSpawns(); });
function placeAtStart() {
  const s = SPAWNS.find(x => x[0] === SET.spawn); let sp;
  if (s && s[0] === 'last' && PROF.last && PROF.last.w === 'template') sp = findSpawn(PROF.last.x, -PROF.last.z);
  else if (s && s[2] !== undefined) sp = findSpawn(s[2], s[3]);
  if (!sp) return;
  const order = [cur, ...cars.map((c, i) => i).filter(i => i !== cur)];
  order.forEach((ci, k) => { const off = -k * 9; cars[ci].place(sp.x + Math.sin(sp.yaw) * off, sp.z + Math.cos(sp.yaw) * off, sp.yaw, sp.h); });
}
function go() {
  setTimeout(() => lockHint(!locked()), 4000);
  if (started) return;
  Sound.init(); Sound.setVolumes(SET.master, SET.engine, SET.radio); Sound.car(cars[cur].spec);
  if (SET.bgm !== false) { radioIdx = 0; Sound.radio(STATIONS[0], .6); renderRadio(); }   // background music plays from the start; R turns it off
  placeAtStart(); started = true; document.body.classList.add('started'); $('load').classList.add('gone'); startIntro();
  if (modes) modes.start(modes.selected);
  setTimeout(() => $('keys').classList.add('off'), 7000);   // the controls card steps aside once you're driving; Tab brings it back
}
$('start').onclick = go;
addEventListener('pointerdown', () => { if (intro && intro.t > .4) endIntro(); });
build().catch(e => { $('loadTxt').textContent = 'Something went wrong while loading: ' + e.message; console.error(e); });
window.__game = { get renderer() { return renderer; }, fix: () => { const v = cars[cur]; repair(v); v.dead = false; v.engineOn = true; v.ignition = true; }, shoot: (n = 2, dt = 1 / 60) => { for (let i = 0; i < n; i++) { const now = performance.now(); last = now - 1000 * dt; tick(now, i === n - 1 && !window.__nodraw); } }, get scanned() { return scanned; }, get tufts() { return tufts; }, get modes() { return modes; }, get roads() { return roadNet; }, get village() { return village; }, get vplan() { return vplan; }, setTraffic: k => { trafficScale = k; }, get veg() { return veg; }, step: (n = 1) => { for (let i = 0; i < n; i++) { const now = performance.now(); last = now - 1000 / 60; tick(now, false); } }, press: code => { dispatchEvent(new KeyboardEvent('keydown', { code })); dispatchEvent(new KeyboardEvent('keyup', { code })); }, get city() { return city; }, get SFX() { return SFX; }, get flags() { return { paused, mapOn, tele: !!tele, intro: !!intro, onFoot, camMode, started }; }, scene, camera, renderer, get cars() { return cars; }, get atmo() { return atmo; }, setCam: m => { camMode = m; }, endIntro: () => endIntro(), get intro() { return intro; }, tp: (x, z) => startTele(findSpawn(x, -z), 'test'), toggleMap: o => toggleMap(o), setCur: i => { cur = i; }, get traffic() { return null; }, orbit, look, get cur() { return cur; }, Sound, setPause, keys, W, makeCar, exitCar, enterNearest, openTab, get sites() { return sites; }, get walker() { return walker; }, PROF, get onFoot() { return onFoot; }, ground, terrainH, findSpawn, deckH, surfaceH, blockCover, get detail() { return null; }, get grass() { return null; }, get terrain() { return null; }, get pave() { return null; }, get detailObj() { return null; }, ensureModel, MODELS, THREE, get fx() { return fx; }, get water() { return null; }, composer, get veg() { return veg; }, get occ() { return occ; }, atmosPass, get life() { return life; }, get events() { return events; }, get admin() { return admin; }, density };

