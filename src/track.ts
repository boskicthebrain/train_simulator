import * as THREE from 'three';

// Control points: x, z, height. The line runs from Zürich to Wien and x always increases.
const POINTS: [number, number, number][] = [
  [-6600, 0, 6], [-6400, 0, 6], [-6200, 0, 6], [-6000, 0, 6], [-5700, -40, 6], [-5400, -160, 7], [-5100, -310, 9],
  [-4750, -390, 10], [-4400, -330, 9], [-4100, -180, 7], [-3850, -50, 5], [-3650, 10, 5], [-3450, 20, 5], [-3250, 20, 5],
  [-2950, -40, 8], [-2650, -210, 14], [-2350, -360, 18], [-2050, -370, 20], [-1800, -240, 18], [-1550, -70, 16],
  [-1300, 40, 14], [-1050, 50, 11], [-800, 5, 8], [-550, -20, 6], [-350, -20, 6], [-150, -20, 6],
  [150, 20, 6], [450, 150, 8], [750, 310, 10], [1050, 390, 11], [1350, 330, 9], [1650, 160, 8], [1950, -10, 7],
  [2200, -85, 6], [2450, -100, 6], [2650, -100, 6], [2850, -100, 6], [3150, -60, 6], [3450, 70, 7], [3750, 220, 8],
  [4050, 280, 9], [4350, 230, 9], [4650, 100, 9], [4950, -25, 7], [5250, -75, 6], [5500, -80, 6], [5750, -80, 6],
  [5950, -80, 6], [6150, -80, 6], [6350, -80, 6],
];

const curve = new THREE.CatmullRomCurve3(
  POINTS.map(([x, z, y]) => new THREE.Vector3(x, y, z)),
  false,
  'centripetal',
);
curve.arcLengthDivisions = 12000;

export const LENGTH = curve.getLength();
const N = Math.round(LENGTH / 2);
const STEP = LENGTH / N;
const samples = curve.getSpacedPoints(N);
const UP = new THREE.Vector3(0, 1, 0);

export interface Frame {
  pos: THREE.Vector3;
  tan: THREE.Vector3;
  right: THREE.Vector3;
}

export const smooth = (x: number, a = 0, b = 1) => THREE.MathUtils.smoothstep(x, a, b);

function samplePos(s: number) {
  const f = THREE.MathUtils.clamp(s, 0, LENGTH) / STEP;
  const i = Math.min(Math.floor(f), N - 1);
  return samples[i].clone().lerp(samples[i + 1], f - i);
}

export function mainFrame(s: number): Frame {
  const c = THREE.MathUtils.clamp(s, 0, LENGTH);
  const tan = samplePos(c + 2).sub(samplePos(c - 2)).normalize();
  const pos = samplePos(c).addScaledVector(tan, s - c);
  return { pos, tan, right: tan.clone().cross(UP).normalize() };
}

/** Closest point of the line. `lat` is the signed sideways offset, positive is right. */
export function nearest(x: number, z: number) {
  let lo = 0;
  let hi = N;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].x < x) lo = mid;
    else hi = mid;
  }
  let best = Infinity;
  let bi = lo;
  const look = (from: number, to: number, step: number) => {
    for (let i = Math.max(0, from); i <= Math.min(N, to); i += step) {
      const dx = samples[i].x - x;
      const dz = samples[i].z - z;
      const d = dx * dx + dz * dz;
      if (d < best) {
        best = d;
        bi = i;
      }
    }
  };
  look(lo - 300, lo + 300, 10);
  look(bi - 10, bi + 10, 1);
  const a = Math.min(bi, N - 1);
  const p = samples[a];
  const q = samples[a + 1];
  const tx = (q.x - p.x) / STEP;
  const tz = (q.z - p.z) / STEP;
  const dx = x - p.x;
  const dz = z - p.z;
  const forward = THREE.MathUtils.clamp(dx * tx + dz * tz, -STEP * 1.5, STEP * 1.5);
  return {
    s: a * STEP + forward,
    dist: Math.hypot(dx - forward * tx, dz - forward * tz),
    lat: dz * tx - dx * tz,
    y: p.y + ((q.y - p.y) * forward) / STEP,
  };
}

