import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type Busy, buildCrossings, carParts } from './crossings';
import {
  GAP, METAL, STONE, facingTrack, gable, instances, mat, matrix, part, scatter, sweep, trackMatrix,
} from './shapes';
import { isOpen } from './fronts';
import { buildStations, buildYard } from './stations';
import {
  AIRPORT, BASEL, BERLIN, BERN, BOUNDS, BRNO, BUCHS, BUDEJOVICE, CROSSINGS, type Dir, type Facing, FRANKFURT, type Frame, GENEVE, GRAZ, HALL_REACH, HANDELSKAI, KOLN, MUNCHEN, NURNBERG, PRATERSTERN, STUTTGART, INNSBRUCK, LENGTH,
  LINES, LUGANO, LUZERN, type Line, MAIN, MELK, PLATFORM_HALF, PRAHA, SALZBURG, STATIONS, ST_ANTON, type Station, VILLACH, WATERS, WIEN,
  YARDS, ZURICH, hallFrame, hallTracks, ladderAt, laneFrame, landHeight, nearest, onOtherTracks, smooth, waterAmount, yardFrame,
} from './track';

let seed = 7;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

const TABLE = Float32Array.from({ length: 65536 }, () => random());
const hash = (x: number, y: number) => TABLE[((x & 255) << 8) | (y & 255)];
function noise(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const u = smooth(x - ix);
  const v = smooth(y - iy);
  const a = hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u;
  const b = hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u;
  return a * (1 - v) + b * v;
}
function fbm(x: number, y: number) {
  return noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3) * 0.17;
}

/** Cities along the lines: where they are and how they look. */
interface City { line: Line; from: number; to: number; towers: number; walls: string[] }
const around = (st: Station, reach: number, towers: number, walls: string[]): City => ({ line: st.line, from: st.s - reach, to: st.s + reach, towers, walls });
const CITIES: City[] = [
  { line: MAIN, from: -170, to: 1000, towers: 0.1, walls: ['#efe6d2', '#e2d3b4', '#d9dfe2', '#f3efe6'] },
  around(INNSBRUCK, 560, 0, ['#f2c879', '#e79a86', '#a9cbb0', '#f3e3b8', '#a8c4de']),
  around(SALZBURG, 560, 0, ['#f6efdd', '#f0d9a8', '#e8c3b0', '#dfe6d6']),
  { line: MAIN, from: LENGTH - 1350, to: LENGTH + 170, towers: 0.09, walls: ['#f1e8d6', '#ead9b0', '#e6e2da', '#dccfbd'] },
  around(BASEL, 560, 0.08, ['#e8ddd0', '#d9b8a4', '#f1ece2', '#c9d3d8']),
  around(BERN, 540, 0, ['#c9c6ae', '#d5cfb6', '#bfc2ae', '#ddd8c4']),
  { line: GENEVE.line, from: GENEVE.s - 560, to: GENEVE.s + 280, towers: 0.05, walls: ['#ece7dc', '#dcd5c5', '#e5dfd6', '#cfd6da'] },
  around(LUZERN, 520, 0, ['#f0e4cc', '#e5c9a8', '#f4efe4', '#d8c0b0']),
  around(LUGANO, 520, 0, ['#f0b98a', '#f3d28f', '#e9a08b', '#f5e6c8']),
  around(BUDEJOVICE, 480, 0, ['#f4e0a8', '#e9b9a0', '#c5dcc4', '#d4e0ec', '#f3eee0']),
  around(PRAHA, 640, 0, ['#f1d9a4', '#e8c0a0', '#f3ead2', '#d9c8a8', '#e4a98c']),
  around(BRNO, 540, 0.08, ['#efe4cb', '#dfcfb4', '#e9d3b8', '#d3d9dc']),
  around(VILLACH, 480, 0, ['#f5e3b4', '#ecc9a4', '#f3efe2', '#cfdcc6']),
  around(GRAZ, 540, 0, ['#f3d9a8', '#eac0a2', '#f0e7d0', '#d8e0d0']),
  around(STUTTGART, 540, 0.04, ['#e9dfc8', '#d9cdb2', '#f1ece0', '#cfd3d2']),
  around(FRANKFURT, 600, 0.16, ['#e6dcc8', '#d4c3a6', '#dfe3e5', '#cdb9a0']),
  around(KOLN, 560, 0.04, ['#f0e2c4', '#e3b9a0', '#cfdbe2', '#e9d59c', '#d9a79a']),
  around(BERLIN, 620, 0.1, ['#e3ddd0', '#cfc8ba', '#d9dfe2', '#e9d9b8']),
  around(NURNBERG, 540, 0, ['#dcc4a0', '#c99f84', '#eadfc8', '#d3b394']),
  around(MUNCHEN, 600, 0, ['#f3dfa6', '#f6efdc', '#e9c49c', '#dbe3d8']),
  { line: HANDELSKAI.line, from: 430, to: 860, towers: 0.05, walls: ['#eee6d6', '#dfd3bd', '#d9dfe2'] },
  { line: HANDELSKAI.line, from: HANDELSKAI.s - 60, to: PRATERSTERN.s + 2100, towers: 0.07, walls: ['#f1e8d6', '#ead9b0', '#e6e2da', '#dccfbd', '#e9d2c0'] },
];
/** The Wien yard lies on the right side of the line, seen from Zürich. */
const inWienYard = (line: Line, s: number, lat: number) => {
  const { junction, length } = YARDS[-1];
  return line === MAIN && lat > 0 && s > LENGTH - junction - 10 && s < LENGTH - junction + length + 15;
};
const cityStation = (line: Line, s: number, reach: number, terminal = reach) =>
  STATIONS.some((st) => !st.village && st.line === line && Math.abs(s - st.s) < (st.terminal ? terminal : reach));
/** Open square in front of a city station. */
const inSquare = (line: Line, s: number, lat: number) =>
  STATIONS.some((st) => !st.village && !st.terminal && st.line === line && Math.abs(s - st.s) < 62 && lat * st.side > 50 && lat * st.side < 112);
const villageStation = (line: Line, s: number, reach: number) => STATIONS.some((st) => st.village && st.line === line && Math.abs(s - st.s) < reach);
const cityAmount = (line: Line, s: number) => {
  let amount = 0;
  for (const c of CITIES) if (c.line === line) amount = Math.max(amount, smooth(s, c.from - 120, c.from) * (1 - smooth(s, c.to, c.to + 120)));
  return amount;
};

/** Hills next to the line that carry a landmark. */
const place = (line: Line, s: number, lat: number) => {
  const f = line.frame(s);
  return { x: f.pos.x + f.right.x * lat, z: f.pos.z + f.right.z * lat };
};
const FORTRESS = { ...place(MAIN, SALZBURG.s + 210, -165), r: 120, h: 48 };
const SKI_JUMP = { ...place(MAIN, INNSBRUCK.s + 260, 330), r: 190, h: 75 };
const CASTLE = { ...place(PRAHA.line, PRAHA.s - 200, -330), r: 190, h: 46 };
const CLOCK_HILL = { ...place(GRAZ.line, GRAZ.s + 200, -270), r: 150, h: 52 };
const KAISERBURG = { ...place(NURNBERG.line, NURNBERG.s + 190, -290), r: 170, h: 40 };
const TV_HILL = { ...place(STUTTGART.line, STUTTGART.s - 200, 330), r: 180, h: 60 };
const HILLS = [FORTRESS, SKI_JUMP, CASTLE, CLOCK_HILL, KAISERBURG, TV_HILL];
/** Flat land of the airport. */
const AIRFIELD = { x: 9450, z: 3260, rx: 1050, rz: 380, level: 5.2, depth: 0 };
/** Middle of the three tracks, and half of the width that a tunnel or bridge needs. */
const TRACKS_MIDDLE = -4.6;

/** How mountainous the land is: the Alps in the south, flat farmland in the north and east. */
function mountains(x: number, z: number) {
  const along = Math.min(0.45 + 0.65 * smooth(x, -9000, -7100), 1) * (1 - 0.86 * smooth(x, 1500, 4300)) * (1 - 0.88 * smooth(-z, 900, 2400));
  const alps = smooth(z, 900, 2600) * smooth(x, -11500, -9500) * (1 - 0.6 * smooth(x, 5500, 7500)) * (1 - smooth(x, 7700, 8400));
  return Math.max(along, alps);
}

function terrain(x: number, z: number) {
  const n = nearest(x, z);
  const { line } = n;
  const city = cityAmount(line, n.s) * (1 - smooth(n.dist, 340, 520));
  const base = landHeight(x, z);
  const ridge = 1 - Math.abs(fbm(x * 0.0042 + 9, z * 0.0042 + 4) * 2 - 1);
  let natural = base - 4 + fbm(x * 0.009, z * 0.009) * 17;
  natural += smooth(n.dist, 210 + 170 * city, 800) * (45 + ridge * ridge * 240) * mountains(x, z);
  for (const w of WATERS) {
    const amount = waterAmount(w, x, z);
    if (amount > 0) natural = THREE.MathUtils.lerp(natural, w.level - w.depth, amount);
  }

  natural = THREE.MathUtils.lerp(natural, AIRFIELD.level, waterAmount(AIRFIELD, x, z));

  let onBridge = 0;
  for (const [a, b] of line.bridges) onBridge = Math.max(onBridge, smooth(n.s, a - 6, a + 10) * (1 - smooth(n.s, b - 10, b + 6)));
  const bed = (1 - smooth(n.dist, 36 + 185 * city, 95 + 230 * city)) * (1 - onBridge);
  let y = THREE.MathUtils.lerp(natural, n.y - 0.75, bed);
  const depth = line.tunnelDepth(n.s);
  if (depth > 0) y += smooth(depth, 0, 48) * 62 * Math.exp(-(((n.lat - TRACKS_MIDDLE) / 75) ** 2)) * (0.8 + 0.4 * noise(x * 0.04, z * 0.04));
  for (const h of HILLS) {
    const d = Math.hypot(x - h.x, z - h.z);
    if (d < h.r) y += h.h * (1 - smooth(d, h.r * 0.35, h.r));
  }
  return { y, n, depth, city };
}
const heightAt = (x: number, z: number) => terrain(x, z).y;

