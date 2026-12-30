// The city. Lots are planned from the road network and the terrain; each one faces its street, and its district picks
// from a set of real building types, so a street reads as a mix rather than one block repeated:
//   downtown   blue-glass towers, bronze towers with fins, round towers, stepped stone towers, banded offices, diagrids
//   middle     Levantine stone houses with triple arches, white modern blocks with balcony bands, brick lofts,
//              pastel blocks with shutters, brutalist concrete, Art Deco corners, whitewashed brick
//   seafront   white hotels with balcony bands, terraced resort hotels, slim glass hotels
//   hills      Mediterranean villas with hip roofs and arches, modern cube villas with oak, stone villas
//   and four landmarks: a supertall with a spire, a domed museum on its square, a clock tower, a lighthouse.
// Walls use photographed materials (Poly Haven, CC0) from a texture array with normal and roughness maps; windows,
// frames, shutters, shopfronts with painted fascias, doors and lit rooms are drawn by the facade shader from each wall's own
// coordinates, so a building stays a few boxes plus its details (balconies, fins, cornices, roofs, rooftop plant).
import * as THREE from 'three';
import { TEX } from './mats.js';
import { shared } from './env.js';
import { heightAt, landDist, riverX, eastX } from './terrain.js';
import { roadDist, roadNear } from './roads.js';
import { addSolidBox } from './data.js';

const rng = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(2027);
const pick = a => a[Math.floor(rng() * a.length)];
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const CENTRE = [0, 125], HZ = -600;
const hash2 = (i, j) => Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5453) % 1;

// ---------- wall materials: one texture array (colour, normal, roughness) ----------
const LAYERS = [['wall/plaster', 1], ['wall/stone', 1], ['wall/brickred', 1], ['wall/brickwhite', 1], ['wall/concrete', 1], ['wall/oak', 1], ['plaster', 0], ['sandstone', 0]];
export const WALL = { plaster: 0, stone: 1, brick: 2, whitebrick: 3, concrete: 4, oak: 5, oldplaster: 6, sandstone: 7 };
let ARR = null;
export async function loadWallTextures() {
  const S = 512, n = LAYERS.length, col = new Uint8Array(S * S * 4 * n), nor = new Uint8Array(S * S * 4 * n), rou = new Uint8Array(S * S * 4 * n);
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d', { willReadFrequently: true });
  const load = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  for (let i = 0; i < n; i++) {
    const [base, hasR] = LAYERS[i];
    for (const [suffix, dst, fill] of [['_c', col, [200, 200, 200, 255]], ['_n', nor, [128, 128, 255, 255]], ['_r', rou, [210, 210, 210, 255]]]) {
      const im = suffix === '_r' && !hasR ? null : await load(`tex/${base}${suffix}.jpg`);
      if (im) { g.drawImage(im, 0, 0, S, S); dst.set(g.getImageData(0, 0, S, S).data, i * S * S * 4); }
      else for (let k = 0; k < S * S; k++) dst.set(fill, i * S * S * 4 + k * 4);
    }
  }
  const mk = (d, srgb) => { const t = new THREE.DataArrayTexture(d, S, S, n); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  ARR = { col: mk(col, true), nor: mk(nor, false), rou: mk(rou, false) };
}

// ---------- shop signs: an atlas of painted fascia boards, English and Arabic ----------
const SHOPS = [['CAFÉ', 'مقهى'], ['PHARMACY', 'صيدلية'], ['BAKERY', 'مخبز'], ['BOOKS', 'كتب'], ['FLORIST', 'زهور'], ['MARKET', 'سوق'], ['BANK', 'بنك'], ['TAILOR', 'خياط'],
  ['PIZZA', 'بيتزا'], ['OPTICS', 'نظارات'], ['SHOES', 'أحذية'], ['GELATO', 'بوظة'], ['HARDWARE', 'عدة'], ['BARBER', 'حلاق'], ['SEAFOOD', 'سمك'], ['MOBILE', 'هواتف'],
  ['JEWELLER', 'مجوهرات'], ['SWEETS', 'حلويات'], ['GRILL', 'مشاوي'], ['BOUTIQUE', 'أزياء'], ['TRAVEL', 'سفر'], ['LAUNDRY', 'غسيل'], ['SPICES', 'بهارات'], ['JUICE', 'عصير'],
  ['DENTIST', 'طبيب أسنان'], ['ELECTRIC', 'كهرباء'], ['PERFUME', 'عطور'], ['FALAFEL', 'فلافل'], ['GALLERY', 'معرض'], ['HOTEL', 'فندق'], ['CINEMA', 'سينما'], ['GROCER', 'بقالة']];
function signAtlas() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d');
  const bgs = ['#1d2b3a', '#7a1f1a', '#1f4a3a', '#2b2b2e', '#e8e2d2', '#0f5e7a', '#6b4a1f', '#3b2457'];
  SHOPS.forEach(([en, ar], i) => {
    const x = (i % 4) * 256, y = Math.floor(i / 4) * 128, bg = bgs[i % bgs.length], light = bg === '#e8e2d2';
    g.fillStyle = bg; g.fillRect(x, y, 256, 128);
    g.strokeStyle = light ? '#7a6a4a' : 'rgba(255,255,255,.35)'; g.lineWidth = 4; g.strokeRect(x + 6, y + 6, 244, 116);
    g.fillStyle = light ? '#2a2420' : (i % 3 === 0 ? '#f2c14e' : '#f4efe4'); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 46px "Titillium Web", "Segoe UI", sans-serif'; g.fillText(en, x + 128, y + 46, 230);
    g.font = '600 34px "Noto Naskh Arabic", "Segoe UI", Tahoma, sans-serif'; g.direction = 'rtl'; g.fillText(ar, x + 128, y + 94, 230); g.direction = 'ltr';
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// ---------- districts and their architecture ----------
// Every district has its own vocabulary, so crossing the city is a change of scene:
//   downtown  (Dubai / Las Vegas): twisting towers, tapering ellipses, sail towers, stacked cantilevered blocks,
//             twin towers with a sky bridge, Art Deco crowns lit in neon, triangular towers; all on podiums
//   west      (Beirut): Levantine stone houses with triple arches and tiled roofs, 60s modernist blocks with curving
//             balconies on pilotis, Ottoman-era houses with wooden mashrabiya bay windows
//   east      (Barcelona): chamfered Eixample blocks with iron balconies, mansards and corner domes; Modernisme
//             houses with rippling fronts, round windows and mosaic chimneys; curved glass offices
//   seafront  (Monaco / Riviera): Belle Epoque palaces with mansards and cupolas, crescent hotels wrapped in glass
//             balconies, terraced resort hotels with gardens
//   old port  (Marseille / Alexandria): narrow tall row houses in faded colours with shutters, Art Deco apartments with
//             rounded corners, bay windows and portholes
//   hills     villas: Mediterranean with hip roofs and arches, modern cubes with oak, stone villas, courtyard mansions
const FR = { white: 0, black: 1, bronze: 2, wood: 3, grey: 4, gold: 5 }, GL = { clear: 0, blue: 1, green: 2, bronze: 3, gold: 4 };
const PASTEL = [[.95, .88, .74], [.93, .78, .66], [.86, .9, .84], [.82, .88, .92], [.96, .84, .78], [.9, .82, .62], [.94, .92, .86], [.84, .66, .48]];
const PORT = [[.88, .62, .44], [.93, .8, .55], [.78, .52, .42], [.85, .78, .62], [.74, .64, .5], [.95, .86, .7], [.7, .55, .45], [.62, .7, .72], [.9, .7, .58]];
const RIVIERA = [[.98, .9, .8], [.97, .84, .78], [.98, .94, .82], [.92, .86, .9], [.99, .97, .92], [.96, .88, .7]];
function weighted(list, u) { let s = 0; for (const [, w] of list) s += w; let x = u * s; for (const [k, w] of list) { x -= w; if (x <= 0) return k; } return list[list.length - 1][0]; }
export function district(x, z) {
  const inRing = Math.abs(x) < 1290 && z > -990 && landDist(x, z) > 0;
  if (!inRing) return 'villa';
  if (z > 640 && landDist(x, z) < 330) return 'seafront';
  const dc = Math.hypot(x - CENTRE[0], (z - CENTRE[1]) * 1.1);
  if (dc < 340 && z < 420) return 'core';
  if (dc < 900) return x < 0 ? 'beirut' : 'barcelona';
  return 'oldport';
}
const MENU = {
  core: [['pyramid', .7], ['spiral', 1.1], ['twist', 1.5], ['taper', 1.5], ['sail', 1.1], ['stack', 1.2], ['twins', .9], ['crown', 1.2], ['triangle', .8], ['hotelY', 1.3], ['cluster', 1.2], ['gate', .6], ['mall', 1], ['diagrid', 1.8], ['skygarden', 1], ['needle', .5], ['blades', 1.4]],
  beirut: [['tower70s', 1.2], ['levantine', 2.3], ['modernist', 1.7], ['oriel', 1.2], ['brutal', 1], ['arcade', 1.5], ['souk', .8], ['awning', 1.6], ['liwan', 1], ['terraces', .8]],
  barcelona: [['cascade', 1], ['eixample', 2.5], ['modernisme', 1.1], ['glasscurve', .8], ['pedrera', 1.1], ['loft', 1.2], ['gothic', 1.2], ['walden', .7], ['greenbal', 1], ['wavyroof', .35]],
  seafront: [['streamline', 1.4], ['belle', 2], ['crescent', 1.3], ['terraced', 1.3], ['yacht', 1.3], ['casino', .5], ['beachclub', .8], ['copperTop', 1.2], ['rotunda', .5]],
  oldport: [['market', .35], ['cinema', .45], ['row', 4], ['alexdeco', 1.8], ['warehouse', .9], ['chapel', .25], ['haussmann', 1.6], ['stepgable', 1.3], ['customs', .25]],
  villa: [['villaMed', 3], ['villaCube', 1.5], ['villaStone', 1.4], ['mansion', .8], ['aframe', .9], ['adobe', 1]],
};
// the Art Deco spine: the boulevard at z = -150 through the middle of the city, lined both sides with deco towers
const onSpine = (x, z) => Math.abs(z + 150) < 62 && Math.abs(x) < 430;
function design(kind, x, z, b) {
  if (kind !== 'villa' && onSpine(x, z)) {
    const dc = Math.abs(x) / 430, A = { key: 'deco', kind, wall: WALL.stone, tint: pick([[1, .95, .86], [.98, .93, .84], [1, .97, .9], [.95, .9, .82]]).map(c => c * (.97 + rng() * .05)), win: 8, frame: pick([FR.bronze, FR.gold, FR.bronze]),
      glass: pick([GL.bronze, GL.clear, GL.gold]), fh: 3.6, bay: 3, ww: .2, shop: 5.2, door: 0, shutters: 0, floors: Math.round(9 + (1 - dc) * 22 * (.55 + rng() * .45)), neon: rng() < .7, crown: pick(['spire', 'ziggurat', 'dome', 'fan']) };
    return A;
  }
  const cell = hash2(Math.floor(x / 80), Math.floor(z / 80)), u = rng() < .5 ? cell : rng(), dc = Math.hypot(x - CENTRE[0], z - CENTRE[1]);
  let key = weighted(MENU[kind], u);
  if (kind === 'core' && key === 'twins' && b.hx < 17) key = 'taper';
  if (key === 'gate' && b.hx < 18) key = 'cluster';
  if ((key === 'market' || key === 'cinema') && b.hx < 9) key = 'row';
  if (key === 'casino' && b.hx < 14) key = 'belle';
  if ((key === 'chapel' || key === 'warehouse') && b.hx < 7) key = 'row';
  if (key === 'needle' && Math.min(b.hx, b.hz) < 12) key = 'diagrid';
  if (key === 'blades' && b.hx < 14) key = 'skygarden';
  if (key === 'souk' && b.hx < 6) key = 'levantine';
  if (key === 'wavyroof' && (b.hx < 9 || b.hz < 6)) key = 'eixample';
  if (key === 'beachclub' && b.hx < 10) key = 'terraced';
  if (key === 'rotunda' && Math.min(b.hx, b.hz) < 11) key = 'belle';
  if (key === 'customs' && b.hx < 10) key = 'haussmann';
  const A = { key, kind, shop: 0, door: 0, shutters: 0, frame: FR.white, glass: GL.clear, ww: .2, wlo: 0, fh: 3.2 };
  const tall = 1 - sstep(60, 380, dc);
  switch (key) {
    case 'twist': case 'taper': case 'sail': case 'stack': case 'twins': case 'crown': case 'triangle': case 'hotelY': case 'cluster': case 'gate': case 'pyramid': case 'spiral':
      Object.assign(A, { wall: key === 'crown' ? WALL.stone : WALL.concrete, tint: key === 'crown' ? [1, .95, .85] : [.62, .66, .7], win: key === 'crown' ? 8 : key === 'taper' && rng() < .5 ? 3 : 4,
        glass: pick([GL.blue, GL.green, GL.clear, GL.gold, GL.blue]), frame: key === 'crown' ? FR.gold : FR.grey, fh: 3.7, shop: 5.2, bay: 1.55,
        floors: Math.round(16 + tall * 34 * (.35 + rng() * .65) + rng() * 6), podium: 1 + Math.floor(rng() * 3), neon: key === 'crown' || rng() < .35 });
      if (A.win === 3) { A.wall = WALL.plaster; A.tint = [.95, .95, .93]; A.bay = 6; }
      break;
    case 'tower70s': Object.assign(A, { wall: WALL.concrete, tint: pick([[.86, .84, .8], [.92, .88, .8], [.8, .82, .84]]), win: 2, frame: FR.grey, fh: 3.1, bay: 3.4, ww: .3, floors: 9 + Math.floor(rng() * 8), shop: rng() < .5 ? 4.4 : 0, door: 1, panel: pick([[.85, .45, .2], [.25, .45, .6], [.6, .25, .2], [.9, .75, .3]]) }); break;
    case 'cascade': Object.assign(A, { wall: WALL.plaster, tint: pick(PASTEL), win: 5, frame: FR.white, glass: GL.clear, fh: 3.3, bay: 3.6, ww: .4, floors: 6 + Math.floor(rng() * 3), shop: 4.4, door: 0 }); break;
    case 'streamline': Object.assign(A, { wall: WALL.plaster, tint: pick([[.97, .9, .86], [.9, .95, .93], [.98, .95, .85], [.93, .9, .97]]), win: 3, frame: FR.white, glass: GL.green, fh: 3.2, bay: 5, floors: 5 + Math.floor(rng() * 4), shop: rng() < .5 ? 4.4 : 0, door: 1 }); break;
    case 'market': Object.assign(A, { wall: WALL.brick, tint: [1, .95, .9], win: 1, frame: FR.black, fh: 5.5, bay: 4.4, ww: .3, floors: 1, shop: 0, door: 1 }); break;
    case 'cinema': Object.assign(A, { wall: WALL.oldplaster, tint: pick([[.95, .9, .8], [.92, .85, .78], [.88, .9, .86]]), win: 8, frame: FR.bronze, fh: 3.6, bay: 3, floors: 3 + Math.floor(rng() * 2), shop: 4.8, door: 1, neon: true }); break;
    case 'mall': Object.assign(A, { wall: WALL.concrete, tint: [.9, .9, .88], win: 5, glass: pick([GL.clear, GL.blue, GL.green]), frame: FR.grey, fh: 5, bay: 2, floors: 2 + Math.floor(rng() * 2), shop: 0, door: 1, neon: rng() < .6 }); break;
    case 'brutal': Object.assign(A, { wall: WALL.concrete, tint: [.8, .78, .74], win: rng() < .5 ? 0 : 9, frame: FR.grey, fh: 3.2, bay: 2.2, ww: .3, floors: 10 + Math.floor(rng() * 9), shop: 0, door: 1 }); break;
    case 'arcade': Object.assign(A, { wall: WALL.stone, tint: [1, .95, .86].map(c => c * (.95 + rng() * .06)), win: 1, frame: FR.wood, fh: 3.8, bay: 3.4, ww: .22, floors: 2 + Math.floor(rng() * 2), shop: 0, door: 0, shutters: 1 }); break;
    case 'pedrera': Object.assign(A, { wall: WALL.stone, tint: [.95, .9, .82], win: 2, frame: FR.wood, fh: 3.4, bay: 3, ww: .3, floors: 5 + Math.floor(rng() * 2), shop: 0, door: 1 }); break;
    case 'loft': Object.assign(A, { wall: WALL.brick, tint: [1, .96, .92], win: 6, frame: FR.black, glass: GL.clear, fh: 4.2, bay: 4, ww: .5, floors: 2 + Math.floor(rng() * 3), shop: rng() < .5 ? 4.6 : 0, door: 1 }); break;
    case 'yacht': Object.assign(A, { wall: WALL.plaster, tint: [.98, .98, .97], win: 3, frame: FR.grey, glass: GL.blue, fh: 3.3, bay: 6, floors: 8 + Math.floor(rng() * 5), shop: rng() < .5 ? 4.6 : 0 }); break;
    case 'casino': Object.assign(A, { wall: WALL.oldplaster, tint: [.99, .94, .84], win: 1, frame: FR.white, fh: 4.6, bay: 3.6, ww: .22, floors: 3, shop: 0, door: 1, shutters: 0 }); break;
    case 'warehouse': Object.assign(A, { wall: WALL.brick, tint: [1, .95, .9], win: 1, frame: FR.black, fh: 4.4, bay: 4.6, ww: .32, floors: 2 + Math.floor(rng() * 2), shop: 0, door: 1 }); break;
    case 'chapel': Object.assign(A, { wall: WALL.sandstone, tint: [1, .96, .9], win: 1, frame: FR.wood, fh: 5, bay: 4, ww: .2, floors: 2, shop: 0, door: 1 }); break;
    case 'levantine': Object.assign(A, { wall: WALL.stone, tint: [1, .96, .88].map(c => c * (.95 + rng() * .08)), win: 1, frame: FR.wood, fh: 3.7, door: 1, bay: 3.2, ww: .22, floors: 2 + Math.floor(rng() * 3), roof: rng() < .75 ? 'hip' : 'flat', balcony: 'iron', cornice: 1 }); break;
    case 'modernist': Object.assign(A, { wall: WALL.plaster, tint: pick([[.97, .97, .95], [.95, .93, .88], [.9, .93, .94]]), win: rng() < .5 ? 5 : 2, frame: FR.grey, fh: 3.1, bay: 3.2, ww: .36, floors: 5 + Math.floor(rng() * 7), shop: rng() < .4 ? 4.2 : 0, pilotis: rng() < .6, balcony: 'curve', roof: 'flat' }); break;
    case 'oriel': Object.assign(A, { wall: WALL.stone, tint: [1, .94, .84], win: 0, frame: FR.wood, fh: 3.5, bay: 3, door: 1, floors: 3 + Math.floor(rng() * 3), shutters: 1, oriel: 1, roof: rng() < .5 ? 'hip' : 'flat', cornice: 1 }); break;
    case 'eixample': Object.assign(A, { wall: rng() < .6 ? WALL.stone : WALL.oldplaster, tint: rng() < .5 ? [1, .95, .86] : pick(PASTEL), win: 2, frame: FR.wood, fh: 3.4, bay: 3.1, ww: .22, floors: 5 + Math.floor(rng() * 3), shop: 4.4, balcony: 'french', mansard: 1, turret: rng() < .45, cornice: 1 }); break;
    case 'modernisme': Object.assign(A, { wall: WALL.stone, tint: pick([[1, .9, .78], [.95, .92, .86], [.98, .86, .74]]), win: rng() < .5 ? 1 : 10, frame: FR.wood, fh: 3.5, bay: 3, ww: .24, floors: 4 + Math.floor(rng() * 3), shop: 4.2, wave: 1, balcony: 'iron', chimneys: 1 }); break;
    case 'glasscurve': Object.assign(A, { wall: WALL.concrete, tint: [.7, .74, .78], win: 4, glass: pick([GL.green, GL.blue, GL.clear]), frame: FR.grey, fh: 3.6, bay: 1.55, floors: 6 + Math.floor(rng() * 6), shop: 4.6 }); break;
    case 'belle': Object.assign(A, { wall: WALL.oldplaster, tint: pick(RIVIERA), win: 1, frame: FR.white, fh: 3.6, bay: 3.2, ww: .2, floors: 5 + Math.floor(rng() * 4), shop: rng() < .5 ? 4.6 : 0, door: 1, balcony: 'iron', mansard: 1, cupolas: 1, cornice: 1, shutters: 1 }); break;
    case 'crescent': Object.assign(A, { wall: WALL.plaster, tint: [.98, .98, .97], win: 2, frame: FR.grey, fh: 3.2, bay: 3.4, ww: .34, floors: 8 + Math.floor(rng() * 8), shop: 4.6, balcony: 'glasscurve', roof: 'garden' }); break;
    case 'terraced': Object.assign(A, { wall: WALL.plaster, tint: pick(RIVIERA), win: 2, frame: FR.wood, fh: 3.3, bay: 3.4, ww: .32, floors: 6 + Math.floor(rng() * 4), shop: 0, door: 1, balcony: 'glasscurve', roof: 'garden' }); break;
    case 'row': Object.assign(A, { wall: rng() < .75 ? WALL.oldplaster : WALL.whitebrick, tint: pick(PORT), win: rng() < .25 ? 1 : 0, frame: pick([FR.white, FR.wood]), fh: 3.2, bay: 2.6, ww: .2, floors: 3 + Math.floor(rng() * 4), shop: rng() < .45 ? 4 : 0, door: 1, shutters: 1, roof: pick(['gable', 'gable', 'flat', 'mansard', 'terrace']), balcony: rng() < .5 ? 'iron' : 0, cornice: rng() < .6, bayWin: rng() < .3 }); A.floors = 2 + Math.floor(rng() * 5); break;
    case 'alexdeco': Object.assign(A, { wall: WALL.oldplaster, tint: pick([[.96, .9, .82], [.9, .88, .8], [.94, .86, .8], [.86, .9, .88]]), win: 8, frame: FR.white, fh: 3.3, bay: 3, floors: 4 + Math.floor(rng() * 4), shop: rng() < .6 ? 4.2 : 0, door: 1, oriel: 1, round: 1, portholes: 1, bands: 1 }); break;
    case 'villaMed': Object.assign(A, { wall: WALL.oldplaster, tint: [.97, .95, .9], win: 1, frame: FR.wood, fh: 3.3, bay: 3.4, ww: .2, floors: 1 + (rng() < .65 ? 1 : 0), door: 1, roof: 'hip', shutters: 1, villa: 1 }); break;
    case 'villaCube': Object.assign(A, { wall: WALL.plaster, tint: [.97, .97, .96], win: 5, frame: FR.black, fh: 3.3, bay: 3.6, ww: .44, floors: 2, door: 1, roof: 'flat', villa: 1 }); break;
    case 'villaStone': Object.assign(A, { wall: WALL.stone, tint: [1, .95, .86], win: 0, frame: FR.wood, fh: 3.3, bay: 3.2, floors: 1 + (rng() < .5 ? 1 : 0), door: 1, roof: 'hip', shutters: 1, villa: 1 }); break;
    case 'mansion': Object.assign(A, { wall: WALL.oldplaster, tint: [.98, .94, .86], win: 1, frame: FR.wood, fh: 3.6, bay: 3.6, ww: .2, floors: 2, door: 1, roof: 'hip', shutters: 1, villa: 1 }); break;
    // ----- 20 more designs -----
    case 'diagrid': case 'skygarden': case 'blades': Object.assign(A, { wall: WALL.concrete, tint: [.6, .64, .68], win: key === 'diagrid' ? 7 : 4, glass: pick([GL.blue, GL.green, GL.clear, GL.bronze]), frame: FR.grey, fh: 3.7, shop: 5.2, bay: 1.55,
      floors: Math.round(18 + tall * 30 * (.35 + rng() * .65) + rng() * 6), neon: rng() < .4 }); break;
    case 'needle': Object.assign(A, { wall: WALL.concrete, tint: [.92, .92, .9], win: 3, glass: GL.blue, frame: FR.grey, fh: 3.6, shop: 5.2, bay: 5, floors: Math.round(24 + tall * 18 * rng()), neon: true }); break;
    case 'souk': Object.assign(A, { wall: WALL.sandstone, tint: [1, .94, .84].map(c => c * (.95 + rng() * .06)), win: 1, frame: FR.wood, fh: 4.4, bay: 3.6, ww: .26, floors: 1 + (rng() < .5 ? 1 : 0), shop: 0, door: 1 }); break;
    case 'awning': Object.assign(A, { wall: WALL.plaster, tint: pick([[.93, .9, .84], [.88, .86, .8], [.9, .84, .76], [.84, .86, .84]]), win: 2, frame: FR.grey, fh: 3.1, bay: 3.4, ww: .34, floors: 6 + Math.floor(rng() * 7), shop: rng() < .6 ? 4.2 : 0, door: 1 }); break;
    case 'liwan': Object.assign(A, { wall: WALL.stone, tint: [1, .95, .86], win: 9, frame: FR.wood, fh: 3.7, bay: 3.4, ww: .26, floors: 2 + (rng() < .5 ? 1 : 0), shop: 0, door: 1 }); break;
    case 'terraces': Object.assign(A, { wall: WALL.concrete, tint: [.94, .94, .92], win: 5, glass: GL.clear, frame: FR.grey, fh: 3.6, bay: 3.6, ww: .44, floors: 8 + Math.floor(rng() * 7), shop: 0, door: 1 }); break;
    case 'gothic': Object.assign(A, { wall: WALL.sandstone, tint: [.95, .9, .8].map(c => c * (.94 + rng() * .06)), win: 1, frame: FR.wood, fh: 3.6, bay: 3, ww: .22, floors: 3 + Math.floor(rng() * 3), shop: rng() < .5 ? 4.2 : 0, door: 1, shutters: 1 }); break;
    case 'walden': Object.assign(A, { wall: WALL.plaster, tint: pick([[.78, .38, .26], [.72, .34, .24], [.82, .46, .3]]), win: 10, frame: FR.white, fh: 3, bay: 3.2, floors: 8 + Math.floor(rng() * 6), shop: 0, door: 1 }); break;
    case 'greenbal': Object.assign(A, { wall: WALL.oak, tint: [1, 1, 1], win: 5, glass: GL.clear, frame: FR.black, fh: 3.2, bay: 3.6, ww: .44, floors: 5 + Math.floor(rng() * 4), shop: 4.4, door: 1 }); break;
    case 'wavyroof': Object.assign(A, { wall: WALL.whitebrick, tint: [1, .97, .92], win: 1, frame: FR.black, fh: 5.2, bay: 4, ww: .3, floors: 1, shop: 0, door: 1 }); break;
    case 'beachclub': Object.assign(A, { wall: WALL.plaster, tint: [.98, .98, .97], win: 5, glass: GL.clear, frame: FR.grey, fh: 3.8, bay: 4, ww: .46, floors: 2, shop: 0, door: 1 }); break;
    case 'copperTop': Object.assign(A, { wall: WALL.oldplaster, tint: pick(RIVIERA), win: 2, frame: FR.white, fh: 3.3, bay: 3.2, ww: .3, floors: 12 + Math.floor(rng() * 9), shop: 4.6, door: 1 }); break;
    case 'rotunda': Object.assign(A, { wall: WALL.oldplaster, tint: pick(RIVIERA), win: 1, frame: FR.white, fh: 3.8, bay: 3.4, ww: .22, floors: 4 + Math.floor(rng() * 3), shop: 0, door: 1, shutters: 1 }); break;
    case 'haussmann': Object.assign(A, { wall: WALL.stone, tint: [1, .96, .88].map(c => c * (.95 + rng() * .06)), win: 2, frame: FR.white, fh: 3.3, bay: 2.8, ww: .26, floors: 5 + Math.floor(rng() * 2), shop: rng() < .7 ? 4.4 : 0, door: 1 }); break;
    case 'stepgable': Object.assign(A, { wall: WALL.brick, tint: pick([[1, .92, .86], [.82, .66, .58], [.66, .5, .44], [.9, .8, .7]]), win: 0, frame: FR.white, fh: 3, bay: 2.4, ww: .3, floors: 3 + Math.floor(rng() * 2), shop: rng() < .3 ? 3.8 : 0, door: 1 }); break;
    case 'customs': Object.assign(A, { wall: WALL.sandstone, tint: [1, .95, .86], win: 1, frame: FR.wood, fh: 4.2, bay: 3.6, ww: .24, floors: 2 + (rng() < .5 ? 1 : 0), shop: 0, door: 1 }); break;
    case 'aframe': Object.assign(A, { wall: WALL.oak, tint: [1, 1, 1], win: 5, frame: FR.black, fh: 3, bay: 3, ww: .5, floors: 1, door: 1, villa: 1 }); break;
    case 'adobe': Object.assign(A, { wall: WALL.sandstone, tint: pick([[1, .78, .6], [.95, .72, .55], [1, .84, .66]]), win: 9, frame: FR.wood, fh: 3, bay: 3, ww: .3, floors: 1, door: 1, villa: 1 }); break;
  }
  return A;
}

// ---------- lots ----------
const isPark = (x, z) => { const i = Math.floor((x + 37) / 130), j = Math.floor((z + 11) / 130), h = hash2(i, j); return h < .11 && Math.hypot(x, z - 125) > 160; };
export { isPark };
const OCC = new Map(), OC = 4;
const occKey = (i, j) => i + ',' + j;
function footprintPts(b, grow = 0) { const pts = []; for (let a = -1; a <= 1; a += .5) for (let c = -1; c <= 1; c += .5) pts.push([b.x + b.tx * (b.hx + grow) * a + b.nx * (b.hz + grow) * c, b.z + b.tz * (b.hx + grow) * a + b.nz * (b.hz + grow) * c]); return pts; }
function free(b, gap) { for (const [x, z] of footprintPts(b, gap)) if (OCC.has(occKey(Math.floor(x / OC), Math.floor(z / OC)))) return false; return true; }
function mark(b, id) { const r = Math.hypot(b.hx, b.hz) + 2; for (let x = b.x - r; x <= b.x + r; x += OC / 2) for (let z = b.z - r; z <= b.z + r; z += OC / 2) { const dx = x - b.x, dz = z - b.z, lx = dx * b.tx + dz * b.tz, lz = dx * b.nx + dz * b.nz; if (Math.abs(lx) < b.hx + 1 && Math.abs(lz) < b.hz + 1) OCC.set(occKey(Math.floor(x / OC), Math.floor(z / OC)), id); } }
export function occupied(x, z) { return OCC.has(occKey(Math.floor(x / OC), Math.floor(z / OC))); }
function siteOK(R, b, kind, slack = 0) {
  let lo = 1e9, hi = -1e9;
  for (const [x, z] of footprintPts(b)) {
    if (Math.abs(x) > 1930 || Math.abs(z) > 1930) return false;
    if (landDist(x, z) < (kind === 'seafront' ? 70 : kind === 'lighthouse' ? 4 : 45)) return false;
    if (Math.abs(x - riverX(z)) < 34) return false;
    if (Math.abs(z - HZ) < 34 && Math.abs(x) < 1520) return false;
    if (roadDist(R, x, z) < 2.2) return false;
    const h = heightAt(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  if (hi - lo > (kind === 'villa' ? 7 : 4.5) + slack) return false;
  b.gLo = lo; b.gHi = hi; return true;
}
const frame = (x, z, nx, nz) => ({ x, z, nx, nz, tx: -nz, tz: nx });
function plan(R) {
  const B = [];
  const PZ = [], STYLE = { core: ['fountain', 'pool'], beirut: ['square'], barcelona: ['gravel'], seafront: ['garden'], oldport: ['piazza'] };
  const addPlaza = (b, kind, style) => { if (!STYLE[kind] || !free(b, .6) || !siteOK(R, b, kind, 1.5)) return false; b.kind = 'plaza'; b.district = kind; b.A = { key: 'plaza', style: style || pick(STYLE[kind]), floors: 0, shop: 0, fh: 0 }; b.id = 100000 + PZ.length; mark(b, b.id); PZ.push(b); return true; };
  const tryAdd = (b, kind, gap) => { if (!free(b, gap) || !siteOK(R, b, kind)) return false; b.kind = kind; b.A = design(kind, b.x, b.z, b); b.id = B.length; mark(b, b.id); B.push(b); return true; };
  // the landmarks first, on sites chosen for them
  const L = [];
  const site = (kind, cands, hx, hz) => { for (const [x, z] of cands) { const q = roadNear(R, x, z, 8); if (!q) continue; let nx = q.x - x, nz = q.z - z; const l = Math.hypot(nx, nz) || 1; const b = { ...frame(x, z, nx / l, nz / l), hx, hz, landmark: kind }; if (free(b, 2) && siteOK(R, b, kind === 'lighthouse' ? 'lighthouse' : 'core', kind === 'lighthouse' ? 30 : 3)) { b.kind = kind; b.id = -1 - L.length; mark(b, b.id); L.push(b); return b; } } return null; };
  const ring = (cx, cz, r0, r1, n) => { const o = []; for (let k = 0; k < n; k++) { const a = k * 2.399, r = r0 + (r1 - r0) * (k / n); o.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } return o; };
  site('supertall', ring(60, 230, 30, 140, 60), 21, 21);
  site('museum', ring(-560, 260, 20, 160, 70), 34, 26);
  site('clock', ring(560, 40, 20, 160, 70), 7, 7);
  { const c = []; for (let z = -300; z <= 900; z += 25) { const x = eastX(z) - 34; c.push([x, z]); } site('lighthouse', c, 5, 5); }
  // the streets: a near-continuous street wall
  for (const r of R.roads) {
    if (!r.C || r.type === 'hwy' || r.type === 'ramp') continue;
    const C = r.C; if (C.length < 4) continue;
    for (const side of [-1, 1]) {
      let s = 4 + rng() * 6, since = 2; const Ltot = C[C.length - 1].s - C[0].s;
      while (s < Ltot - 4) {
        let k = 0; while (k < C.length - 1 && C[k].s - C[0].s < s) k++; const c = C[k];
        const kind = district(c.x + c.lx * side * 30, c.z + c.lz * side * 30);
        if (r.type === 'country' && kind !== 'villa') { s += 30; continue; }
        if (isPark(c.x + c.lx * side * 30, c.z + c.lz * side * 30) && kind !== 'core') { s += 20; continue; }
        const pr = { core: .13, beirut: .06, barcelona: .06, seafront: .09, oldport: .055 }[kind] || 0;
        if (since > 3 && rng() < pr) { const pw = kind === 'core' ? 34 + rng() * 16 : 24 + rng() * 12, pd = kind === 'core' ? 30 + rng() * 12 : 20 + rng() * 8, o2 = r.W / 2 + 2.6 + pd / 2;
          const pb = { ...frame(c.x + c.lx * side * o2, c.z + c.lz * side * o2, -c.lx * side, -c.lz * side), hx: pw / 2, hz: pd / 2 };
          if (addPlaza(pb, kind)) { s += pw + 1; since = 0; continue; } }
        since++;
        const villa = kind === 'villa', narrow = kind === 'oldport' && rng() < .65;
        const w = villa ? 14 + rng() * 9 : kind === 'core' ? 26 + rng() * 18 : kind === 'seafront' ? 26 + rng() * 18 : narrow ? 6 + rng() * 4.5 : 14 + rng() * 14;
        const d = villa ? 12 + rng() * 6 : kind === 'core' ? 24 + rng() * 14 : kind === 'seafront' ? 16 + rng() * 10 : narrow ? 12 + rng() * 5 : 13 + rng() * 10;
        const set = villa ? 7 + rng() * 6 : kind === 'core' ? 6 + rng() * 4 : 3.6 + rng() * .8, off = r.W / 2 + set + d / 2, nx = c.lx * side, nz = c.lz * side;
        const b = { ...frame(c.x + nx * off, c.z + nz * off, -nx, -nz), hx: w / 2, hz: d / 2 };
        if (villa && rng() < .45) { s += w + 14; continue; }
        tryAdd(b, kind, villa ? 4 : kind === 'core' ? 5 : .4);
        s += w + (villa ? 8 + rng() * 10 : kind === 'core' ? 6 + rng() * 10 : narrow ? .2 : rng() < .25 ? 3 + rng() * 5 : .8);
      }
    }
  }
  // the backs of the big blocks, so they don't stay empty grass
  for (let x = -1280; x <= 1280; x += 15) for (let z = -980; z <= 1150; z += 15) {
    const px = x + (rng() - .5) * 9, pz = z + (rng() - .5) * 9, kind = district(px, pz); if (kind === 'villa' || kind === 'core' || isPark(px, pz)) continue;
    if (rng() < (kind === 'oldport' ? .2 : .06)) continue;
    const q = roadNear(R, px, pz, 9); if (!q) continue;
    const w = (kind === 'core' ? 20 : 13) + rng() * 16, d = (kind === 'core' ? 18 : 12) + rng() * 12;
    let nx = -q.tz, nz = q.tx; if ((q.x - px) * nx + (q.z - pz) * nz < 0) { nx = -nx; nz = -nz; }
    tryAdd({ ...frame(px, pz, nx, nz), hx: w / 2, hz: d / 2 }, kind, kind === 'core' ? 5.5 : 4);
  }
  // the gaps left inside the districts become small gardens and squares, facing their street
  for (let x = -1280; x <= 1280; x += 14) for (let z = -980; z <= 1150; z += 14) {
    const kind = district(x, z); if (kind === 'villa' || isPark(x, z) || occupied(x, z)) continue;
    const q = roadNear(R, x, z, 18); if (!q) continue; const rd = Math.hypot(q.x - x, q.z - z); if (rd > (kind === 'core' ? 70 : 40) || rd < 8) continue;
    let nx = q.x - x, nz = q.z - z; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    for (const sz of kind === 'core' ? [20, 16, 12, 9] : [13, 10, 7.5]) { const b = { ...frame(x, z, nx, nz), hx: sz, hz: sz * .8 }; if (addPlaza(b, kind, kind === 'core' ? 'pool' : null)) break; }
  }
  // villas on the hills outside the ring
  for (let n = 0; n < 2800; n++) {
    const px = -1900 + rng() * 3800, pz = -1900 + rng() * 3800; if (district(px, pz) !== 'villa' || heightAt(px, pz) > 230) continue;
    const rd = roadDist(R, px, pz); if (rd < 10 || rd > 90) continue;
    const q = roadNear(R, px, pz, 4); if (!q) continue;
    let nx = q.x - px, nz = q.z - pz; const l = Math.hypot(nx, nz) || 1;
    tryAdd({ ...frame(px, pz, nx / l, nz / l), hx: 7 + rng() * 4, hz: 6 + rng() * 3 }, 'villa', 10);
  }
  return { B, L, PZ };
}

// ---------- geometry ----------
class Geo {
  constructor() { this.p = []; this.n = []; this.F = []; this.E = []; this.W = []; this.X = []; this.C = []; this.K = []; this.i = []; this.c = 0; }
  vert(p, n, F, E, W, X, C, K) { this.p.push(...p); this.n.push(...n); this.F.push(...F); this.E.push(...E); this.W.push(...W); this.X.push(...X); this.C.push(...C); this.K.push(...K); return this.c++; }
  build() { const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3));
    for (const [k, a] of [['aF', this.F], ['aE', this.E], ['aW', this.W], ['aX', this.X], ['aC', this.C], ['aK', this.K]]) g.setAttribute(k, f(a, 4));
    { const ao = this.ao || new Uint8Array(this.c).fill(255); g.setAttribute('aO', new THREE.BufferAttribute(ao, 1, true)); } g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
// a prism: footprint polygon (counter-clockwise seen from above, world x/z), walls from y0 to y1 and an optional roof cap
function prism(G, b, poly, y0, y1, gy, A, opt = {}) {
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  const wallL = opt.wall !== undefined ? opt.wall : A.wall, win = opt.win !== undefined ? opt.win : A.win, shop = opt.shop !== undefined ? opt.shop : A.shop;
  const W = [wallL, win, A.ww, 0], C = [...(opt.tint || A.tint), b.seed], K = [A.frame, A.glass, A.shutters ? 1 : 0, opt.blankSides ? 1 : 0];
  let u = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], c = poly[(i + 1) % poly.length], ex = c[0] - a[0], ez = c[1] - a[1], len = Math.hypot(ex, ez); if (len < .05) continue;
    let on = [ez / len, 0, -ex / len], flip = false;
    if (on[0] * ((a[0] + c[0]) / 2 - cx) + on[2] * ((a[1] + c[1]) / 2 - cz) < 0) { on = [-on[0], 0, -on[2]]; flip = true; }   // always outward
    const dot = on[0] * b.nx + on[2] * b.nz, front = dot > .7 ? 1 : dot < -.7 ? 2 : 0;
    const s = front === 1 && y0 <= gy + .1 ? shop : 0, door = A.door && front === 1 && !s && y0 <= gy + .1 && len > 6 ? 1 : 0;
    const X = [A.wlo || 0, s, A.bay, A.fh];
    const vs = [[a, y0, 0], [c, y0, len], [c, y1, len], [a, y1, 0]].map(([p, y, lu]) => G.vert([p[0], y, p[1]], on, [u + lu, y - gy, 0, front], [lu, len, door, opt.curved ? 1 : 0], W, X, C, K));
    if (!flip) G.i.push(vs[0], vs[2], vs[1], vs[0], vs[3], vs[2]); else G.i.push(vs[0], vs[1], vs[2], vs[0], vs[2], vs[3]);
    u += len;
  }
  if (opt.cap !== false && opt.strip) {   // a crescent: triangles between the outer and the inner arc
    const rv = poly.map(p => G.vert([p[0], y1, p[1]], [0, 1, 0], [p[0], p[1], 1, 0], [0, 0, 0, 0], W, [0, 0, A.bay, A.fh], C, K)), n = opt.strip, N = poly.length;
    const up = (i0, i1, i2) => { const a = poly[i0], c = poly[i1], d = poly[i2], s = (c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0]); if (s < 0) G.i.push(rv[i0], rv[i1], rv[i2]); else G.i.push(rv[i0], rv[i2], rv[i1]); };
    for (let i = 0; i < n - 1; i++) { const o0 = i, o1 = i + 1, in0 = N - 1 - i, in1 = N - 2 - i; up(o0, o1, in1); up(o0, in1, in0); }
  } else if (opt.cap !== false) {
    const ci = G.vert([cx, y1, cz], [0, 1, 0], [cx, cz, 1, 0], [0, 0, 0, 0], W, [0, 0, A.bay, A.fh], C, K);
    const rv = poly.map(p => G.vert([p[0], y1, p[1]], [0, 1, 0], [p[0], p[1], 1, 0], [0, 0, 0, 0], W, [0, 0, A.bay, A.fh], C, K));
    for (let i = 0; i < rv.length; i++) { const p1 = poly[i], p2 = poly[(i + 1) % poly.length], up = (p1[0] - cx) * (p2[1] - cz) - (p1[1] - cz) * (p2[0] - cx);
      if (up < 0) G.i.push(ci, rv[i], rv[(i + 1) % rv.length]); else G.i.push(ci, rv[(i + 1) % rv.length], rv[i]); }
  }
}
// footprints in the building's frame: a(x along the street) and c(depth, + towards the street)
const P = (b, a, c) => [b.x + b.tx * a + b.nx * c, b.z + b.tz * a + b.nz * c];
function ccw(poly) { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], c = poly[(i + 1) % poly.length]; s += (c[0] - a[0]) * (c[1] + a[1]); } return s > 0 ? poly : poly.slice().reverse(); }
const rectPoly = (b, cx, cz, hx, hz) => ccw([P(b, cx - hx, cz - hz), P(b, cx + hx, cz - hz), P(b, cx + hx, cz + hz), P(b, cx - hx, cz + hz)]);
const chamferPoly = (b, cx, cz, hx, hz, k) => ccw([P(b, cx - hx + k, cz - hz), P(b, cx + hx - k, cz - hz), P(b, cx + hx, cz - hz + k), P(b, cx + hx, cz + hz - k), P(b, cx + hx - k, cz + hz), P(b, cx - hx + k, cz + hz), P(b, cx - hx, cz + hz - k), P(b, cx - hx, cz - hz + k)]);
const roundPoly = (b, cx, cz, r, n = 20) => ccw(Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return P(b, cx + Math.cos(a) * r, cz + Math.sin(a) * r); }));