const at = (x: number) => nearest(x, POINTS.find((p) => p[0] === x)![1]).s;

/** A train facing 1 drives from Zürich to Wien, a train facing -1 drives back. */
export type Facing = 1 | -1;

/** Position in driving direction: 0 is the buffer stop behind the train's first station. */
export function routeFrame(facing: Facing, u: number): Frame {
  if (facing === 1) return mainFrame(u);
  const f = mainFrame(LENGTH - u);
  f.tan.negate();
  f.right.negate();
  return f;
}
export const lineS = (facing: Facing, u: number) => (facing === 1 ? u : LENGTH - u);

// Each end of the line has a yard. Its track joins the main track at JUNCTION and runs
// backwards from there on the left side, seen in driving direction.
export const JUNCTION = 270;
export const YARD_LENGTH = 235;
export const YARD_CLEAR = 72;
const YARD_OFFSET = 6;

/** Position on a yard track, `d` metres behind the junction. */
export function yardFrame(facing: Facing, d: number): Frame {
  const f = routeFrame(facing, JUNCTION - d);
  const off = (v: number) => -YARD_OFFSET * smooth(v, 0, 70);
  const slope = -(off(d + 0.5) - off(d - 0.5));
  f.pos.addScaledVector(f.right, off(d));
  f.tan.addScaledVector(f.right, slope).normalize();
  f.right.copy(f.tan).cross(UP).normalize();
  return f;
}

export const PLATFORM_HALF = 85;
/** `side` is the platform side seen from Zürich to Wien: 1 is right, -1 is left. */
export const STATIONS: { name: string; s: number; side: 1 | -1 }[] = [
  { name: 'Zürich HB', s: 110, side: 1 },
  { name: 'Buchs SG', s: at(-3450), side: 1 },
  { name: 'Innsbruck Hbf', s: at(-350), side: 1 },
  { name: 'Salzburg Hbf', s: at(2650), side: 1 },
  { name: 'Wien Hbf', s: LENGTH - 110, side: -1 },
];

export const TUNNELS: [number, number][] = [
  [at(-2350) - 120, at(-2050) + 60],
  [at(-1050) - 90, at(-1050) + 90],
  [at(3750) - 80, at(3750) + 80],
];
/** Metres inside the closest tunnel, negative outside. */
export const tunnelDepth = (s: number) =>
  Math.max(...TUNNELS.map(([a, b]) => (b - a) / 2 - Math.abs(s - (a + b) / 2)));

export const WATERS = [
  { x: -4750, z: -150, rx: 230, rz: 420, level: -4, depth: 14 },
  { x: -1500, z: -30, rx: 105, rz: 900, level: -26, depth: 5 },
  { x: 1150, z: 770, rx: 420, rz: 270, level: -1, depth: 14 },
  { x: 4650, z: 100, rx: 115, rz: 1500, level: -4, depth: 12 },
];
/** 1 in the middle of a lake or river, 0 on land. */
export const waterAmount = (w: (typeof WATERS)[number], x: number, z: number) =>
  1 - smooth(Math.hypot((x - w.x) / w.rx, (z - w.z) / w.rz), 0.75, 1.1);

export const BRIDGES: [number, number][] = [];
samples.forEach((p, i) => {
  if (!WATERS.some((w) => waterAmount(w, p.x, p.z) > 0.02)) return;
  const last = BRIDGES[BRIDGES.length - 1];
  if (last && i * STEP - last[1] < STEP * 1.5) last[1] = i * STEP;
  else BRIDGES.push([i * STEP, i * STEP]);
});