/** Keeps a low camera above the ground and out of the houses along the track. */
export function clearView(p: THREE.Vector3) {
  const { y, n, city } = terrain(p.x, p.z);
  p.y = Math.max(p.y, y + 2);
  const limit = inWienYard(n.line, n.s, n.lat) ? 38 : 19;
  if (city > 0 && Math.abs(n.lat) > limit && n.dist < 230 && p.y < n.y + 30) {
    const { right } = n.line.frame(n.s);
    p.addScaledVector(right, Math.sign(n.lat) * limit - n.lat);
  }
  const village = STATIONS.find((st) => st.village && st.line === n.line && Math.abs(n.s - st.s) < 60 && n.lat * st.side > 0);
  if (!village || p.y > n.y + 20) return;
  const free = 19 + 60 * smooth(Math.abs(n.s - village.s), 22, 60);
  if (Math.abs(n.lat) > free) p.addScaledVector(n.line.frame(n.s).right, village.side * free - n.lat);
}

const X0 = BOUNDS.x0;
const X1 = BOUNDS.x1;

const TILE = 768;
const CELLS = 16;
/** Tiles are split up to this distance from the tracks, by size. */
const DETAIL: Record<number, number> = { 768: 350, 384: 130, 192: 36 };
const VIEW = 2550;

/** Land and water. The land is built in tiles while the train drives towards them. */
function buildTerrain(group: THREE.Group) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  // Cuts the tunnel openings out of the hillsides.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 cut;\nvarying vec3 vCut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = cut;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCut;')
      .replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (vCut.z > -1.0 && abs(vCut.x + 4.6) < 9.2 && vCut.y > -0.7 && vCut.y < 8.8) discard;',
      );
  };
  const [grassA, grassB, rock, snow, sand, street] =
    ['#6fa04a', '#8fb85a', '#85817a', '#f6f9fc', '#cdbd8d', '#aaa89f'].map((v) => new THREE.Color(v));
  const crops = ['#d8c25a', '#a9bf52', '#7fa545', '#c9a955', '#8fb85a'].map((v) => new THREE.Color(v));
  const c = new THREE.Color();
  const w = CELLS + 3;

  function* build(tx: number, tz: number): Generator<void, void> {
    const position: number[] = [];
    const color: number[] = [];
    const cut: number[] = [];
    const index: number[] = [];

    const leaf = (x0: number, z0: number, size: number) => {
      const cell = size / CELLS;
      const first = position.length / 3;
      const height = new Float32Array(w * w);
      const info: ReturnType<typeof terrain>[] = [];
      // One row more on each side: it gives the slope and hangs down as a skirt that hides the seams.
      for (let k = 0; k < w; k++) {
        for (let i = 0; i < w; i++) {
          const t = terrain(x0 + (i - 1) * cell, z0 + (k - 1) * cell);
          height[k * w + i] = t.y;
          info.push(t);
        }
      }
      for (let k = 0; k < w; k++) {
        for (let i = 0; i < w; i++) {
          const inner = [THREE.MathUtils.clamp(i, 1, w - 2), THREE.MathUtils.clamp(k, 1, w - 2)];
          const at = inner[1] * w + inner[0];
          const x = x0 + (inner[0] - 1) * cell;
          const z = z0 + (inner[1] - 1) * cell;
          const t = info[at];
          const h = t.y;
          const skirt = inner[0] !== i || inner[1] !== k ? cell * 0.8 : 0;
          position.push(x, h - skirt, z);
          cut.push(t.n.lat, h - t.n.y, t.depth);
          const slope = Math.hypot(height[at + 1] - height[at - 1], height[at + w] - height[at - w]) / (2 * cell);
          c.copy(grassA).lerp(grassB, noise(x * 0.03, z * 0.03));
          const farm = t.n.dist > 24 ? 1 - smooth(mountains(x, z), 0.16, 0.35) : 0;
          if (farm > 0) c.lerp(crops[Math.floor(hash(Math.floor(x / 84), Math.floor(z / 66)) * crops.length)], farm * 0.75);
          c.lerp(street, t.city * (1 - smooth(t.n.dist, 205, 235)));
          c.lerp(rock, Math.max(smooth(slope, 0.75, 1.15), smooth(h, 85, 125)));
          c.lerp(snow, smooth(h + noise(x * 0.05, z * 0.05) * 40, 135, 160) * (1 - smooth(slope, 1.6, 2.4)));
          for (const v of WATERS) if (waterAmount(v, x, z) > 0) c.lerp(sand, 1 - smooth(h, v.level + 0.5, v.level + 2.5));
          const shade = 0.975 + hash(x * 0.7, z * 0.7) * 0.05;
          color.push(c.r * shade, c.g * shade, c.b * shade);
          if (i && k) {
            const a = first + k * w + i;
            index.push(a - w - 1, a - 1, a - w, a - w, a - 1, a);
          }
        }
      }
    };
    function* split(x0: number, z0: number, size: number): Generator<void, void> {
      const middle = nearest(x0 + size / 2, z0 + size / 2);
      if (size > 96 && middle.dist - size * 0.71 < DETAIL[size]) {
        const half = size / 2;
        for (const [dx, dz] of [[0, 0], [half, 0], [0, half], [half, half]]) yield* split(x0 + dx, z0 + dz, half);
        return;
      }
      leaf(x0, z0, size);
      yield;
    }
    yield* split(tx * TILE, tz * TILE, TILE);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    geometry.setAttribute('cut', new THREE.Float32BufferAttribute(cut, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
    tiles.set(`${tx},${tz}`, mesh);
  }

  const water = new THREE.MeshStandardMaterial({ color: '#2f7fa3', roughness: 0.12, metalness: 0.35 });
  for (const v of WATERS) {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(v.rx * 1.15, 1, v.rz * 1.15), water);
    mesh.position.set(v.x, v.level, v.z);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const tiles = new Map<string, THREE.Mesh>();
  let job: { id: string; steps: Generator<void, void> } | undefined;

  /** Builds missing tiles around the camera for some milliseconds, the closest first. */
  return (eye: THREE.Vector3, budget: number) => {
    const until = performance.now() + budget;
    do {
      if (!job) {
        let best = VIEW;
        let next: [number, number] | undefined;
        const reach = Math.ceil(VIEW / TILE);
        const [ex, ez] = [Math.floor(eye.x / TILE), Math.floor(eye.z / TILE)];
        for (let k = ez - reach; k <= ez + reach; k++) {
          for (let i = ex - reach; i <= ex + reach; i++) {
            const dx = Math.max(i * TILE - eye.x, eye.x - (i + 1) * TILE, 0);
            const dz = Math.max(k * TILE - eye.z, eye.z - (k + 1) * TILE, 0);
            const d = Math.hypot(dx, dz);
            if (d < best && !tiles.has(`${i},${k}`)) [best, next] = [d, [i, k]];
          }
        }
        for (const mesh of tiles.values()) mesh.visible = mesh.geometry.boundingSphere ? mesh.geometry.boundingSphere.center.distanceTo(eye) < VIEW + TILE : true;
        if (!next) return;
        job = { id: next.join(), steps: build(...next) };
      }
      if (job.steps.next().done) job = undefined;
    } while (performance.now() < until);
  };
}

function buildTracks(group: THREE.Group) {
  const ballast = mat('#8d867c', 1);
  const rail = mat('#a5a9ad', 0.3, 0.85);
  const wire = mat('#3c4147', 0.5, 0.5);
  const ties: THREE.Matrix4[] = [];
  const stops: THREE.Matrix4[] = [];
  const masts: THREE.Matrix4[] = [];
  const portals: THREE.Matrix4[] = [];
  const lines: { frame: (u: number) => Frame; from: number; to: number; stops: number[]; wires?: boolean }[] = [];
  for (const facing of [1, -1] as Facing[]) {
    const { tracks, length } = YARDS[facing];
    tracks.forEach((offset, i) => {
      const outer = i === tracks.length - 1;
      lines.push({ frame: (d) => yardFrame(facing, i, d), from: outer ? 0 : ladderAt(offset) - 17, to: length + 3, stops: [length + 1] });
    });
  }
  for (const st of STATIONS) {
    if (st.village) continue;
    const { length } = st.line;
    for (const lat of hallTracks(st)) {
      lines.push({
        frame: (s) => hallFrame(st, lat, s), from: Math.max(0, st.s - HALL_REACH), to: Math.min(length, st.s + HALL_REACH), wires: true,
        stops: st.terminal ? [st.terminal < 0 ? 2 : length - 2] : [],
      });
    }
  }
  for (const line of LINES) {
    const { length } = line;
    const buffers = STATIONS.filter((st) => st.line === line && st.terminal).map((st) => (st.terminal! < 0 ? 2 : length - 2));
    lines.push({ frame: line.frame, from: 0, to: length, stops: buffers, wires: true });
    for (const dir of [1, -1] as Dir[]) lines.push({ frame: (s) => laneFrame(line, dir, s), from: 0, to: length, stops: dir > 0 ? buffers : [], wires: true });

    const count = Math.round(length / 48);
    for (let i = 0; i < count; i++) {
      const s = 6 + (i * (length - 12)) / count;
      if (line.tunnelDepth(s) > -3) continue;
      // All tracks of a city station hang on wide portals. The hall itself has no masts.
      if (cityStation(line, s, HALL_REACH + 25, 330)) {
        if (!STATIONS.some((st) => !st.village && st.line === line && Math.abs(s - st.s) < 78 && !isOpen(st))) portals.push(trackMatrix(line.frame(s), 0, 0));
        continue;
      }
      const crossing = CROSSINGS.find((c) => c.line === line && Math.abs(c.s - s) < 7);
      const f = line.frame(crossing ? crossing.s + 9 : s);
      const foot = f.pos.clone().addScaledVector(f.right, -12.2);
      if (!onOtherTracks(line, foot.x, foot.z, 1)) masts.push(trackMatrix(f, 0, 0));
    }
  }
  for (const { frame, from, to, stops: ends, wires } of lines) {
    sweep(group, frame, from, to, 3, [[-2.7, -0.75], [-1.75, -0.2], [1.75, -0.2], [2.7, -0.75]], ballast);
    sweep(group, frame, from, to, 3, [-0.75, 0.75].flatMap((x): [number, number][] =>
      [[x - 0.06, -0.18], [x - 0.04, 0], [x + 0.04, 0], [x + 0.06, -0.18], GAP]), rail);
    if (wires) sweep(group, frame, from, to, 6, [[-0.025, 5.6], [0.025, 5.6], GAP, [-0.02, 6.25], [0.02, 6.25]], wire);
    for (let u = from; u < to; u += 0.8) ties.push(trackMatrix(frame(u), 0, -0.2));
    for (const u of ends) stops.push(trackMatrix(frame(u), 0, 0));
  }
  scatter(group, [part(new THREE.BoxGeometry(2.5, 0.14, 0.26), '#6f655a')], ties);
  scatter(group, [
    part(new THREE.BoxGeometry(2.4, 0.5, 0.4), '#d3122a', 0, 1.0),
    part(new THREE.BoxGeometry(0.3, 1.2, 1.2), '#4d5157', -0.8, 0.4),
    part(new THREE.BoxGeometry(0.3, 1.2, 1.2), '#4d5157', 0.8, 0.4),
  ], stops);

  scatter(group, [
    ...[-22.7, 22.7].map((x) => part(new THREE.BoxGeometry(0.3, 8.6, 0.3), '#7c858d', x, 3.5)),
    ...[7.2, 7.8].map((y) => part(new THREE.BoxGeometry(45.4, 0.12, 0.2), '#7c858d', 0, y)),
    ...Array.from({ length: 22 }, (_, k) => part(new THREE.BoxGeometry(0.08, 0.6, 0.08), '#7c858d', -21 + k * 2, 7.5)),
    part(new THREE.CylinderGeometry(0.1, 0.1, 1.5, 8), '#7a4a2a', 0, 6.4),
  ], portals);
  // +x points left. One mast on the left carries the wires of all three tracks.
  scatter(group, [
    part(new THREE.BoxGeometry(0.3, 8.7, 0.3), '#7c858d', 12.2, 3.6),
    ...[7.2, 7.8].map((y) => part(new THREE.BoxGeometry(12.6, 0.12, 0.16), '#7c858d', 5.9, y)),
    ...Array.from({ length: 7 }, (_, k) => part(new THREE.BoxGeometry(0.08, 0.86, 0.08).rotateZ(k % 2 ? 0.8 : -0.8), '#7c858d', 0.6 + k * 1.9, 7.5)),
    ...[0, 4.6, 9.2].flatMap((x) => [
      part(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6), '#7c858d', x, 6.4),
      part(new THREE.CylinderGeometry(0.12, 0.12, 0.4, 8), '#7a4a2a', x, 6.9),
    ]),
  ], masts);
}