// detail boxes (balconies, fins, cornices, roof plant) with vertex colours; faces as a bit mask (+a,-a,+c,-c,+y,-y)
class Box {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  add(b, a, y, c, sa, sy, sc, col, faces = 63) {
    const F = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
    for (let fi = 0; fi < 6; fi++) { if (!(faces & (1 << fi))) continue; const n = F[fi], q = this.p.length / 3;
      const t1 = n[1] ? [1, 0, 0] : [0, 1, 0], t2 = [n[1] * t1[2] - n[2] * t1[1], n[2] * t1[0] - n[0] * t1[2], n[0] * t1[1] - n[1] * t1[0]];
      for (const [s1, s2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const la = (n[0] + t1[0] * s1 + t2[0] * s2) * sa / 2, ly = (n[1] + t1[1] * s1 + t2[1] * s2) * sy / 2, lc = (n[2] + t1[2] * s1 + t2[2] * s2) * sc / 2, w = P(b, a + la, c + lc);
        this.p.push(w[0], y + ly, w[1]); this.n.push(b.tx * n[0] + b.nx * n[2], n[1], b.tz * n[0] + b.nz * n[2]); this.c.push(col[0], col[1], col[2]); }
      this.i.push(q, q + 1, q + 2, q, q + 2, q + 3); }
  }
  tri(pts, n, col) { const q = this.p.length / 3; for (const v of pts) { this.p.push(...v); this.n.push(...n); this.c.push(col[0], col[1], col[2]); } for (let k = 1; k < pts.length - 1; k++) this.i.push(q, q + k, q + k + 1); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
// tiled hip roof over a rectangle in the building frame
function hipRoof(Rr, b, cx, cz, hx, hz, y, overhang = .5) {
  hx += overhang; hz += overhang; const rise = Math.min(hx, hz) * .62, ridge = Math.max(0, Math.abs(hx - hz));
  const alongA = hx >= hz, r1 = alongA ? [cx - ridge / 2 * 1, cz] : [cx, cz - ridge / 2], r2 = alongA ? [cx + ridge / 2, cz] : [cx, cz + ridge / 2];
  const C4 = [[cx - hx, cz - hz], [cx + hx, cz - hz], [cx + hx, cz + hz], [cx - hx, cz + hz]].map(([a, c]) => [...P(b, a, c)]);
  const R1 = P(b, r1[0], r1[1]), R2 = P(b, r2[0], r2[1]), top = y + rise;
  const faces = alongA ? [[C4[0], C4[1], R2, R1], [C4[1], C4[2], R2], [C4[2], C4[3], R1, R2], [C4[3], C4[0], R1]] : [[C4[0], C4[1], R1], [C4[1], C4[2], R2, R1], [C4[2], C4[3], R2], [C4[3], C4[0], R1, R2]];
  for (const f of faces) {
    const pts = f.map(p => p === R1 || p === R2 ? [p[0], top, p[1]] : [p[0], y - .05, p[1]]);
    const e1 = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]], e2 = [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(...n) || 1; n = n.map(v => v / l); if (n[1] < 0) n = n.map(v => -v);
    const q = Rr.p.length / 3, ex = [e1[0], 0, e1[2]], el = Math.hypot(ex[0], ex[2]) || 1;
    for (const v of pts) { Rr.p.push(...v); Rr.n.push(...n); const du = ((v[0] - pts[0][0]) * ex[0] + (v[2] - pts[0][2]) * ex[2]) / el, dv = Math.hypot(v[0] - pts[0][0] - ex[0] / el * du, v[2] - pts[0][2] - ex[2] / el * du) + (v[1] - pts[0][1]) * .3; Rr.u.push(du * .45, dv * .45); }
    for (let k = 1; k < pts.length - 1; k++) Rr.i.push(q, q + k, q + k + 1, q, q + k + 1, q + k);
  }
  return top;
}

const C_ = { dark: [.22, .23, .24], metal: [.55, .56, .57], ac: [.74, .75, .74], tank: [.86, .85, .8], green: [.26, .4, .2], iron: [.12, .12, .12], glassRail: [.6, .7, .72], wood: [.45, .32, .2], white: [.84, .84, .82], red: [.72, .16, .14] };

// shapes in the building's own frame: a along the street, c towards it (+c is the street face)
const F = {
  rect: (cx, cz, hx, hz) => [[cx - hx, cz - hz], [cx + hx, cz - hz], [cx + hx, cz + hz], [cx - hx, cz + hz]],
  chamfer: (cx, cz, hx, hz, k) => [[cx - hx + k, cz - hz], [cx + hx - k, cz - hz], [cx + hx, cz - hz + k], [cx + hx, cz + hz - k], [cx + hx - k, cz + hz], [cx - hx + k, cz + hz], [cx - hx, cz + hz - k], [cx - hx, cz - hz + k]],
  roundRect: (cx, cz, hx, hz, r, seg = 4) => { r = Math.min(r, hx - .1, hz - .1); const o = []; for (const [qx, qz, a0] of [[1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI], [1, -1, Math.PI * 1.5]]) for (let i = 0; i <= seg; i++) { const a = a0 + i / seg * Math.PI / 2; o.push([cx + qx * (hx - r) + Math.cos(a) * r, cz + qz * (hz - r) + Math.sin(a) * r]); } return o; },
  ellipse: (cx, cz, rx, rz, n = 24) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]; }),
  lens: (cx, cz, hx, back, front, n = 14) => { const o = [[cx - hx, cz - back], [cx + hx, cz - back]]; for (let i = 0; i <= n; i++) { const t = i / n, a = (t - .5) * Math.PI; o.push([cx + Math.sin(-a) * hx * -1 * -1 * Math.cos(0) * (1) * (t <= 1 ? 1 : 1) * 0 + cx * 0 + (cx + hx * Math.cos(Math.PI * t)) - cx, cz - back * .2 + (front + back * .2) * Math.sin(Math.PI * t)]); } return o.map(([a, c], i) => i < 2 ? [a, c] : [a, c]); },
  tri: (cx, cz, r, cut) => { const o = []; for (let k = 0; k < 3; k++) { const a = Math.PI / 2 + k * Math.PI * 2 / 3; for (const s of [-1, 1]) { const b = a + s * cut; o.push([cx + Math.cos(b) * r, cz + Math.sin(b) * r]); } } return o; },
  wave: (cx, cz, hx, hz, amp, waves, n = 28) => { const o = [[cx - hx, cz - hz], [cx + hx, cz - hz]]; for (let i = 0; i <= n; i++) { const t = i / n, a = cx + hx - t * 2 * hx; o.push([a, cz + hz + amp * Math.sin(t * Math.PI * 2 * waves)]); } return o; },
  crescent: (cx, cz, hx, hz, th = .62, n = 14) => { const Ro = hx / Math.sin(th), c0 = cz + hz - Ro, Ri = Ro - Math.min(18, hz * 2); const o = []; for (let i = 0; i <= n; i++) { const a = -th + 2 * th * i / n; o.push([cx + Math.sin(a) * Ro, c0 + Math.cos(a) * Ro]); } for (let i = n; i >= 0; i--) { const a = -th + 2 * th * i / n; o.push([cx + Math.sin(a) * Ri, c0 + Math.cos(a) * Ri]); } return o; },
  rot: (pts, ang, cx, cz) => pts.map(([a, c]) => { const x = a - cx, z = c - cz; return [cx + x * Math.cos(ang) - z * Math.sin(ang), cz + x * Math.sin(ang) + z * Math.cos(ang)]; }),
  scale: (pts, kx, kz, cx, cz) => pts.map(([a, c]) => [cx + (a - cx) * kx, cz + (c - cz) * kz]),
  inset: (pts, d) => { const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length; return pts.map(([a, c]) => { const x = a - cx, z = c - cz, l = Math.hypot(x, z) || 1; return [a - x / l * d, c - z / l * d]; }); },
  bbox: pts => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [a, c] of pts) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); z0 = Math.min(z0, c); z1 = Math.max(z1, c); } return [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2]; },
};
// the lens: straight back, an arched front (rebuilt cleanly)
F.lens = (cx, cz, hx, back, front, n = 16) => { const o = [[cx - hx, cz - back], [cx + hx, cz - back]]; for (let i = 1; i < n; i++) { const t = i / n; o.push([cx + hx * Math.cos(Math.PI * t), cz - back + (back + front) * Math.sin(Math.PI * t)]); } return o; };
// frame -> world, with a winding shared by every polygon of one building (so frustum tops match their bottoms)
function toW(b, pts) { return pts.map(([a, c]) => P(b, a, c)); }
// a frustum: walls sloping from one polygon to another of the same vertex count (mansards, tapering towers)
function frustum(G, b, p0, p1, y0, y1, gy, A, opt = {}) {
  const n = p0.length, cx = p0.reduce((s, p) => s + p[0], 0) / n, cz = p0.reduce((s, p) => s + p[1], 0) / n;
  const W = [opt.wall !== undefined ? opt.wall : A.wall, opt.win !== undefined ? opt.win : A.win, A.ww, 0], C = [...(opt.tint || A.tint), b.seed], K = [A.frame, A.glass, A.shutters ? 1 : 0, 0];
  let u = 0;
  for (let i = 0; i < n; i++) {
    const a0 = p0[i], c0 = p0[(i + 1) % n], a1 = p1[i], c1 = p1[(i + 1) % n], len = Math.hypot(c0[0] - a0[0], c0[1] - a0[1]); if (len < .05) continue;
    const e = [c0[0] - a0[0], 0, c0[1] - a0[1]], s = [a1[0] - a0[0], y1 - y0, a1[1] - a0[1]];
    let nn = [e[1] * s[2] - e[2] * s[1], e[2] * s[0] - e[0] * s[2], e[0] * s[1] - e[1] * s[0]]; const l = Math.hypot(...nn) || 1; nn = nn.map(v => v / l);
    let flip = false; if (nn[0] * ((a0[0] + c0[0]) / 2 - cx) + nn[2] * ((a0[1] + c0[1]) / 2 - cz) < 0) { nn = nn.map(v => -v); flip = true; }
    const dot = (nn[0] * b.nx + nn[2] * b.nz) / (Math.hypot(nn[0], nn[2]) || 1), front = dot > .7 ? 1 : dot < -.7 ? 2 : 0;
    const X = [0, 0, A.bay, opt.fh || A.fh];
    const vs = [[a0, y0, 0], [c0, y0, len], [c1, y1, len], [a1, y1, 0]].map(([p, y, lu]) => G.vert([p[0], y, p[1]], nn, [u + lu, y - gy, 0, front], [lu, len, 0, 1], W, X, C, K));
    if (!flip) G.i.push(vs[0], vs[2], vs[1], vs[0], vs[3], vs[2]); else G.i.push(vs[0], vs[1], vs[2], vs[0], vs[2], vs[3]);
    u += len;
  }
  if (opt.cap !== false) { const tx = p1.reduce((s, p) => s + p[0], 0) / n, tz = p1.reduce((s, p) => s + p[1], 0) / n, ci = G.vert([tx, y1, tz], [0, 1, 0], [tx, tz, 1, 0], [0, 0, 0, 0], W, [0, 0, A.bay, A.fh], C, K);
    const rv = p1.map(p => G.vert([p[0], y1, p[1]], [0, 1, 0], [p[0], p[1], 1, 0], [0, 0, 0, 0], W, [0, 0, A.bay, A.fh], C, K));
    for (let i = 0; i < n; i++) { const q1 = p1[i], q2 = p1[(i + 1) % n], up = (q1[0] - tx) * (q2[1] - tz) - (q1[1] - tz) * (q2[0] - tx); if (up < 0) G.i.push(ci, rv[i], rv[(i + 1) % n]); else G.i.push(ci, rv[(i + 1) % n], rv[i]); } }
}
// detail helpers on top of Box: domes, cylinders, and boxes laid along a polygon edge
Box.prototype.dome = function (cx, cy, cz, r, col, ry = 1, seg = 16, rings = 7) {
  const q = this.p.length / 3;
  for (let j = 0; j <= rings; j++) { const ph = j / rings * Math.PI / 2; for (let i = 0; i <= seg; i++) { const th = i / seg * Math.PI * 2, x = Math.cos(th) * Math.cos(ph), y = Math.sin(ph), z = Math.sin(th) * Math.cos(ph); this.p.push(cx + x * r, cy + y * r * ry, cz + z * r); this.n.push(x, y, z); this.c.push(col[0], col[1], col[2]); } }
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = q + j * (seg + 1) + i, b2 = a + seg + 1; this.i.push(a, b2, a + 1, a + 1, b2, b2 + 1); }
};
Box.prototype.cyl = function (cx, cz, y0, y1, r0, r1, col, seg = 14, cap = true) {
  const q = this.p.length / 3;
  for (let i = 0; i <= seg; i++) { const th = i / seg * Math.PI * 2, x = Math.cos(th), z = Math.sin(th); for (const [y, r] of [[y0, r0], [y1, r1]]) { this.p.push(cx + x * r, y, cz + z * r); this.n.push(x, 0, z); this.c.push(col[0], col[1], col[2]); } }
  for (let i = 0; i < seg; i++) { const a = q + i * 2; this.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  if (cap) { const c0 = this.p.length / 3; this.p.push(cx, y1, cz); this.n.push(0, 1, 0); this.c.push(col[0], col[1], col[2]); for (let i = 0; i < seg; i++) { const th0 = i / seg * Math.PI * 2, th1 = (i + 1) / seg * Math.PI * 2, k = this.p.length / 3; this.p.push(cx + Math.cos(th0) * r1, y1, cz + Math.sin(th0) * r1, cx + Math.cos(th1) * r1, y1, cz + Math.sin(th1) * r1); this.n.push(0, 1, 0, 0, 1, 0); this.c.push(...col, ...col); this.i.push(c0, k + 1, k); } }
};
// a box along the edge A->B (world x/z), pushed out from the polygon centre by 'out', centred at height y
Box.prototype.edge = function (A, B, ctr, y, h, deep, out, col, faces = 63, trim = 0) {
  const ex = B[0] - A[0], ez = B[1] - A[1], len = Math.hypot(ex, ez); if (len < .3) return; const ux = ex / len, uz = ez / len;
  let nx = uz, nz = -ux; const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2; if (nx * (mx - ctr[0]) + nz * (mz - ctr[1]) < 0) { nx = -nx; nz = -nz; }
  const fr = { x: mx + nx * out, z: mz + nz * out, tx: ux, tz: uz, nx, nz };
  this.add(fr, 0, y, 0, len + trim, h, deep, col, faces);
};

// ---------- one building ----------
const BEACONS = [];
const NEON = [[0, 1, .9], [1, .2, .8], [1, .75, .2], [.4, .6, 1], [1, .25, .2]];
function buildOne(ch, b) {
  const A = b.A, G = ch.G, D = ch.D, Gl = ch.Gl, Rr = ch.R, Ne = ch.Ne; b.seed = rng() * 100;
  const gy = Math.min(b.gHi, Math.max(b.gLo, heightAt(b.x + b.nx * b.hz, b.z + b.nz * b.hz))), y0 = b.gLo - 1.2;
  const { hx, hz } = b, top = gy + A.shop + A.floors * A.fh + .2, wallC = A.tint;
  const centreW = [b.x, b.z];
  let mainV = null;   // the tallest volume standing on the ground: where the drainpipes, wall units and roof clutter go
  const vol = (pts, ya, yb, opt = {}) => { const w = toW(b, pts); prism(G, b, w, ya, yb, gy, A, opt); if (ya <= gy + .1 && !opt.curved && !opt.wall && (!mainV || yb > mainV.yb)) mainV = { w, yb }; return w; };
  const fru = (p0, p1, ya, yb, opt = {}) => frustum(G, b, toW(b, p0), toW(b, p1), ya, yb, gy, A, opt);
  const solid = (pts, ya, yb) => { const [cx, cz, sx, sz] = F.bbox(pts), w = P(b, cx, cz); addSolidBox(w[0], w[1], sx * .92, sz * .92, b.tx, b.tz, ya, yb); };
  const neonRing = (w, y, col) => { const c = w.reduce((s, p) => [s[0] + p[0] / w.length, s[1] + p[1] / w.length], [0, 0]); for (let i = 0; i < w.length; i++) Ne.edge(w[i], w[(i + 1) % w.length], c, y, .3, .3, .2, col, 63); };
  const parapet = (w, y, h = 1.05, col = wallC) => { const c = w.reduce((s, p) => [s[0] + p[0] / w.length, s[1] + p[1] / w.length], [0, 0]); for (let i = 0; i < w.length; i++) D.edge(w[i], w[(i + 1) % w.length], c, y + h / 2, h, .25, -.125, col, 63 - 32, .2); };
  const roofPlant = (pts, y, n = 3) => { const [cx, cz, sx, sz] = F.bbox(pts); for (let k = 0; k < n; k++) D.add(b, cx + (rng() - .5) * sx, y + .45, cz + (rng() - .5) * sz, 1.1, .9, .8, C_.ac); };
  // iron or french balconies under every window of the faces that look to the street or the back
  const windowBalconies = (w, fromF, toF, style) => {
    const c = w.reduce((s, p) => [s[0] + p[0] / w.length, s[1] + p[1] / w.length], [0, 0]);
    for (let i = 0; i < w.length; i++) {
      const Ap = w[i], Bp = w[(i + 1) % w.length], ex = Bp[0] - Ap[0], ez = Bp[1] - Ap[1], len = Math.hypot(ex, ez); if (len < 4) continue;
      let nx = ez / len, nz = -ex / len; if (nx * ((Ap[0] + Bp[0]) / 2 - c[0]) + nz * ((Ap[1] + Bp[1]) / 2 - c[1]) < 0) { nx = -nx; nz = -nz; }
      if (Math.abs(nx * b.nx + nz * b.nz) < .3) continue;
      const nb = Math.floor(len / A.bay);
      for (let k = 0; k < nb; k++) { const lu = (k + .5) * A.bay; if (lu < .9 || lu > len - .9) continue;
        if (A.win === 1 && Math.abs(lu - len / 2) < A.bay * 1.5 && nx * b.nx + nz * b.nz > .7) continue;
        const px = Ap[0] + ex / len * lu, pz = Ap[1] + ez / len * lu;
        for (let f = fromF; f < toF; f++) { if (style === 'iron' && rng() < .45) continue; const y = gy + A.shop + f * A.fh, bw = A.bay * (style === 'french' ? .46 : .58), deep = style === 'french' ? .32 : .75;
          const fr = { x: px + nx * deep / 2, z: pz + nz * deep / 2, tx: ex / len, tz: ez / len, nx, nz };
          D.add(fr, 0, y + .08, 0, bw, .12, deep, [.82, .78, .7], 1 | 2 | 16 | 32 | 4 | 8);
          for (let r = -2; r <= 2; r++) D.add(fr, r * bw / 4.4, y + .58, deep / 2 - .02, .035, .9, .035, C_.iron, 1 | 2 | 4 | 8);
          D.add(fr, 0, y + 1.05, deep / 2 - .02, bw, .05, .06, C_.iron, 63 - 32); } }
    }
  };
  // a continuous balcony slab round every face (follows curves), solid or glass fronted
  const bandBalconies = (w, fromF, toF, deep, glass, col = C_.white, frontOnly = false) => {
    const c = w.reduce((s, p) => [s[0] + p[0] / w.length, s[1] + p[1] / w.length], [0, 0]);
    for (let f = fromF; f < toF; f++) { const y = gy + A.shop + f * A.fh;
      for (let i = 0; i < w.length; i++) { const Ap = w[i], Bp = w[(i + 1) % w.length];
        if (frontOnly) { const ex = Bp[0] - Ap[0], ez = Bp[1] - Ap[1], l = Math.hypot(ex, ez) || 1; let nx = ez / l, nz = -ex / l; if (nx * ((Ap[0] + Bp[0]) / 2 - c[0]) + nz * ((Ap[1] + Bp[1]) / 2 - c[1]) < 0) { nx = -nx; nz = -nz; } if (nx * b.nx + nz * b.nz < .2) continue; }
        D.edge(Ap, Bp, c, y + .1, .22, deep, deep / 2, col, 63, deep * .9);
        if (glass) { Gl.edge(Ap, Bp, c, y + .72, 1, .04, deep - .04, C_.glassRail, 63, deep * .9); D.edge(Ap, Bp, c, y + 1.24, .06, .08, deep - .04, C_.metal, 63 - 32, deep * .9); }
        else D.edge(Ap, Bp, c, y + .62, .85, .14, deep - .07, col, 63 - 32, deep * .9); } }
  };
  const tile = (cx, cz, sx, sz, y) => hipRoof(Rr, b, cx, cz, sx, sz, y);
  switch (A.key) {
    // ----- downtown -----
    case 'twist': case 'taper': case 'sail': case 'stack': case 'twins': case 'crown': case 'triangle': {
      const podTop = gy + A.shop + A.podium * A.fh, base = F.chamfer(0, 0, hx, hz, Math.min(hx, hz) * .15);
      const pw = vol(base, y0, podTop, { wall: rng() < .5 ? WALL.stone : WALL.concrete, win: rng() < .5 ? 4 : 5, tint: [1, .97, .92] }); solid(base, y0, podTop); parapet(pw, podTop, .9, [.85, .83, .8]);
      D.add(b, 0, podTop + .25, 0, hx * 1.5, .5, hz * 1.5, C_.green, 16);   // a garden on the podium
      const s = Math.min(hx, hz) * .74, cz = -hz * .08, H = A.floors * A.fh, ny = A.neon ? pick(NEON) : null;
      const T0 = { ...A, shop: 0 };
      const sec = (pts, ya, yb, opt) => { const w = toW(b, pts); prism(G, b, w, ya, yb, gy, T0, opt); return w; };
      let summit = podTop + H, lastW = null;
      if (A.key === 'twist') {
        const n = Math.max(8, Math.round(A.floors / 2)), tw = (.9 + rng() * .8) / n, shape = rng() < .5 ? F.roundRect(0, cz, s, s, s * .3, 3) : F.chamfer(0, cz, s, s * .8, s * .25);
        for (let i = 0; i < n; i++) { const ya = podTop + H * i / n, yb = podTop + H * (i + 1) / n; lastW = sec(F.rot(shape, tw * i, 0, cz), ya, yb); }
        solid(shape, podTop, summit);
      } else if (A.key === 'taper') {
        const n = 6, sh = F.ellipse(0, cz, s, s * (.7 + rng() * .25), 22);
        for (let i = 0; i < n; i++) { const k0 = 1 - .5 * Math.pow(i / n, 1.4), k1 = 1 - .5 * Math.pow((i + 1) / n, 1.4), ya = podTop + H * i / n, yb = podTop + H * (i + 1) / n;
          fru(F.scale(sh, k0, k0, 0, cz), F.scale(sh, k1, k1, 0, cz), ya, yb, { wall: T0.wall, win: T0.win, tint: T0.tint, cap: i === n - 1 }); }
        lastW = toW(b, F.scale(sh, .5, .5, 0, cz)); solid(sh, podTop, summit);
        const w = P(b, 0, cz); D.cyl(w[0], w[1], summit, summit + 26 + rng() * 20, .9, .15, C_.metal);
      } else if (A.key === 'sail') {
        const n = 7, back = s * .55, front = s * 1.1, sh = F.lens(0, cz, s, back, front, 14);
        for (let i = 0; i < n; i++) { const k0 = 1 - .55 * Math.pow(i / n, 1.6), k1 = 1 - .55 * Math.pow((i + 1) / n, 1.6), ya = podTop + H * i / n, yb = podTop + H * (i + 1) / n;
          fru(F.scale(sh, k0, k0, 0, cz - back), F.scale(sh, k1, k1, 0, cz - back), ya, yb, { wall: T0.wall, win: T0.win, tint: T0.tint, cap: i === n - 1 }); }
        lastW = toW(b, F.scale(sh, .45, .45, 0, cz - back)); solid(sh, podTop, summit);
        const w = P(b, 0, cz - back - 1.2); D.cyl(w[0], w[1], podTop, summit + 30, 1.1, .5, [.9, .9, .9]);   // the mast at the back
      } else if (A.key === 'stack') {
        const n = 4 + Math.floor(rng() * 3); let ya = podTop;
        for (let i = 0; i < n; i++) { const fl = Math.max(3, Math.round(A.floors / n + (rng() - .5) * 3)), yb = i === n - 1 ? summit : Math.min(summit - 6, ya + fl * A.fh);
          const ox = (i % 2 ? 1 : -1) * s * (.15 + rng() * .15), oz = (rng() - .5) * s * .4, sx = s * (.75 + rng() * .3), sz = s * (.7 + rng() * .3);
          const sh = rng() < .5 ? F.chamfer(ox, cz + oz, sx, sz, Math.min(sx, sz) * .25) : F.roundRect(ox, cz + oz, sx, sz, Math.min(sx, sz) * .4, 3);
          lastW = sec(sh, ya, yb, i % 2 ? { win: 5, wall: WALL.plaster, tint: [.95, .95, .94] } : {}); solid(sh, ya, yb);
          if (ny) neonRing(lastW, yb + .2, ny); ya = yb; if (ya >= summit - 1) break; }
        summit = ya;
      } else if (A.key === 'twins') {
        const r = Math.min(hx * .36, hz * .62), round = rng() < .5; let hs = [];
        for (const sgn of [-1, 1]) { const H2 = H * (sgn < 0 ? 1 : .86 + rng() * .1), sh = round ? F.ellipse(sgn * hx * .5, cz, r, r, 20) : F.chamfer(sgn * hx * .5, cz, r, r, r * .3), yb = podTop + H2;
          const n = 4; for (let i = 0; i < n; i++) { const k0 = 1 - .25 * i / n, k1 = 1 - .25 * (i + 1) / n; fru(F.scale(sh, k0, k0, sgn * hx * .5, cz), F.scale(sh, k1, k1, sgn * hx * .5, cz), podTop + (yb - podTop) * i / n, podTop + (yb - podTop) * (i + 1) / n, { wall: T0.wall, win: T0.win, tint: T0.tint, cap: i === n - 1 }); }
          solid(sh, podTop, yb); hs.push(yb); const w = P(b, sgn * hx * .5, cz); D.cyl(w[0], w[1], yb, yb + 14, .6, .1, C_.metal); if (ny) Ne.cyl(w[0], w[1], yb - .4, yb - .1, r * .76, r * .76, ny, 20, false); }
        const yb = podTop + Math.min(...hs) * 0 + (Math.min(...hs) - podTop) * .62;
        D.add(b, 0, yb, cz, hx * 1.0 - r * .6, 7, 8, [.3, .36, .42]); Gl.add(b, 0, yb, cz, hx * 1.0 - r * .6, 6.2, 8.2, C_.glassRail);   // the sky bridge
        summit = Math.max(...hs); lastW = null;
      } else if (A.key === 'crown') {
        const levels = [1, .82, .64], sh = F.chamfer(0, cz, s, s, s * .32); let ya = podTop;
        levels.forEach((k, i) => { const yb = podTop + H * (i + 1) / levels.length, p = F.scale(sh, k, k, 0, cz); lastW = sec(p, ya, yb); if (i < levels.length - 1) D.add(b, 0, yb + .4, cz, s * 2 * k + .4, .8, s * 2 * k + .4, [.88, .82, .7]); if (ny) neonRing(lastW, yb + .9, ny); ya = yb; });
        const p = F.scale(sh, .64, .64, 0, cz); fru(p, F.scale(p, .12, .12, 0, cz), summit, summit + 22, { wall: WALL.concrete, win: 4, tint: [.75, .62, .3], cap: true });
        if (ny) { const wt = toW(b, p), c = P(b, 0, cz); for (const q of wt) Ne.edge(q, c, [q[0] * 2 - c[0], q[1] * 2 - c[1]], summit + 11, 23, .25, 0, ny, 63); }
        const w = P(b, 0, cz); D.cyl(w[0], w[1], summit + 22, summit + 40, .5, .08, C_.metal); solid(sh, podTop, summit); summit += 22; lastW = null;
      } else if (A.key === 'triangle') {
        const n = Math.max(6, Math.round(A.floors / 3)), sh = F.tri(0, cz, s * 1.15, .32), tw = rng() < .5 ? 0 : .012;
        for (let i = 0; i < n; i++) lastW = sec(F.rot(sh, tw * i, 0, cz), podTop + H * i / n, podTop + H * (i + 1) / n);
        solid(sh, podTop, summit);
      } else if (A.key === 'pyramid') {   // a glass pyramid on its podium
        const sh = F.rect(0, cz, s * 1.15, s * 1.15), Hp = Math.min(H * .5, s * 2.6);
        fru(sh, F.scale(sh, .03, .03, 0, cz), podTop, podTop + Hp, { wall: T0.wall, win: 4, tint: T0.tint, cap: true }); solid(F.scale(sh, .7, .7, 0, cz), podTop, podTop + Hp * .4);
        summit = podTop + Hp; lastW = null; const q = P(b, 0, cz); BEACONS.push([q[0], summit + 1, q[1]]);
      } else if (A.key === 'spiral') {   // a round tower wrapped by a helix of balconies
        const r = s * .9, sh = F.ellipse(0, cz, r, r, 24); lastW = sec(sh, podTop, summit, { curved: true }); solid(sh, podTop, summit);
        const c = P(b, 0, cz), n = lastW.length;
        for (let f = 1; f < A.floors; f++) { const y = podTop + f * A.fh;
          for (let i = 0; i < n; i++) { if (((i - f * 1.4) % n + n) % n > n * .45) continue; const Ap = lastW[i], Bp = lastW[(i + 1) % n];
            D.edge(Ap, Bp, c, y + .1, .22, 1.8, .9, C_.white, 63, 1.7); Gl.edge(Ap, Bp, c, y + .7, 1, .04, 1.76, C_.glassRail, 63, 1.7); } }
      } else if (A.key === 'hotelY') {   // three wings round a core, each stepping down towards its tip, a spire on the core
        const wd = s * .36, L = Math.min(hx, hz) * .95 - wd * .4, rot0 = rng() * Math.PI * 2 / 3;
        for (let i = 0; i < 3; i++) { const ang = rot0 + i * Math.PI * 2 / 3;
          for (let k = 0; k < 3; k++) { const a0 = L * k / 3, a1 = L * (k + 1) / 3, yb = podTop + H * (1 - .17 * k) * (1 - .06 * i), p = F.rot(F.rect(0, cz + (a0 + a1) / 2, wd, (a1 - a0) / 2 + .05), ang, 0, cz);
            const w = sec(p, podTop, yb); solid(p, podTop, yb); parapet(w, yb, 1, C_.dark); if (ny && k === 2) neonRing(w, yb + 1.1, ny); } }
        const core = F.ellipse(0, cz, wd * 1.25, wd * 1.25, 18); lastW = sec(core, podTop, summit + A.fh * 3, { curved: true }); solid(core, podTop, summit); summit += A.fh * 3;
        const w = P(b, 0, cz); D.cyl(w[0], w[1], summit, summit + 30 + rng() * 25, 1.2, .12, C_.metal);
      } else if (A.key === 'cluster') {   // three round towers of different heights sharing a podium
        const r = Math.min(hx, hz) * .36, spots = [[-hx * .38, cz - hz * .22, r, 1], [hx * .4, cz - hz * .05, r * .88, .74], [-hx * .05, cz + hz * .42, r * .72, .52]];
        spots.forEach(([x, z, rr, k], i) => { const sh = F.ellipse(x, z, rr, rr, 20), yb = podTop + H * k, w = sec(sh, podTop, yb, { curved: true, win: i === 1 ? 7 : 4 }); solid(sh, podTop, yb);
          parapet(w, yb, 1.3, C_.dark); if (ny) neonRing(w, yb + 1.4, ny); if (i === 0) { const q = P(b, x, z); D.cyl(q[0], q[1], yb, yb + 18, .7, .1, C_.metal); } });
        lastW = null;
      } else if (A.key === 'gate') {   // two legs joined by a bridge at the top: a window onto the sky
        const lw = Math.min(hx * .28, 9), legD = Math.min(hz * .72, s), bridgeH = 5 * A.fh;
        for (const e of [-1, 1]) { const sh = F.chamfer(e * (hx - lw - 1), cz, lw, legD, lw * .3), yb = summit - bridgeH; const w = sec(sh, podTop, yb); solid(sh, podTop, yb); void w; }
        const br = F.chamfer(0, cz, hx - 1, legD, lw * .3); lastW = sec(br, summit - bridgeH, summit, { win: 4 }); solid(F.rect(-(hx - lw - 1), cz, lw, legD), summit - bridgeH, summit); solid(F.rect(hx - lw - 1, cz, lw, legD), summit - bridgeH, summit);
        D.add(b, 0, summit - bridgeH - .25, cz, (hx - 1) * 2, .5, legD * 2, [.5, .54, .58], 63);
        if (ny) neonRing(toW(b, br), summit - bridgeH - .6, ny);
      }
      if (lastW) { parapet(lastW, summit, 1.4, C_.dark); if (ny) neonRing(lastW, summit + 1.5, ny); roofPlant([[-s * .4, cz - s * .4], [s * .4, cz + s * .4]], summit, 3); }
      if (A.floors > 30) { const q = P(b, 0, cz); BEACONS.push([q[0], summit + 2, q[1]]); }
      break;
    }

    case 'tower70s': {   // a 70s slab: balcony boxes stuck out in a checkerboard, coloured panels on their fronts
      const sh = F.rect(0, 0, hx, hz * .8), w = vol(sh, y0, top); solid(sh, y0, top); parapet(w, top, .9, [.7, .7, .68]);
      const n = Math.max(2, Math.floor(hx * 2 / A.bay));
      for (const e of [1, -1]) for (let f = 1; f < A.floors; f++) for (let k = 0; k < n; k++) { if ((k + f) % 2) continue; const a = -hx + (k + .5) * hx * 2 / n, y = gy + A.shop + f * A.fh, fr = { ...b, x: P(b, a, e * (hz * .8 + .75))[0], z: P(b, a, e * (hz * .8 + .75))[1] };
        D.add(fr, 0, y + .1, 0, A.bay * .9, .2, 1.5, [.8, .79, .76]); D.add(fr, 0, y + .55, e * .72, A.bay * .9, .9, .1, (k + f) % 4 ? [.8, .79, .76] : A.panel, 63 - 32);
        for (const s2 of [-1, 1]) D.add(fr, s2 * A.bay * .45, y + 1.5, 0, .14, 2.9, 1.5, [.78, .77, .74], 63 - 32); }
      roofPlant(sh, top, 3);
      break;
    }
    case 'cascade': {   // terraces stepping up away from the street, each one planted
      const steps = 4; let ya = y0;
      for (let s = 0; s < steps; s++) { const back = hz * 2 * (s / steps) * .55, sh = F.rect(0, -back / 2, hx, hz - back / 2), yb = gy + A.shop + Math.round((A.floors) * (s + 1) / steps) * A.fh + (s === steps - 1 ? .2 : 0);
        const w = vol(sh, ya, yb, { shop: s ? 0 : A.shop }); solid(sh, ya, yb); parapet(w, yb, 1, wallC);
        if (s < steps - 1) { const zf = hz - back - hz * .55 / 2 * 2 * .5; D.add(b, 0, yb + .4, hz - back - 1.3, hx * 1.9, .8, 1.4, [.42, .4, .36]); D.add(b, 0, yb + .82, hz - back - 1.3, hx * 1.85, .06, 1.2, C_.green, 16);
          for (let a = -hx + 3; a < hx - 2; a += 6) CITY_TREES.broad.push([...(q => [q[0], yb + .8, q[1]])(P(b, a, hz - back - 1.3)), .32]); void zf; }
        ya = yb; }
      break;
    }
    case 'streamline': {   // Riviera streamline moderne: rounded ends, thin ledges over every floor, a glass stair tower
      const sh = F.roundRect(0, 0, hx, hz, Math.min(hx, hz) * .9, 6), w = vol(sh, y0, top, { curved: true }); solid(sh, y0, top);
      bandBalconies(w, 1, A.floors + 1, .55, false, [.98, .98, .96]);
      const ft = F.roundRect(0, hz + .9, 1.6, 1, .9, 3); vol(ft, gy + A.shop, top + A.fh, { win: 5, glass: 0, shop: 0, tint: wallC }); D.add(b, 0, top + A.fh + .3, hz + .9, 3.8, .3, 2.4, [.98, .98, .96]);
      parapet(w, top, .8, [.98, .98, .96]);
      break;
    }
    case 'market': {   // a covered market: brick walls with big arches, an iron and glass barrel vault
      const sh = F.rect(0, 0, hx, hz), w = vol(sh, y0, top, { blankSides: false }); solid(sh, y0, top + hx * .5); parapet(w, top, .6, [.5, .26, .18]);
      const R2 = hx * .96, segs = 14, ribC = [.12, .14, .13];
      for (let k = 0; k <= Math.floor(hz * 2 / 4); k++) { const c = -hz + k * 4;
        for (let i = 0; i < segs; i++) { const a0 = Math.PI * i / segs, a1 = Math.PI * (i + 1) / segs, x0 = Math.cos(a0) * R2, y0b = Math.sin(a0) * R2 * .55, x1 = Math.cos(a1) * R2, y1b = Math.sin(a1) * R2 * .55;
          const p0 = P(b, x0, c), p1 = P(b, x1, c), len = Math.hypot(x1 - x0, y1b - y0b); const mid = P(b, (x0 + x1) / 2, c);
          D.add({ x: mid[0], z: mid[1], tx: b.tx, tz: b.tz, nx: b.nx, nz: b.nz }, 0, top + (y0b + y1b) / 2, 0, Math.abs(x1 - x0) + .15, Math.abs(y1b - y0b) + .15, .25, ribC); void p0; void p1; void len; } }
      for (let i = 0; i < segs; i++) { const a0 = Math.PI * i / segs, a1 = Math.PI * (i + 1) / segs, q = (x, y, c) => { const p = P(b, x, c); return [p[0], top + y, p[1]]; };
        const x0 = Math.cos(a0) * R2, y0b = Math.sin(a0) * R2 * .55, x1 = Math.cos(a1) * R2, y1b = Math.sin(a1) * R2 * .55;
        Gl.tri([q(x0, y0b, -hz), q(x1, y1b, -hz), q(x1, y1b, hz), q(x0, y0b, hz)], [b.tx * Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), b.tz * Math.cos((a0 + a1) / 2)], C_.glassRail); }
      for (const e of [-1, 1]) { const q = (x, y) => { const p = P(b, x, e * hz); return [p[0], top + y, p[1]]; }; const pts = [q(-R2, 0)]; for (let i = 1; i < segs; i++) { const a = Math.PI * i / segs; pts.push(q(-Math.cos(a) * R2, Math.sin(a) * R2 * .55)); } pts.push(q(R2, 0)); D.tri(pts, [b.nx * e, 0, b.nz * e], wallC); }
      break;
    }
    case 'cinema': {   // an Art Deco cinema: a rounded corner, a tall fin with neon, a marquee over the doors
      const sh = F.roundRect(0, 0, hx, hz, Math.min(hx, hz) * .5, 6), w = vol(sh, y0, top, { curved: true }); solid(sh, y0, top); parapet(w, top, 1.2, wallC);
      for (let f = 1; f < A.floors; f++) D.add(b, 0, gy + A.shop + f * A.fh, 0, hx * 2 + .2, .14, hz * 2 + .2, wallC.map(c => c * 1.05), 63 - 48);
      const fa = hx * .55, fq = P(b, fa, hz + .6), ny = pick(NEON); D.add(b, fa, (gy + top) / 2 + 4, hz + .6, .6, top - gy + 8, 1.6, [.95, .92, .85]);
      for (const s2 of [-1, 1]) Ne.add(b, fa + s2 * .32, (gy + top) / 2 + 4, hz + .6, .08, top - gy + 7, 1.7, ny); void fq;
      D.add(b, 0, gy + A.shop - .6, hz + 1.8, hx * 1.5, .9, 3.6, [.15, .14, .14]); Ne.add(b, 0, gy + A.shop - .6, hz + 3.62, hx * 1.5, .25, .06, pick(NEON)); Ne.add(b, 0, gy + A.shop - .95, hz + 3.62, hx * 1.5, .08, .06, [1, .9, .6]);
      break;
    }

    // ----- the Art Deco spine -----
    case 'deco': {   // limestone tower in setbacks, vertical fins up every face, bronze windows, a lit crown
      const tiers = A.floors > 20 ? 4 : 3, H = A.floors * A.fh, base = gy + A.shop, ks = [1, .8, .62, .44], hs = tiers === 4 ? [.55, .22, .14, .09] : [.62, .24, .14];
      const stoneLight = A.tint.map(c => Math.min(1, c * 1.06)), fin = (w, ya, yb) => { const c = w.reduce((s, p) => [s[0] + p[0] / w.length, s[1] + p[1] / w.length], [0, 0]);
        for (let i = 0; i < w.length; i++) { const Ap = w[i], Bp = w[(i + 1) % w.length], ex = Bp[0] - Ap[0], ez = Bp[1] - Ap[1], len = Math.hypot(ex, ez); if (len < 3) continue; const n = Math.max(2, Math.round(len / 3));
          for (let k = 1; k < n; k++) { const f = k / n, px = Ap[0] + ex * f, pz = Ap[1] + ez * f; D.edge([px - ex / len * .2, pz - ez / len * .2], [px + ex / len * .2, pz + ez / len * .2], c, (ya + yb) / 2, yb - ya, .45, .22, stoneLight, 63 - 32); } } };
      // podium: the full lot, shopfronts, a tall entrance portal with a bronze canopy
      const pod = F.rect(0, 0, hx, hz), pw = vol(pod, y0, base + A.fh * 2, {}); solid(pod, y0, base + A.fh * 2); parapet(pw, base + A.fh * 2, .9, stoneLight);
      D.add(b, 0, gy + 7, hz + .35, 6, 14, .7, stoneLight, 63 - 32); D.add(b, 0, gy + 4.6, hz + 1.6, 7, .3, 3.2, [.55, .4, .2]); D.add(b, 0, gy + 2.6, hz + .05, 4.4, 5.2, .1, [.12, .1, .08]);
      let ya = base + A.fh * 2, lastW = null, cz = -hz * .08;
      for (let i = 0; i < tiers; i++) { const k = ks[i], sx = hx * .92 * k, sz = hz * .9 * k, yb = i === tiers - 1 ? base + H : ya + (base + H - (base + A.fh * 2)) * hs[i];
        const sh = F.chamfer(0, cz, sx, sz, Math.min(sx, sz) * (i ? .18 : .1)), w = vol(sh, ya, yb, { shop: 0 }); solid(sh, ya, yb); fin(w, ya + .3, yb - .2);
        parapet(w, yb, 1.1, stoneLight);
        // stepped crenellations along each setback edge
        const c = w.reduce((s, p) => [s[0] + p[0] / w.length, s[1] + p[1] / w.length], [0, 0]); for (let j = 0; j < w.length; j++) { const Ap = w[j], Bp = w[(j + 1) % w.length], len = Math.hypot(Bp[0] - Ap[0], Bp[1] - Ap[1]); if (len < 6) continue; for (let q = 1; q < 4; q++) { const f = q / 4, px = Ap[0] + (Bp[0] - Ap[0]) * f, pz = Ap[1] + (Bp[1] - Ap[1]) * f; D.edge([px - .6, pz - .6], [px + .6, pz + .6], c, yb + 1.8, 1.4, .5, .1, stoneLight, 63); } }
        if (A.neon && i > 0) neonRing(w, yb + .6, [1, .78, .35]);
        lastW = w; ya = yb; }
      const top = ya, q = P(b, 0, cz), r = Math.min(hx, hz) * .44 * .44 * 2;
      if (A.crown === 'spire') { D.cyl(q[0], q[1], top, top + 8, r * .7, r * .5, stoneLight, 12); D.cyl(q[0], q[1], top + 8, top + 30, r * .45, .08, [.75, .6, .3], 12); }
      else if (A.crown === 'ziggurat') { for (let s = 0; s < 4; s++) D.add(b, 0, top + 1 + s * 2, cz, (r * 2.2) * (1 - s * .22), 2, (r * 2.2) * (1 - s * .22), s === 3 ? [.8, .62, .3] : stoneLight); D.cyl(q[0], q[1], top + 8, top + 18, .25, .05, [.8, .62, .3], 8); }
      else if (A.crown === 'dome') { D.cyl(q[0], q[1], top, top + 4, r * .9, r * .9, stoneLight, 18); D.dome(q[0], top + 4, q[1], r * .95, [.78, .6, .28], 1.15, 18, 7); D.cyl(q[0], q[1], top + 4 + r * 1.05, top + 12 + r, .2, .05, [.8, .62, .3], 8); }
      else { for (let s = -3; s <= 3; s++) { const ang = s * .32, fx2 = Math.sin(ang), fy = Math.cos(ang); D.edge(q, [q[0] + b.tx * fx2 * r * 1.6, q[1] + b.tz * fx2 * r * 1.6], [q[0] - b.nx, q[1] - b.nz], top + fy * r * .9 + .5, fy * r * 1.8, .3, 0, s % 2 ? [.8, .62, .3] : stoneLight, 63); } }
      if (A.neon) Ne.cyl(q[0], q[1], top + .2, top + .5, r, r, [1, .8, .4], 18, false);
      if (A.floors > 24) BEACONS.push([q[0], top + 31, q[1]]); void lastW;
      break;
    }
    // ----- more downtown -----
    case 'mall': {   // a low glass mall under a big glass dome, with a canopy over the entrance
      const r = Math.min(hx, hz) * .35, sh = F.roundRect(0, 0, hx, hz, r, 5), w = vol(sh, y0, top, { curved: true }); solid(sh, y0, top); parapet(w, top, 1.2, [.9, .9, .88]);
      const c = P(b, 0, 0), R2 = Math.min(hx, hz) * .55; D.cyl(c[0], c[1], top, top + 1.6, R2, R2, [.88, .88, .86], 28, false);
      Gl.dome(c[0], top + 1.6, c[1], R2, [.7, .82, .88], .6, 28, 8); D.cyl(c[0], c[1], top + 1.6 + R2 * .6, top + 2.4 + R2 * .6, 1.2, .9, [.88, .88, .86], 12);
      D.add(b, 0, gy + 5, hz + 3, Math.min(hx * 1.4, 24), .4, 6, [.93, .93, .91]);
      for (const e of [-1, 1]) { const q = P(b, e * Math.min(hx * .62, 10.5), hz + 5.4); D.cyl(q[0], q[1], gy, gy + 4.9, .25, .25, C_.metal, 10, false); }
      if (A.neon) neonRing(toW(b, F.inset(sh, -.15)), gy + 4.4, pick(NEON));
      break;
    }
    // ----- more Beirut -----
    case 'brutal': {   // a raw-concrete hexagonal tower, stacked deep floor slabs and fins at the corners
      const sh = F.rot(F.ellipse(0, 0, Math.min(hx, hz) * .98, Math.min(hx, hz) * .98, 6), Math.PI / 6, 0, 0), w = vol(sh, y0, top); solid(sh, y0, top);
      bandBalconies(w, 1, A.floors, 1.25, false, [.74, .72, .68]);
      const c = P(b, 0, 0); for (const q of w) { const dx = q[0] - c[0], dz = q[1] - c[1], l = Math.hypot(dx, dz); D.edge(q, [q[0] + dx / l * 1.8, q[1] + dz / l * 1.8], c, (gy + top) / 2 + 1, top - gy + 2, .45, 0, [.7, .68, .64], 63); }
      const t2 = vol(F.scale(sh, .55, .55, 0, 0), top, top + 4.5, { win: 9, shop: 0 }); parapet(t2, top + 4.5, .6, [.6, .58, .55]); void t2;
      break;
    }
    case 'arcade': {   // an old stone house with a ground-floor loggia of columns and a red tiled roof
      const sh = F.rect(0, -1.4, hx, hz - 1.4), w = vol(sh, y0, top); solid(sh, y0, top);
      const cream = [.93, .89, .8], n = Math.max(2, Math.round(hx * 2 / 3.4));
      for (let k = 0; k <= n; k++) { const a = -hx + .4 + k * (hx * 2 - .8) / n, q = P(b, a, hz - .45); D.cyl(q[0], q[1], gy - .3, gy + 3.5, .3, .26, cream, 10, false); D.add(b, a, gy + 3.6, hz - .45, .8, .25, .8, cream); }
      D.add(b, 0, gy + 4.05, hz - 1.3, hx * 2 + .3, .55, 2.9, cream);
      for (let k = 0; k <= n * 2; k++) D.add(b, -hx + .3 + k * (hx * 2 - .6) / (n * 2), gy + 4.75, hz - .1, .16, .8, .16, cream, 63 - 32);
      D.add(b, 0, gy + 5.2, hz - .1, hx * 2 + .3, .15, .3, cream);
      windowBalconies(w, 2, A.floors, 'iron');
      tile(0, -1.4, hx, hz - 1.4, top);
      break;
    }
    // ----- more Barcelona -----
    case 'pedrera': {   // a rounded stone block wrapped in rippling balconies, sculpted chimneys on the roof
      const sh = F.roundRect(0, 0, hx, hz, Math.min(hx, hz) * .45, 6), w = vol(sh, y0, top, { curved: true }); solid(sh, y0, top);
      const c = w.reduce((s, p) => [s[0] + p[0] / w.length, s[1] + p[1] / w.length], [0, 0]), stoneC = [.9, .86, .78];
      for (let f = 1; f < A.floors; f++) { const y = gy + A.shop + f * A.fh;
        for (let i = 0; i < w.length; i++) { const Ap = w[i], Bp = w[(i + 1) % w.length], deep = .9 + .75 * Math.sin(i * .8 + f * 1.4);
          D.edge(Ap, Bp, c, y + .1, .34, deep, deep / 2, stoneC, 63, deep);
          D.edge(Ap, Bp, c, y + .62, .8, .07, deep - .04, C_.iron, 63 - 32, deep); } }
      for (let k = 0; k < 6; k++) { const q = P(b, (rng() - .5) * hx * 1.3, (rng() - .5) * hz * 1.2), col = rng() < .5 ? [.93, .9, .84] : [.6, .55, .5];
        D.cyl(q[0], q[1], top, top + 1.6, .8, .45, col, 9); D.cyl(q[0], q[1], top + 1.6, top + 2.8, .45, .7, col, 9); D.dome(q[0], top + 2.8, q[1], .72, col, 1.2, 9, 4); }
      parapet(w, top, .7, stoneC);
      break;
    }
    case 'loft': {   // a brick warehouse of Poblenou: big grid windows, a sawtooth roof, a chimney and a water tank
      const sh = F.rect(0, 0, hx, hz), w = vol(sh, y0, top); solid(sh, y0, top); parapet(w, top, .7, [.5, .26, .18]);
      const tw = 4.5, n = Math.max(2, Math.floor(hx * 2 / tw));
      for (let k = 0; k < n; k++) { const a0 = -hx + k * hx * 2 / n, a1 = a0 + hx * 2 / n, p1 = P(b, a0, -hz + .3), p2 = P(b, a0, hz - .3), p3 = P(b, a1, hz - .3), p4 = P(b, a1, -hz + .3);
        D.tri([[p1[0], top, p1[1]], [p2[0], top, p2[1]], [p3[0], top + 2.4, p3[1]], [p4[0], top + 2.4, p4[1]]], [-b.tx * .6, .8, -b.tz * .6], [.42, .44, .46]);
        Gl.add(b, a1, top + 1.2, 0, .08, 2.4, hz * 2 - .6, C_.glassRail); }
      const q = P(b, hx - 2, -hz + 2); D.cyl(q[0], q[1], gy, top + 14, 1.1, .8, [.55, .28, .2], 12);
      if (rng() < .6) { const t = P(b, -hx * .5, -hz * .4); for (const e of [-1, 1]) for (const f of [-1, 1]) { const l = P(b, -hx * .5 + e * 1.2, -hz * .4 + f * 1.2); D.cyl(l[0], l[1], top + 2.4, top + 5.5, .1, .1, C_.iron, 6, false); }
        D.cyl(t[0], t[1], top + 5.5, top + 8.5, 1.8, 1.8, [.45, .33, .22], 14); D.cyl(t[0], t[1], top + 8.5, top + 9.6, 1.9, .1, [.3, .3, .3], 14); }
      break;
    }
    // ----- more seafront -----
    case 'yacht': {   // decks stacked like a superyacht: a curved prow, white ribbons of glass, a mast on top
      const back = hz * .62, tiers = 4; let ya = y0;
      for (let t = 0; t < tiers; t++) { const k = 1 - .16 * t, sh = F.scale(F.lens(0, 0, hx * .98, back, hz * .96, 16), k, k, 0, -back);
        const f0 = Math.round(A.floors * t / tiers), f1 = Math.round(A.floors * (t + 1) / tiers), yb = gy + A.shop + f1 * A.fh + (t === tiers - 1 ? .2 : 0);
        const w = vol(sh, ya, yb, { curved: true, shop: t ? 0 : A.shop }); solid(sh, ya, yb); bandBalconies(w, Math.max(1, f0), f1, 1.5, true, C_.white, true);
        if (t === tiers - 1) parapet(w, yb, 1.1, C_.white); ya = yb; }
      const q = P(b, 0, -back * .4); D.cyl(q[0], q[1], ya, ya + 12, .35, .12, C_.white, 8); D.dome(q[0], ya + 3.5, q[1], 1.4, C_.white, 1, 12, 5);
      break;
    }
    case 'casino': {   // a Riviera palace: a domed centre, two pavilions and a columned porch
      const main = F.rect(0, 0, hx * .42, hz), w = vol(main, y0, top); solid(main, y0, top); parapet(w, top, 1.1, [.96, .92, .84]);
      for (const e of [-1, 1]) { const sh = F.rect(e * hx * .71, -hz * .08, hx * .29, hz * .9), yb = top - A.fh * .45, ww = vol(sh, y0, yb); solid(sh, y0, yb); parapet(ww, yb, 1.1, [.96, .92, .84]);
        const q = P(b, e * hx * .78, hz * .72); D.cyl(q[0], q[1], yb, yb + 3, 2, 2, wallC, 16); D.dome(q[0], yb + 3, q[1], 2.2, [.42, .6, .55], 1.4); D.cyl(q[0], q[1], yb + 6, yb + 7.6, .12, .02, C_.iron, 6); }
      const c = P(b, 0, -hz * .1), R2 = Math.min(hx * .36, hz * .7); D.cyl(c[0], c[1], top, top + 3.2, R2, R2, wallC, 28); D.dome(c[0], top + 3.2, c[1], R2 * 1.02, [.42, .6, .55], .95, 28, 9);
      D.cyl(c[0], c[1], top + 3.2 + R2 * .95, top + 5.4 + R2 * .95, 1, .8, wallC, 12);
      for (let k = 0; k < 6; k++) { const q = P(b, -hx * .36 + k * hx * .72 / 5, hz + 2.4); D.cyl(q[0], q[1], gy - .2, gy + A.fh * 1.6, .38, .34, [.97, .95, .9], 12, false); }
      D.add(b, 0, gy + A.fh * 1.6 + .35, hz + 1.3, hx * .9, .7, 3, [.97, .95, .9]);
      const pp = (a, c2, y) => { const z = P(b, a, c2); return [z[0], y, z[1]]; }, yP = gy + A.fh * 1.6 + .7;
      D.tri([pp(-hx * .45, hz + 2.7, yP), pp(hx * .45, hz + 2.7, yP), pp(0, hz + 2.7, yP + 2.6)], [b.nx, .2, b.nz], [.97, .95, .9]);
      break;
    }
    // ----- more old port -----
    case 'warehouse': {   // a brick dock warehouse: tall arched openings, a gable and a hoist beam
      const sh = F.rect(0, 0, hx, hz), w = vol(sh, y0, top); solid(sh, y0, top); void w;
      gableRoof(Rr, D, b, 0, 0, hx, hz, top, wallC);
      D.add(b, 0, top - .6, hz + .9, .3, .3, 1.8, C_.wood); D.add(b, 0, gy + 4.6, hz + 1.1, hx * 1.6, .25, 2.2, [.3, .3, .3]);
      break;
    }
    case 'chapel': {   // a small stone church with a bell tower
      const sh = F.rect(0, -1, hx * .78, hz - 1), w = vol(sh, y0, top, { blankSides: true }); solid(sh, y0, top); void w;
      gableRoof(Rr, D, b, 0, -1, hx * .78, hz - 1, top, wallC);
      const ta = (rng() < .5 ? -1 : 1) * (hx - 2.2), tsh = F.rect(ta, hz - 2.4, 2.2, 2.2), tt = top + 9; vol(tsh, y0, tt, { win: 1, shop: 0 }); solid(tsh, y0, tt);
      D.add(b, ta, tt + .2, hz - 2.4, 5, .4, 5, wallC.map(v => v * .95)); hipRoof(Rr, b, ta, hz - 2.4, 2.4, 2.4, tt + .4, .3);
      const cq = P(b, ta, hz - 2.4); D.cyl(cq[0], cq[1], tt + 4.2, tt + 5.8, .07, .07, C_.iron, 6);
      break;
    }
    // ----- Beirut -----
    case 'levantine': {
      const sh = F.rect(0, 0, hx, hz), w = vol(sh, y0, top); solid(sh, y0, top);
      windowBalconies(w, 1, A.floors, 'iron');
      if (A.roof === 'hip') { const t = tile(0, 0, hx, hz, top); if (rng() < .6) D.add(b, hx * .4, top + (t - top) * .6, 0, .7, (t - top) * 1.1, .7, wallC); }
      else { parapet(w, top, .9); D.add(b, 0, top - .25, 0, hx * 2 + .6, .5, hz * 2 + .6, wallC); roofPlant(sh, top, 2); }
      D.add(b, 0, gy + 2.95, hz + .6, 2.6, .14, 1.2, [.8, .76, .68]);
      break;
    }
    case 'modernist': {   // 60s Beirut: rounded slab on pilotis, balconies wrapping the curves
      const r = Math.min(hx, hz) * .45, sh = F.roundRect(0, 0, hx, hz, r, 5), lift = gy + 3.6;
      if (A.pilotis && !A.shop) {
        const core = F.roundRect(0, -hz * .15, hx * .55, hz * .5, r * .5, 3); vol(core, y0, lift, { win: 5, tint: [.9, .9, .88] }); solid(core, y0, lift);
        const w = vol(sh, lift, top, { shop: 0 }); solid(sh, lift, top);
        for (const e of [-1, 1]) for (let a = -hx + 2.5; a <= hx - 2.5; a += 5) { const q = P(b, a, e * (hz - 1.3)); D.cyl(q[0], q[1], gy - .5, lift, .32, .32, [.88, .88, .86], 10, false); }
        bandBalconies(w, 2, A.floors, 1.6, false, wallC); parapet(w, top, .9);
      } else { const w = vol(sh, y0, top); solid(sh, y0, top); bandBalconies(w, 1, A.floors, 1.6, rng() < .4, wallC); parapet(w, top, .9); }
      roofPlant(sh, top, 3);
      break;
    }
    case 'oriel': {   // a stone house with wooden mashrabiya bay windows
      const sh = F.rect(0, 0, hx, hz), w = vol(sh, y0, top); solid(sh, y0, top);
      const n = hx > 9 ? 2 : 1;
      for (let k = 0; k < n; k++) { const a = n === 1 ? 0 : (k ? 1 : -1) * hx * .45, ob = F.rect(a, hz + .55, 1.7, .55); vol(ob, gy + A.shop + A.fh * 1 - .3, top - A.fh * .35, { wall: WALL.oak, win: 11, tint: [.78, .62, .45], shop: 0 }); }
      if (A.roof === 'hip') tile(0, 0, hx, hz, top); else { parapet(w, top, .9); roofPlant(sh, top, 2); }
      D.add(b, 0, top - .25, 0, hx * 2 + .6, .5, hz * 2 + .6, wallC.map(c => c * .96));
      break;
    }
    // ----- Barcelona -----
    case 'eixample': {   // chamfered block, iron balconies at every window, a mansard and sometimes a domed corner turret
      const k = Math.min(hx, hz) * .32, sh = F.chamfer(0, 0, hx, hz, k), body = top - A.fh, w = vol(sh, y0, body); solid(sh, y0, top);
      D.add(b, 0, body + .15, 0, hx * 2 + .5, .3, hz * 2 + .5, wallC.map(c => c * 1.02));
      fru(sh, F.inset(sh, 1.7), body + .3, top + .3, { wall: WALL.concrete, win: 9, tint: [.34, .37, .43], fh: A.fh });
      windowBalconies(w, 1, A.floors - 1, A.floors > 5 && rng() < .5 ? 'french' : 'iron');
      if (A.turret) { const corner = P(b, hx - k * .5, hz - k * .5); D.cyl(corner[0], corner[1], gy + A.shop + A.fh, top + 1.5, 2.6, 2.6, wallC, 18); D.dome(corner[0], top + 1.5, corner[1], 2.7, [.42, .47, .5], 1.3); D.cyl(corner[0], corner[1], top + 4.8, top + 6.3, .12, .02, C_.iron, 6); }
      break;
    }
    case 'modernisme': {   // Gaudi-ish: a rippling front, round or arched windows, mosaic chimneys
      const sh = F.wave(0, 0, hx, hz, 1.1 + rng() * .6, Math.max(2, Math.round(hx / 5))), w = vol(sh, y0, top, { curved: true }); solid(sh, y0, top);
      windowBalconies(w, 1, A.floors, 'iron');
      const sh2 = F.wave(0, -1.2, hx * .8, hz * .7, .9, Math.max(2, Math.round(hx / 6))); vol(sh2, top, top + A.fh * .9, { curved: true, shop: 0 });
      for (let k = 0; k < 4 + Math.floor(rng() * 4); k++) { const q = P(b, (rng() - .5) * hx * 1.4, (rng() - .5) * hz * 1.1), y = top + A.fh * .9, col = pick([[.85, .3, .2], [.2, .5, .7], [.9, .75, .3], [.3, .6, .4], [.95, .95, .9]]);
        D.cyl(q[0], q[1], y, y + 2.2, .5, .38, col, 10); D.dome(q[0], y + 2.2, q[1], .55, col.map(c => c * .9), 1.5, 10, 4); }
      break;
    }
    case 'glasscurve': { const sh = F.ellipse(0, 0, hx * .98, hz * .9, 26), w = vol(sh, y0, top, { curved: true }); solid(sh, y0, top); parapet(w, top, 1.1, C_.dark); roofPlant(F.rect(0, 0, hx * .5, hz * .5), top, 3); break; }
    // ----- seafront -----
    case 'belle': {   // Belle Epoque palace: mansard, cupolas on the corners, iron balconies
      const k = Math.min(hx, hz) * .18, sh = F.chamfer(0, 0, hx, hz, k), body = top - A.fh, w = vol(sh, y0, body); solid(sh, y0, top);
      D.add(b, 0, body + .2, 0, hx * 2 + .7, .4, hz * 2 + .7, [.95, .93, .88]);
      fru(sh, F.inset(sh, 1.9), body + .4, top + .6, { wall: WALL.concrete, win: 9, tint: [.4, .45, .5], fh: A.fh });
      windowBalconies(w, 1, A.floors - 1, 'iron');
      for (const sa of [-1, 1]) { const q = P(b, sa * (hx - k * .6), hz - k * .6); D.cyl(q[0], q[1], body, top + 3, 2.2, 2.2, wallC, 16); D.dome(q[0], top + 3, q[1], 2.4, [.5, .56, .58], 1.5); D.cyl(q[0], q[1], top + 6.5, top + 8, .1, .02, C_.iron, 6); }
      break;
    }
    case 'crescent': {   // a hotel bent towards the sea, wrapped in glass balconies
      const sh = F.crescent(0, 0, hx, hz, .55 + rng() * .2, 14), w = toW(b, sh); prism(G, b, w, y0, top, gy, A, { curved: true, strip: 15 }); solid(sh, y0, top);
      bandBalconies(w, 1, A.floors, 1.9, true, C_.white, true);
      D.add(b, 0, top + .2, F.bbox(sh)[1], hx * 1.2, .4, 6, C_.green, 16);
      break;
    }
    case 'terraced': {
      const steps = 3; let ya = y0, cz = 0, sz = hz;
      for (let s = 0; s < steps; s++) { const yb = gy + Math.round(A.floors * (s + 1) / steps) * A.fh + (s === steps - 1 ? .2 : 0), sh = F.roundRect(0, cz, hx, sz, Math.min(hx, sz) * .3, 4);
        const w = vol(sh, ya, yb, { shop: s === 0 ? A.shop : 0 }); solid(sh, ya, yb);
        const f0 = Math.max(1, Math.round((ya - gy) / A.fh)), f1 = Math.round((yb - gy) / A.fh); bandBalconies(w, f0, f1, 1.7, true, C_.white, true);
        if (s < steps - 1) D.add(b, 0, yb + .05, cz + sz * .6, hx * 1.6, .1, sz * .5, C_.green, 16);
        ya = yb; const cut = sz * .3; cz -= cut / 2; sz -= cut / 2; }
      break;
    }
    // ----- old port -----
    case 'row': {   // narrow and tall, faded colours, shutters, a gable or a flat roof
      const sh = F.rect(0, 0, hx, hz), w = vol(sh, y0, top); solid(sh, y0, top);
      if (A.balcony) windowBalconies(w, 1, A.floors, 'iron');
      if (A.bayWin && A.floors > 2 && hx > 2.8) vol(F.rect(0, hz + .5, Math.min(1.6, hx * .45), .5), gy + A.shop + A.fh - .2, top - A.fh * .6, { wall: WALL.oak, win: 5, tint: [.8, .66, .5], shop: 0 });
      if (A.roof === 'gable') gableRoof(Rr, D, b, 0, 0, hx, hz, top, wallC);
      else if (A.roof === 'mansard') { D.add(b, 0, top + .15, 0, hx * 2 + .4, .3, hz * 2 + .4, wallC.map(c => c * 1.04)); fru(sh, F.inset(sh, Math.min(1.3, hx * .3)), top + .3, top + A.fh, { wall: WALL.concrete, win: 9, tint: [.36, .38, .44] }); }
      else { parapet(w, top, .8); if (A.cornice) D.add(b, 0, top - .2, 0, hx * 2 + .5, .4, hz * 2 + .5, wallC.map(c => c * 1.05));
        if (A.roof === 'terrace') { for (const e of [-1, 1]) for (const f of [-1, 1]) D.add(b, e * (hx - .5), top + 1.2, f * (hz * .5), .12, 2.4, .12, C_.wood); for (let a = -hx + .5; a <= hx - .5; a += .7) D.add(b, a, top + 2.45, 0, .08, .1, hz + .3, C_.wood); D.add(b, -hx * .4, top + .35, hz * .3, .9, .7, .9, C_.green); } }
      break;
    }
    case 'alexdeco': {   // Alexandria Art Deco: rounded corners, a stack of bay windows, a stepped top
      const r = Math.min(hx, hz) * .42, sh = F.roundRect(0, 0, hx, hz, r, 5), body = top - A.fh, w = vol(sh, y0, body, { curved: true }); solid(sh, y0, top);
      const ob = F.roundRect(0, hz + .7, Math.min(3, hx * .3), .7, .6, 3); vol(ob, gy + A.shop + A.fh - .2, body - .3, { win: 5, tint: wallC, shop: 0 });
      for (let f = 1; f < A.floors - 1; f++) D.add(b, 0, gy + A.shop + f * A.fh, 0, hx * 2 + .25, .16, hz * 2 + .25, wallC.map(c => c * 1.04), 63 - 16 - 32);
      const tp = F.roundRect(0, -hz * .1, hx * .8, hz * .75, r * .7, 4), wt = vol(tp, body, top, { win: 10, shop: 0 }); parapet(wt, top, .8); parapet(w, body, .9);
      break;
    }
    // ----- hills -----
    case 'villaMed': case 'villaStone': {
      const L = rng() < .4, sh = F.rect(0, 0, hx, hz), w = vol(sh, y0, top); solid(sh, y0, top); tile(0, 0, hx, hz, top);
      if (L) { const wsh = F.rect(hx * .55, hz + 4, hx * .45, 4), ww = vol(wsh, y0, gy + A.fh + .2, { blankSides: true }); tile(hx * .55, hz + 4, hx * .45, 4, gy + A.fh + .2); void ww; }
      if (A.key === 'villaMed') { for (let a = -hx + 2; a <= hx - 2; a += 3.2) { const q = P(b, a, hz + 2.6); D.cyl(q[0], q[1], gy, gy + 3, .22, .22, [.95, .94, .9], 8, false); } D.add(b, 0, gy + 3.1, hz + 1.4, hx * 2, .25, 2.8, [.95, .94, .9]); }
      D.add(b, 0, gy + .1, hz + 6, hx * 1.4, .2, 6, [.82, .78, .7], 16); void w;
      if (rng() < .5) { D.add(b, -hx * .2, gy + .02, hz + 9, 8, .1, 4, [.2, .55, .7], 16); }   // a pool
      break;
    }
    case 'villaCube': {
      const y1 = gy + A.fh + .1, sh = F.rect(0, 0, hx, hz); vol(sh, y0, y1); solid(sh, y0, y1);
      const ox = (rng() < .5 ? -1 : 1) * hx * .25, up = F.rect(ox, hz * .25, hx * .8, hz * .75); const w = vol(up, y1, y1 + A.fh, { wall: WALL.oak, tint: [1, 1, 1], shop: 0 }); solid(up, y1, y1 + A.fh); parapet(w, y1 + A.fh, .5);
      D.add(b, -hx * .2, gy + .02, hz + 7, 9, .1, 4, [.2, .55, .7], 16);
      break;
    }
    case 'mansion': {   // a U around a courtyard, with a small tower
      const wing = hz * .45;
      for (const [cx, cz, sx, sz] of [[0, -hz + wing, hx, wing], [-hx + wing * .8, hz * .2, wing * .8, hz * .8], [hx - wing * .8, hz * .2, wing * .8, hz * .8]]) { const sh = F.rect(cx, cz, sx, sz); vol(sh, y0, top, { blankSides: true }); solid(sh, y0, top); tile(cx, cz, sx, sz, top); }
      const tq = P(b, -hx + wing * .8, hz); D.add(b, -hx + wing * .8, top + 2, hz * .7, 4, 4, 4, wallC); hipRoof(Rr, b, -hx + wing * .8, hz * .7, 2, 2, top + 4); void tq;
      D.add(b, 0, gy + .08, 0, hx * 1.1, .16, hz * .9, [.82, .78, .7], 16);
      break;
    }
    // ===== 20 more designs =====
    // ----- downtown -----
    case 'diagrid': {   // a bullet-shaped tower in a diagonal steel grid, swelling then tapering to a glass cap
      const R = Math.min(hx, hz) * .96, N = 8, ring = r => F.ellipse(0, 0, r, r, 20), y1 = gy + A.shop, H = top - y1;
      const rad = t => t < .55 ? R * (.86 + .16 * Math.sin(t / .55 * Math.PI / 2)) : R * 1.02 * Math.cos((t - .55) / .45 * Math.PI * .42);
      vol(ring(rad(0) * .96), y0, y1, { win: 5, curved: true });
      for (let k = 0; k < N; k++) fru(ring(rad(k / N)), ring(rad((k + 1) / N)), y1 + H * k / N, y1 + H * (k + 1) / N, { cap: k === N - 1 });
      solid(ring(R * .9), y0, top);
      const c = P(b, 0, 0), rt = rad(1); Gl.dome(c[0], top - .05, c[1], rt * 1.05, C_.glassRail, 1.1, 14, 5); D.cyl(c[0], c[1], top + rt, top + rt + 9, .25, .05, C_.metal, 6);
      if (A.neon) { const w = toW(b, ring(rad(.55) + .3)); neonRing(w, y1 + H * .55, pick(NEON)); }
      break;
    }
    case 'skygarden': {   // stacked glass blocks with an open, planted sky garden every nine floors
      const sh = F.chamfer(0, 0, hx * .9, hz * .9, Math.min(hx, hz) * .14), coreS = F.rect(0, 0, hx * .32, hz * .32), per = 9;
      let f = 0, ya = y0;
      while (f < A.floors) {
        const f1 = Math.min(A.floors, f + per), yb = gy + A.shop + f1 * A.fh + (f1 === A.floors ? .2 : 0);
        const w = vol(sh, ya, yb, { shop: f ? 0 : A.shop }); if (f) D.add(b, 0, ya - .2, 0, hx * 1.8, .4, hz * 1.8, [.7, .7, .7]);
        f = f1; if (f >= A.floors) { parapet(w, yb, 1, [.7, .72, .74]); roofPlant(sh, yb, 4); break; }
        const yg = yb, yc = yb + A.fh;   // the garden floor: a core, columns at the corners, lawn and small trees behind a glass rail
        vol(coreS, yg, yc, { win: 5, shop: 0, tint: [.9, .9, .88] });
        D.add(b, 0, yg + .06, 0, hx * 1.76, .12, hz * 1.76, C_.green, 16);
        for (const [sa, sc] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = P(b, sa * hx * .78, sc * hz * .78); D.cyl(q[0], q[1], yg, yc, .45, .45, [.75, .76, .77], 10, false);
          CITY_TREES.broad.push([...(p => [p[0], yg + .1, p[1]])(P(b, sa * hx * .5, sc * hz * .45)), .35]); }
        const wr = toW(b, sh), cr = wr.reduce((s2, p) => [s2[0] + p[0] / wr.length, s2[1] + p[1] / wr.length], [0, 0]);
        for (let i = 0; i < wr.length; i++) Gl.edge(wr[i], wr[(i + 1) % wr.length], cr, yg + .6, 1.1, .05, -.1, C_.glassRail, 63, 0);
        ya = yc; f++;
      }
      solid(sh, y0, top);
      break;
    }
    case 'needle': {   // a glass podium, one slim round shaft, and an observation disc near the top
      const podTop = gy + A.shop + 3 * A.fh, pod = F.roundRect(0, 0, hx * .95, hz * .95, Math.min(hx, hz) * .3, 4);
      const pw = vol(pod, y0, podTop, { win: 5, tint: [.9, .9, .88], curved: true }); solid(pod, y0, podTop); parapet(pw, podTop, .9, [.85, .85, .83]);
      const rs = Math.min(hx, hz) * .3, shaft = F.ellipse(0, 0, rs, rs, 18); vol(shaft, podTop, top, { curved: true, shop: 0 }); solid(shaft, podTop, top);
      const c = P(b, 0, 0), rd = Math.min(rs * 2.3, Math.min(hx, hz) * .95);
      D.cyl(c[0], c[1], top, top + .9, rs * 1.05, rd, [.88, .88, .87], 24);
      vol(F.ellipse(0, 0, rd, rd, 28), top + .9, top + .9 + 2 * A.fh, { win: 4, curved: true, shop: 0 });
      D.cyl(c[0], c[1], top + .9 + 2 * A.fh, top + 1.6 + 2 * A.fh, rd + .3, rd * .6, [.88, .88, .87], 24);
      D.cyl(c[0], c[1], top + 1.6 + 2 * A.fh, top + 26, .5, .08, C_.metal, 8);
      if (A.neon) neonRing(toW(b, F.ellipse(0, 0, rd + .25, rd + .25, 28)), top + .9, pick(NEON));
      break;
    }
    case 'blades': {   // three slim slabs of different heights shoulder to shoulder, each with its own crown
      const n = 3, wB = hx * 2 / n, hs = [.62, 1, .8].sort(() => rng() - .5);
      for (let i = 0; i < n; i++) {
        const a = -hx + (i + .5) * wB, dz = hz * (.72 + .28 * rng()), sh = F.rect(a, (rng() - .5) * (hz - dz), wB / 2 - .35, dz);
        const yb = gy + A.shop + Math.max(6, Math.round(A.floors * hs[i])) * A.fh + .2, w = vol(sh, y0, yb); solid(sh, y0, yb);
        parapet(w, yb, 2.2, [.36, .4, .44]); D.add(b, a, yb + 4, (sh[0][1] + sh[2][1]) / 2, .4, 8, .4, C_.metal);
      }
      break;
    }
    // ----- Beirut -----
    case 'souk': {   // an old khan: arcaded sandstone, a roof of small domes
      const sh = F.rect(0, -1.6, hx, hz - 1.6), w = vol(sh, y0, top); solid(sh, y0, top); parapet(w, top, .6, wallC.map(c => c * .96));
      const sand = [.8, .7, .54], n = Math.max(2, Math.round(hx * 2 / 3.6));
      for (let k = 0; k <= n; k++) { const a = -hx + .4 + k * (hx * 2 - .8) / n; D.add(b, a, gy + 1.7, hz - .5, .6, 3.6, .6, sand); }
      D.add(b, 0, gy + 3.9, hz - 1.6, hx * 2 + .2, .8, 3.3, sand);
      for (let k = 0; k < 6; k++) D.add(b, 0, gy + 3.55 + k * .14, hz - .02, hx * 2 + .22, .07, .06, k % 2 ? [.3, .28, .26] : sand, 63 - 48);
      for (let a = -hx + 2.6; a <= hx - 2.4; a += 5) for (let c = -hz + 2.6; c <= hz - 4.6; c += 5) { const q = P(b, a, c); D.cyl(q[0], q[1], top, top + .7, 1.6, 1.6, sand, 12); D.dome(q[0], top + .7, q[1], 1.65, [.84, .78, .66], .8, 12, 4); }
      break;
    }
    case 'awning': {   // a Beirut apartment block: deep balconies, striped awnings at every height, tanks on the roof
      const sh = F.rect(0, -.6, hx, hz - .6), w = vol(sh, y0, top); solid(sh, y0, top); parapet(w, top, .9);
      bandBalconies(w, 1, A.floors, 1.4, false, wallC, true);
      const cols = [[.78, .26, .18], [.22, .44, .34], [.86, .72, .32], [.26, .38, .6], [.9, .9, .86]], nb = Math.max(1, Math.floor(hx * 2 / A.bay)), fc = hz - 1.2;
      for (let f = 1; f < A.floors; f++) for (let k = 0; k < nb; k++) { if (rng() < .4) continue;
        const a = -hx + (k + .5) * hx * 2 / nb, y = gy + A.shop + (f + 1) * A.fh - .25, drop = .6 + rng() * 1.1, col = cols[(k * 7 + f * 3 + Math.floor(b.seed)) % cols.length];
        const p1 = P(b, a - A.bay * .45, fc + .05), p2 = P(b, a + A.bay * .45, fc + .05), p3 = P(b, a + A.bay * .45, fc + 1.3), p4 = P(b, a - A.bay * .45, fc + 1.3);
        D.tri([[p1[0], y, p1[1]], [p2[0], y, p2[1]], [p3[0], y - drop, p3[1]], [p4[0], y - drop, p4[1]]], [b.nx * .5, .85, b.nz * .5], col);
        if (rng() < .35) D.add(b, a + A.bay * .3, y - A.fh + 1.9, fc + .35, .8, .55, .5, C_.ac); }
      for (let k = 0; k < 3; k++) { const q = P(b, (rng() - .5) * hx * 1.4, (rng() - .5) * hz); D.cyl(q[0], q[1], top, top + 1.4, .7, .7, rng() < .5 ? [.2, .3, .5] : C_.tank, 10); }
      roofPlant(sh, top, 2);
      break;
    }
    case 'liwan': {   // a Damascene house: blank stone, black-and-white striped courses, a lattice bay, a roof pergola and a small dome
      const sh = F.rect(0, 0, hx, hz), w = vol(sh, y0, top); solid(sh, y0, top); parapet(w, top, .8);
      for (let k = 0; k < 8; k++) D.add(b, 0, gy + .25 + k * .42, 0, hx * 2 + .06, .21, hz * 2 + .06, k % 2 ? [.22, .21, .2] : [.95, .9, .8], 15);
      const ob = F.rect(hx * .2, hz + .55, Math.min(2, hx * .3), .55); vol(ob, gy + A.fh - .1, top - .5, { wall: WALL.oak, win: 11, tint: [.74, .58, .42], shop: 0 });
      const pa = -hx * .35, pc = -hz * .2, ps = Math.min(hx, hz) * .4;
      for (const [sa, sc] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = P(b, pa + sa * ps, pc + sc * ps); D.cyl(q[0], q[1], top, top + 2.6, .1, .1, C_.wood, 6, false); }
      for (let k = -3; k <= 3; k++) D.add(b, pa + k * ps / 3.2, top + 2.65, pc, .1, .12, ps * 2.2, C_.wood);
      const dq = P(b, hx * .55, -hz * .5); D.cyl(dq[0], dq[1], top, top + 1.2, 1.7, 1.7, wallC, 12); D.dome(dq[0], top + 1.2, dq[1], 1.75, [.86, .82, .74], 1, 12, 5);
      break;
    }
    case 'terraces': {   // floor plates sliding in and out, each one a garden terrace with trees
      const ph = b.seed;
      for (let f = 0; f < A.floors; f++) {
        const sa = Math.sin(f * 1.7 + ph) * hx * .14, sc = Math.cos(f * 1.15 + ph) * hz * .12, ya = f ? gy + A.shop + f * A.fh : y0, yb = gy + A.shop + (f + 1) * A.fh;
        vol(F.rect(sa * .4, sc * .4, hx * .78, hz * .78), ya, yb, { shop: 0, cap: f === A.floors - 1 });
        D.add(b, sa, yb + .2, sc, hx * 2 * .96, .4, hz * 2 * .9, [.92, .92, .9]);
        if (f < A.floors - 1) { D.add(b, sa, yb + .75, sc + hz * .9 - .4, hx * 1.9, .7, .6, [.6, .58, .55]); D.add(b, sa, yb + 1.11, sc + hz * .9 - .4, hx * 1.86, .04, .5, C_.green, 16);
          if (f % 2 === 0) CITY_TREES.broad.push([...(q => [q[0], yb + .4, q[1]])(P(b, sa + (rng() - .5) * hx * 1.4, sc + hz * .62)), .32 + rng() * .12]); }
      }
      solid(F.rect(0, 0, hx * .78, hz * .78), y0, top);
      break;
    }
    // ----- Barcelona -----
    case 'gothic': {   // Gothic Quarter: sandstone, buttress pilasters, iron balconies, a crenellated top
      const sh = F.rect(0, 0, hx, hz), w = vol(sh, y0, top); solid(sh, y0, top);
      const stoneC = wallC.map((c, i) => c * [.62, .52, .4][i]), n = Math.max(1, Math.round(hx * 2 / (A.bay * 2)));
      windowBalconies(w, 1, A.floors, 'iron');
      for (let k = 0; k <= n; k++) { const a = -hx + k * hx * 2 / n; D.add(b, a, (gy + top) / 2, hz + .22, .7, top - gy, .45, stoneC); }
      D.add(b, 0, top - .2, 0, hx * 2 + .5, .4, hz * 2 + .5, stoneC);
      const merlon = (A2, B2) => { const len = Math.hypot(B2[0] - A2[0], B2[1] - A2[1]), m = Math.max(2, Math.round(len / 1.4)); for (let k = 0; k < m; k += 2) { const t = (k + .5) / m, q = [A2[0] + (B2[0] - A2[0]) * t, A2[1] + (B2[1] - A2[1]) * t]; D.add({ x: q[0], z: q[1], tx: b.tx, tz: b.tz, nx: b.nx, nz: b.nz }, 0, top + .55, 0, .7, 1.1, .7, stoneC); } };
      merlon(P(b, -hx, hz), P(b, hx, hz)); merlon(P(b, -hx, -hz), P(b, hx, -hz)); merlon(P(b, -hx, -hz), P(b, -hx, hz)); merlon(P(b, hx, -hz), P(b, hx, hz));
      break;
    }
    case 'walden': {   // a terracotta block of stacked round balcony towers and porthole windows
      const sh = F.roundRect(0, -.8, hx, hz - .8, Math.min(hx, hz) * .2, 3), w = vol(sh, y0, top, { curved: true }); solid(sh, y0, top); parapet(w, top, 1, wallC.map(c => c * .9));
      const fc = hz - 1.6, n = Math.max(1, Math.floor(hx * 2 / 6.5)), lite = wallC.map(c => Math.min(1, c * 1.18));
      for (let k = 0; k < n; k++) { const a = -hx + (k + .5) * hx * 2 / n, f0 = 1 + (k % 2) * 2, f1 = A.floors - (k % 3);
        vol(F.ellipse(a, fc, 2.1, 1.5, 14), gy + A.shop + f0 * A.fh - .1, gy + A.shop + f1 * A.fh, { win: 2, shop: 0, tint: lite, curved: true });
        for (let f = f0; f <= f1; f++) { const q = P(b, a, fc); D.cyl(q[0], q[1], gy + A.shop + f * A.fh - .1, gy + A.shop + f * A.fh + .1, 2.25, 2.25, [.95, .93, .9], 14); } }
      for (let k = 0; k < 4; k++) { const q = P(b, (rng() - .5) * hx * 1.4, (rng() - .5) * hz * 1.2); D.cyl(q[0], q[1], top, top + 1.8, 1, 1, lite, 12); D.dome(q[0], top + 1.8, q[1], 1.02, [.2, .45, .6], .6, 12, 4); }
      break;
    }
    case 'greenbal': {   // timber flats behind glass balconies spilling with plants, wooden fins up the front
      const sh = F.rect(0, -.9, hx, hz - .9), w = vol(sh, y0, top); solid(sh, y0, top); parapet(w, top, .6, [.4, .3, .2]);
      bandBalconies(w, 1, A.floors, 1.5, true, [.86, .85, .82], true);
      const fc = hz - 1.8, nb = Math.max(1, Math.round(hx * 2 / A.bay));
      for (let f = 1; f < A.floors; f++) { const y = gy + A.shop + f * A.fh; for (let k = 0; k < nb; k++) { if (rng() < .35) continue; const a = -hx + (k + .5) * hx * 2 / nb;
        D.add(b, a, y + .45, fc + 1.1, A.bay * .7, .55, .5, [.36, .3, .24]); D.add(b, a, y + .78, fc + 1.1, A.bay * .74, .3 + rng() * .4, .62, rng() < .5 ? C_.green : [.32, .48, .22], 63 - 32);
        if (rng() < .18) CITY_TREES.broad.push([...(q => [q[0], y + .3, q[1]])(P(b, a, fc + 1)), .22]); } }
      for (let k = 0; k <= nb; k++) D.add(b, -hx + k * hx * 2 / nb, (gy + A.shop + top) / 2, fc + .2, .14, top - gy - A.shop, .55, C_.wood);
      D.add(b, 0, top + .1, -.9, hx * 1.8, .12, (hz - .9) * 1.8, C_.green, 16);
      for (let k = 0; k < 3; k++) CITY_TREES.broad.push([...(q => [q[0], top + .1, q[1]])(P(b, (rng() - .5) * hx * 1.4, (rng() - .5) * hz)), .4]);
      break;
    }
    case 'wavyroof': {   // a market hall under a rippling roof of coloured tiles
      const sh = F.rect(0, 0, hx, hz), w = vol(sh, y0, top); solid(sh, y0, top + 2); void w;
      const pal = [[.15, .45, .3], [.9, .72, .2], [.85, .42, .15], [.75, .2, .15], [.2, .45, .65], [.55, .65, .25], [.95, .85, .55]];
      const L = hx + 1.4, Wd = hz + 1.4, nu = Math.max(6, Math.round(L * 2 / 1.6)), nv = Math.max(4, Math.round(Wd * 2 / 1.6));
      const hgt = (a, c) => top + 1.6 + 1.5 * Math.sin(a / L * Math.PI * 1.5 + b.seed) * Math.cos(c / Wd * Math.PI * .7) + .6 * Math.sin(c / Wd * 3 + a / L);
      const pt = (a, c) => { const q = P(b, a, c); return [q[0], hgt(a, c), q[1]]; };
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a0 = -L + i * 2 * L / nu, a1 = a0 + 2 * L / nu, c0 = -Wd + j * 2 * Wd / nv, c1 = c0 + 2 * Wd / nv;
        const p = [pt(a0, c0), pt(a1, c0), pt(a1, c1), pt(a0, c1)], e1 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]], e2 = [p[3][0] - p[1][0], p[3][1] - p[1][1], p[3][2] - p[1][2]];
        let nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const l = Math.hypot(...nn) || 1; nn = nn.map(v => v / l); if (nn[1] < 0) nn = nn.map(v => -v);
        D.tri(p, nn, pal[Math.floor(Math.abs(Math.sin(i * 12.9898 + j * 78.233 + b.seed) * 43758.5) % pal.length)]); }
      for (let a = -hx; a <= hx + .01; a += hx / 3) for (const e of [-1, 1]) { const q = P(b, a, e * hz); D.cyl(q[0], q[1], top, hgt(a, e * hz) - .1, .22, .16, [.85, .85, .83], 8, false); }
      break;
    }
    // ----- seafront -----
    case 'beachclub': {   // a low white pavilion under thin floating roofs, a wooden deck, a pool and parasols
      const s1 = F.rect(0, -hz * .3, hx * .8, hz * .62), y1 = gy + A.fh; vol(s1, y0, y1); solid(s1, y0, y1);
      const s2 = F.rect(-hx * .15, -hz * .4, hx * .55, hz * .5), y2 = y1 + A.fh; vol(s2, y1, y2, { shop: 0 }); solid(s2, y1, y2);
      D.add(b, 0, y1 + .15, -hz * .2, hx * 1.9, .3, hz * 1.5, [.97, .97, .96]); D.add(b, -hx * .1, y2 + .2, -hz * .35, hx * 1.4, .4, hz * 1.2, [.97, .97, .96]);
      for (const sa of [-1, 1]) for (const sc of [-1, 1]) { const q = P(b, sa * hx * .92, -hz * .2 + sc * hz * .7); D.cyl(q[0], q[1], gy, y1, .12, .12, [.9, .9, .9], 8, false); }
      D.add(b, 0, gy + .12, hz * .62, hx * 2, .24, hz * .76, C_.wood); D.add(b, hx * .3, gy + .26, hz * .6, hx * .9, .04, hz * .4, [.2, .58, .72], 16);
      for (let k = 0; k < 4; k++) { const a = -hx * .85 + k * hx * .35, q = P(b, a, hz * .8), col = k % 2 ? [.95, .95, .92] : [.2, .4, .6];
        D.cyl(q[0], q[1], gy + .24, gy + 2.5, .05, .05, C_.metal, 5, false); D.cyl(q[0], q[1], gy + 2.2, gy + 2.7, 1.5, .05, col, 10, false); }
      break;
    }
    case 'copperTop': {   // a Monaco residence: pale stone, iron balconies, a green copper mansard crown with a lantern
      const k = Math.min(hx, hz) * .22, sh = F.chamfer(0, 0, hx, hz, k), body = top - 2 * A.fh, w = vol(sh, y0, body); solid(sh, y0, top);
      windowBalconies(w, 1, A.floors - 2, 'french'); bandBalconies(w, 2, 3, .9, false, wallC.map(c => c * .95));
      D.add(b, 0, body + .25, 0, hx * 2 + .7, .5, hz * 2 + .7, wallC.map(c => c * .93));
      fru(sh, F.chamfer(0, -.4, hx - 2.2, hz - 2.2, Math.max(.5, k - 1.5)), body + .5, top + .6, { wall: WALL.concrete, tint: [.42, .62, .56], win: 9 });
      const c = P(b, 0, -.4), r = Math.min(hx, hz) * .3; D.cyl(c[0], c[1], top + .6, top + 3, r, r, wallC, 16); D.dome(c[0], top + 3, c[1], r * 1.05, [.42, .62, .56], 1.2, 16, 6);
      D.cyl(c[0], c[1], top + 3 + r * 1.2, top + 7 + r * 1.2, .14, .03, C_.iron, 6);
      break;
    }
    case 'rotunda': {   // a round Riviera hotel: a colonnade all round the ground floor, cornice, drum and a blue-green dome
      const R = Math.min(hx, hz) * .9, sh = F.ellipse(0, 0, R, R, 28), w = vol(sh, y0, top, { curved: true }); solid(sh, y0, top); void w;
      const c = P(b, 0, 0), white = [.97, .95, .9], nc = Math.round(R * 2 * Math.PI / 3);
      for (let k = 0; k < nc; k++) { const a = k / nc * Math.PI * 2, q = [c[0] + Math.cos(a) * (R + 1.8), c[1] + Math.sin(a) * (R + 1.8)]; D.cyl(q[0], q[1], gy - .2, gy + 5, .3, .26, white, 10, false); }
      D.cyl(c[0], c[1], gy + 5, gy + 5.9, R + 2.3, R + 2.3, white, 32); D.cyl(c[0], c[1], top - .1, top + .5, R + .5, R + .5, white, 32);
      vol(F.ellipse(0, 0, R * .66, R * .66, 20), top + .5, top + 3.4, { win: 9, shop: 0, curved: true });
      D.dome(c[0], top + 3.4, c[1], R * .68, [.36, .55, .55], .78, 24, 8); D.cyl(c[0], c[1], top + 3.4 + R * .5, top + 5.4 + R * .5, .9, .7, white, 10); D.dome(c[0], top + 5.4 + R * .5, c[1], .75, [.36, .55, .55], 1.3, 10, 4);
      break;
    }
    // ----- old port -----
    case 'haussmann': {   // a stone apartment house: long iron balconies on the 2nd and 5th floors, a zinc mansard with chimney stacks
      const sh = F.rect(0, 0, hx, hz), body = top - A.fh, w = vol(sh, y0, body); solid(sh, y0, top);
      windowBalconies(w, 1, A.floors - 1, 'french');
      for (const f of [2, A.floors - 2]) { if (f < 1) continue; const y = gy + A.shop + f * A.fh; D.add(b, 0, y + .08, hz + .45, hx * 2, .18, .9, wallC.map((c, i) => c * [.66, .6, .52][i])); D.add(b, 0, y + .62, hz + .87, hx * 2, .9, .05, C_.iron, 63 - 32); }
      D.add(b, 0, body + .3, 0, hx * 2 + .6, .6, hz * 2 + .6, wallC.map((c, i) => c * [.66, .6, .52][i]));
      fru(sh, F.rect(0, -.2, hx - .2, hz - 1.6), body + .6, top + .5, { wall: WALL.concrete, tint: [.4, .43, .47], win: 9 });
      for (const e of [-1, 1]) { D.add(b, e * (hx - .4), top + 1.4, -hz * .3, .7, 2.2, 1.8, wallC.map(c => c * .85)); for (let k = 0; k < 3; k++) D.add(b, e * (hx - .4), top + 2.7, -hz * .3 - .5 + k * .5, .22, .4, .22, [.6, .32, .24]); }
      break;
    }
    case 'stepgable': {   // a narrow brick house with a stepped gable to the street and a hoist beam at the top
      const sh = F.rect(0, 0, hx, hz), w = vol(sh, y0, top); solid(sh, y0, top); void w;
      const brickC = wallC.map((c, i) => c * [.62, .34, .27][i] * 1.25), white = [.95, .94, .9], steps = hx > 4 ? 4 : 3, gh = Math.max(3, hx * 1.25), stH = gh / steps; white[0] = .78; white[1] = .76; white[2] = .72;
      for (let k = 0; k < steps; k++) { const wk = hx * 2 * (1 - k / steps) - .1, y = top + k * stH; D.add(b, 0, y + stH / 2, hz - .2, wk, stH, .4, brickC); D.add(b, 0, y + stH + .06, hz - .2, wk + .1, .12, .5, white); }
      const pt = (a, c, y) => { const q = P(b, a, c); return [q[0], y, q[1]]; }, rt = top + gh - stH * .3, roofC = [.24, .23, .23];
      for (const e of [-1, 1]) D.tri([pt(e * (hx + .2), hz - .4, top), pt(e * (hx + .2), -hz - .3, top), pt(0, -hz - .3, rt), pt(0, hz - .4, rt)], [b.tx * e * .6, .8, b.tz * e * .6], roofC);
      D.tri([pt(-hx, -hz, top), pt(hx, -hz, top), pt(0, -hz, rt)], [-b.nx, 0, -b.nz], brickC);
      D.add(b, 0, top + gh - .6, hz + .4, .2, .2, 1.2, C_.wood);
      for (let f = 0; f < A.floors; f++) D.add(b, 0, gy + A.shop + f * A.fh + .05, hz + .04, hx * 2, .1, .1, white, 63 - 32);
      break;
    }
    case 'customs': {   // the harbour office: a long sandstone block with a hipped roof and a clock tower over the entrance
      const sh = F.rect(0, -1, hx, hz - 1), w = vol(sh, y0, top); solid(sh, y0, top); void w;
      tile(0, -1, hx, hz - 1, top);
      const ts = 2.6, tc = hz - 1.6, tt = top + 9, tsh = F.rect(0, tc, ts, ts); vol(tsh, y0, tt, { win: 1, shop: 0 }); solid(tsh, y0, tt);
      D.add(b, 0, tt + .2, tc, ts * 2 + .6, .4, ts * 2 + .6, wallC.map(c => c * .93));
      for (const [na, nc2] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const off = ts + .06, ya = tt - 2.4;
        const fr = na ? { x: P(b, na * off, tc)[0], z: P(b, na * off, tc)[1], tx: b.nx, tz: b.nz, nx: b.tx * na, nz: b.tz * na } : { x: P(b, 0, tc + nc2 * off)[0], z: P(b, 0, tc + nc2 * off)[1], tx: b.tx, tz: b.tz, nx: b.nx * nc2, nz: b.nz * nc2 };
        D.add(fr, 0, ya, 0, 2.6, 2.6, .12, [.96, .95, .9]); D.add(fr, 0, ya + .45, .08, .14, .95, .06, C_.iron); D.add(fr, .3, ya, .09, .7, .12, .06, C_.iron); }
      hipRoof(Rr, b, 0, tc, ts + .2, ts + .2, tt + .4, .3);
      const fq = P(b, 0, tc); D.cyl(fq[0], fq[1], tt + 3.5, tt + 8, .06, .05, C_.iron, 6); D.add(b, .7, tt + 7.4, tc, 1.3, .8, .04, [.8, .15, .15]);
      break;
    }
    // ----- hills -----
    case 'aframe': {   // a timber A-frame: steep dark roof to the ground, a glass gable, a deck in front
      const w2 = Math.min(hx, 5.5), d2 = hz * .9, ridge = gy + w2 * 1.7, pt = (a, c, y) => { const q = P(b, a, c); return [q[0], y, q[1]]; };
      vol(F.rect(0, 0, w2 - .3, d2), y0, gy + .7, { win: 0, wall: WALL.stone, tint: [.8, .78, .74] }); solid(F.rect(0, 0, w2, d2), y0, ridge);
      for (const e of [-1, 1]) D.tri([pt(e * (w2 + .4), d2 + .5, gy + .5), pt(e * (w2 + .4), -d2 - .3, gy + .5), pt(0, -d2 - .3, ridge + .3), pt(0, d2 + .5, ridge + .3)], [b.tx * e, .55, b.tz * e], [.17, .16, .15]);
      Gl.tri([pt(-w2 + .2, d2 + .2, gy + .7), pt(w2 - .2, d2 + .2, gy + .7), pt(0, d2 + .2, ridge - .2)], [b.nx, 0, b.nz], [.55, .62, .66]);
      D.tri([pt(-w2, -d2, gy + .6), pt(w2, -d2, gy + .6), pt(0, -d2, ridge)], [-b.nx, 0, -b.nz], [.6, .45, .3]);
      for (const y of [gy + 3.4, gy + 6.2]) { const hw = w2 * (1 - (y - gy) / (ridge - gy)); if (hw > .4) D.add(b, 0, y, d2 + .25, hw * 2, .14, .14, C_.wood); }
      D.add(b, 0, gy + .7, 0, .14, (ridge - gy) - .8, .14, C_.wood);
      D.add(b, 0, gy + .25, d2 + 2.5, w2 * 2.2, .25, 4, C_.wood);
      { const q = P(b, w2 * .4, -d2 * .4); D.cyl(q[0], q[1], ridge - 3, ridge + 1.2, .45, .45, [.45, .42, .4], 8); }
      break;
    }
    case 'adobe': {   // a pueblo house: stepped earth-coloured blocks, beam ends poking out, a round chimney
      const s1 = F.rect(0, 0, hx, hz * .9), y1 = gy + A.fh + .4, w1 = vol(s1, y0, y1); solid(s1, y0, y1);
      const ox = (rng() < .5 ? -1 : 1) * hx * .3, s2 = F.rect(ox, -hz * .25, hx * .6, hz * .6), y2 = y1 + A.fh, w2 = vol(s2, y1, y2, { shop: 0 }); solid(s2, y1, y2);
      const adC = wallC.map((c, i) => c * [.62, .5, .38][i]); parapet(w1, y1, .5, adC); parapet(w2, y2, .5, adC);
      for (const [cx, cz, sx, sz, y] of [[0, 0, hx, hz * .9, y1], [ox, -hz * .25, hx * .6, hz * .6, y2]]) for (let a = cx - sx + .8; a < cx + sx - .5; a += 1.5) D.add(b, a, y - .35, cz + sz + .3, .22, .22, .7, [.38, .26, .16]);
      { const q = P(b, ox + hx * .4, -hz * .45); D.cyl(q[0], q[1], y2, y2 + 1.6, .55, .45, wallC.map((c, i) => c * [.62, .5, .38][i]), 10); }
      for (let k = 0; k < 2; k++) D.add(b, -ox * .8 + (k - .5) * .6, (y1 + y2) / 2, hz * .9 + .7, .08, A.fh + 1.2, .08, C_.wood);
      D.add(b, 0, gy + .08, hz * .9 + 3, hx * 1.6, .16, 4.5, [.78, .66, .52], 16);
      break;
    }
  }
  // lived-in detail on ordinary walls: drainpipes down the corners, air-conditioning units under some windows,
  // and clutter on flat roofs, so blocks don't read as clean boxes
  if (mainV && !A.villa && A.kind !== 'core' && [0, 1, 2, 9].includes(A.win) && mainV.w.length <= 8 && mainV.yb - gy > 6) {
    const w = mainV.w, n = w.length, yt = mainV.yb, cx = w.reduce((a, p) => a + p[0], 0) / n, cz = w.reduce((a, p) => a + p[1], 0) / n;
    let bi = 0, bd = -2;
    for (let i = 0; i < n; i++) { const p = w[i], q = w[(i + 1) % n], mx = (p[0] + q[0]) / 2 - cx, mz = (p[1] + q[1]) / 2 - cz, l = Math.hypot(mx, mz) || 1, d = (mx * b.nx + mz * b.nz) / l; if (d > bd) { bd = d; bi = i; } }
    const p = w[bi], q = w[(bi + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]), tx = (q[0] - p[0]) / L, tz = (q[1] - p[1]) / L;
    let nx = tz, nz = -tx; if (((p[0] + q[0]) / 2 - cx) * nx + ((p[1] + q[1]) / 2 - cz) * nz < 0) { nx = -nx; nz = -nz; }
    const fr = { x: p[0], z: p[1], tx, tz, nx, nz }, pipe = [.34, .35, .36];
    if (L > 6) for (const e of [.32, L - .32]) if (rng() < .65) { const x = p[0] + tx * e + nx * .13, z = p[1] + tz * e + nz * .13;
      D.cyl(x, z, gy, yt - .15, .065, .065, pipe, 6, false); D.add({ x, z, tx, tz, nx, nz }, 0, yt - .2, -.06, .26, .14, .3, pipe); }
    const floors = Math.round((yt - gy - (A.shop || 0)) / A.fh), bays = Math.floor(L / (A.bay || 3)), lim = Math.min(10, Math.ceil(bays * floors * .14));
    for (let k = 0, put = 0; k < bays * floors && put < lim; k++) { if (rng() > .16) continue;
      const bay = k % bays, f = 1 + Math.floor(k / bays); if (f >= floors) continue;
      D.add(fr, (bay + .5) * L / bays, gy + (A.shop || 0) + f * A.fh + .45, .26, .82, .56, .48, C_.ac); put++; }
    if (!A.roof && Math.abs(yt - top) < .5) { const ex = Math.min(hx, hz) * .5;
      for (let k = 0; k < 2 + Math.floor(rng() * 3); k++) D.add({ x: cx, z: cz, tx: b.tx, tz: b.tz, nx: b.nx, nz: b.nz }, (rng() - .5) * ex * 2, yt + .35, (rng() - .5) * ex * 1.4, .7 + rng() * .8, .7, .6 + rng() * .5, rng() < .5 ? C_.ac : [.55, .56, .57]);
      if (rng() < .5) { const a = (rng() - .5) * ex, c2 = (rng() - .5) * ex; D.cyl(cx + b.tx * a + b.nx * c2, cz + b.tz * a + b.nz * c2, yt, yt + 1.3, .55, .55, C_.tank || [.85, .85, .82], 10); } }
  }
  // the street face at ground level: awnings over shops
  if (A.shop && A.kind !== 'core') {
    const fc = hz, y = gy + A.shop - 1.15, n = Math.floor(hx * 2 / 5.4);
    for (let k = 0; k < n; k++) { if (rng() < .5) continue; const a = -hx + (k + .5) * 5.4, col = pick([[.62, .14, .12], [.15, .32, .42], [.22, .38, .2], [.85, .82, .74], [.12, .12, .13]]);
      const p1 = P(b, a - 2.4, fc), p2 = P(b, a + 2.4, fc), p3 = P(b, a + 2.4, fc + 1.6), p4 = P(b, a - 2.4, fc + 1.6);
      D.tri([[p1[0], y, p1[1]], [p2[0], y, p2[1]], [p3[0], y - .7, p3[1]], [p4[0], y - .7, p4[1]]], [b.nx * .4, .9, b.nz * .4], col); }
  }
}
// ---------- squares, gardens and fountains: the open spaces between the buildings ----------
export const CITY_TREES = { broad: [], palm: [], pine: [] };
const PAVE = { core: [.72, .71, .69], beirut: [.8, .75, .66], barcelona: [.82, .76, .63], seafront: [.88, .85, .78], oldport: [.7, .66, .6] };
function buildPlaza(ch, b) {
  const D = ch.D, Gl = ch.Gl, Ne = ch.Ne, { hx, hz } = b, dist = b.district, style = b.A.style;
  const gy = Math.min(b.gHi, Math.max(b.gLo, heightAt(b.x, b.z))), base = b.gLo - .8, top = gy + .14;
  const pave = PAVE[dist] || PAVE.core, grass = [.3, .45, .22], wood = [.42, .3, .2], stone = [.78, .76, .72], water = [.16, .33, .42];
  const tree = (kind, a, c, s = 1) => { const q = P(b, a, c); CITY_TREES[kind].push([q[0], top + .05, q[1], s * (.9 + rng() * .2)]); };
  const turn = (ang, a, c) => { const q = P(b, a, c), ca = Math.cos(ang), sa = Math.sin(ang); const tx = b.tx * ca + b.nx * sa, tz = b.tz * ca + b.nz * sa; return { x: q[0], z: q[1], tx, tz, nx: -tz, nz: tx }; };
  const bench = (a, c, ang) => { const f = turn(ang, a, c); D.add(f, 0, top + .45, 0, 1.9, .08, .5, wood); D.add(f, 0, top + .78, -.24, 1.9, .42, .06, wood); for (const e of [-1, 1]) D.add(f, e * .8, top + .22, 0, .08, .45, .46, C_.iron, 63 - 48); };
  const lamp = (a, c) => { const q = P(b, a, c); D.cyl(q[0], q[1], top, top + 4.2, .09, .07, C_.iron, 6, false); D.add(b, a, top + 4.35, c, .5, .5, .5, C_.iron, 63); Ne.add(b, a, top + 4.05, c, .38, .4, .38, [1, .82, .55], 63); };
  const bed = (a, c, sa, sc, col = grass, h = .45) => { D.add(b, a, top + h / 2, c, sa, h, sc, stone, 63 - 32); D.add(b, a, top + h + .01, c, sa - .35, .02, sc - .35, col, 16); };
  const fountain = (a, c, R, tiers = 2) => { const q = P(b, a, c);
    D.cyl(q[0], q[1], top, top + .65, R, R, stone, 32, false); D.cyl(q[0], q[1], top + .65, top + .78, R + .15, R + .15, stone, 32, false); D.cyl(q[0], q[1], top, top + .5, R - .3, R - .3, water, 32, true);
    let y = top + .5, r = R * .45; for (let k = 0; k < tiers; k++) { D.cyl(q[0], q[1], y, y + 1.4, .35, .3, stone, 10, false); y += 1.4; D.cyl(q[0], q[1], y, y + .3, r * .8, r, stone, 18, true); D.cyl(q[0], q[1], y + .3, y + .32, r - .15, r - .15, water, 18, true); r *= .55; y += .3; }
    Gl.cyl(q[0], q[1], top + .5, y + 1.6, R * .5, .12, [.8, .9, .95], 16, false);
    addSolidBox(q[0], q[1], R * .75, R * .75, b.tx, b.tz, top - 1, top + .8); };
  // the paved ground, poured over the slope
  D.add(b, 0, (base + top) / 2, 0, hx * 2, top - base, hz * 2, pave, 63 - 32);
  D.add(b, 0, top + .01, 0, hx * 2 - 1.2, .02, hz * 2 - 1.2, pave.map(v => v * .93), 16);
  D.add(b, 0, top + .02, 0, hx * 2 - 2.4, .02, hz * 2 - 2.4, pave, 16);
  const R = Math.min(hx, hz);
  if (style === 'fountain') {   // downtown: a big fountain, palms on raised beds at the corners, benches round the water
    fountain(0, 0, R * .3, 2);
    for (const sa of [-1, 1]) for (const sc of [-1, 1]) { const a = sa * hx * .64, c = sc * hz * .62; bed(a, c, hx * .52, hz * .5); tree('palm', a, c, 1.1); tree('palm', a + sa * hx * .12, c - sc * hz * .1, .9); bench(a - sa * hx * .3, c, sa > 0 ? Math.PI / 2 : -Math.PI / 2); lamp(sa * hx * .36, sc * hz * .36); }
    for (let k = 0; k < 6; k++) { const an = k / 6 * Math.PI * 2, rr = R * .3 + 2.6; bench(Math.cos(an) * rr, Math.sin(an) * rr, an + Math.PI / 2); }
  } else if (style === 'pool') {   // downtown garden: a long reflecting pool between rows of palms, sail shades over the seats
    const L = hx * .78, Wp = Math.min(3.2, hz * .25); D.add(b, 0, top + .25, 0, L * 2 + .6, .5, Wp * 2 + .6, stone, 63 - 32); D.add(b, 0, top + .46, 0, L * 2, .02, Wp * 2, water, 16);
    for (let a = -L + 1; a <= L; a += 7) for (const e of [-1, 1]) { tree('palm', a, e * (Wp + 2.6), 1); if (Math.abs(a) > 3) bench(a + 3.5, e * (Wp + 4.4), e > 0 ? Math.PI : 0); }
    for (const e of [-1, 1]) { bed(0, e * (hz - 2.4), hx * 1.6, 2.6); for (let a = -hx * .7; a <= hx * .7; a += 9) lamp(a, e * (Wp + 1.2)); }
    for (const e of [-1, 1]) { const a = e * hx * .55, c = -hz * .55, q = (da, dc, y) => { const z = P(b, a + da, c + dc); return [z[0], y, z[1]]; }; for (const [da, dc] of [[-3, -2], [3, -2], [0, 2.5]]) { const z = P(b, a + da, c + dc); D.cyl(z[0], z[1], top, top + 3.6, .08, .08, C_.metal, 6, false); }
      D.tri([q(-3, -2, top + 3.6), q(3, -2, top + 3.2), q(0, 2.5, top + 3.9)], [0, 1, 0], [.95, .95, .93]); }
  } else if (style === 'square') {   // Beirut: a lawn ringed with hedges and trees, a gazebo in the middle
    bed(0, 0, hx * 1.3, hz * 1.3, grass, .25);
    for (const e of [-1, 1]) { D.add(b, 0, top + .5, e * hz * .66, hx * 1.3, .7, .7, [.2, .34, .16]); D.add(b, e * hx * .66, top + .5, 0, .7, .7, hz * 1.3, [.2, .34, .16]); }
    const q = P(b, 0, 0); D.cyl(q[0], q[1], top + .25, top + .55, 3.6, 3.6, stone, 16, true); for (let k = 0; k < 8; k++) { const an = k / 8 * Math.PI * 2, p = [q[0] + Math.cos(an) * 3.2, q[1] + Math.sin(an) * 3.2]; D.cyl(p[0], p[1], top + .55, top + 3.4, .12, .12, [.92, .9, .85], 6, false); }
    D.cyl(q[0], q[1], top + 3.4, top + 3.7, 3.8, 3.8, [.92, .9, .85], 16, false); D.dome(q[0], top + 3.7, q[1], 3.8, [.36, .5, .44], .45, 16, 5); addSolidBox(q[0], q[1], 1, 1, b.tx, b.tz, top, top + 4);
    for (let a = -hx + 2; a <= hx - 2; a += 7) for (const e of [-1, 1]) tree('broad', a, e * (hz - 1.8), 1);
    for (const e of [-1, 1]) { bench(e * hx * .4, hz * .8, Math.PI); bench(e * hx * .4, -hz * .8, 0); lamp(e * hx * .8, hz * .8); }
  } else if (style === 'gravel') {   // Barcelona: a gravel square shaded by plane trees, a fountain, a kiosk
    D.add(b, 0, top + .03, 0, hx * 2 - 2.6, .02, hz * 2 - 2.6, [.78, .7, .56], 16);
    for (let a = -hx + 3; a <= hx - 3; a += 6.5) for (let c = -hz + 3; c <= hz - 3; c += 6.5) { if (Math.hypot(a, c) < R * .45) continue; tree('broad', a, c, 1.05); }
    fountain(0, 0, Math.min(3.2, R * .28), 1);
    D.add(b, -hx * .6, top + 1.4, -hz * .5, 2.4, 2.8, 1.8, [.18, .32, .24]); D.add(b, -hx * .6, top + 2.95, -hz * .5, 3, .3, 2.4, [.18, .32, .24]);
    for (let k = 0; k < 6; k++) { const an = k / 6 * Math.PI * 2 + .5, rr = Math.min(3.2, R * .28) + 3; bench(Math.cos(an) * rr, Math.sin(an) * rr, an + Math.PI / 2); }
    for (const sa of [-1, 1]) for (const sc of [-1, 1]) lamp(sa * hx * .45, sc * hz * .45);
  } else if (style === 'garden') {   // seafront: lawns, flower beds, palms and a pergola
    bed(0, 0, hx * 1.7, hz * 1.5, grass, .2); D.add(b, 0, top + .23, 0, hx * 1.7, .02, 2.4, pave, 16); D.add(b, 0, top + .23, 0, 2.4, .02, hz * 1.5, pave, 16);
    const fl = [[.75, .18, .25], [.95, .78, .2], [.55, .3, .7], [.95, .5, .6]];
    for (const sa of [-1, 1]) for (const sc of [-1, 1]) { D.add(b, sa * hx * .45, top + .32, sc * hz * .4, hx * .5, .22, hz * .35, pick(fl), 63 - 32); tree('palm', sa * hx * .78, sc * hz * .68, 1); }
    for (let a = -hx * .8; a <= hx * .8 + .1; a += 3) for (const e of [-1, 1]) { const q = P(b, a, -hz * .82 + e * 1.4); D.cyl(q[0], q[1], top, top + 2.8, .1, .1, [.95, .94, .9], 6, false); }
    for (let a = -hx * .8; a <= hx * .8 + .1; a += .9) D.add(b, a, top + 2.9, -hz * .82, .12, .14, 3.6, [.95, .94, .9]);
    D.add(b, 0, top + 3.05, -hz * .82, hx * 1.6, .18, 3.2, [.28, .45, .2], 16);
    for (const e of [-1, 1]) { bench(e * hx * .3, -hz * .82, 0); lamp(e * 2.2, hz * .5); }
  } else {   // old port: a stone piazza, a small fountain, a few trees and café tables under parasols
    fountain(0, -hz * .25, Math.min(2.4, R * .26), 1);
    for (const sa of [-1, 1]) { tree('broad', sa * hx * .62, -hz * .5, .95); bed(sa * hx * .62, -hz * .5, 2.6, 2.6, [.32, .26, .18], .5); }
    const cols = [[.75, .2, .15], [.92, .88, .78], [.2, .35, .45], [.3, .45, .25]];
    for (let a = -hx + 3; a <= hx - 3; a += 4.5) { const c = hz * .45, q = P(b, a, c), col = pick(cols);
      D.cyl(q[0], q[1], top, top + 2.4, .05, .05, C_.metal, 6, false); D.cyl(q[0], q[1], top + 2, top + 2.6, 1.5, .08, col, 12, false);
      D.cyl(q[0], q[1], top, top + .75, .06, .06, C_.iron, 6, false); D.cyl(q[0], q[1], top + .72, top + .76, .45, .45, [.85, .85, .83], 12, true);
      for (const e of [-1, 1]) D.add(b, a + e * .8, top + .23, c, .4, .46, .4, C_.iron, 63 - 32); }
    lamp(-hx * .8, 0); lamp(hx * .8, 0); bench(0, -hz * .8, 0);
  }
}
// a gable roof over a rectangle, ridge along the street, tiled; the gable ends in the wall colour
function gableRoof(Rr, D, b, cx, cz, hx, hz, y, wallC) {
  const o = .4, rise = hz * .7, L = hx + o, Wd = hz + o, pt = (a, c, h) => { const w = P(b, cx + a, cz + c); return [w[0], y + h, w[1]]; };
  for (const sgn of [-1, 1]) { const n = [b.nx * sgn * rise, Wd, b.nz * sgn * rise], l = Math.hypot(...n), q = Rr.p.length / 3, sl = Math.hypot(Wd, rise);
    for (const [a, c, h, uu, vv] of [[-L, sgn * Wd, -.1, 0, 0], [L, sgn * Wd, -.1, 2 * L, 0], [L, 0, rise, 2 * L, sl], [-L, 0, rise, 0, sl]]) { Rr.p.push(...pt(a, c, h)); Rr.n.push(n[0] / l, n[1] / l, n[2] / l); Rr.u.push(uu * .45, vv * .45); }
    Rr.i.push(q, q + 1, q + 2, q, q + 2, q + 3, q, q + 2, q + 1, q, q + 3, q + 2); }
  for (const e of [-1, 1]) D.tri([pt(e * hx, -hz, 0), pt(e * hx, hz, 0), pt(e * hx, 0, rise - .05)], [b.tx * e, 0, b.tz * e], wallC);
}

