import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const STEP_LENGTH = 2;

export interface Frame {
  pos: THREE.Vector3;
  tan: THREE.Vector3;
  right: THREE.Vector3;
}

export const smooth = (x: number, a = 0, b = 1) => THREE.MathUtils.smoothstep(x, a, b);

export type Dir = 1 | -1;

/** One railway line. Positions on it are metres `s` from its start. */
export class Line {
  samples: THREE.Vector3[] = [];
  length: number;
  step: number;
  bridges: [number, number][] = [];
  tunnels: [number, number][] = [];
  private n: number;

  constructor(public id: string, public index: number, points: THREE.Vector3[]) {
    const along = [0];
    for (let i = 1; i < points.length; i++) along.push(along[i - 1] + points[i].distanceTo(points[i - 1]));
    this.length = along[along.length - 1];
    this.n = Math.round(this.length / STEP_LENGTH);
    this.step = this.length / this.n;
    let k = 0;
    for (let i = 0; i <= this.n; i++) {
      const d = Math.min(i * this.step, this.length);
      while (k < points.length - 2 && along[k + 1] < d) k++;
      this.samples.push(points[k].clone().lerp(points[k + 1], (d - along[k]) / (along[k + 1] - along[k])));
    }
  }

  private position(s: number) {
    const f = THREE.MathUtils.clamp(s, 0, this.length) / this.step;
    const i = Math.min(Math.floor(f), this.n - 1);
    return this.samples[i].clone().lerp(this.samples[i + 1], f - i);
  }

  frame = (s: number): Frame => {
    const c = THREE.MathUtils.clamp(s, 0, this.length);
    const tan = this.position(c + 2).sub(this.position(c - 2)).normalize();
    const pos = this.position(c).addScaledVector(tan, s - c);
    return { pos, tan, right: tan.clone().cross(UP).normalize() };
  };

  /** Closest position on this line. */
  at(x: number, z: number) {
    let best = Infinity;
    let s = 0;
    this.samples.forEach((p, i) => {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) [best, s] = [d, i * this.step];
    });
    return s;
  }

  /** Metres inside the closest tunnel, negative outside. */
  tunnelDepth(s: number) {
    let depth = -Infinity;
    for (const [a, b] of this.tunnels) depth = Math.max(depth, (b - a) / 2 - Math.abs(s - (a + b) / 2));
    return depth;
  }
}

type Point = [x: number, z: number, height: number];
const LINES: Line[] = [];