function buildBridges(group: THREE.Group) {
  for (const line of LINES) for (const [a, b] of line.bridges) {
    const [from, to] = [a - 8, b + 8];
    sweep(group, line.frame, from, to, 3, [[-12.3, -2.2], [-12.3, 0.5], [-12, 0.5], [-12, -0.7], [2.8, -0.7], [2.8, 0.5], [3.1, 0.5], [3.1, -2.2]], STONE, true);
    const spans = Math.max(1, Math.round((to - from) / 18));
    const span = (to - from) / spans;
    for (let i = 0; i < spans; i++) {
      const f = line.frame(from + span * (i + 0.5));
      const height = f.pos.y - terrain(f.pos.x, f.pos.z).y + 3;
      const half = span / 2 + 0.15;
      const r = half - 1.7;
      const arch = new THREE.Shape();
      arch.moveTo(-half, 0);
      arch.lineTo(-half, height);
      arch.lineTo(half, height);
      arch.lineTo(half, 0);
      if (height > r + 2) {
        arch.lineTo(r, 0);
        arch.lineTo(r, height - r - 1.4);
        arch.absarc(0, height - r - 1.4, r, 0, Math.PI, false);
        arch.lineTo(-r, 0);
      }
      const mesh = new THREE.Mesh(
        new THREE.ExtrudeGeometry(arch, { depth: 14.6, bevelEnabled: false, curveSegments: 14 }).translate(0, -height - 1.2, -7.3).rotateY(Math.PI / 2),
        STONE,
      );
      mesh.applyMatrix4(trackMatrix(f, TRACKS_MIDDLE, 0));
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
}

function buildTunnels(group: THREE.Group) {
  const ring: [number, number][] = [];
  for (let i = 0; i <= 18; i++) {
    const a = (Math.PI * i) / 18;
    ring.push([TRACKS_MIDDLE + Math.cos(a) * 8.5, 2.6 + Math.sin(a) * 5.6]);
  }
  const [left, right] = [TRACKS_MIDDLE - 8.5, TRACKS_MIDDLE + 8.5];
  const inside: [number, number][] = [[right, -0.7], ...ring, [left, -0.7], [right, -0.7]];
  const lining = mat('#6b6861', 1);
  const front = new THREE.Shape();
  [[-14, -1.5], [-14, 9], [-8, 11.5], [8, 11.5], [14, 9], [14, -1.5], [8.5, -1.5], [8.5, 2.6]].forEach(([x, y], i) => (i ? front.lineTo(x, y) : front.moveTo(x, y)));
  front.absellipse(0, 2.6, 8.5, 5.6, 0, Math.PI, false, 0);
  front.lineTo(-8.5, -1.5);
  const portal = new THREE.ExtrudeGeometry(front, { depth: 2.4, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -1.2);
  const lamps: THREE.Matrix4[] = [];
  for (const line of LINES) for (const [from, to] of line.tunnels) {
    sweep(group, line.frame, from, to, 4, inside, lining, true);
    sweep(group, line.frame, from, to, 4, [[left - 1, -1.5], [left - 1, 9.2], [right + 1, 9.2], [right + 1, -1.5]], STONE);
    for (let s = from + 6; s < to; s += 12) lamps.push(trackMatrix(line.frame(s), 0, 0));
    for (const s of [from, to]) {
      const mesh = new THREE.Mesh(portal, STONE);
      mesh.applyMatrix4(trackMatrix(line.frame(s), TRACKS_MIDDLE, 0));
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  instances(group, new THREE.BoxGeometry(0.08, 0.16, 1.4).translate(-3.6, 3.9, 0), new THREE.MeshBasicMaterial({ color: '#ffe2a0' }), lamps);
}

function facade(draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  draw(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.75 });
}

/** Box whose facade texture repeats once per window: `bay` metres wide and `floor` metres high. */
function block(w: number, h: number, d: number, y: number, bay: number, floor: number) {
  const g = new THREE.BoxGeometry(w, h, d).translate(0, y + h / 2, 0);
  const uv = g.getAttribute('uv');
  const normal = g.getAttribute('normal');
  for (let i = 0; i < uv.count; i++) {
    const wide = Math.abs(normal.getX(i)) > 0.5 ? d : w;
    if (Math.abs(normal.getY(i)) > 0.5) uv.setXY(i, 0.02, 0.02);
    else uv.setXY(i, uv.getX(i) * Math.round(wide / bay), uv.getY(i) * Math.round(h / floor));
  }
  return g;
}

function buildCities(group: THREE.Group) {
  const wall = facade((c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = '#d8d2c6';
    c.fillRect(0, 118, 128, 10);
    c.fillStyle = '#f7f4ee';
    c.fillRect(32, 18, 64, 88);
    c.fillStyle = '#34495c';
    c.fillRect(38, 24, 24, 76);
    c.fillRect(66, 24, 24, 76);
    c.fillStyle = '#5d7c94';
    c.fillRect(38, 24, 24, 26);
    c.fillRect(66, 24, 24, 26);
  });
  const shop = facade((c) => {
    c.fillStyle = '#6d6a66';
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = '#ffe9b8';
    c.fillRect(10, 40, 108, 74);
    c.fillStyle = '#8fa9b8';
    c.fillRect(10, 40, 50, 74);
    c.fillStyle = '#c8453b';
    c.fillRect(0, 14, 128, 22);
  });
  const glass = facade((c) => {
    c.fillStyle = '#5f8ea8';
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = '#86b4cb';
    c.fillRect(0, 0, 128, 58);
    c.fillStyle = '#dfe7ea';
    c.fillRect(0, 0, 8, 128);
    c.fillRect(0, 118, 128, 10);
  });
  glass.roughness = 0.2;
  glass.metalness = 0.4;
  const roofs = ['#a5523a', '#6b6f75', '#8a4634'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));

  const house = (w: number, d: number, floors: number) => {
    const top = 4.2 + floors * 3.3;
    const roof = gable(w + 0.8, 4.4, d + 0.6).translate(0, top, 0);
    const strip = (g: THREE.BufferGeometry) => {
      const flat = g.index ? g.toNonIndexed() : g;
      flat.clearGroups();
      return flat;
    };
    return mergeGeometries([
      strip(block(w, floors * 3.3, d, 4.2, 3, 3.3)), strip(block(w + 0.15, 5, d + 0.15, -0.8, 4.5, 5)), strip(roof),
    ], true);
  };
  const houses = [house(14, 21, 3), house(14, 21, 4), house(15, 21, 5)];
  const tower = (floors: number) => block(20, floors * 3.5, 20, -0.8, 2.5, 3.5);
  const towers = [tower(16), tower(24)];

  const homes: THREE.Matrix4[][] = [[], [], []];
  const tints: THREE.Color[][] = [[], [], []];
  const high: THREE.Matrix4[][] = [[], []];
  const trees: THREE.Matrix4[] = [];
  const cars: THREE.Matrix4[] = [];
  const asphalt = mat('#5d6064');
  const marks = mat('#e9e6da');
  const free = (line: Line, s: number, lat: number) => {
    const p = place(line, s, lat);
    const n = nearest(p.x, p.z);
    return HILLS.every((h) => Math.hypot(p.x - h.x, p.z - h.z) > h.r + 8)
      && !WATERS.some((w) => waterAmount(w, p.x, p.z) > 0)
      && (n.line === line || n.dist > 40)
      && !LANDMARKS.some((l) => l.line === line && Math.hypot(s - l.s, lat - l.lat) < l.clear);
  };
  const lawn = mat('#7fae55', 1);
  const bushes: THREE.Matrix4[] = [];
  for (const city of CITIES) {
    const { line } = city;
    const { frame, length } = line;
    for (const side of [-1, 1]) {
      for (let s = Math.max(city.from, 0); s < Math.min(city.to, length) - 20; s += 60) {
        if (cityStation(line, s + 26, HALL_REACH + 26, 350) || inWienYard(line, s, side) || inWienYard(line, s + 52, side) || !free(line, s + 26, side * 20) || villageStation(line, s + 26, 80)) continue;
        sweep(group, frame, s, s + 52, 6, [[side < 0 ? -13.5 : 11, -0.7], [side * 20, -0.7]], lawn);
        for (let k = 4; k < 50; k += 9) bushes.push(trackMatrix(frame(s + k), side * (15 + random() * 4), -0.7));
      }
      for (let row = 0; row < 6; row++) {
        const lat = side * (31 + row * 31);
        for (let s = city.from + 12; s < city.to - 8; s += 22) {
          const slot = Math.round((s - city.from) / 22);
          if (inSquare(line, s, lat)) continue;
          if (slot % 6 === 5 || random() < 0.06 + row * 0.03 || !free(line, s, lat)) continue;
          if (row === 0 && (villageStation(line, s, 50) || cityStation(line, s, 92) || inWienYard(line, s, lat))) continue;
          if (row > 0 && random() < city.towers) {
            high[Math.floor(random() * 2)].push(facingTrack(line, s, lat, 0));
            continue;
          }
          const kind = Math.min(2, Math.floor(random() * 3));
          homes[kind].push(facingTrack(line, s, lat, 0));
          tints[kind].push(new THREE.Color(city.walls[Math.floor(random() * city.walls.length)]));
        }
        if (row === 5) continue;
        // Street behind each row of houses.
        const road = side * (46.5 + row * 31);
        for (let s = city.from; s < city.to; s += 40) {
          const end = Math.min(s + 40, city.to);
          if (inSquare(line, s + 20, road) || !free(line, s + 20, road) || !free(line, end, road)) continue;
          sweep(group, frame, s, end, 10, [[road - 4.2, -0.66], [road + 4.2, -0.66]], asphalt);
          sweep(group, frame, s + 4, Math.min(s + 12, end), 8, [[road - 0.12, -0.63], [road + 0.12, -0.63]], marks);
          cars.push(trackMatrix(frame(s + random() * 38), road + (random() < 0.5 ? -2 : 2), -0.66));
          if (random() < 0.7) trees.push(trackMatrix(frame(s + 8), road + side * 6, -0.8).scale(new THREE.Vector3(0.7, 0.7, 0.7)));
        }
      }
    }
    // Houses behind the terminal stations.
    for (const st of STATIONS) {
      if (st.line !== line || !st.terminal || st.village || st.s < city.from || st.s > city.to) continue;
      for (const lat of [-11, 11]) {
        homes[1].push(trackMatrix(frame(st.terminal < 0 ? -128 : length + 128), lat, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)));
        tints[1].push(new THREE.Color(city.walls[0]));
      }
    }
  }
  const squareTrees: THREE.Matrix4[] = [];
  const tiles = mat('#c2b9a8');
  for (const st of STATIONS) {
    if (st.village || st.terminal) continue;
    const at = (s: number, lat: number, y = -0.66) => trackMatrix(st.line.frame(st.s + s), lat * st.side, y);
    sweep(group, st.line.frame, st.s - 60, st.s + 60, 10, [[52 * st.side, -0.64], [110 * st.side, -0.64]], tiles);
    for (let s = -52; s <= 52; s += 13) for (const lat of [74, 102]) if (Math.abs(s) > 14) squareTrees.push(at(s, lat, -0.8).scale(new THREE.Vector3(0.75, 0.75, 0.75)));
    // Tram in the colours of the city, taxis, and a fountain
    const color = { SBB: '#2f64a8', ÖBB: '#c8202c', ČD: '#c8202c', DB: '#d8a21c' }[st.country];
    sweep(group, st.line.frame, st.s - 60, st.s + 60, 10, [62.3, 63.7].flatMap((x): [number, number][] => [[(x - 0.06) * st.side, -0.6], [(x + 0.06) * st.side, -0.6], GAP]), mat('#6d747b', 0.4, 0.6));
    scatter(group, [-11, 0, 11].flatMap((z) => [
      part(new THREE.BoxGeometry(2.4, 1.3, 10.4), color, 0, 1.1, z), part(new THREE.BoxGeometry(2.36, 1.3, 10.3), '#2b3a47', 0, 2.3, z),
      part(new THREE.BoxGeometry(2.4, 0.4, 10.4), '#f1efe6', 0, 3.1, z), part(new THREE.BoxGeometry(2, 0.5, 7), '#4d5157', 0, 0.3, z),
      ...[-3.4, 0, 3.4].map((dz) => part(new THREE.BoxGeometry(2.46, 2.2, 0.16), '#f1efe6', 0, 1.9, z + dz)),
    ]), [at(-22, 63)]);
    scatter(group, carParts(st.country === 'DB' ? '#e9dfb8' : '#f1f1ee'), [0, 1, 2, 3].map((i) => at(18 + i * 6.5, 54)));
    scatter(group, [
      part(new THREE.CylinderGeometry(6, 6.4, 1, 28), '#b7ad99', 0, 0.5), part(new THREE.CylinderGeometry(5.4, 5.4, 0.1, 28), '#5fa6c4', 0, 1.02),
      part(new THREE.CylinderGeometry(0.5, 0.9, 3.4, 12), '#b7ad99', 0, 2), part(new THREE.CylinderGeometry(2, 0.6, 0.7, 20), '#b7ad99', 0, 3.8), part(new THREE.SphereGeometry(0.6, 12, 8), '#d5eaf3', 0, 4.5),
    ], [at(0, 88)]);
  }
  scatter(group, leafyTree(), squareTrees);
  houses.forEach((g, i) => instances(group, g, [wall, shop, roofs[i]], homes[i], (k) => tints[i][k]));
  towers.forEach((g, i) => instances(group, g, glass, high[i]));
  scatter(group, leafyTree(), trees);
  scatter(group, [
    part(new THREE.IcosahedronGeometry(0.9, 1).scale(1, 0.75, 1), '#4f8a3c', 0, 0.45),
    part(new THREE.IcosahedronGeometry(0.6, 1).scale(1, 0.8, 1), '#c9506a', 0.8, 0.35, 0.5),
  ], bushes);
  ['#c9342c', '#f1f1ee', '#2f64a8', '#3a3f45'].forEach((color, i) => {
    scatter(group, carParts(color), cars.filter((_, k) => k % 4 === i));
  });
}

const LANDMARKS = [
  { line: MAIN, s: 430, lat: 66, clear: 34 },
  { line: MAIN, s: INNSBRUCK.s + 130, lat: 33, clear: 22 },
  { line: PRATERSTERN.line, s: PRATERSTERN.s + 110, lat: -78, clear: 48 },
  { line: MAIN, s: LENGTH - 330, lat: -70, clear: 40 },
  { line: BERN.line, s: BERN.s + 250, lat: 72, clear: 46 },
  { line: LUZERN.line, s: LUZERN.s + 180, lat: -62, clear: 40 },
  { line: PRAHA.line, s: PRAHA.s + 260, lat: 66, clear: 36 },
  { line: BRNO.line, s: BRNO.s + 240, lat: -66, clear: 38 },
  { line: BUDEJOVICE.line, s: BUDEJOVICE.s + 230, lat: 58, clear: 26 },
  { line: BERLIN.line, s: BERLIN.s + 250, lat: 62, clear: 42 },
  { line: BERLIN.line, s: BERLIN.s - 320, lat: -84, clear: 34 },
  { line: KOLN.line, s: KOLN.s + 10, lat: -78, clear: 66 },
  { line: FRANKFURT.line, s: FRANKFURT.s + 300, lat: -110, clear: 96 },
  { line: MUNCHEN.line, s: MUNCHEN.s + 250, lat: -70, clear: 44 },
  { line: HANDELSKAI.line, s: HANDELSKAI.s + 90, lat: -62, clear: 34 },
];

/** Returns a function that moves the Ferris wheel and the fountain. */
function buildLandmarks(group: THREE.Group, moving: THREE.Group) {
  const [minster, goldenRoof, wheelPlace, dome, parliament, tower, tyn, petrov, black, gate, alex, koelner, skyline, frauen, millennium] = LANDMARKS;
  const beside = (l: (typeof LANDMARKS)[number]) => facingTrack(l.line, l.s, l.lat, 0);
  const onHill = (h: typeof FORTRESS) => {
    const n = nearest(h.x, h.z);
    return facingTrack(n.line, n.s, n.lat, 0).setPosition(h.x, heightAt(h.x, h.z), h.z);
  };
  const spire = (x: number, z: number, y: number, r: number, h: number, color = '#4d5157') =>
    part(new THREE.ConeGeometry(r, h, 8), color, x, y + h / 2, z);

  // Praha: castle with the cathedral on its hill, and the Týn church
  const sand = '#e6d3a8';
  scatter(group, [
    part(new THREE.BoxGeometry(24, 16, 110), '#efe0bd', 16, 7),
    part(gable(26, 7, 111), '#a5523a', 16, 15),
    ...Array.from({ length: 18 }, (_, i) => [5, 10].map((y) => part(new THREE.BoxGeometry(0.3, 2.6, 1.6), '#34495c', 28.1, y, -51 + i * 6))).flat(),
    part(new THREE.BoxGeometry(18, 30, 50), '#8f8674', -12, 13),
    part(gable(19, 12, 51), '#55605a', -12, 28),
    part(new THREE.BoxGeometry(11, 52, 11), '#8f8674', -12, 25, 8),
    part(new THREE.CylinderGeometry(3, 5.6, 10, 8), '#5f8a78', -12, 56, 8),
    spire(-12, 8, 61, 2.6, 16, '#5f8a78'),
    ...[-6, 6].flatMap((x) => [part(new THREE.BoxGeometry(6, 44, 6), '#8f8674', -12 + x, 21, -27), spire(-12 + x, -27, 43, 4, 20)]),
  ], [onHill(CASTLE)]);
  scatter(group, [
    part(new THREE.BoxGeometry(18, 24, 34), sand, -4, 11),
    part(gable(19, 11, 35), '#6b5a4c', -4, 23),
    ...[-8, 8].flatMap((z) => [
      part(new THREE.BoxGeometry(8.5, 44, 8.5), '#7d705e', 11, 21, z),
      spire(11, z, 43, 5, 20, '#2f3438'),
      ...[[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]].map(([dx, dz]) => spire(11 + dx, z + dz, 43, 1.3, 9, '#2f3438')),
      ...[12, 24, 36].map((y) => part(new THREE.BoxGeometry(8.7, 5, 2.2), '#2f3438', 11, y, z)),
    ]),
  ], [beside(tyn)]);

  // Berlin: Brandenburg Gate and the television tower
  const gateStone = '#d9c9a4';
  scatter(group, [
    ...[-22, -11, -4, 4, 11, 22].map((z) => part(new THREE.BoxGeometry(11, 15, 1.6), gateStone, 0, 6.7, z * 0.98)),
    ...[-5.2, 5.2].flatMap((x) => [-21.5, -11, -4, 4, 11, 21.5].map((z) => part(new THREE.CylinderGeometry(0.85, 1, 15, 14), gateStone, x, 6.7, z))),
    part(new THREE.BoxGeometry(13, 3.4, 47), gateStone, 0, 15.9), part(new THREE.BoxGeometry(14, 0.7, 48), '#eadfc2', 0, 17.9),
    part(new THREE.BoxGeometry(9, 3, 22), gateStone, 0, 19.6), part(new THREE.BoxGeometry(4, 1, 7), gateStone, 0, 21.6),
    // Quadriga
    ...[-2.4, -0.8, 0.8, 2.4].flatMap((z) => [
      part(new THREE.BoxGeometry(2.4, 1.1, 0.7), '#4f8a78', 2, 24, z), part(new THREE.BoxGeometry(0.6, 1.6, 0.5).rotateZ(-0.5), '#4f8a78', 3.3, 25, z),
      ...[1, 3].map((x) => part(new THREE.BoxGeometry(0.25, 1.5, 0.5), '#4f8a78', x, 22.8, z)),
    ]),
    part(new THREE.BoxGeometry(1.8, 1.6, 3), '#4f8a78', -1.4, 23.2), part(new THREE.CylinderGeometry(0.3, 0.7, 3.4, 8), '#4f8a78', -1.4, 25.4), part(new THREE.CylinderGeometry(0.08, 0.08, 5, 6), '#4f8a78', -0.5, 26.6),
    ...[-28, 28].map((z) => part(new THREE.BoxGeometry(12, 8, 8), gateStone, 0, 3.2, z)),
  ], [beside(gate)]);
  const tvTower = (ballY: number, ball: number, colors: string[]) => [
    part(new THREE.CylinderGeometry(ball * 0.34, ball * 0.8, ballY, 16), '#cfd2d1', 0, ballY / 2 - 1),
    part(new THREE.CylinderGeometry(ball * 0.16, ball * 0.24, 22, 10), colors[1], 0, ballY + ball + 10),
    ...[0, 1, 2, 3].map((i) => part(new THREE.CylinderGeometry(0.5 - i * 0.08, 0.6 - i * 0.08, 10, 8), i % 2 ? '#ffffff' : '#d8121f', 0, ballY + ball + 26 + i * 10)),
  ];
  scatter(group, [
    ...tvTower(128, 13, ['', '#cfd2d1']), part(new THREE.SphereGeometry(13, 24, 16), '#b9c2c7', 0, 130),
    part(new THREE.CylinderGeometry(13.1, 13.1, 2.4, 24), '#33495c', 0, 130), part(new THREE.CylinderGeometry(20, 24, 7, 8), '#dfe3e4', 0, 2),
  ], [beside(alex)]);

  // Stuttgart: television tower on its hill
  scatter(group, [
    ...tvTower(78, 7.6, ['', '#cfd2d1']), part(new THREE.CylinderGeometry(7.6, 6, 9, 24), '#8f989d', 0, 80),
    ...[77.5, 80.5, 83.5].map((y) => part(new THREE.CylinderGeometry(7.8, 7.6, 1.3, 24), '#33495c', 0, y)), part(new THREE.CylinderGeometry(6.4, 7.4, 1, 24), '#e9ecec', 0, 85.4),
  ], [onHill(TV_HILL)]);

  // Köln: the cathedral right next to the station
  const dark = '#6f6a62';
  const buttress = [-1, 1].flatMap((x) => Array.from({ length: 7 }, (_, i) => i * 7.4 - 14).flatMap((z) => [
    part(new THREE.BoxGeometry(2, 20, 1.5), dark, x * 17, 9, z), part(new THREE.ConeGeometry(1.2, 6, 4), dark, x * 17, 22, z),
    part(new THREE.BoxGeometry(9, 0.8, 0.8).rotateZ(-x * 0.7), dark, x * 13, 23, z), part(new THREE.BoxGeometry(0.4, 12, 3.4), '#33424e', x * 14.2, 9, z + 3.7),
    part(new THREE.BoxGeometry(0.4, 13, 3.2), '#33424e', x * 7.8, 27, z + 3.7),
  ]));
  scatter(group, [
    part(new THREE.BoxGeometry(28, 18, 62), dark, 0, 8, 6), part(new THREE.BoxGeometry(15.4, 38, 62), dark, 0, 18, 6), part(gable(16.4, 11, 63), '#4f5a58', 0, 37, 6),
    part(new THREE.BoxGeometry(44, 36, 14), dark, 0, 17, 16), part(gable(15, 11, 45).rotateY(Math.PI / 2), '#4f5a58', 0, 35, 16),
    part(new THREE.CylinderGeometry(13, 14, 30, 10), dark, 0, 14, 38), part(new THREE.ConeGeometry(8, 10, 10), '#4f5a58', 0, 38, 38), spire(0, 16, 46, 2.4, 22),
    ...buttress,
    ...[-9.4, 9.4].flatMap((x) => [
      part(new THREE.BoxGeometry(15, 58, 15), dark, x, 28, -32), part(new THREE.CylinderGeometry(5.4, 6.8, 20, 8), dark, x, 66, -32), part(new THREE.ConeGeometry(5.6, 46, 8), '#5f5b54', x, 98.5, -32),
      ...[[-6.4, -6.4], [6.4, -6.4], [-6.4, 6.4], [6.4, 6.4]].flatMap(([dx, dz]) => [part(new THREE.BoxGeometry(2.6, 62, 2.6), '#7b766c', x + dx, 30, -32 + dz), part(new THREE.ConeGeometry(1.8, 15, 6), dark, x + dx, 68.5, -32 + dz)]),
      ...[12, 30, 47].flatMap((y) => [-1, 1].map((k) => part(new THREE.BoxGeometry(3.4, 12, 0.4), '#33424e', x + k * 2.6, y, -39.6))),
      ...[12, 30, 47].flatMap((y) => [-1, 1].map((k) => part(new THREE.BoxGeometry(0.4, 12, 3.4), '#33424e', x + Math.sign(x) * 7.6, y, -32 + k * 2.6))),
      ...[66].flatMap((y) => [0, 1, 2, 3].map((k) => part(new THREE.BoxGeometry(0.4, 13, 2).translate(5.9, 0, 0).rotateY((k * Math.PI) / 2), '#33424e', x, y, -32))),
    ]),
  ], [beside(koelner)]);

  // Frankfurt: towers of the banks
  const bank = (x: number, z: number, w: number, d: number, h: number, color: string, stripe: string) => [
    part(new THREE.BoxGeometry(w, h, d), color, x, h / 2 - 1, z),
    ...Array.from({ length: Math.floor(h / 5) }, (_, i) => part(new THREE.BoxGeometry(w + 0.3, 1.7, d + 0.3), stripe, x, 3 + i * 5, z)),
  ];
  scatter(group, [
    ...bank(-10, -58, 22, 22, 118, '#d9dcdb', '#4f6674'), ...bank(12, -58, 6, 18, 138, '#e9e6da', '#5f6f78'), part(new THREE.CylinderGeometry(0.7, 1, 26, 8), '#c9ced0', 12, 150, -58),
    ...bank(-16, -12, 18, 16, 96, '#46606f', '#8fb4c6'), ...bank(14, -14, 18, 16, 96, '#46606f', '#8fb4c6'),
    ...bank(0, 30, 20, 20, 124, '#9a5f4c', '#4a3a38'), part(new THREE.ConeGeometry(14.4, 24, 4).rotateY(Math.PI / 4), '#8a4f40', 0, 135, 30),
    part(new THREE.CylinderGeometry(12, 12, 104, 28), '#6f98ab', -14, 51, 66), ...Array.from({ length: 20 }, (_, i) => part(new THREE.CylinderGeometry(12.2, 12.2, 1, 28), '#dfe6e8', -14, 4 + i * 5, 66)),
  ], [beside(skyline)]);

  // München: Frauenkirche
  const brick = '#a8583f';
  scatter(group, [
    part(new THREE.BoxGeometry(22, 26, 56), brick, -2, 12, 2), part(gable(23, 17, 57), '#b5482f', -2, 25, 2),
    ...Array.from({ length: 8 }, (_, i) => [-13.1, 9.1].map((x) => part(new THREE.BoxGeometry(0.4, 15, 2.6), '#33424e', x, 12, -18 + i * 6.4))).flat(),
    ...[-12, 8].flatMap((x) => [
      part(new THREE.BoxGeometry(10.4, 62, 10.4), brick, x, 30, -29), part(new THREE.CylinderGeometry(5, 5.2, 9, 8), brick, x, 65, -29),
      part(new THREE.SphereGeometry(5.7, 18, 12).scale(1, 1.1, 1), '#5f9a86', x, 72.6, -29), part(new THREE.CylinderGeometry(0.4, 1.3, 5, 8), '#d9b44a', x, 80, -29),
      ...[16, 34, 50].map((y) => part(new THREE.BoxGeometry(10.7, 6, 2), '#33424e', x, y, -29)),
      part(new THREE.CylinderGeometry(2.8, 2.8, 0.5, 24).rotateX(Math.PI / 2), '#f4f1e6', x, 57, -34.3),
    ]),
  ], [beside(frauen)]);

  // Nürnberg: castle
  const burg = '#b98f6a';
  scatter(group, [
    part(new THREE.BoxGeometry(16, 16, 46), burg, 4, 7), part(gable(17, 10, 47), '#9a4a34', 4, 15),
    part(new THREE.CylinderGeometry(5.4, 5.8, 40, 20), burg, -10, 19, -22), part(new THREE.CylinderGeometry(6.4, 5.8, 3, 20), '#8a6a4a', -10, 40, -22), part(new THREE.ConeGeometry(6, 9, 20), '#9a4a34', -10, 46, -22),
    part(new THREE.BoxGeometry(10, 26, 10), burg, -6, 12, 24), part(new THREE.ConeGeometry(8, 10, 4).rotateY(Math.PI / 4), '#9a4a34', -6, 30, 24),
    part(new THREE.BoxGeometry(40, 9, 74), '#a88a6a', 0, 2), ...Array.from({ length: 9 }, (_, i) => part(new THREE.BoxGeometry(16.3, 2.4, 1.5), '#34495c', 4, 10, -20 + i * 5)),
  ], [onHill(KAISERBURG)]);

  // Wien: Millennium Tower at the Danube
  scatter(group, [
    ...[-7, 7].flatMap((z) => [part(new THREE.CylinderGeometry(11, 11, 118, 26), '#5f8ea8', 0, 58, z), ...Array.from({ length: 29 }, (_, i) => part(new THREE.CylinderGeometry(11.15, 11.15, 0.8, 26), '#dfe7ea', 0, 2 + i * 4, z))]),
    part(new THREE.CylinderGeometry(5, 5, 10, 18), '#aeb9be', 0, 122), part(new THREE.CylinderGeometry(0.5, 1, 30, 8), '#c9ced0', 0, 141), part(new THREE.BoxGeometry(36, 13, 46), '#b9c2c6', 0, 5.5),
  ], [beside(millennium)]);

  buildAirport(group);

  // Brno: Petrov cathedral
  scatter(group, [
    part(new THREE.BoxGeometry(18, 20, 40), '#cfc6b2', -4, 9),
    part(gable(19, 14, 41), '#59504a', -4, 19),
    ...[-7, 7].flatMap((z) => [
      part(new THREE.BoxGeometry(8, 42, 8), '#bfb5a0', 11, 20, z), spire(11, z, 41, 4.6, 32, '#3a4042'),
      ...[14, 28].map((y) => part(new THREE.BoxGeometry(8.2, 6, 2), '#34495c', 11, y, z)),
    ]),
  ], [beside(petrov)]);

  // České Budějovice: Black Tower
  scatter(group, [
    part(new THREE.BoxGeometry(12, 50, 12), '#6f6a61', 0, 24),
    part(new THREE.BoxGeometry(14.5, 1, 14.5), '#b9ad94', 0, 41),
    part(new THREE.CylinderGeometry(4, 7, 7, 8), '#8f4a35', 0, 52.5),
    spire(0, 0, 56, 3, 9, '#8f4a35'),
    part(new THREE.CylinderGeometry(2.6, 2.6, 0.4, 24).rotateZ(Math.PI / 2), '#f4f1e6', 6.1, 34),
  ], [beside(black)]);

  // Bern: parliament with its dome
  const green = '#b4b89a';
  scatter(group, [
    part(new THREE.BoxGeometry(20, 20, 70), green, 0, 9),
    part(gable(21, 5, 71), '#6f8f7e', 0, 19),
    part(new THREE.BoxGeometry(26, 24, 26), green, 0, 11),
    part(new THREE.CylinderGeometry(9, 10, 6, 12), green, 0, 26),
    part(new THREE.SphereGeometry(9.4, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), '#5f9a83', 0, 29),
    part(new THREE.CylinderGeometry(1.3, 1.6, 5, 8), '#d9b44a', 0, 40),
    ...[-28, -20, 20, 28, -8, 0, 8].flatMap((z) => [4, 11].map((y) => part(new THREE.BoxGeometry(0.4, 4, 3), '#34495c', Math.abs(z) < 10 ? 13.1 : 10.1, y, z))),
  ], [beside(parliament)]);

  // Luzern: Chapel Bridge with the water tower
  scatter(group, [
    part(new THREE.CylinderGeometry(6.5, 7, 32, 8), '#b7a98e', 0, 14),
    part(new THREE.ConeGeometry(8.4, 15, 8), '#9b4a34', 0, 37.5),
    ...[-1, 1].flatMap((side) => [
      part(new THREE.BoxGeometry(4.4, 0.5, 26), '#7a5636', 0, 3, side * 20),
      part(gable(6, 2.4, 26), '#9b4a34', 0, 6.4, side * 20),
      ...[8, 14, 20, 26, 32].flatMap((z) => [-2, 2].map((x) => part(new THREE.BoxGeometry(0.3, 7.4, 0.3), '#6b4a30', x, 3, side * z))),
      ...[-2.1, 2.1].map((x) => part(new THREE.BoxGeometry(0.2, 1, 26), '#8a5f3a', x, 3.8, side * 20)),
      part(new THREE.BoxGeometry(4.7, 0.5, 26), '#d64a52', 0, 4.4, side * 20),
    ]),
  ], [beside(tower)]);

  // Graz: clock tower on the castle hill
  scatter(group, [
    part(new THREE.BoxGeometry(11, 20, 11), '#f3ead8', 0, 9),
    part(new THREE.BoxGeometry(14, 3.4, 14), '#8a5f3a', 0, 20.5),
    part(new THREE.CylinderGeometry(1.2, 9.6, 12, 4).rotateY(Math.PI / 4), '#8f4a35', 0, 28),
    ...[0, 1, 2, 3].flatMap((i) => [
      part(new THREE.CylinderGeometry(4.2, 4.2, 0.4, 28).rotateZ(Math.PI / 2).translate(5.6, 13, 0).rotateY((i * Math.PI) / 2), '#fbf9f2'),
      part(new THREE.BoxGeometry(0.3, 4, 0.5).translate(5.9, 14.6, 0).rotateY((i * Math.PI) / 2), '#c9a227'),
      part(new THREE.BoxGeometry(0.3, 0.5, 3).translate(5.9, 13, 1.2).rotateY((i * Math.PI) / 2), '#c9a227'),
    ]),
  ], [onHill(CLOCK_HILL)]);

  // Genève: the fountain in the lake
  const jet = new THREE.Group();
  const spray = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false, emissive: '#c8dce8', emissiveIntensity: 0.4 });
  const drops = Array.from({ length: 46 }, (_, i) => {
    const drop = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), spray);
    jet.add(drop);
    return { drop, start: i / 46 };
  });
  jet.position.set(-16560, WATERS[4].level, 2620);
  moving.add(jet);

  // Zürich: Grossmünster
  const twin = [-7, 7].flatMap((z) => [
    part(new THREE.BoxGeometry(9, 38, 9), '#cfc6b4', 9, 18, z),
    part(new THREE.BoxGeometry(9.6, 1, 9.6), '#b3a994', 9, 28, z),
    part(new THREE.CylinderGeometry(4.2, 4.8, 5, 8), '#e6dfd0', 9, 39.5, z),
    part(new THREE.SphereGeometry(4.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.3, 1), '#8a9aa0', 9, 42, z),
    part(new THREE.ConeGeometry(0.7, 6, 8), '#c9a94e', 9, 50, z),
    ...[12, 20, 32].map((y) => part(new THREE.BoxGeometry(9.2, 4, 2.4), '#3b4650', 9, y, z)),
  ]);
  scatter(group, [
    ...twin,
    part(new THREE.BoxGeometry(34, 18, 16), '#d6cdbb', -9, 8),
    part(gable(18, 8, 34).rotateY(Math.PI / 2), '#a5523a', -9, 17),
  ], [beside(minster)]);

  // Innsbruck: Golden Roof and ski jump
  const gold = new THREE.MeshStandardMaterial({ color: '#f2b933', metalness: 0.85, roughness: 0.25 });
  const at = beside(goldenRoof);
  scatter(group, [
    part(new THREE.BoxGeometry(14, 21, 20), '#f3ead8', 0, 9.5),
    part(gable(15, 6, 21), '#8a4634', 0, 20),
    part(new THREE.BoxGeometry(4, 10, 8), '#efe0c0', 8, 8),
    ...[-6.5, 6.5].flatMap((z) => [6, 11, 16].map((y) => part(new THREE.BoxGeometry(0.3, 2.4, 1.8), '#34495c', 7, y, z))),
    ...[-2.4, 0, 2.4].flatMap((z) => [6.5, 10.5].map((y) => part(new THREE.BoxGeometry(0.3, 2.2, 1.6), '#34495c', 10, y, z))),
  ], [at]);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.4, 9.4).rotateZ(-0.6).translate(8.4, 15, 0), gold);
  roof.applyMatrix4(at);
  roof.castShadow = true;
  group.add(roof);

  const ramp = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 46, 0), new THREE.Vector3(22, 28, 0), new THREE.Vector3(48, 14, 0), new THREE.Vector3(66, 11, 0),
  ]);
  const slide = ramp.getPoints(14).slice(0, -1).map((p, i, all) => {
    const q = all[i + 1] ?? new THREE.Vector3(66, 11, 0);
    return part(new THREE.BoxGeometry(p.distanceTo(q) + 0.6, 0.8, 5).rotateZ(Math.atan2(q.y - p.y, q.x - p.x)), '#f4f7fa', (p.x + q.x) / 2, (p.y + q.y) / 2);
  });
  scatter(group, [
    ...slide,
    part(new THREE.BoxGeometry(7, 50, 7), '#dfe3e6', -4, 24),
    part(new THREE.CylinderGeometry(8.5, 6, 7, 16), '#33495c', -4, 52),
    part(new THREE.CylinderGeometry(9, 9, 1, 16), '#eef1f3', -4, 56),
    part(new THREE.BoxGeometry(1.4, 22, 3), '#b9c0c6', 40, 6),
  ], [onHill(SKI_JUMP)]);

  // Salzburg: fortress on its rock
  const white = '#ece7da';
  const slate = '#6b6f75';
  scatter(group, [
    part(new THREE.BoxGeometry(30, 16, 60), white, 0, 7),
    part(new THREE.BoxGeometry(18, 28, 26), white, -2, 13, 4),
    part(gable(19, 6, 27), slate, -2, 27, 4),
    part(new THREE.BoxGeometry(44, 8, 78), '#d9d2c1', 0, 2),
    ...[[-14, -28], [14, -28], [14, 28], [-14, 28], [9, 4]].flatMap(([x, z]) => [
      part(new THREE.CylinderGeometry(5, 5.4, 24, 14), white, x, 10, z),
      part(new THREE.ConeGeometry(6, 8, 14), slate, x, 26, z),
    ]),
    ...[-20, -10, 10, 20].flatMap((z) => [8, 12].map((y) => part(new THREE.BoxGeometry(30.3, 1.8, 1.4), '#34495c', 0, y, z))),
  ], [onHill(FORTRESS)]);

  // Wien: Stephansdom
  const stone = '#d5cbb8';
  scatter(group, [
    part(new THREE.BoxGeometry(22, 20, 46), stone, 0, 9),
    part(gable(24, 18, 47), '#4d7a63', 0, 19),
    ...[0, 1, 2, 3, 4].flatMap((i) => [-1, 1].map((x) =>
      part(new THREE.BoxGeometry(0.4, 5, 5).rotateZ(x * 0.98), i % 2 ? '#e5c35a' : '#f1efe6', x * 6.4, 28, -18 + i * 9))),
    part(new THREE.BoxGeometry(11, 46, 11), stone, 14, 22, 2),
    part(new THREE.ConeGeometry(6.4, 44, 8), '#c4b9a4', 14, 67, 2),
    ...[[-4.5, -3.5], [4.5, -3.5], [-4.5, 7.5], [4.5, 7.5]].map(([x, z]) => part(new THREE.ConeGeometry(1.2, 14, 6), stone, 14 + x, 51, z)),
    ...[10, 22, 34].map((y) => part(new THREE.BoxGeometry(11.3, 6, 3), '#3b4650', 14, y, 2)),
  ], [beside(dome)]);

  // Wien: Ferris wheel
  const stand = beside(wheelPlace);
  const legs = [-3.6, 3.6].flatMap((x) => [-1, 1].map((z) =>
    part(new THREE.CylinderGeometry(0.5, 0.7, 40, 8).rotateX(-z * 0.4), '#7f868c', x, 17.5, z * 7.8)));
  scatter(group, [...legs, part(new THREE.CylinderGeometry(0.9, 0.9, 9, 12).rotateZ(Math.PI / 2), '#5f666c', 0, 35)], [stand]);
  const wheel = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: '#a9b0b5', roughness: 0.5, metalness: 0.5 });
  const cabins: THREE.Mesh[] = [];
  for (const x of [-1.8, 1.8]) for (const r of [30, 26]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.28, 6, 60).rotateY(Math.PI / 2), iron);
    ring.position.x = x;
    wheel.add(ring);
  }
  for (let i = 0; i < 15; i++) {
    const a = (i * Math.PI * 2) / 15;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 60).rotateX(a / 2), iron);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 5), new THREE.MeshStandardMaterial({ color: '#c4262e', roughness: 0.5 }));
    cabin.position.set(0, Math.cos(a) * 30, Math.sin(a) * 30);
    cabin.castShadow = spoke.castShadow = true;
    wheel.add(spoke, cabin);
    cabins.push(cabin);
  }
  const holder = new THREE.Group();
  holder.applyMatrix4(stand.multiply(new THREE.Matrix4().makeTranslation(0, 35, 0)));
  holder.add(wheel);
  moving.add(holder);
  return (time: number) => {
    wheel.rotation.x = time * 0.12;
    for (const c of cabins) c.rotation.x = -wheel.rotation.x;
    for (const { drop, start } of drops) {
      const t = (time * 0.16 + start) % 1;
      drop.position.set(t > 0.5 ? (t - 0.5) * 44 : 0, Math.sin(t * Math.PI) * 130, 0);
      drop.scale.setScalar(1.2 + t * 6);
    }
  };
}