// ---------- landmarks ----------
function landmark(ch, b, extra) {
  const D = ch.D, G = ch.G, gy = Math.min(b.gHi, Math.max(b.gLo, heightAt(b.x, b.z))), y0 = b.gLo - 1.5; b.seed = rng() * 100;
  const mkA = o => ({ wall: WALL.stone, tint: [1, .97, .9], win: 0, glass: GL.clear, frame: FR.bronze, fh: 3.6, shop: 0, bay: 3, ww: .2, ...o });
  if (b.landmark === 'supertall') {   // a tapering glass supertall in stacked, chamfered sections, with a spire
    const A = mkA({ wall: WALL.concrete, tint: [.6, .66, .72], win: 4, glass: GL.blue, frame: FR.grey, fh: 3.8, bay: 1.55 }); let ya = y0, s = 1, total = 0;
    const secs = [[0, 12, 1], [12, 30, .86], [30, 48, .7], [48, 62, .55], [62, 70, .4]];
    for (const [f0, f1, k] of secs) { const yb = gy + 6 + f1 * A.fh, hx = b.hx * k, poly = chamferPoly(b, 0, 0, hx, hx, hx * .3); prism(G, b, poly, ya, yb, gy, { ...A, shop: f0 === 0 ? 6 : 0 }); D.add(b, 0, yb + .3, 0, hx * 2 * .98, .6, hx * 2 * .98, C_.dark); addSolidBox(b.x, b.z, hx, hx, b.tx, b.tz, ya, yb); ya = yb; total = yb; void s; }
    D.add(b, 0, total + 4, 0, b.hx * .5, 8, b.hx * .5, C_.metal); D.add(b, 0, total + 30, 0, .8, 48, .8, C_.metal);
    extra.beacons.push([b.x, total + 54.5, b.z]);
  } else if (b.landmark === 'museum') {   // a domed museum: stone block, portico of columns, drum and dome
    const A = mkA({ win: 1, bay: 4.2, ww: .2, fh: 6, tint: [1, .97, .9] }), top = gy + 13;
    prism(G, b, rectPoly(b, 0, 0, b.hx, b.hz), y0, top, gy, A); addSolidBox(b.x, b.z, b.hx, b.hz, b.tx, b.tz, y0, top);
    D.add(b, 0, top + .5, 0, b.hx * 2 + 1, 1, b.hz * 2 + 1, [.86, .82, .74]);
    for (let k = -4; k <= 4; k++) D.add(b, k * b.hx / 4.6, gy + 6, b.hz + 3.5, 1.3, 12, 1.3, [.92, .9, .85]);
    D.add(b, 0, gy + 12.6, b.hz + 3.5, b.hx * 2 * .92, 1.4, 6, [.88, .85, .78]);
    const W3 = (a, c, y) => { const w = P(b, a, c); return [w[0], y, w[1]]; };
    D.tri([W3(-b.hx * .95, b.hz + 6.4, gy + 13.3), W3(b.hx * .95, b.hz + 6.4, gy + 13.3), W3(0, b.hz + 6.4, gy + 18.5)], [b.nx, .3, b.nz], [.9, .87, .8]);
    for (let s = -1; s <= 1; s += 2) D.add(b, 0, gy + .3 + (s > 0 ? 0 : .6), b.hz + 8 + (s > 0 ? 0 : -1.2), b.hx * 1.4, .6, 2.4, [.86, .83, .76]);
    extra.domes.push({ x: b.x, y: top + 1, z: b.z, r: Math.min(b.hx, b.hz) * .62 });
    for (let k = 0; k < 3; k++) D.add(b, 0, gy + .25, b.hz + 14 + k * 9, 30, .5, 8, [.82, .8, .74], 16);   // the square's paving steps
  } else if (b.landmark === 'clock') {   // a stone clock tower with a face on each side
    const A = mkA({ win: 9, bay: 3.5, ww: .14, fh: 6 }), top = gy + 38;
    prism(G, b, rectPoly(b, 0, 0, b.hx, b.hz), y0, top, gy, A); addSolidBox(b.x, b.z, b.hx, b.hz, b.tx, b.tz, y0, top);
    D.add(b, 0, top + .5, 0, b.hx * 2 + 1.2, 1, b.hz * 2 + 1.2, [.86, .82, .74]);
    D.add(b, 0, top + 4, 0, b.hx * 2 - 1, 6, b.hz * 2 - 1, [.86, .82, .74]);
    const pyr = top + 7; D.add(b, 0, pyr + 3, 0, 2, 6, 2, [.3, .45, .4]);
    extra.clocks.push({ b, y: top - 4.5, s: b.hx * .78 });
  } else if (b.landmark === 'lighthouse') {   // white tower with red bands and a lantern
    const H = 30, top = gy + H;
    extra.lights.push({ x: b.x, y: top + 2.2, z: b.z });
    for (let k = 0; k < 6; k++) { const ya = gy - 3 + k * (H + 3) / 6, yb = ya + (H + 3) / 6, r0 = 3.4 - k * .25, r1 = r0 - .25; extra.cyls.push({ x: b.x, z: b.z, y0: ya, y1: yb, r0, r1, col: k % 2 ? [.75, .14, .12] : [.95, .95, .93] }); }
    extra.cyls.push({ x: b.x, z: b.z, y0: top, y1: top + .5, r0: 2.6, r1: 2.6, col: C_.dark });
    extra.cyls.push({ x: b.x, z: b.z, y0: top + 3.6, y1: top + 4.6, r0: 1.9, r1: .3, col: C_.red });
    addSolidBox(b.x, b.z, 3.4, 3.4, b.tx, b.tz, gy - 3, top + 5);
  }
}

