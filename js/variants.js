// Every player car is built from the one detailed model (Khronos "Car Concept"), reshaped by a smooth warp.
// Body space: +X left, +Y up, +Z forward, ground at y = 0. The warp is separable enough to give exact
// dimensions to the physics without loading the model.

// monotone cubic through knots [[in, out], ...], straight lines past the ends
function pchip(K) {
  const n = K.length, x = K.map(k => k[0]), y = K.map(k => k[1]), d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  return v => {
    if (v <= x[0]) return y[0] + (v - x[0]) * m[0];
    if (v >= x[n - 1]) return y[n - 1] + (v - x[n - 1]) * m[n - 1];
    let i = 0; while (v > x[i + 1]) i++;
    const h = x[i + 1] - x[i], t = (v - x[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// the source car: tail -1.94, rear axle -1.31, front axle 1.49, nose 2.42, wheel radius .505
export const SRC = { tail: -1.94, zr: -1.31, zf: 1.49, nose: 2.42, r: .505, track: 1.96, H: 1.27, W: 2.0 };

export const VARIANTS = {
  hatch: {
    z: [[-1.94, -1.62], [-1.31, -1.2], [1.49, 1.27], [2.42, 2.1]],
    y: [[0, 0], [.505, .43], [.86, .86], [1.0, 1.08], [1.3, 1.5]],
    xs: .9, xtop: -.02, wheel: .84, roofBack: 0,
  },
  sedan: {
    z: [[-1.94, -2.36], [-1.31, -1.44], [1.49, 1.48], [2.42, 2.46]],
    y: [[0, 0], [.505, .425], [.86, .82], [1.0, 1.0], [1.3, 1.4]],
    xs: .93, xtop: -.03, wheel: .83, roofBack: 0,
  },
  suv: {
    z: [[-1.94, -2.2], [-1.31, -1.45], [1.49, 1.5], [2.42, 2.44]],
    y: [[0, .14], [.505, .66], [.86, 1.08], [1.0, 1.32], [1.3, 1.83]],
    xs: 1.0, xtop: .03, wheel: 1.1, roofBack: 0,
  },
};

export function makeWarp(key) {
  const V = VARIANTS[key]; if (!V) return null;
  const Z = pchip(V.z), Y = pchip(V.y);
  // carry the roof back over the rear deck (hatch / estate shapes): only high up and behind the cabin
  const back = (y, z) => V.roofBack * sm(.8, 1.02, y) * sm(-.7, -1.5, z) * (1 - sm(-1.75, -2.0, z) * .35);
  // the greenhouse stretch only applies to the cabin in the middle of the car; the fenders and haunches either side
  // keep the lower body's mapping (continued at the slope it has at the waistline), so they don't rise with the roof
  const y0 = .86, Y0 = Y(y0), s0 = (Y(y0 + .01) - Y0) / .01;
  const Ylow = y => y <= y0 ? Y(y) : Y0 + (y - y0) * s0;
  const f = (x, y, z) => { const cab = 1 - sm(.6, .9, Math.abs(x)), yl = Ylow(y); return [x * (V.xs + V.xtop * sm(.7, 1.25, y)), yl + (Y(y) - yl) * cab + back(y, z), Z(z)]; };
  return { f, Z, Y, V };
}

// physics dimensions for a variant, straight from the warp
export function variantDims(key) {
  const w = makeWarp(key), V = w.V;
  const r = SRC.r * V.wheel;
  return {
    L: w.Z(SRC.nose) - w.Z(SRC.tail), W: SRC.W * V.xs, H: w.f(0, SRC.H, -.5)[1],
    r, zf: w.Z(SRC.zf), zr: w.Z(SRC.zr), track: SRC.track * V.xs,
  };
}