/** Terminal, control tower, runway and planes at the end of the S-Bahn. */
function buildAirport(group: THREE.Group) {
  const { frame, length } = AIRPORT.line;
  const field = (s: number) => {
    const f = frame(s);
    f.pos.y = AIRFIELD.level;
    return f;
  };
  // Seen from the train the airfield is on the left.
  const s0 = length - 750;
  const strip = (from: number, to: number, a: number, b: number, color: string, y: number) =>
    sweep(group, field, from, to, 60, [[a, y], [b, y]], mat(color, 1));
  strip(length - 420, length + 160, -205, -92, '#a9a9a3', 0.25);
  strip(s0, length + 400, -262, -240, '#6d7073', 0.2);
  strip(s0, length + 400, -372, -322, '#55585b', 0.25);
  for (const a of [length - 300, length + 60]) strip(a, a + 24, -330, -200, '#6d7073', 0.22);
  const marks: THREE.Matrix4[] = [];
  for (let s = s0 + 90; s < length + 320; s += 40) marks.push(trackMatrix(field(s), -347, 0.3));
  const white = '#f4f6f6';
  scatter(group, [part(new THREE.BoxGeometry(0.9, 0.04, 20), white)], marks);
  scatter(group, Array.from({ length: 12 }, (_, i) => part(new THREE.BoxGeometry(1.8, 0.04, 26), white, -20 + i * 3.6)), [s0 + 30, length + 370].map((s) => trackMatrix(field(s), -347, 0.3)));

  const middle = length - 130;
  scatter(group, [
    part(new THREE.BoxGeometry(34, 14, 230), '#8fa5b0', 0, 6.5), part(new THREE.BoxGeometry(38, 1.2, 236), white, 0, 14),
    ...Array.from({ length: 58 }, (_, i) => part(new THREE.BoxGeometry(34.5, 13, 0.3), white, 0, 6.5, -114 + i * 4)),
    ...[4, 9].map((y) => part(new THREE.BoxGeometry(34.4, 0.4, 230), white, 0, y)),
    ...[-84, -28, 28, 84].map((z) => part(new THREE.BoxGeometry(24, 3.4, 3.6), '#c3cacd', 29, 5, z)),
  ], [trackMatrix(field(middle), -62, 0)]);
  // The tower in Wien leans in a slight twist up to its glass top.
  scatter(group, [
    ...Array.from({ length: 12 }, (_, i) => part(new THREE.BoxGeometry(9 - i * 0.16, 6.3, 9 - i * 0.16).rotateY(i * 0.13), i % 2 ? '#e3e7e8' : '#d3d9db', 0, 3 + i * 6.2)),
    part(new THREE.CylinderGeometry(8.4, 6, 5, 12), '#3a5266', 0, 79), part(new THREE.CylinderGeometry(8.8, 8.8, 1, 12), white, 0, 82), part(new THREE.CylinderGeometry(0.2, 0.3, 14, 6), '#d8121f', 0, 89),
  ], [trackMatrix(field(length - 330), -66, 0)]);

  const plane = (tail: string, belly = white) => [
    part(new THREE.CapsuleGeometry(2, 29, 8, 18).rotateX(Math.PI / 2), white, 0, 4.4), part(new THREE.CylinderGeometry(1.9, 1.9, 24, 18).rotateX(Math.PI / 2).scale(0.96, 0.7, 1), belly, 0, 3.7),
    part(new THREE.ConeGeometry(1.8, 7, 14).rotateX(-Math.PI / 2), white, 0, 5, -18),
    ...[-1, 1].flatMap((x) => [
      part(new THREE.BoxGeometry(16, 0.35, 4.2).translate(x * 8, 0, 0).rotateY(x * 0.42), '#dfe3e5', x * 1.4, 3.7, 1), part(new THREE.BoxGeometry(6.4, 0.25, 2.2).translate(x * 3.2, 0, 0).rotateY(x * 0.45), '#dfe3e5', x * 0.6, 5.4, -17.4),
      part(new THREE.CylinderGeometry(1.1, 0.9, 4, 14).rotateX(Math.PI / 2), tail, x * 5.6, 2.5, 1.6), part(new THREE.CylinderGeometry(0.9, 0.9, 0.2, 14).rotateX(Math.PI / 2), '#22272c', x * 5.6, 2.5, 3.6),
      ...Array.from({ length: 20 }, (_, i) => part(new THREE.BoxGeometry(0.1, 0.45, 0.35), '#2b3a47', x * 1.97, 4.9, -11 + i * 1.15)),
      part(new THREE.CylinderGeometry(0.55, 0.55, 0.6, 12).rotateZ(Math.PI / 2), '#22272c', x * 2.3, 0.6, -1.6),
    ]),
    part(new THREE.BoxGeometry(0.35, 7, 3.6).rotateX(-0.5), tail, 0, 9, -18.6), part(new THREE.BoxGeometry(2.6, 0.7, 0.9), '#2b3a47', 0, 5.3, 15.2), part(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 12).rotateZ(Math.PI / 2), '#22272c', 0, 0.45, 12),
  ];
  const parked = (ds: number) => trackMatrix(field(middle + ds), -118, 0.3).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2));
  scatter(group, plane('#d8121f'), [parked(-84), parked(28), trackMatrix(field(length - 520), -251, 0.2)]);
  scatter(group, plane('#12296b', '#dfe3e5'), [parked(-28)]);
  scatter(group, plane('#f2b233'), [parked(84), trackMatrix(field(length + 40), -347, 0.3)]);
}