// ---------- facade material ----------
function facadeMaterial(signs) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tC: { value: ARR.col }, tN: { value: ARR.nor }, tR: { value: ARR.rou }, tSign: { value: signs }, tCo: TEX.concreteC, uNight: shared.uNight, uWet: shared.uWet });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aF, aE, aW, aX, aC, aK; attribute float aO; varying vec4 vF, vE, vW, vX, vC, vK; varying vec3 vWN, vFP; varying float vAO;`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vF = aF; vE = aE; vW = aW; vX = aX; vC = aC; vK = aK; vWN = normal; vAO = aO; vFP = (modelMatrix * vec4(transformed, 1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray;
      uniform sampler2DArray tC, tN, tR; uniform sampler2D tSign, tCo; uniform float uNight, uWet;
      varying vec4 vF, vE, vW, vX, vC, vK; varying vec3 vWN, vFP; varying float vAO;
      float fRough = .85, fMetal = 0., fGlass = 0.; vec3 fEmit = vec3(0.), fNw = vec3(0., 0., 1.);
      float hb(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float box(vec2 p, vec2 a, vec2 b){ vec2 s = step(a, p) * step(p, b); return s.x * s.y; }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); float a = hb(vec3(i, 0.)), b = hb(vec3(i + vec2(1., 0.), 0.)), c = hb(vec3(i + vec2(0., 1.), 0.)), d = hb(vec3(i + 1., 0.)); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
      float fbm2(vec2 p){ return vn(p) * .5 + vn(p * 2.07 + 3.1) * .3 + vn(p * 4.3 + 7.7) * .2; }
      vec3 frameCol(float i){ return i < .5 ? vec3(.92, .92, .9) : i < 1.5 ? vec3(.06, .06, .065) : i < 2.5 ? vec3(.33, .25, .16) : i < 3.5 ? vec3(.36, .24, .14) : i < 4.5 ? vec3(.42, .43, .44) : vec3(.72, .56, .22); }
      vec3 glassTint(float i){ return i < .5 ? vec3(.07, .085, .095) : i < 1.5 ? vec3(.06, .1, .16) : i < 2.5 ? vec3(.06, .12, .11) : i < 3.5 ? vec3(.12, .09, .06) : vec3(.2, .15, .06); }
      vec3 room(float id, out float lit) {
        float h1 = hb(vec3(id, 1.7, 3.1)), h2 = hb(vec3(id, 9.2, .3));
        float on = step(h1, .1 + .3 * (.4 + .6 * h2)) * smoothstep(.15, .5, uNight); lit = on;
        vec3 day = mix(vec3(.09, .1, .11), vec3(.36, .31, .26), step(.55, h2) * (.35 + .4 * h1));
        vec3 col = mix(vec3(1., .74, .42), vec3(.78, .86, 1.), step(.78, h2));
        return mix(day, col * (.45 + .55 * h1), on);
      }
      // interior mapping: a box-shaped room behind each window, found by tracing the view ray through it, so the back
      // wall, the side walls, the floor and the ceiling shift with parallax as you move. Lit rooms glow from a ceiling lamp.
      vec3 roomInt(vec2 uv, float id, out float lit) {
        vec3 base = room(id, lit);
        vec3 Nw = normalize(vWN), Tw = abs(Nw.y) > .9 ? vec3(1., 0., 0.) : normalize(cross(vec3(0., 1., 0.), Nw)), Bw = cross(Nw, Tw);
        vec3 d = normalize(vFP - cameraPosition); vec3 r = vec3(dot(d, Tw), dot(d, Bw), max(.05, dot(d, -Nw)));
        uv = clamp(uv, .001, .999); float D = 1.1 + hb(vec3(id, 4.2, .7)) * .6;
        float tx = ((r.x > 0. ? 1. : 0.) - uv.x) / (abs(r.x) < 1e-4 ? 1e-4 : r.x), ty = ((r.y > 0. ? 1. : 0.) - uv.y) / (abs(r.y) < 1e-4 ? 1e-4 : r.y), tz = D / r.z;
        float t = min(min(tx, ty), tz); vec3 h = vec3(uv, 0.) + r * t; float depth = h.z / D;
        float h1 = hb(vec3(id, 2.3, 8.1)), h2 = hb(vec3(id, 7.7, 1.9));
        vec3 wallC = mix(vec3(.78, .74, .66), mix(vec3(.6, .66, .7), vec3(.82, .7, .58), step(.5, h2)), step(.55, h1)), floorC = mix(vec3(.32, .22, .14), vec3(.45, .43, .4), step(.5, h2)), ceilC = vec3(.86, .85, .82);
        vec3 c; float face;
        if (t == tz) { c = wallC * .9; float sofa = step(h.y, .28) * step(.15, h.x) * step(h.x, .7 + h1 * .2); c = mix(c, mix(vec3(.18, .16, .15), vec3(.35, .22, .18), h2), sofa * step(.35, h1)); face = 0.; }
        else if (t == ty) { c = r.y > 0. ? ceilC : floorC; face = r.y > 0. ? 2. : 1.; }
        else { c = wallC * .8; face = 3.; }
        // light: daylight from the window falls off into the room; at night a lamp under the ceiling
        float day = mix(.55, .18, depth) * (face == 2. ? .7 : 1.);
        vec2 lp = vec2(.5, .95); float lampD = length(vec2(h.x, h.y) - lp) + depth * .6;
        vec3 lamp = mix(vec3(1., .78, .5), vec3(.85, .9, 1.), step(.8, h2)) * (1.4 / (1. + lampD * lampD * 3.)) * (face == 2. ? 1.8 : 1.);
        vec3 dayC = c * day * mix(vec3(1.), vec3(.9, .95, 1.05), .5);
        return mix(dayC * (1. - uNight * .9), c * lamp, lit) + base * .0;
      }
      // a window opening: rectangle, arch or one of a triple arch; returns glass, and the frame ring in 'fr'
      float opening(vec2 p, float ww, float lo, float hi, float arch, out float fr) {
        float g = box(p, vec2(.5 - ww, lo), vec2(.5 + ww, hi));
        if (arch > .5) { float r = ww; vec2 c = vec2(.5, hi); float inA = step(length((p - c) * vec2(1., 1.)), r) * step(hi, p.y); g = max(box(p, vec2(.5 - ww, lo), vec2(.5 + ww, hi)), inA); }
        float o = box(p, vec2(.5 - ww - .03, lo - .025), vec2(.5 + ww + .03, hi + .03));
        if (arch > .5) o = max(o, step(length(p - vec2(.5, hi)), ww + .03) * step(hi, p.y));
        fr = max(0., o - g); return g;
      }`)
    .replace('#include <map_fragment>', `
      float L = floor(vW.x + .5), kind = floor(vW.y + .5), ww = vW.z, shopH = vX.y, bw = vX.z, fh = vX.w, seed = floor(vC.w * 8. + .5) / 8.;   // rounded: interpolation noise in these would scramble the hashes per pixel
      vec3 tint = vC.rgb;
      float u = vF.x, v = vF.y, lu = vE.x, len = vE.y, front = vF.w;
      float tsc = L < .5 || (L > 5.5 && L < 6.5) ? .32 : L < 1.5 ? .62 : L < 3.5 ? .52 : L < 4.5 ? .3 : L < 5.5 ? .5 : .55;
      vec2 tuv = vec2(u, v) * tsc + vec2(seed * .173, seed * .311);
      float macro = fbm2(vec2(u, v) * .09 + seed);
      if (vF.z > .5) {
        vec3 c = texture2D(tCo, vF.xy * .21).rgb * vec3(.58, .57, .55) * (.75 + .4 * fbm2(vF.xy * .15));
        diffuseColor.rgb = c; fRough = .95;
      } else {
        vec2 tuv2 = tuv.yx * vec2(.87, -.87) + .37;
        float mixT = smoothstep(.35, .65, fbm2(vec2(u, v) * .05 + seed * 3.));
        vec3 wallTex = mix(texture(tC, vec3(tuv, L)).rgb, texture(tC, vec3(tuv2, L)).rgb, mixT * .7);
        wallTex = mix(wallTex, textureLod(tC, vec3(tuv, L), 9.).rgb, .3);
        float wallR = texture(tR, vec3(tuv, L)).g; vec3 wallN = texture(tN, vec3(tuv, L)).xyz * 2. - 1.;
        vec3 microN = texture(tN, vec3(tuv * 4.3 + .5, 4.)).xyz * 2. - 1.; wallN = normalize(vec3(wallN.xy + microN.xy * .35, wallN.z));   // fine grain for close up
        wallTex *= .92 + .16 * texture(tC, vec3(tuv * 3.7, 4.)).r;
        vec3 c = wallTex * tint * (L < .5 || L > 5.5 ? 1.12 : 1.);
        c *= .84 + .3 * macro;
        c *= mix(.62, 1., smoothstep(0., 2.6, v + vn(vec2(u * 1.3, 0.)) * .8));
        float streak = vn(vec2(u * 2.3 + seed, v * .07)) * vn(vec2(u * 7.1, v * .4 + seed));
        c *= 1. - .22 * smoothstep(.25, .6, streak) * smoothstep(1., 6., v);
        float glass = 0., frame = 0., lit = 0., shade = 1.; vec3 inner = vec3(0.);
        float edge = step(.75, lu) * step(lu, len - .75) * step(vE.w, .5) + step(.5, vE.w);
        // windows sit 22 cm back in the wall: where the glass is seen through the opening (dpR), and where the sun lands on it (sR)
        vec2 dpR = vec2(0.), sR = vec2(0.); float sunF = 0., dep = .22;
        { vec3 dPx = dFdx(vFP), dPy = dFdy(vFP); float ux = dFdx(lu), uy = dFdy(lu), vx = dFdx(v), vy = dFdy(v), det = ux * vy - uy * vx;
          if (abs(det) > 1e-7) {
            vec3 Tu = normalize((dPx * vy - dPy * vx) / det), Tv = normalize((dPy * ux - dPx * uy) / det), Nn = normalize(vWN);
            vec3 V = normalize(cameraPosition - vFP); float vz = max(dot(V, Nn), .22);
            dpR = -vec2(dot(V, Tu), dot(V, Tv)) / vz * dep / vec2(bw, fh);
            #if NUM_DIR_LIGHTS > 0
              vec3 Ls = normalize((vec4(directionalLights[0].direction, 0.) * viewMatrix).xyz); float sz = dot(Ls, Nn);
              sunF = smoothstep(.0, .12, sz) * (1. - uNight);
              sR = vec2(dot(Ls, Tu), dot(Ls, Tv)) / max(sz, .08) * dep / vec2(bw, fh);
            #endif
          } }
        float blank = vK.w * step(front, .5);
        float fl = floor((v - shopH) / fh), fv = fract((v - shopH) / fh);
        float colI = floor(lu / bw) + floor((u - lu) * .1 + .5) * 50.;
        vec2 p = vec2(fract(lu / bw), fv);
        if (shopH > .5 && v < shopH) {
          float sw = 5.4, fu = fract(lu / sw), cid = floor(lu / sw);
          float pane = box(vec2(fu, v), vec2(.08, .35), vec2(.92, shopH - 1.05)) * edge;
          float fascia = step(shopH - .98, v) * step(v, shopH - .18) * edge * box(vec2(fu, .5), vec2(.04, 0.), vec2(.96, 1.));
          float sid = floor(hb(vec3(cid, seed, 4.)) * 6.);
          vec3 signC = sid < 2. ? vec3(.07, .075, .08) : sid < 4. ? c * .42 : sid < 5. ? vec3(.2, .14, .09) : c * .7;
          float trim = step(shopH - .98, v) * step(v, shopH - .93) + step(shopH - .23, v) * step(v, shopH - .18); signC = mix(signC, vec3(.55, .55, .53), trim);
          c = mix(c, signC, fascia); fEmit += vec3(1., .85, .6) * fascia * smoothstep(.2, .6, uNight) * .06;
          glass = pane; frame = pane * (1. - box(vec2(fu, v), vec2(.1, .38), vec2(.9, shopH - 1.08)));
          float sl; inner = room(cid + seed * 31., sl); float on = smoothstep(.2, .6, uNight) * step(.3, hb(vec3(cid, seed, 2.)));
          inner = mix(mix(inner, vec3(.45, .4, .34), .55), vec3(1., .86, .62), on); lit = on;
        } else if (kind > 3.5 && kind < 4.5 || kind > 6.5 && kind < 7.5) {
          // curtain wall (and diagrid over it): glass between mullions, opaque spandrels at the slabs
          float fu = fract(u / 1.55), cl = floor(u / 1.55), span = step(.84, fv);
          glass = 1. - span; frame = step(fu, .045) + step(.955, fu) + step(fv, .02);
          if (kind > 6.5) { float d1 = abs(fract((u + v) / 9.) - .5), d2 = abs(fract((u - v) / 9.) - .5); frame = max(frame, step(.47, max(d1, d2)) * 1.); glass *= 1. - step(.47, max(d1, d2)); }
          c = mix(vec3(.16, .18, .2), vec3(.32, .34, .36), span); shade = .82 + .3 * hb(vec3(cl, fl, seed));
          inner = roomInt(vec2(fract(u / 6.2), fv / .84), floor(cl / 4.) * 7. + fl * 131. + seed * 17., lit);
        } else if (kind > 2.5 && kind < 3.5) {
          // ribbon windows; on the round tower the solid band is white plaster
          glass = box(p, vec2(.0, .3), vec2(1., .9)) * edge; frame = glass * step(fract(lu / 1.3), .05);
          inner = roomInt(p, colI * 7. + fl * 131. + seed * 17., lit);
        } else if (kind > 4.5 && kind < 5.5) {
          // full-height glass between slab edges (modern white blocks, cube villas)
          float o; glass = opening(p, ww, .06, .96, 0., o) * edge * step(0., v - shopH); frame = o * edge * step(0., v - shopH);
          frame += glass * step(fract(lu / 1.4), .025);
          inner = roomInt(p, colI * 7. + fl * 131. + seed * 17., lit);
          { float oo, gD = opening(p + dpR * .6, ww, .06, .96, 0., oo), sl = opening(p + (dpR + sR) * .6, ww, .06, .96, 0., oo); c = mix(c, c * .55, glass * (1. - gD)); glass *= gD; shade *= mix(1., mix(.55, 1., sl), sunF); }
        } else if (kind > 5.5 && kind < 6.5) {
          // loft: big windows split into a grid of small panes by black glazing bars
          float o; glass = opening(p, .38, .22, .9, 0., o) * edge * step(0., v - shopH); frame = o * edge * step(0., v - shopH);
          vec2 q = vec2((p.x - .12) / .76 * 4., (p.y - .22) / .68 * 3.); frame += glass * (step(fract(q.x), .06) + step(fract(q.y), .06)); glass *= 1. - clamp(step(fract(q.x), .06) + step(fract(q.y), .06), 0., 1.);
          inner = roomInt(p, colI * 7. + fl * 131. + seed * 17., lit);
          { float oo, g0 = opening(p, .38, .22, .9, 0., oo), gD = opening(p + dpR, .38, .22, .9, 0., oo), sl = opening(p + dpR + sR, .38, .22, .9, 0., oo); c = mix(c, c * .55, g0 * (1. - gD)); glass *= gD; frame *= mix(1., gD, g0); shade *= mix(1., mix(.55, 1., sl), sunF); }
        } else if (kind > 7.5 && kind < 8.5) {
          // Art Deco / stepped stone: tall narrow windows in pairs, with strips round the corners
          float o; glass = opening(vec2(fract(lu / bw * 2.), fv), .2, .12, .92, 0., o) * edge * step(0., v - shopH); frame = o * edge * step(0., v - shopH);
          if (vE.w > .5) { glass = max(glass, box(vec2(fract(lu / bw), fv), vec2(0., .15), vec2(1., .82))); }
          inner = roomInt(p, colI * 7. + fl * 131. + seed * 17., lit);
        } else if (kind > 9.5 && kind < 10.5) {
          // portholes: round windows with a thick ring
          vec2 m = vec2((p.x - .5) * bw, (fv - .55) * fh); float r = length(m);
          glass = step(r, .5) * edge * step(0., v - shopH); frame = step(r, .62) * (1. - step(r, .5)) * edge * step(0., v - shopH);
          inner = roomInt(p, colI * 7. + fl * 131. + seed * 17., lit);
        } else if (kind > 10.5 && kind < 11.5) {
          // mashrabiya: a carved wooden lattice over the glass of a bay window
          float g0 = box(p, vec2(.08, .1), vec2(.92, .92)) * step(0., v - shopH);
          vec2 m = vec2(lu, v) * 3.2; float lat = step(.36, abs(fract(m.x + m.y) - .5)) + step(.36, abs(fract(m.x - m.y) - .5));
          frame = g0 * clamp(lat, 0., 1.) + (box(p, vec2(.02, .04), vec2(.98, .98)) - g0) * step(0., v - shopH); glass = g0 * (1. - clamp(lat, 0., 1.));
          inner = roomInt(p, colI * 7. + fl * 131. + seed * 17., lit);
        } else {
          // punched (0), arched (1), french (2), small square (9)
          float lo = kind > 1.5 && kind < 2.5 ? .04 : kind > 8.5 ? .38 : .3, hi = kind > 8.5 ? .78 : kind > .5 && kind < 1.5 ? .7 : .84, o;
          float arch = kind > .5 && kind < 1.5 ? 1. : 0., w2 = ww;
          vec2 q = p;
          // the triple arch of a Levantine house: the three middle bays of the street face become one wide arched window
          if (arch > .5 && front > .5 && front < 1.5 && abs(lu - len * .5) < bw * 1.5) { q = vec2(fract((lu - len * .5) / (bw * 1.) + .5), fv); w2 = .3; lo = .12; }
          glass = opening(q, w2, lo, hi, arch, o) * edge * step(0., v - shopH) * (1. - blank);
          frame = o * edge * step(0., v - shopH) * (1. - blank);
          float hasSh = vK.z * step(.35, hb(vec3(seed, 3., 3.)));
          vec3 shC = mix(vec3(.18, .34, .3), mix(vec3(.42, .28, .17), vec3(.25, .36, .45), step(.5, hb(vec3(seed, 5., 1.)))), step(.4, hb(vec3(seed, 6., 2.))));
          float sh = hasSh * (box(q, vec2(.5 - w2 - .19, lo), vec2(.5 - w2 - .035, hi)) + box(q, vec2(.5 + w2 + .035, lo), vec2(.5 + w2 + .19, hi))) * edge * step(0., v - shopH) * (1. - arch) * (1. - blank);
          float closed = hasSh * step(.72, hb(vec3(colI, fl, seed))) * glass;
          float slat = .85 + .15 * step(.5, fract(fv * fh * 9.));
          c = mix(c, shC * slat, max(sh, closed)); glass *= 1. - closed;
          float sill = box(q, vec2(.5 - w2 - .06, lo - .055), vec2(.5 + w2 + .06, lo - .02)) * edge * step(0., v - shopH) * (1. - blank);
          c = mix(c, vec3(.86, .84, .8) * (.9 + .1 * macro), sill * (1. - arch * .5));
          c *= 1. - .35 * box(q, vec2(.5 - w2 - .06, lo - .09), vec2(.5 + w2 + .06, lo - .055)) * edge * step(0., v - shopH) * (1. - blank);
          float wash = box(vec2(q.x, fv), vec2(.5 - w2, lo - .5), vec2(.5 + w2, lo - .09)) * edge * step(0., v - shopH) * (1. - blank);
          c *= 1. - wash * .18 * vn(vec2(lu * 5., v * .6)) * smoothstep(lo - .5, lo - .1, fv);
          float rx = (q.x - (.5 - w2)) / (2. * w2), ry = (fv - lo) / (hi - lo);
          shade = (.5 + .5 * smoothstep(1., .82, ry)) * (.72 + .28 * smoothstep(0., .12, rx)) * (.85 + .15 * smoothstep(1., .9, rx));
          float ch = hb(vec3(colI, fl, seed + 7.));
          vec3 cur = mix(vec3(.82, .78, .7), mix(vec3(.62, .52, .42), vec3(.9, .9, .88), step(.5, hb(vec3(fl, seed, 9.)))), step(.6, ch));
          float curt = ch < .35 ? step(1. - ch * 1.6, ry) : ch < .6 ? (step(rx, ch * .45) + step(1. - ch * .45, rx)) : ch < .75 ? step(1. - (ch - .6) * 5., ry) * .9 : 0.;
          inner = mix(roomInt(vec2(rx, ry), colI * 7. + fl * 131. + seed * 17., lit), cur * mix(vec3(.55), vec3(1., .78, .5), lit), clamp(curt, 0., 1.) * .85);
          { float oo, gD = opening(q + dpR, w2, lo, hi, arch, oo), sl = opening(q + dpR + sR, w2, lo, hi, arch, oo), rv = glass * (1. - gD);
            vec3 jamb = c * mix(.42, .74, step(0., dpR.x * sR.x + .0001) * sunF + .3 * (1. - sunF));
            c = mix(c, jamb, rv); glass *= gD; shade *= mix(1., mix(.5, 1., sl), sunF); }
        }
        // a door in the middle of the street face
        if (vE.z > .5 && shopH < .5) { float dd = box(vec2(lu - len * .5, v), vec2(-.95, 0.), vec2(.95, 2.6)); float df = box(vec2(lu - len * .5, v), vec2(-1.1, 0.), vec2(1.1, 2.75)) - dd;
          vec3 doorC = mix(vec3(.3, .2, .12), vec3(.1, .12, .13), step(.5, hb(vec3(seed, 11., 2.)))) * (.85 + .15 * step(.5, fract((lu - len * .5) * 2.)));
          glass *= 1. - dd - df; frame *= 1. - dd - df; c = mix(c, doorC, dd); c = mix(c, frameCol(vK.x), df); fEmit += vec3(1., .8, .55) * df * smoothstep(.3, .6, uNight) * .4; }
        vec3 fC = frameCol(vK.x);
        diffuseColor.rgb = mix(c, fC, clamp(frame, 0., 1.));
        vec3 gt = glassTint(vK.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(gt, inner, .65) * shade, glass);
        fRough = mix(mix(.35 + .6 * wallR, .45, clamp(frame, 0., 1.)), .03, glass) * (1. - uWet * .35);
        fMetal = glass * .55 * (1. - lit);
        fGlass = glass * (1. - lit);
        fEmit += inner * glass * lit * .9;
        fNw = mix(wallN, vec3(0., 0., 1.), clamp(glass + frame, 0., 1.));
        diffuseColor.rgb *= mix(.5, 1., vAO);   // baked sky occlusion: the deeper the street canyon, the darker the wall
      }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 Nw = normalize(vWN), Tw = abs(Nw.y) > .9 ? vec3(1., 0., 0.) : normalize(cross(vec3(0., 1., 0.), Nw)), Bw = cross(Nw, Tw);
        vec3 pw = normalize(Tw * fNw.x * .9 + Bw * fNw.y * .9 + Nw * fNw.z); normal = normalize((viewMatrix * vec4(pw, 0.)).xyz); }`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fMetal;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += fEmit;
      // glass picks up the sky at a glancing angle, so windows read as glass in daylight rather than black holes
      { float fres = pow(1. - clamp(dot(normalize(vViewPosition), normal), 0., 1.), 3.); totalEmissiveRadiance += fGlass * (.05 + .55 * fres) * vec3(.55, .6, .66) * (1. - uNight) ; }`);
  };
  return m;
}


// the detail meshes (balconies, parapets, kerbs, benches, fountains) are vertex coloured; this gives them a real surface:
// concrete and plaster sampled in world space on all three axes, patchy grime, and darker dirt near the ground
export function detailMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.uniforms.tCo = TEX.concreteC; s.uniforms.tPl = TEX.plasterC || TEX.concreteC; s.uniforms.tCoN = TEX.concreteN;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDP; varying vec3 vDN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvDP = (modelMatrix * vec4(transformed, 1.)).xyz; vDN = normalize(mat3(modelMatrix) * objectNormal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tCo, tPl, tCoN; varying vec3 vDP; varying vec3 vDN; float dR = .8;
      float dh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float dn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(dh(i), dh(i + vec2(1., 0.)), f.x), mix(dh(i + vec2(0., 1.)), dh(i + 1.), f.x), f.y); }
      vec3 tri(sampler2D t, float k){ vec3 w = pow(abs(vDN), vec3(4.)); w /= w.x + w.y + w.z + 1e-4; return texture2D(t, vDP.zy * k).rgb * w.x + texture2D(t, vDP.xz * k).rgb * w.y + texture2D(t, vDP.xy * k).rgb * w.z; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 a = tri(tCo, .35), b = tri(tPl, .5); float lum = dot(diffuseColor.rgb, vec3(.33));
        vec3 tx = mix(a, b, step(.55, lum)); float tl = dot(tx, vec3(.33));
        float metalish = step(lum, .16);                 // dark iron and metal stay smooth, stone and plaster get grain
        diffuseColor.rgb *= mix(.55 + .9 * tl / .5, 1., metalish * .7);
        float g = dn(vDP.xz * .35 + vDP.y * .2) * .6 + dn(vDP.xz * 1.7 - vDP.y) * .4;
        diffuseColor.rgb *= .82 + .26 * g;
        dR = mix(.62 + .35 * tl, .4, metalish); }`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = dR;');
  };
  return m;
}