// Zürich - Buchs - St. Anton - Innsbruck - Salzburg - Melk - Wien
const MAIN_POINTS: Point[] = [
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
const mainCurve = new THREE.CatmullRomCurve3(MAIN_POINTS.map(([x, z, y]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
export const MAIN = new Line('main', 0, mainCurve.getPoints(20000));
LINES.push(MAIN);
export const LENGTH = MAIN.length;

/** A branch leaves or joins the main line at `s`. */
export interface Joint {
  branch: Line;
  end: 'start' | 'end';
  s: number;
  /** Trains going this way on the main line can turn off onto the branch. */
  dir: Dir;
  /** The branch turns off to the left (-1) or right (1). */
  side: Dir;
}
export const JOINTS: Joint[] = [];

/** All branches leave the main line eastwards and join it eastwards again, or end at a terminal station. */
function branch(id: string, from: number, points: Point[], to?: number) {
  const s0 = MAIN.at(from, 0);
  const knots = points.map(([x, z, y]) => new THREE.Vector3(x, y, z));
  const start = MAIN.frame(s0);
  knots.unshift(start.pos);
  const s1 = to === undefined ? undefined : MAIN.at(to, MAIN_POINTS.reduce((a, b) => (Math.abs(b[0] - to) < Math.abs(a[0] - to) ? b : a))[1]);
  const finish = s1 === undefined ? undefined : MAIN.frame(s1);
  if (finish) knots.push(finish.pos);
  const last = knots.length - 1;
  const tangent = (i: number) => {
    if (i === 0) return start.tan.clone();
    if (i === last) return finish ? finish.tan.clone() : knots[i].clone().sub(knots[i - 1]).normalize();
    const [a, b] = [knots[i].clone().sub(knots[i - 1]), knots[i + 1].clone().sub(knots[i])];
    const [la, lb] = [a.length(), b.length()];
    return a.multiplyScalar(lb / la).add(b.multiplyScalar(la / lb)).normalize();
  };
  const dense: THREE.Vector3[] = [];
  for (let i = 0; i < last; i++) {
    const reach = knots[i].distanceTo(knots[i + 1]) / 3;
    const bend = new THREE.CubicBezierCurve3(
      knots[i], knots[i].clone().addScaledVector(tangent(i), reach),
      knots[i + 1].clone().addScaledVector(tangent(i + 1), -reach), knots[i + 1],
    );
    dense.push(...bend.getPoints(400).slice(i ? 1 : 0));
  }
  const line = new Line(id, LINES.length, dense);
  LINES.push(line);
  const add = (end: Joint['end'], s: number, dir: Dir, away: THREE.Vector3) => {
    const f = MAIN.frame(s);
    const side = Math.sign(away.clone().sub(f.pos).dot(f.right)) * dir as Dir;
    JOINTS.push({ branch: line, end, s, dir, side });
  };
  add('start', s0, 1, line.frame(250).pos);
  if (s1 !== undefined) add('end', s1, -1, line.frame(line.length - 250).pos);
  return line;
}

// Zürich - Basel - Bern - Montreux - Genève
export const WEST = branch('west', -8950, [
  [-8790, -330, 7], [-8800, -700, 8], [-9050, -1050, 8], [-9450, -1300, 7], [-9900, -1430, 6],
  [-10350, -1450, 6], [-10600, -1450, 6], [-10850, -1450, 6], [-11100, -1450, 6],
  [-11500, -1360, 7], [-11900, -1100, 9], [-12250, -750, 10], [-12600, -500, 9],
  [-12950, -430, 8], [-13200, -430, 8], [-13450, -430, 8], [-13700, -430, 8],
  [-14050, -330, 9], [-14350, -50, 11], [-14520, 350, 11], [-14660, 750, 9],
  [-14850, 1100, 8], [-15000, 1300, 8], [-15150, 1500, 8], [-15300, 1700, 8],
  [-15580, 1950, 7], [-15960, 2080, 6], [-16350, 2100, 6], [-16600, 2100, 6], [-16850, 2100, 6], [-17100, 2100, 6],
]);

// Zürich - Luzern - Göschenen - Lugano - St. Moritz - Innsbruck
export const SOUTH = branch('gotthard', -8800, [
  [-8580, -200, 8], [-8480, 0, 8], [-8455, 260, 8], [-8520, 560, 8], [-8700, 880, 8], [-8930, 1210, 7], [-9130, 1550, 6],
  [-9300, 1900, 6], [-9400, 2130, 6], [-9500, 2360, 6], [-9600, 2590, 6], [-9700, 2820, 6],
  [-9790, 3180, 9], [-9730, 3560, 13], [-9510, 3900, 18], [-9220, 4180, 21],
  [-9000, 4350, 22], [-8800, 4500, 22], [-8600, 4650, 22], [-8400, 4800, 22],
  [-8100, 5030, 22], [-7800, 5270, 20], [-7480, 5520, 17], [-7150, 5700, 13],
  [-6900, 5770, 11], [-6650, 5780, 10], [-6400, 5780, 10], [-6150, 5780, 10],
  [-5800, 5700, 11], [-5450, 5450, 14], [-5200, 5100, 18], [-5040, 4700, 22], [-4950, 4320, 25],
  [-4900, 4060, 26], [-4850, 3810, 26], [-4800, 3560, 26], [-4750, 3310, 26],
  [-4600, 2920, 24], [-4300, 2530, 20], [-3950, 2180, 17], [-3600, 1820, 16], [-3300, 1420, 16], [-3010, 970, 16],
  [-2760, 510, 16], [-2530, 130, 16], [-2290, -90, 16],
], -1950);

// Salzburg - České Budějovice - Tábor - Praha - Kutná Hora - Brno - Břeclav - Wien
export const NORTH = branch('north', 4150, [
  [4420, 130, 8], [4590, -180, 8], [4620, -580, 9], [4450, -1000, 10], [4200, -1390, 10],
  [4000, -1680, 10], [3850, -1880, 10], [3700, -2080, 10], [3550, -2280, 10],
  [3320, -2640, 11], [3190, -3030, 13], [3150, -3400, 14],
  [3150, -3650, 14], [3150, -3900, 14], [3150, -4150, 14], [3160, -4420, 14], [3270, -4820, 12], [3520, -5200, 10], [3870, -5500, 8],
  [4250, -5680, 6], [4600, -5745, 6], [4850, -5750, 6], [5100, -5750, 6], [5350, -5750, 6],
  [5700, -5720, 7], [6100, -5590, 9], [6440, -5350, 10],
  [6700, -5120, 10], [6880, -4950, 10], [7060, -4780, 10], [7240, -4610, 10],
  [7510, -4300, 11], [7660, -3960, 11], [7840, -3620, 9],
  [8050, -3400, 7], [8230, -3230, 7], [8410, -3060, 7], [8590, -2890, 7],
  [8800, -2590, 7], [8850, -2240, 6], [8750, -1950, 6], [8640, -1730, 6], [8530, -1510, 6], [8420, -1290, 6],
  [8220, -980, 6], [8040, -680, 6], [7990, -380, 6], [8070, -170, 6],
], 8290);

// Salzburg - Bischofshofen - Villach - Graz - Semmering - Wien
export const ALPS = branch('alps', 3250, [
  [3530, 230, 7], [3620, 560, 8], [3500, 960, 9], [3230, 1360, 11], [3010, 1770, 14],
  [2950, 2100, 16], [2950, 2350, 16], [2950, 2600, 16], [2950, 2850, 16],
  [3040, 3250, 18], [3280, 3610, 20], [3600, 3920, 20], [3950, 4160, 17],
  [4300, 4280, 13], [4550, 4300, 12], [4800, 4300, 12], [5050, 4300, 12],
  [5400, 4220, 12], [5700, 4000, 10], [6000, 3760, 9], [6350, 3620, 8],
  [6600, 3600, 8], [6850, 3600, 8], [7100, 3600, 8], [7440, 3520, 9], [7690, 3280, 12], [7750, 2960, 15],
  [7650, 2700, 16], [7550, 2470, 16], [7450, 2240, 16], [7350, 2010, 16],
  [7140, 1700, 14], [6800, 1450, 12], [6450, 1250, 10], [6260, 980, 9], [6330, 660, 8], [6580, 400, 8],
], 6950);

// Buchs - Lindau - Stuttgart - Frankfurt - Köln - Goslar - Berlin - Nürnberg - München - Prien - Salzburg
export const GERMANY = branch('germany', -6300, [
  [-6060, -250, 10], [-5970, -540, 9], [-6010, -880, 8],
  [-6100, -1200, 7], [-6100, -1450, 7], [-6100, -1700, 7], [-6100, -1950, 7],
  [-6250, -2350, 8], [-6600, -2700, 10], [-7050, -2930, 11],
  [-7400, -3000, 11], [-7650, -3000, 11], [-7900, -3000, 11], [-8150, -3000, 11],
  [-8550, -3060, 11], [-8950, -3240, 10], [-9350, -3480, 8], [-9700, -3650, 7],
  [-10050, -3700, 7], [-10300, -3700, 7], [-10550, -3700, 7], [-10800, -3700, 7],
  [-11200, -3760, 10], [-11600, -3960, 13], [-11880, -4280, 12], [-12000, -4650, 9],
  [-12020, -4950, 7], [-12020, -5200, 7], [-12020, -5450, 7], [-12020, -5700, 7],
  [-11940, -6050, 8], [-11700, -6370, 9], [-11320, -6570, 9], [-10900, -6650, 9], [-10300, -6620, 12], [-9800, -6560, 14],
  [-9400, -6550, 14], [-9150, -6550, 14], [-8900, -6550, 14], [-8650, -6550, 14],
  [-8150, -6490, 12], [-7650, -6350, 9], [-7150, -6270, 7], [-6650, -6280, 6],
  [-6200, -6300, 6], [-5950, -6300, 6], [-5700, -6300, 6], [-5450, -6300, 6],
  [-5000, -6250, 7], [-4600, -6060, 8], [-4280, -5750, 9], [-4050, -5400, 10],
  [-3900, -5130, 10], [-3775, -4913, 10], [-3650, -4696, 10], [-3525, -4479, 10],
  [-3300, -4130, 11], [-3000, -3800, 12], [-2650, -3510, 12], [-2280, -3300, 11],
  [-1950, -3120, 10], [-1730, -3001, 10], [-1510, -2882, 10], [-1290, -2763, 10],
  [-850, -2520, 10], [-420, -2260, 10], [-100, -1960, 9], [30, -1700, 9],
  [60, -1450, 8], [60, -1200, 8], [60, -950, 8], [60, -700, 8],
  [110, -410, 8], [260, -130, 8], [500, 90, 9],
], 820);

// S-Bahn: Floridsdorf - Handelskai - Praterstern - Wien Mitte - Rennweg - Flughafen Wien
export const SBAHN = branch('sbahn', 7060, [
  [7240, 350, 9], [7320, 520, 9], [7330, 700, 9], [7330, 850, 9], [7330, 1000, 9],
  [7420, 1200, 9], [7620, 1320, 9], [7850, 1350, 8], [8000, 1350, 8], [8150, 1350, 8],
  [8430, 1270, 7], [8680, 1080, 6], [8950, 980, 6], [9100, 980, 6], [9250, 980, 6],
  [9550, 1000, 6], [9850, 1040, 6], [10000, 1060, 6], [10150, 1080, 6],
  [10440, 1190, 6], [10620, 1400, 6], [10680, 1650, 6], [10680, 1800, 6], [10680, 1950, 6],
  [10600, 2320, 6], [10380, 2660, 6], [10050, 2880, 6], [9700, 2950, 6], [9450, 2950, 6], [9200, 2950, 6], [8950, 2950, 6],
]);

export { LINES };

// ---- Closest track

const COARSE = 10;
const coarse = LINES.flatMap((line) => line.samples.flatMap((p, i) => (i % COARSE ? [] : [{ line, i, x: p.x, z: p.z, y: p.y }])));
const CELL = 64;
const near = new Map<number, typeof coarse>();
const key = (i: number, k: number) => (i + 2000) * 4096 + (k + 2000);

function candidates(x: number, z: number) {
  const [i, k] = [Math.floor(x / CELL), Math.floor(z / CELL)];
  const id = key(i, k);
  let list = near.get(id);
  if (!list) {
    const [cx, cz] = [(i + 0.5) * CELL, (k + 0.5) * CELL];
    let best = Infinity;
    for (const c of coarse) best = Math.min(best, (c.x - cx) ** 2 + (c.z - cz) ** 2);
    const reach = (Math.sqrt(best) + CELL * 1.42 + 24) ** 2;
    list = coarse.filter((c) => (c.x - cx) ** 2 + (c.z - cz) ** 2 <= reach);
    near.set(id, list);
  }
  return list;
}

function refine(line: Line, around: number, x: number, z: number) {
  const { samples, step } = line;
  const n = samples.length - 1;
  let best = Infinity;
  let bi = around;
  for (let i = Math.max(0, around - COARSE); i <= Math.min(n, around + COARSE); i++) {
    const d = (samples[i].x - x) ** 2 + (samples[i].z - z) ** 2;
    if (d < best) [best, bi] = [d, i];
  }
  const a = Math.min(bi, n - 1);
  const p = samples[a];
  const q = samples[a + 1];
  const tx = (q.x - p.x) / step;
  const tz = (q.z - p.z) / step;
  const dx = x - p.x;
  const dz = z - p.z;
  const forward = THREE.MathUtils.clamp(dx * tx + dz * tz, -step * 1.5, step * 1.5);
  return {
    line,
    s: a * step + forward,
    dist: Math.hypot(dx - forward * tx, dz - forward * tz),
    lat: dz * tx - dx * tz,
    y: p.y + ((q.y - p.y) * forward) / step,
  };
}

const bestD = new Float64Array(LINES.length);
const bestI = new Int32Array(LINES.length);
/** Closest point of all lines. `lat` is the signed sideways offset, positive is right. */
export function nearest(x: number, z: number) {
  bestD.fill(Infinity);
  for (const c of candidates(x, z)) {
    const d = (c.x - x) ** 2 + (c.z - z) ** 2;
    if (d < bestD[c.line.index]) {
      bestD[c.line.index] = d;
      bestI[c.line.index] = c.i;
    }
  }
  const limit = (Math.sqrt(Math.min(...bestD)) + 11) ** 2;
  let result: ReturnType<typeof refine> | undefined;
  for (const line of LINES) {
    if (bestD[line.index] > limit) continue;
    const r = refine(line, bestI[line.index], x, z);
    if (!result || r.dist < result.dist) result = r;
  }
  return result!;
}

/** Three tracks lie next to each other: the player's in the middle and one for the traffic each way on its left. */
export const LANE = { 1: -4.6, [-1]: -9.2 } as Record<Dir, number>;

/** Whether a place is on or right next to the tracks of a line other than `own`. */
export function onOtherTracks(own: Line, x: number, z: number, margin: number) {
  return LINES.some((line) => {
    if (line === own) return false;
    let best = Infinity;
    let bi = 0;
    for (let i = 0; i < line.samples.length; i += COARSE) {
      const d = (line.samples[i].x - x) ** 2 + (line.samples[i].z - z) ** 2;
      if (d < best) [best, bi] = [d, i];
    }
    if (best > 60 ** 2) return false;
    const { lat, dist } = refine(line, bi, x, z);
    return dist < 40 && lat > LANE[-1] - 2 - margin && lat < 2 + margin;
  });
}

// ---- Yards

/** A train facing 1 drives from Zürich to Wien, a train facing -1 drives back. */
export type Facing = Dir;

/** Position in driving direction: 0 is the buffer stop behind the train's first station. */
export function routeFrame(facing: Facing, u: number): Frame {
  return facing === 1 ? MAIN.frame(u) : flip(MAIN.frame(LENGTH - u));
}
export function flip(f: Frame) {
  f.tan.negate();
  f.right.negate();
  return f;
}

/**
 * Zürich and Wien have a yard. Its tracks leave the main track at the junction and run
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

// ---- Stations

export type Country = 'SBB' | 'ÖBB' | 'ČD' | 'DB';
export const PLATFORM_HALF = 85;
/** `side` is the platform side seen along the line: 1 is right, -1 is left. */
export interface Station {
  name: string;
  line: Line;
  s: number;
  side: Dir;
  country: Country;
  /** Only trains of the same country stop in villages. */
  village: boolean;
  /** The line begins (-1) or ends (1) here. */
  terminal?: Dir;
  /** Stop of the Vienna S-Bahn. */
  sbahn?: boolean;
}
const station = (name: string, line: Line, country: Country, village: boolean, x: number, z: number): Station =>
  ({ name, line, s: line.at(x, z), side: 1, country, village });
export const STATIONS: Station[] = [
  { name: 'Zürich HB', line: MAIN, s: 110, side: 1, country: 'SBB', village: false, terminal: -1 },
  station('Buchs SG', MAIN, 'SBB', true, -6850, 20),
  station('St. Anton', MAIN, 'ÖBB', true, -3850, -40),
  station('Innsbruck Hbf', MAIN, 'ÖBB', false, -350, -20),
  station('Salzburg Hbf', MAIN, 'ÖBB', false, 2650, -100),
  station('Melk', MAIN, 'ÖBB', true, 5700, 0),
  { name: 'Wien Hbf', line: MAIN, s: LENGTH - 110, side: -1, country: 'ÖBB', village: false, terminal: 1 },
  station('Basel SBB', WEST, 'SBB', false, -10725, -1450),
  station('Bern', WEST, 'SBB', false, -13325, -430),
  station('Montreux', WEST, 'SBB', true, -15075, 1400),
  { name: 'Genève', line: WEST, s: WEST.length - 110, side: 1, country: 'SBB', village: false, terminal: 1 },
  station('Luzern', SOUTH, 'SBB', false, -9500, 2360),
  station('Göschenen', SOUTH, 'SBB', true, -8800, 4500),
  station('Lugano', SOUTH, 'SBB', false, -6525, 5780),
  station('St. Moritz', SOUTH, 'SBB', true, -4825, 3685),
  station('Č. Budějovice', NORTH, 'ČD', false, 3775, -1980),
  station('Tábor', NORTH, 'ČD', true, 3150, -3900),
  station('Praha hl.n.', NORTH, 'ČD', false, 4975, -5750),
  station('Kutná Hora', NORTH, 'ČD', true, 6970, -4865),
  station('Brno hl.n.', NORTH, 'ČD', false, 8320, -3145),
  station('Břeclav', NORTH, 'ČD', true, 8585, -1620),
  station('Bischofshofen', ALPS, 'ÖBB', true, 2950, 2475),
  station('Villach Hbf', ALPS, 'ÖBB', false, 4675, 4300),
  station('Graz Hbf', ALPS, 'ÖBB', false, 6850, 3600),
  station('Semmering', ALPS, 'ÖBB', true, 7500, 2355),
  station('Lindau', GERMANY, 'DB', true, -6100, -1575),
  station('Stuttgart Hbf', GERMANY, 'DB', false, -7775, -3000),
  station('Frankfurt Hbf', GERMANY, 'DB', false, -10425, -3700),
  station('Köln Hbf', GERMANY, 'DB', false, -12020, -5325),
  station('Goslar', GERMANY, 'DB', true, -9025, -6550),
  station('Berlin Hbf', GERMANY, 'DB', false, -5825, -6300),
  station('Nürnberg Hbf', GERMANY, 'DB', false, -3713, -4805),
  station('München Hbf', GERMANY, 'DB', false, -1620, -2942),
  station('Prien', GERMANY, 'DB', true, 60, -1075),
  { ...station('Floridsdorf', SBAHN, 'ÖBB', true, 7330, 850), sbahn: true },
  { ...station('Handelskai', SBAHN, 'ÖBB', true, 8000, 1350), sbahn: true },
  { ...station('Praterstern', SBAHN, 'ÖBB', true, 9100, 980), sbahn: true },
  { ...station('Wien Mitte', SBAHN, 'ÖBB', true, 10000, 1060), sbahn: true },
  { ...station('Rennweg', SBAHN, 'ÖBB', true, 10680, 1800), sbahn: true },
  { name: 'Flughafen Wien', line: SBAHN, s: SBAHN.length - 110, side: 1, country: 'ÖBB', village: true, terminal: 1, sbahn: true },
];
const named = (name: string) => STATIONS.find((st) => st.name.startsWith(name))!;
export const [ZURICH, BUCHS, ST_ANTON, INNSBRUCK, SALZBURG, MELK, WIEN] = STATIONS;
export const [BASEL, BERN, GENEVE, LUZERN, LUGANO, BUDEJOVICE, PRAHA, BRNO, VILLACH, GRAZ] =
  ['Basel', 'Bern', 'Genève', 'Luzern', 'Lugano', 'Č.', 'Praha', 'Brno', 'Villach', 'Graz'].map(named);
export const [STUTTGART, FRANKFURT, KOLN, BERLIN, NURNBERG, MUNCHEN, FLORIDSDORF, HANDELSKAI, PRATERSTERN, AIRPORT] =
  ['Stuttgart', 'Frankfurt', 'Köln', 'Berlin', 'Nürnberg', 'München', 'Floridsdorf', 'Handelskai', 'Praterstern', 'Flughafen'].map(named);
/** The S-Bahn of the traffic turns around at both ends of its line. */
export const turnsAt = (st: Station) => !!st.terminal || st === FLORIDSDORF;
/** Station where the trains of a country start. */
export const HOME: Record<Country, Station> = { SBB: ZURICH, 'ÖBB': WIEN, 'ČD': PRAHA, DB: MUNCHEN };

/** Where the additional tracks of a city station have joined the others, measured from its middle. */
export const HALL_REACH = 215;
/** The traffic tracks spread out earlier at a terminal, because a yard follows. */
const TERMINAL_REACH = [175, 320];

const laneTarget = (st: Station, dir: Dir) => (st.sbahn ? LANE[1] : st.terminal ? (st.side > 0 ? -15.6 : -14.6) : dir > 0 ? -6 : -15.6);
/** Sideways position of the track for the traffic in one direction. */
export function laneLat(line: Line, dir: Dir, s: number) {
  for (const st of STATIONS) {
    if (st.line !== line || (st.village && !turnsAt(st))) continue;
    const d = Math.abs(s - st.s);
    const [a, b] = turnsAt(st) ? TERMINAL_REACH : [92, HALL_REACH];
    if (d < b) return THREE.MathUtils.lerp(laneTarget(st, dir), LANE[dir], smooth(d, a, b));
  }
  return LANE[dir];
}
export const laneFrame = (line: Line, dir: Dir, s: number) => shifted(line.frame, s, (u) => laneLat(line, dir, u));

/** Additional tracks inside a city station. In Zürich the yard track takes the place of one of them. */
export function hallTracks(st: Station) {
  if (st === WIEN) return [20.4, 15.6, 6, -9.8];
  return st.terminal === 1 ? [-20.4, -6, 9.8, 14.6] : [-20.4, 9.8, 14.6];
}
export function hallFrame(st: Station, lat: number, s: number): Frame {
  return shifted(st.line.frame, s, (u) => {
    const base = lat < -20 ? laneLat(st.line, -1, u) : 0;
    const end = st.terminal && (u - st.s) * st.terminal > 0;
    return end ? lat : THREE.MathUtils.lerp(lat, base, smooth(Math.abs(u - st.s), 92, HALL_REACH));
  });
}

// ---- Things along the lines

export interface Crossing { line: Line; s: number }
const beside = (name: string, ...offsets: number[]): Crossing[] => offsets.map((o) => ({ line: named(name).line, s: named(name).s + o }));
export const CROSSINGS: Crossing[] = [
  ...beside('Buchs', -420, 190), ...beside('St. Anton', -200, 700), ...beside('Innsbruck', 1650), ...beside('Salzburg', -850),
  ...beside('Melk', -190, 420), ...beside('Wien', -2700), ...beside('Bern', 1000), ...beside('Montreux', -210, 260),
  ...beside('Luzern', -900), ...beside('Göschenen', -230), ...beside('St. Moritz', -230, 420), ...beside('Č.', -650, 800),
  ...beside('Tábor', -200, 330), ...beside('Kutná', -210, 300), ...beside('Břeclav', -240, 200),
  ...beside('Bischofshofen', -220, 240), ...beside('Graz', -900), ...beside('Semmering', 210),
  ...beside('Lindau', -210, 260), ...beside('Stuttgart', 900), ...beside('Goslar', -220, 230), ...beside('Nürnberg', 950), ...beside('Prien', -210, 220),
];

const span = (line: Line, a: [number, number], b: [number, number], before = 0, after = 0): [number, number] =>
  [line.at(...a) - before, line.at(...b) + after];
MAIN.tunnels = [
  span(MAIN, [-5750, -360], [-5450, -370], 120, 60), span(MAIN, [-1050, 50], [-1050, 50], 90, 90), span(MAIN, [3750, 220], [3750, 220], 60, 60),
];
WEST.tunnels = [span(WEST, [-12250, -750], [-12250, -750], 110, 110)];
SOUTH.tunnels = [span(SOUTH, [-8100, 5030], [-7480, 5520]), span(SOUTH, [-5200, 5100], [-5200, 5100], 100, 100)];
ALPS.tunnels = [span(ALPS, [3280, 3610], [3950, 4160])];
GERMANY.tunnels = [span(GERMANY, [-11600, -3960], [-11600, -3960], 120, 120)];

export const WATERS = [
  { x: -8150, z: -150, rx: 230, rz: 420, level: -4, depth: 14 },
  { x: -1500, z: -30, rx: 105, rz: 900, level: -26, depth: 5 },
  { x: 1150, z: 770, rx: 420, rz: 270, level: -1, depth: 14 },
  { x: 7700, z: 100, rx: 115, rz: 1500, level: -4, depth: 12 },
  { x: -16500, z: 2790, rx: 800, rz: 340, level: 0, depth: 14 },
  { x: -8900, z: 2690, rx: 330, rz: 420, level: -2, depth: 14 },
  { x: -6600, z: 6400, rx: 820, rz: 320, level: 2, depth: 14 },
  { x: -4400, z: 3780, rx: 200, rz: 280, level: 18, depth: 12 },
  { x: 4060, z: -5600, rx: 95, rz: 950, level: -5, depth: 9 },
  { x: 5560, z: 4120, rx: 80, rz: 700, level: 0, depth: 9 },
  { x: -6700, z: -1500, rx: 400, rz: 480, level: 0, depth: 12 },
  { x: -11480, z: -6400, rx: 95, rz: 900, level: -3, depth: 10 },
  { x: -4800, z: -6250, rx: 70, rz: 800, level: -2, depth: 8 },
  { x: 720, z: -1180, rx: 420, rz: 330, level: 2, depth: 12 },
];
/** 1 in the middle of a lake or river, 0 on land. */
export function waterAmount(w: (typeof WATERS)[number], x: number, z: number) {
  const dx = (x - w.x) / w.rx;
  const dz = (z - w.z) / w.rz;
  if (dx > 1.1 || dx < -1.1 || dz > 1.1 || dz < -1.1) return 0;
  return 1 - smooth(Math.hypot(dx, dz), 0.75, 1.1);
}
for (const line of LINES) {
  const { bridges, step } = line;
  line.samples.forEach((p, i) => {
    if (!WATERS.some((w) => waterAmount(w, p.x, p.z) > 0.02)) return;
    const last = bridges[bridges.length - 1];
    if (last && i * step - last[1] < step * 1.5) last[1] = i * step;
    else bridges.push([i * step, i * step]);
  });
}

// ---- Height of the land far from the tracks: a smooth mix of the heights of all lines

export const BOUNDS = { x0: -18600, x1: 11300, z0: -7600, z1: 7700 };
const GRID = 128;
const columns = Math.ceil((BOUNDS.x1 - BOUNDS.x0) / GRID) + 40;
const rows = Math.ceil((BOUNDS.z1 - BOUNDS.z0) / GRID) + 40;
const land = new Float32Array(columns * rows);
{
  const heights = coarse.filter((_, i) => i % 5 === 0);
  for (let k = 0; k < rows; k++) {
    for (let i = 0; i < columns; i++) {
      const x = BOUNDS.x0 + (i - 20) * GRID;
      const z = BOUNDS.z0 + (k - 20) * GRID;
      let sum = 0;
      let weights = 0;
      for (const c of heights) {
        const w = 1 / ((c.x - x) ** 2 + (c.z - z) ** 2 + 900) ** 2;
        sum += c.y * w;
        weights += w;
      }
      land[k * columns + i] = sum / weights;
    }
  }
}
export function landHeight(x: number, z: number) {
  const fx = THREE.MathUtils.clamp((x - BOUNDS.x0) / GRID + 20, 0, columns - 1.01);
  const fz = THREE.MathUtils.clamp((z - BOUNDS.z0) / GRID + 20, 0, rows - 1.01);
  const i = Math.floor(fx);
  const k = Math.floor(fz);
  const [u, v] = [fx - i, fz - k];
  const a = k * columns + i;
  return (land[a] * (1 - u) + land[a + 1] * u) * (1 - v) + (land[a + columns] * (1 - u) + land[a + columns + 1] * u) * v;
}