const leafyTree = () => [
  part(new THREE.CylinderGeometry(0.28, 0.42, 3.2, 6), '#735238', 0, 1.5),
  part(new THREE.IcosahedronGeometry(2.4, 1), '#5c9440', 0, 4.8),
  part(new THREE.IcosahedronGeometry(1.7, 1), '#6ba54a', 1.3, 5.9, 0.5),
  part(new THREE.IcosahedronGeometry(1.5, 1), '#548a3b', -1.3, 5.4, -0.7),
];

function buildNature(group: THREE.Group, roads: THREE.Vector3[]) {
  const firs: THREE.Matrix4[] = [];
  const leafy: THREE.Matrix4[] = [];
  const houses: THREE.Matrix4[][] = [[], [], []];
  const cows: THREE.Matrix4[] = [];
  const taken = new Map<string, [number, number][]>();
  const PATCH = 20;
  const take = (x: number, z: number) => {
    const id = `${Math.floor(x / PATCH)},${Math.floor(z / PATCH)}`;
    taken.set(id, [...(taken.get(id) ?? []), [x, z]]);
  };
  const isTaken = (x: number, z: number, r: number) => {
    const [i, k] = [Math.floor(x / PATCH), Math.floor(z / PATCH)];
    for (let a = i - 1; a <= i + 1; a++) for (let b = k - 1; b <= k + 1; b++) {
      if (taken.get(`${a},${b}`)?.some(([px, pz]) => Math.hypot(px - x, pz - z) < r)) return true;
    }
    return false;
  };
  for (const p of roads) take(p.x, p.z);

  const tryHouse = (line: Line, s: number, lat: number) => {
    const { x, z } = place(line, s, lat);
    const t = terrain(x, z);
    if (t.city > 0 || waterAmount(AIRFIELD, x, z) > 0 || t.n.dist < 30 || t.depth > -20 || WATERS.some((w) => waterAmount(w, x, z) > 0) || t.y > t.n.y + 30) return;
    if (isTaken(x, z, 18)) return;
    take(x, z);
    houses[Math.floor(random() * 3)].push(matrix(x, t.y, z, Math.floor(random() * 8) * (Math.PI / 4), 0.9 + random() * 0.35));
  };

  // Villages, each around a church
  const churches: THREE.Matrix4[] = [];
  const villages: [Line, number, number][] = [
    ...([
      [1750, 95], [2650, -120], [BUCHS.s + 420, 90], [5250, -110], [INNSBRUCK.s + 1050, -100], [INNSBRUCK.s + 2150, -120],
      [SALZBURG.s + 900, 110], [SALZBURG.s + 1750, -110], [LENGTH - 2150, 100], [ST_ANTON.s + 480, -100],
    ] as const).map(([s, lat]): [Line, number, number] => [MAIN, s, lat]),
    ...STATIONS.filter((st) => st.village).flatMap((st): [Line, number, number][] => [[st.line, st.s - 65, -90], [st.line, st.s + 60, 115]]),
    ...LINES.slice(1).flatMap((line) => Array.from({ length: Math.floor(line.length / 1500) - 1 }, (_, i): [Line, number, number] =>
      [line, 1100 + i * 1500, i % 2 ? 105 : -115])),
  ];
  for (const [line, s, lat] of villages) {
    const { x, z } = place(line, s, lat);
    const t = terrain(x, z);
    if (t.city > 0 || waterAmount(AIRFIELD, x, z) > 0 || t.n.dist < 60 || t.depth > -40 || WATERS.some((w) => waterAmount(w, x, z) > 0) || isTaken(x, z, 18)) continue;
    churches.push(matrix(x, t.y, z, 0.5 + s));
    take(x, z);
    for (let i = 0; i < 80; i++) tryHouse(line, s + (random() - 0.5) * 300, lat + (random() - 0.5) * 170);
  }
  const meadows: [Line, number, number][] = [
    [MAIN, 1680, -70], [MAIN, ST_ANTON.s - 420, 75], [MAIN, MELK.s - 480, 80], [MAIN, 2350, 70], [MAIN, BUCHS.s + 760, -80],
    [MAIN, INNSBRUCK.s + 800, 80], [MAIN, SALZBURG.s + 1300, 70], [MAIN, LENGTH - 1950, -80],
    ...LINES.slice(1).flatMap((line) => Array.from({ length: Math.floor(line.length / 1700) }, (_, i): [Line, number, number] =>
      [line, 700 + i * 1700, i % 2 ? -70 : 65])),
  ];
  for (const [line, s, lat] of meadows) {
    for (let i = 0; i < 14; i++) {
      const { x, z } = place(line, s + (random() - 0.5) * 120, lat + (random() - 0.5) * 60);
      const t = terrain(x, z);
      if (t.n.dist < 20 || t.city > 0 || t.depth > -20 || isTaken(x, z, 7) || WATERS.some((w) => waterAmount(w, x, z) > 0)) continue;
      cows.push(matrix(x, t.y, z, random() * 6.3));
      take(x, z);
    }
  }
  const total = LINES.reduce((sum, line) => sum + line.length, 0);
  for (let i = 0; i < total * 1.05; i++) {
    let s = random() * total;
    const line = LINES.find((l) => (s -= l.length) < 0) ?? MAIN;
    const lat = (random() < 0.5 ? -1 : 1) * (11 + random() ** 1.5 * 560);
    const { x, z } = place(line, s + line.length, lat);
    if (fbm(x * 0.012 + 50, z * 0.012) < 0.57 - 0.1 * smooth(mountains(x, z), 0.16, 0.35)) continue;
    const t = terrain(x, z);
    if (t.y > 105 || (t.n.lat > -19 && t.n.lat < 11 && t.n.dist < 20) || (t.city > 0.02 && t.n.dist < 235)) continue;
    if (t.depth > -6 && t.n.dist < 24) continue;
    if (WATERS.some((w) => waterAmount(w, x, z) > 0 && t.y < w.level + 2)) continue;
    if (t.n.dist < 42 && STATIONS.some((st) => st.line === t.n.line && Math.abs(t.n.s - st.s) < PLATFORM_HALF + 20)) continue;
    if (HILLS.some((h) => Math.hypot(h.x - x, h.z - z) < h.r * 0.5)) continue;
    if (isTaken(x, z, 13) || waterAmount(AIRFIELD, x, z) > 0) continue;
    const list = t.y > t.n.y + 14 || random() < 0.5 ? firs : leafy;
    list.push(matrix(x, t.y - 0.2, z, random() * 6.3, 0.7 + random() * 0.75));
  }

  scatter(group, [
    part(new THREE.CylinderGeometry(0.3, 0.42, 2.4, 6), '#6b4a30', 0, 1.1),
    part(new THREE.ConeGeometry(2.7, 4.6, 7), '#2f6239', 0, 4),
    part(new THREE.ConeGeometry(2.1, 4.0, 7), '#37703f', 0, 6.3),
    part(new THREE.ConeGeometry(1.4, 3.4, 7), '#417d47', 0, 8.5),
  ], firs);
  scatter(group, leafyTree(), leafy);

  const looks = [['#f3eadb', '#7d4a2e'], ['#a9744a', '#5d5a57'], ['#f6f1e6', '#a5452f']];
  looks.forEach(([wall, tiles], i) => {
    const parts = [
      part(new THREE.BoxGeometry(8, 6, 9.5), wall, 0, 1.6),
      part(new THREE.BoxGeometry(8.1, 2.4, 9.6), i === 1 ? '#8c5c38' : '#9b6b45', 0, 5.2),
      part(gable(8.1, 3.1, 9.5), '#9b6b45', 0, 6.4),
      part(new THREE.BoxGeometry(6.4, 0.3, 11.6).rotateZ(-0.66), tiles, 2.45, 7.9),
      part(new THREE.BoxGeometry(6.4, 0.3, 11.6).rotateZ(0.66), tiles, -2.45, 7.9),
      part(new THREE.BoxGeometry(0.8, 2, 0.8), '#8f8a83', 1.8, 9.3, -2),
      part(new THREE.BoxGeometry(6.4, 0.25, 1.3), '#6e472b', 0, 4.1, 5.3),
      part(new THREE.BoxGeometry(6.4, 0.5, 0.12), '#d64a52', 0, 4.6, 5.95),
      part(new THREE.BoxGeometry(1.2, 2.2, 0.1), '#5a3b27', 0, 1.1, 4.8),
    ];
    for (const x of [-2.6, 2.6]) {
      for (const z of [-4.82, 4.82]) {
        parts.push(part(new THREE.BoxGeometry(1.2, 1.3, 0.1), '#3a5266', x, 2.4, z));
        parts.push(part(new THREE.BoxGeometry(1.2, 1.2, 0.1), '#3a5266', x, 5.2, z));
      }
    }
    for (const x of [-4.05, 4.05]) {
      for (const z of [-2.6, 2.6]) parts.push(part(new THREE.BoxGeometry(0.1, 1.3, 1.3), '#3a5266', x, 2.4, z));
    }
    scatter(group, parts, houses[i]);
  });

  scatter(group, [
    part(new THREE.BoxGeometry(9, 9, 18), '#f7f3ea', 0, 3.5, 4),
    part(gable(10, 5, 19), '#7b4132', 0, 8, 4),
    part(new THREE.BoxGeometry(5.6, 20, 5.6), '#f7f3ea', 0, 9, -8),
    part(new THREE.ConeGeometry(4.3, 13, 4).rotateY(Math.PI / 4), '#4f7a68', 0, 25.4, -8),
    part(new THREE.BoxGeometry(5.8, 2.2, 2.2), '#33495c', 0, 15.5, -8),
    part(new THREE.BoxGeometry(2.2, 2.2, 5.8), '#33495c', 0, 15.5, -8),
  ], churches);

  scatter(group, [
    part(new THREE.BoxGeometry(0.8, 0.85, 1.9), '#f4efe6', 0, 1.15),
    part(new THREE.BoxGeometry(0.84, 0.5, 0.6), '#6e4427', 0, 1.35, 0.35),
    part(new THREE.BoxGeometry(0.84, 0.6, 0.45), '#6e4427', 0, 1.2, -0.55),
    part(new THREE.BoxGeometry(0.45, 0.5, 0.7), '#6e4427', 0, 1.55, 1.2),
    part(new THREE.BoxGeometry(0.46, 0.25, 0.2), '#e8b9a4', 0, 1.42, 1.55),
    ...[[-0.28, -0.7], [0.28, -0.7], [-0.28, 0.7], [0.28, 0.7]].map(([x, z]) =>
      part(new THREE.BoxGeometry(0.18, 0.8, 0.18), '#f4efe6', x, 0.4, z)),
  ], cows);

  const clouds: THREE.Matrix4[] = [];
  for (let i = 0; i < 700; i++) {
    clouds.push(matrix(X0 + random() * (X1 - X0), 230 + random() * 90, BOUNDS.z0 + random() * (BOUNDS.z1 - BOUNDS.z0), random() * 6.3, 0.8 + random() * 1.3));
  }
  const sky = new THREE.Group();
  instances(
    sky,
    mergeGeometries([
      new THREE.IcosahedronGeometry(16, 2).scale(1.3, 0.6, 1),
      new THREE.IcosahedronGeometry(12, 2).scale(1.3, 0.6, 1).translate(19, -2, 3),
      new THREE.IcosahedronGeometry(11, 2).scale(1.3, 0.6, 1).translate(-19, -2, -3),
    ]),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#aebccb', emissiveIntensity: 0.35, fog: false }),
    clouds,
  );
  sky.children.forEach((c) => { c.castShadow = false; });
  group.add(sky);
}