// mesh quantization: positions as 16-bit integers relative to the chunk (about 1 cm steps), normals as 8-bit,
// vertex colours as 8-bit; the mesh's position and scale undo it. Roughly halves the city's GPU memory.
function pack(mesh) {
  const g = mesh.geometry, P = g.attributes.position; if (!P || P.count === 0) return mesh;
  g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), s = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / 2 * 1.0001 || 1;
  const qp = new Int16Array(P.count * 3); for (let i = 0; i < P.count; i++) { qp[i * 3] = Math.round((P.getX(i) - c.x) / s * 32767); qp[i * 3 + 1] = Math.round((P.getY(i) - c.y) / s * 32767); qp[i * 3 + 2] = Math.round((P.getZ(i) - c.z) / s * 32767); }
  g.setAttribute('position', new THREE.BufferAttribute(qp, 3, true));
  const N = g.attributes.normal; if (N) { const qn = new Int8Array(N.count * 3); for (let i = 0; i < N.count * 3; i++) qn[i] = Math.round(Math.max(-1, Math.min(1, N.array[i])) * 127); g.setAttribute('normal', new THREE.BufferAttribute(qn, 3, true)); }
  const Cc = g.attributes.color; if (Cc) { const qc = new Uint8Array(Cc.count * 3); for (let i = 0; i < Cc.count * 3; i++) qc[i] = Math.round(Math.max(0, Math.min(1, Cc.array[i])) * 255); g.setAttribute('color', new THREE.BufferAttribute(qc, 3, true)); }
  mesh.position.copy(c); mesh.scale.setScalar(s); mesh.updateMatrixWorld(true); g.computeBoundingSphere(); g.computeBoundingBox(); return mesh;
}
// ---------- build ----------
export function buildCity(scene, R) {
  const { B, L, PZ } = plan(R);
  const group = new THREE.Group(); scene.add(group);
  const CH = 300, chunks = new Map(), signs = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1); signs.needsUpdate = true;
  const chunk = (x, z) => { const k = Math.floor((x + 2000) / CH) + ',' + Math.floor((z + 2000) / CH); let c = chunks.get(k);
    if (!c) chunks.set(k, c = { G: new Geo(), D: new Box(), Gl: new Box(), Ne: new Box(), R: { p: [], n: [], u: [], i: [] }, cx: 0, cz: 0, n: 0 }); c.cx += x; c.cz += z; c.n++; return c; };
  let floorsTotal = 0;
  for (const b of B) { buildOne(chunk(b.x, b.z), b); floorsTotal += b.A.floors; }
  const extra = { beacons: [], domes: [], clocks: [], lights: [], cyls: [] };
  for (const b of L) landmark(chunk(b.x, b.z), b, extra);
  for (const b of PZ) buildPlaza(chunk(b.x, b.z), b);
  // granite kerbs along the city streets and round the junction corners
  { const KC = [.62, .61, .6], seg = (A, B, h, ox, oz) => { const ex = B[0] - A[0], ez = B[1] - A[1], len = Math.hypot(ex, ez); if (len < .2) return; const tx = ex / len, tz = ez / len; let nx = tz, nz = -tx; if (nx * ox + nz * oz < 0) { nx = -nx; nz = -nz; }
      const mx = (A[0] + B[0]) / 2 + nx * .17, mz = (A[1] + B[1]) / 2 + nz * .17; const ch = chunk(mx, mz); if (ch.n > 1) { ch.cx -= mx; ch.cz -= mz; ch.n--; } ch.D.add({ x: mx, z: mz, tx, tz, nx, nz }, 0, h - .14, 0, len + .05, .48, .34, KC, 16 | 4 | 8); };
    for (const r of R.roads) { if (!r.C || (r.type !== 'blvd' && r.type !== 'street')) continue; const C = r.C;
      for (let k = 0; k + 1 < C.length; k += 3) { const a = C[k], b2 = C[Math.min(C.length - 1, k + 3)]; if (district(a.x, a.z) === 'villa') continue;
        for (const s of [-1, 1]) { const o = r.W / 2; seg([a.x + a.lx * o * s, a.z + a.lz * o * s], [b2.x + b2.lx * o * s, b2.z + b2.lz * o * s], (a.h + b2.h) / 2, a.lx * s, a.lz * s); } } }
    for (const p of R.plates) { if (!p.kerbs || district(p.x, p.z) === 'villa') continue; for (const cv of p.kerbs) for (let k = 0; k + 1 < cv.length; k++) { const A = cv[k], B = cv[k + 1]; seg(A, B, p.h, (A[0] + B[0]) / 2 - p.x, (A[1] + B[1]) / 2 - p.z); } } }
  // light baking: sky occlusion per facade vertex, from a height map of every building. Each wall vertex looks out
  // along its normal; the taller the buildings facing it, compared to its own height, the less sky it sees.
  { const HN = 1000, HM = new Float32Array(HN * HN), hi = (x, z) => { const i = Math.floor((x + 2000) / 4), j = Math.floor((z + 2000) / 4); return i >= 0 && j >= 0 && i < HN && j < HN ? HM[j * HN + i] : 0; };
    for (const b of B) { const top = b.gLo + (b.A.shop || 0) + b.A.floors * b.A.fh; for (let a = -b.hx; a <= b.hx; a += 3) for (let cc = -b.hz; cc <= b.hz; cc += 3) { const [x, z] = P(b, a, cc), i = Math.floor((x + 2000) / 4), j = Math.floor((z + 2000) / 4); if (i >= 0 && j >= 0 && i < HN && j < HN) HM[j * HN + i] = Math.max(HM[j * HN + i], top); } }
    for (const c of chunks.values()) { const G = c.G, n = G.c, ao = new Uint8Array(n);
      for (let v = 0; v < n; v++) { const nx = G.n[v * 3], ny = G.n[v * 3 + 1], nz = G.n[v * 3 + 2]; if (Math.abs(ny) > .5) { ao[v] = 255; continue; }
        const x = G.p[v * 3], y = G.p[v * 3 + 1], z = G.p[v * 3 + 2]; let occ = 0;
        for (const d of [7, 15, 28, 48]) { const h = hi(x + nx * d, z + nz * d); if (h > y) occ = Math.max(occ, Math.atan((h - y) / d)); }
        ao[v] = Math.round(255 * (1 - .75 * Math.min(1, occ / 1.2))); }
      G.ao = ao; } }
  const facade = facadeMaterial(signs), detail = detailMaterial();
  const glassRail = new THREE.MeshPhysicalMaterial({ color: 0x9fb6bb, roughness: .05, metalness: .1, transparent: true, opacity: .35, side: THREE.DoubleSide, depthWrite: false });
  const tile = new THREE.MeshStandardMaterial({ map: TEX.rooftileC && TEX.rooftileC.value, normalMap: TEX.rooftileN && TEX.rooftileN.value, color: 0xffd2b4, roughness: .72, side: THREE.DoubleSide });
  if (tile.map) { tile.map = tile.map.clone(); tile.map.wrapS = tile.map.wrapT = THREE.RepeatWrapping; tile.map.needsUpdate = true; }
  const neonMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: 0x101010 });
  const near = [];
  for (const c of chunks.values()) {
    const fm = pack(new THREE.Mesh(c.G.build(), facade)); fm.castShadow = true; fm.receiveShadow = true; group.add(fm);
    const dm = pack(new THREE.Mesh(c.D.build(), detail)); dm.castShadow = true; dm.receiveShadow = true; group.add(dm);
    const list = [dm], all = [fm, dm];
    if (c.Ne.i.length) { const nm = pack(new THREE.Mesh(c.Ne.build(), neonMat)); group.add(nm); list.push(nm); all.push(nm); }
    if (c.Gl.i.length) { const gm = pack(new THREE.Mesh(c.Gl.build(), glassRail)); gm.renderOrder = 2; gm.castShadow = false; group.add(gm); list.push(gm); all.push(gm); }
    if (c.R.i.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.R.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(c.R.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(c.R.u, 2)); g.setIndex(c.R.i); g.computeBoundingSphere(); const rm = pack(new THREE.Mesh(g, tile)); rm.castShadow = true; rm.receiveShadow = true; group.add(rm); all.push(rm); }
    const box = new THREE.Box3(); for (const m of all) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); }
    near.push({ x: c.cx / c.n, z: c.cz / c.n, list, all, box, occluded: false, far: false });
  }
  // landmark extras: domes, round towers, clock faces, the lighthouse lantern and the spire beacon
  const stone = new THREE.MeshStandardMaterial({ color: 0xd9cdb6, roughness: .7 });
  for (const d of extra.domes) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(d.r, d.r, 5, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: .7, side: THREE.DoubleSide })); drum.position.set(d.x, d.y + 2.5, d.z);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(d.r, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x7fa39a, metalness: .6, roughness: .35, clearcoat: .4 })); dome.position.set(d.x, d.y + 5, d.z); dome.scale.y = .9;
    const lan = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 3.5, 16), stone); lan.position.set(d.x, d.y + 5 + d.r * .9 + 1.6, d.z);
    for (const o of [drum, dome, lan]) { o.castShadow = o.receiveShadow = true; group.add(o); }
  }
  const cylMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 });
  for (const c of extra.cyls) { const g = new THREE.CylinderGeometry(c.r1, c.r0, c.y1 - c.y0, 28); const n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set(c.col, i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); const m = new THREE.Mesh(g, cylMat); m.position.set(c.x, (c.y0 + c.y1) / 2, c.z); m.castShadow = m.receiveShadow = true; group.add(m); }
  const clockTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 256; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.cv = cv; return t; })();
  const drawClock = (h, mnt) => { const g = clockTex.cv.getContext('2d'); g.fillStyle = '#f1ead8'; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill(); g.lineWidth = 8; g.strokeStyle = '#2a2420'; g.stroke();
    g.fillStyle = '#2a2420'; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; g.save(); g.translate(128 + Math.sin(a) * 104, 128 - Math.cos(a) * 104); g.rotate(a); g.fillRect(-3, -10, 6, k % 3 ? 14 : 22); g.restore(); }
    const hand = (a, l, w) => { g.save(); g.translate(128, 128); g.rotate(a); g.fillRect(-w / 2, -l, w, l + 12); g.restore(); }; hand((h % 12 + mnt / 60) / 12 * Math.PI * 2, 62, 9); hand(mnt / 60 * Math.PI * 2, 92, 6); clockTex.needsUpdate = true; };
  drawClock(10, 10);
  for (const c of extra.clocks) for (const [ea, ec] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const b = c.b, w = P(b, ea * (b.hx + .05), ec * (b.hz + .05)), m = new THREE.Mesh(new THREE.CircleGeometry(c.s, 40), new THREE.MeshStandardMaterial({ map: clockTex, roughness: .5, emissive: 0xfff2d0, emissiveMap: clockTex, emissiveIntensity: 0 }));
    m.position.set(w[0], c.y, w[1]); m.lookAt(w[0] + (b.tx * ea + b.nx * ec), c.y, w[1] + (b.tz * ea + b.nz * ec)); group.add(m); extra.clockMats = (extra.clockMats || []).concat(m.material);
  }
  const lights = [];
  for (const l of extra.lights) {
    const lan = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 2.8, 16), new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0c0, emissiveIntensity: 0, transparent: true, opacity: .75 })); lan.position.set(l.x, l.y, l.z); group.add(lan);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(14, 160, 24, 1, true).rotateZ(Math.PI / 2).translate(80, 0, 0), new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.set(l.x, l.y, l.z); group.add(beam); lights.push({ lan, beam });
  }
  const beacons = [...extra.beacons, ...BEACONS].map(p => { const m = new THREE.Mesh(new THREE.SphereGeometry(.6, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2a1a })); m.position.set(...p); group.add(m); return m; });
  let lastMin = -1;
  // what to draw: details only within 700 m (level of detail), and nothing of a chunk the occlusion test found hidden
  let px = 0, pz = 0;
  const update = (x, z, t = 0, clock = null) => { px = x; pz = z; cull(); };
  const cull = () => { for (const c of near) { c.far = Math.hypot(c.x - px, c.z - pz) > 700; for (const m of c.all) m.visible = !c.occluded; if (!c.occluded && c.far) for (const m of c.list) m.visible = false; } };
  const tick = (dt, night, hour) => {
    neonMat.color.setScalar(.06 + night * 1.1);
    for (const l of lights) { l.beam.rotation.y += dt * .9; l.beam.material.opacity = .14 * night; l.lan.material.emissiveIntensity = .3 + 2.2 * night; }
    for (const b of beacons) b.visible = (performance.now() % 1600) < 500;
    if (extra.clockMats) { for (const m of extra.clockMats) m.emissiveIntensity = .6 * night; const mn = Math.floor(hour * 60); if (mn !== lastMin) { lastMin = mn; drawClock(Math.floor(hour), mn % 60); } }
  };
  // the paved city ground
  const N = 1000, mask = new Uint8Array(N * N), at = (x, z) => [Math.floor((x + 2000) / 4), Math.floor((z + 2000) / 4)];
  const paint = (x, z, r) => { const [i0, j0] = at(x - r, z - r), [i1, j1] = at(x + r, z + r); for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) mask[j * N + i] = 255; };
  for (const b of B) { if (b.kind === 'villa') continue; for (const [x, z] of footprintPts(b, 3.5)) paint(x, z, 4); }
  for (const b of PZ) for (const [x, z] of footprintPts(b, 2)) paint(x, z, 4);
  for (const b of L) { if (b.landmark === 'lighthouse') continue; for (const [x, z] of footprintPts(b, 22)) paint(x, z, 8); }
  for (const r of R.roads) { if (!r.C || r.type === 'hwy' || r.type === 'ramp' || r.type === 'country') continue;
    for (let k = 0; k < r.C.length; k += 2) { const c = r.C[k]; if (district(c.x, c.z) === 'villa') continue; for (const s of [-1, 1]) { const o = r.W / 2 + 2.2; paint(c.x + c.lx * o * s, c.z + c.lz * o * s, 2.6); } } }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -2000 + (i + .5) * 4, z = -2000 + (j + .5) * 4; if (Math.abs(x) < 700 && z > -500 && z < 700 && district(x, z) === 'core' && !isPark(x, z)) mask[j * N + i] = 255; }
  const soft = new Uint8Array(N * N); for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += mask[(j + b) * N + i + a]; soft[j * N + i] = s / 9; }
  const tex = new THREE.DataTexture(soft, N, N, THREE.RedFormat); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  shared.uUrban.value = tex;
  const types = {}; for (const b of B) types[b.A.key] = (types[b.A.key] || 0) + 1;
  const samples = {}; for (const b of B) { const l = samples[b.A.key] || (samples[b.A.key] = []); if (l.length < 4 && b.kind !== 'villa' ? true : l.length < 4) l.push({ x: b.x, z: b.z, nx: b.nx, nz: b.nz, tx: b.tx, tz: b.tz, hx: b.hx, hz: b.hz, top: b.gLo + b.A.shop + b.A.floors * b.A.fh }); }
  return { group, update, cull, chunks: near, at: (x, z) => { let best = null, bd = 1e9; for (const b of B) { const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; best = b; } } return best && { key: best.A.key, win: best.A.win, wall: best.A.wall, shop: best.A.shop, d: bd | 0, hx: best.hx, hz: best.hz }; }, tick, samples, count: B.length + L.length, plazas: PZ.length, plazaSamples: PZ.slice(0, 400).filter((_, i) => i % 20 === 0).map(b => ({ x: b.x, z: b.z, nx: b.nx, nz: b.nz, style: b.A.style })), trees: CITY_TREES, floors: floorsTotal, mask: soft, types, landmarks: L.map(b => ({ kind: b.landmark, x: b.x, z: b.z })) };
}
