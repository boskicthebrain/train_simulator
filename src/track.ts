import * as THREE from 'three';

// Control points: x, z, height. The train runs through them in this order and loops.
const POINTS: [number, number, number][] = [
  [-250, 300, 4], [-100, 300, 4], [50, 300, 4], [200, 298, 4],
  [380, 262, 6], [490, 160, 9], [525, 10, 10], [460, -140, 8],
  [330, -260, 5], [170, -325, 4], [20, -340, 4], [-130, -318, 5],
  [-280, -240, 9], [-400, -140, 12], [-505, -20, 8], [-540, 110, 4], [-490, 225, 4], [-385, 288, 4],
];

const curve = new THREE.CatmullRomCurve3(
  POINTS.map(([x, z, y]) => new THREE.Vector3(x, y, z)),
  true,
  'centripetal',
);
curve.arcLengthDivisions = 4000;

export const LENGTH = curve.getLength();
const N = Math.round(LENGTH / 2);
const STEP = LENGTH / N;
export const samples = curve.getSpacedPoints(N).slice(0, N);
const UP = new THREE.Vector3(0, 1, 0);

export interface Frame {
  pos: THREE.Vector3;
  tan: THREE.Vector3;
  right: THREE.Vector3;
}

export const mod = (a: number, n: number) => ((a % n) + n) % n;
export const smooth = (x: number, a = 0, b = 1) => THREE.MathUtils.smoothstep(x, a, b);

/** Signed distance along the loop from b to a, in the range -LENGTH/2..LENGTH/2. */
export const along = (a: number, b: number) => mod(a - b + LENGTH / 2, LENGTH) - LENGTH / 2;

function samplePos(s: number) {
  const f = mod(s, LENGTH) / STEP;
  const i = Math.floor(f);
  return samples[i % N].clone().lerp(samples[(i + 1) % N], f - i);
}

export function mainFrame(s: number): Frame {
  const tan = samplePos(s + 2).sub(samplePos(s - 2)).normalize();
  return { pos: samplePos(s), tan, right: tan.clone().cross(UP).normalize() };
}

/** Closest point of the main track. `lat` is the signed sideways offset, positive is right. */
export function nearest(x: number, z: number) {
  let best = Infinity;
  let bi = 0;
  for (let i = 0; i < N; i += 2) {
    const dx = samples[i].x - x;
    const dz = samples[i].z - z;
    const d = dx * dx + dz * dz;
    if (d < best) {
      best = d;
      bi = i;
    }
  }
  const p = samples[bi];
  const q = samples[(bi + 1) % N];
  const tx = (q.x - p.x) / STEP;
  const tz = (q.z - p.z) / STEP;
  const dx = x - p.x;
  const dz = z - p.z;
  const forward = THREE.MathUtils.clamp(dx * tx + dz * tz, -STEP * 1.5, STEP * 1.5);
  const lat = dz * tx - dx * tz;
  const dist = Math.hypot(dx - forward * tx, dz - forward * tz);
  return { s: bi * STEP + forward, dist, lat, y: p.y + ((q.y - p.y) * forward) / STEP };
}

const at = (x: number, z: number) => nearest(x, z).s;

// The yard track joins the main track at JUNCTION and runs backwards from it on the left side.
export const JUNCTION = at(145, 300);
export const YARD_LENGTH = 235;
export const YARD_CLEAR = 72;
const YARD_OFFSET = 6;

/** Position on the yard track, `d` metres behind the junction. */
export function yardFrame(d: number): Frame {
  const f = mainFrame(JUNCTION - d);
  const off = (v: number) => -YARD_OFFSET * smooth(v, 0, 70);
  const slope = -(off(d + 0.5) - off(d - 0.5));
  f.pos.addScaledVector(f.right, off(d));
  f.tan.addScaledVector(f.right, slope).normalize();
  f.right.copy(f.tan).cross(UP).normalize();
  return f;
}

export const PLATFORM_HALF = 85;
export const STATIONS = [
  { name: 'Zürich HB', s: JUNCTION - 160 },
  { name: 'Innsbruck Hbf', s: at(60, -340) },
  { name: 'Buchs SG', s: at(-535, 90) },
];

const tunnelMid = at(-330, -205);
export const TUNNEL: [number, number] = [tunnelMid - 85, tunnelMid + 85];

export const LAKE = { x: 440, z: 30, rx: 190, rz: 125 };
/** 1 inside the lake, 0 on land. */
export const lakeAmount = (x: number, z: number) =>
  1 - smooth(Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz), 0.75, 1.1);

const bridgeAt = (i: number) => lakeAmount(samples[i].x, samples[i].z) > 0.02;
const first = samples.findIndex((_, i) => bridgeAt(i));
let last = first;
while (bridgeAt(last + 1)) last++;
export const BRIDGE: [number, number] = [first * STEP, last * STEP];