export function buildSky() {
  const geometry = new THREE.SphereGeometry(1700, 32, 24);
  const pos = geometry.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / 1700;
    c.set('#d9e8f2').lerp(new THREE.Color('#4f94d6'), smooth(h, 0, 0.55));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false }),
  );
}

export function buildWorld() {
  const group = new THREE.Group();
  const land = new THREE.Group();
  const fixed = new THREE.Group();
  const moving = new THREE.Group();
  group.add(land, fixed, moving);
  const buildLand = buildTerrain(land);
  buildTracks(fixed);
  buildBridges(fixed);
  buildTunnels(fixed);
  buildStations(fixed);
  const setSwitches = buildYard(moving);
  const crossings = buildCrossings(fixed, moving, (x, z) => (WATERS.some((w) => waterAmount(w, x, z) > 0) ? undefined : heightAt(x, z)));
  buildCities(fixed);
  const animate = buildLandmarks(fixed, moving);
  buildNature(fixed, crossings.roads);

  // Nothing in here moves, so three.js does not have to look at it again. Distant parts are switched off.
  fixed.updateMatrixWorld(true);
  const places: { mesh: THREE.Object3D; centre: THREE.Vector3; radius: number }[] = [];
  fixed.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
    if (!(mesh instanceof THREE.InstancedMesh)) mesh.geometry.computeBoundingSphere();
    const sphere = ((mesh instanceof THREE.InstancedMesh ? mesh : mesh.geometry).boundingSphere as THREE.Sphere).clone().applyMatrix4(mesh.matrixWorld);
    places.push({ mesh, centre: sphere.center, radius: sphere.radius });
  });
  fixed.updateMatrixWorld = () => {};
  const last = new THREE.Vector3(Infinity, 0, 0);

  const update = (dt: number, time: number, eye: THREE.Vector3, busy: Busy[], budget: number) => {
    buildLand(eye, budget);
    if (eye.distanceTo(last) > 60) {
      last.copy(eye);
      for (const p of places) p.mesh.visible = p.centre.distanceTo(eye) - p.radius < VIEW;
    }
    animate(time);
    crossings.update(dt, time, eye, busy);
  };
  return { group, setSwitches, update };
}
