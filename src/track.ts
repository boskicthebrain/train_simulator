import * as THREE from 'three';

// Control points: x, z, height. The line runs from Zürich to Wien and x always increases.
const POINTS: [number, number, number][] = [
  [-10000, 0, 6], [-9800, 0, 6], [-9600, 0, 6], [-9400, 0, 6], [-9100, -40, 6], [-8800, -160, 7], [-8500, -310, 9],
  [-8150, -390, 10], [-7800, -330, 9], [-7500, -180, 7], [-7250, -50, 5], [-7050, 10, 5], [-6850, 20, 5], [-6650, 20, 5],
  [-6350, -40, 8], [-6050, -210, 14], [-5750, -360, 18], [-5450, -370, 20], [-5200, -240, 18], [-4900, -120, 17], [-4550, -60, 16],
  [-4050, -40, 16], [-3850, -40, 16], [-3650, -40, 16], [-3350, -100, 16], [-3050, -230, 17], [-2750, -330, 17],
  [-2450, -320, 17], [-2150, -220, 16], [-1850, -120, 16], [-1550, -70, 16],
  [-1300, 40, 14], [-1050, 50, 11], [-800, 5, 8], [-550, -20, 6], [-350, -20, 6], [-150, -20, 6],
  [150, 20, 6], [450, 150, 8], [750, 310, 10], [1050, 390, 11], [1350, 330, 9], [1650, 160, 8], [1950, -10, 7],
  [2200, -85, 6], [2450, -100, 6], [2650, -100, 6], [2850, -100, 6], [3150, -60, 6], [3450, 70, 7], [3750, 220, 8],
  [4050, 280, 9], [4350, 240, 8], [4650, 120, 7], [4950, 30, 6], [5250, 0, 6], [5500, 0, 6], [5700, 0, 6], [5900, 0, 6],
  [6200, 40, 6], [6500, 130, 7], [6800, 220, 8], [7100, 260, 9], [7400, 225, 9], [7700, 100, 9], [8000, -25, 7],
  [8300, -75, 6], [8550, -80, 6], [8800, -80, 6], [9000, -80, 6], [9250, -80, 6], [9500, -80, 6], [9750, -80, 6],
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

/**
 * Each end of the line has a yard. Its tracks leave the main track at the junction and run
 * backwards from there on the left side, seen in driving direction. `tracks` are sideways distances.
 */
export const YARDS: Record<Facing, { name: string; junction: number; length: number; tracks: number[] }> = {
  1: { name: 'Zürich yard', junction: 270, length: 235, tracks: [6] },
  [-1]: { name: 'Wien switching yard', junction: 1000, length: 640, tracks: [6, 11, 16, 21, 26, 31] },
};
const LADDER = 0.16;
/** Distance behind the junction where the ladder of switches is `offset` metres away from the main track. */
export const ladderAt = (offset: number) => offset / LADDER + 15;
/** From here on a car does not block the neighbouring tracks. */
export function yardClear(facing: Facing, track: number) {
  const { tracks } = YARDS[facing];
  return ladderAt(track === tracks.length - 1 ? tracks[track] : tracks[track] + 5);
}

function yardOffset(offset: number, d: number) {
  const ladder = d < 30 ? (LADDER * Math.max(d, 0) ** 2) / 60 : LADDER * (d - 15);
  const blend = 2.5;
  const h = THREE.MathUtils.clamp(0.5 + (offset - ladder) / (2 * blend), 0, 1);
  return offset * (1 - h) + ladder * h - blend * h * (1 - h) * smooth(d, 0, 30);
}

/** Moves a frame sideways. `lat` is a function of the position along the track. */
function shifted(frame: (u: number) => Frame, u: number, lat: (u: number) => number): Frame {
  const f = frame(u);
  const slope = lat(u + 0.5) - lat(u - 0.5);
  f.pos.addScaledVector(f.right, lat(u));
  f.tan.addScaledVector(f.right, slope).normalize();
  f.right.copy(f.tan).cross(UP).normalize();
  return f;
}

/** Position on a yard track, `d` metres behind the junction. */
export function yardFrame(facing: Facing, track: number, d: number): Frame {
  const { junction, tracks } = YARDS[facing];
  return shifted((u) => routeFrame(facing, u), junction - d, (u) => -yardOffset(tracks[track], junction - u));
}

export const PLATFORM_HALF = 85;
/** `side` is the platform side seen from Zürich to Wien: 1 is right, -1 is left. */
export interface Station {
  name: string;
  s: number;
  side: 1 | -1;
  country: 'SBB' | 'ÖBB';
  /** Only trains of the same country stop in villages. */
  village: boolean;
}
export const STATIONS: Station[] = [
  { name: 'Zürich HB', s: 110, side: 1, country: 'SBB', village: false },
  { name: 'Buchs SG', s: at(-6850), side: 1, country: 'SBB', village: true },
  { name: 'St. Anton', s: at(-3850), side: 1, country: 'ÖBB', village: true },
  { name: 'Innsbruck Hbf', s: at(-350), side: 1, country: 'ÖBB', village: false },
  { name: 'Salzburg Hbf', s: at(2650), side: 1, country: 'ÖBB', village: false },
  { name: 'Melk', s: at(5700), side: 1, country: 'ÖBB', village: true },
  { name: 'Wien Hbf', s: LENGTH - 110, side: -1, country: 'ÖBB', village: false },
];
export const [ZURICH, BUCHS, ST_ANTON, INNSBRUCK, SALZBURG, MELK, WIEN] = STATIONS;

/** Additional tracks of the city stations, as distances towards the platform side. */
const HALL_TRACKS = [-20.4, -15.6, -6, 9.8, 14.6];
/** In Zürich the yard track takes the place of the track next to the main track. */
export const hallTracks = (st: Station) => HALL_TRACKS.filter((offset) => st !== ZURICH || offset !== -6);
/** Where the additional tracks have joined the main track, measured from the middle of the station. */
export const HALL_REACH = 215;

export function hallFrame(st: Station, offset: number, s: number): Frame {
  return shifted(mainFrame, s, (u) => {
    const end = (st === ZURICH && u < st.s) || (st === WIEN && u > st.s);
    return offset * st.side * (end ? 1 : 1 - smooth(Math.abs(u - st.s), 92, HALL_REACH));
  });
}

/** Level crossings */
export const CROSSINGS = [
  1450, BUCHS.s - 420, BUCHS.s + 190, ST_ANTON.s - 200, ST_ANTON.s + 700, INNSBRUCK.s + 950, SALZBURG.s - 850,
  SALZBURG.s + 800, MELK.s - 190, MELK.s + 420, WIEN.s - 2350,
];

export const TUNNELS: [number, number][] = [
  [at(-5750) - 120, at(-5450) + 60],
  [at(-1050) - 90, at(-1050) + 90],
  [at(3750) - 80, at(3750) + 80],
];
/** Metres inside the closest tunnel, negative outside. */
export const tunnelDepth = (s: number) =>
  Math.max(...TUNNELS.map(([a, b]) => (b - a) / 2 - Math.abs(s - (a + b) / 2)));

export const WATERS = [
  { x: -8150, z: -150, rx: 230, rz: 420, level: -4, depth: 14 },
  { x: -1500, z: -30, rx: 105, rz: 900, level: -26, depth: 5 },
  { x: 1150, z: 770, rx: 420, rz: 270, level: -1, depth: 14 },
  { x: 7700, z: 100, rx: 115, rz: 1500, level: -4, depth: 12 },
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
