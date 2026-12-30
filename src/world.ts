import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BRIDGES, JUNCTION, LENGTH, PLATFORM_HALF, STATIONS, TUNNELS, WATERS, YARD_LENGTH,
  type Facing, type Frame, mainFrame, nearest, smooth, tunnelDepth, waterAmount, yardFrame,
} from './track';

export const PLATFORM_Y = 0.85;

let seed = 7;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

function hash(x: number, y: number) {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
}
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

const mat = (color: string, roughness = 0.9, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
const STONE = mat('#a59c8c');
const CONCRETE = mat('#b9b8b2');
const METAL = mat('#6d747b', 0.5, 0.6);

function part(geometry: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  g.translate(x, y, z);
  const c = new THREE.Color(color);
  const count = g.getAttribute('position').count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return g;
}

/** Cities along the line: where they are and how they look. */
const CITIES = [
  { from: -170, to: 1000, towers: 0.1, walls: ['#efe6d2', '#e2d3b4', '#d9dfe2', '#f3efe6'] },
  { from: STATIONS[2].s - 560, to: STATIONS[2].s + 560, towers: 0, walls: ['#f2c879', '#e79a86', '#a9cbb0', '#f3e3b8', '#a8c4de'] },
  { from: STATIONS[3].s - 560, to: STATIONS[3].s + 560, towers: 0, walls: ['#f6efdd', '#f0d9a8', '#e8c3b0', '#dfe6d6'] },
  { from: LENGTH - 1350, to: LENGTH + 170, towers: 0.09, walls: ['#f1e8d6', '#ead9b0', '#e6e2da', '#dccfbd'] },
];
const cityAmount = (s: number) => Math.max(...CITIES.map((c) => smooth(s, c.from - 120, c.from) * (1 - smooth(s, c.to, c.to + 120))));

/** Hills next to the line that carry a landmark. */
const place = (s: number, lat: number) => {
  const f = mainFrame(s);
  return { x: f.pos.x + f.right.x * lat, z: f.pos.z + f.right.z * lat };
};
const FORTRESS = { ...place(STATIONS[3].s + 210, -165), r: 120, h: 48 };
const SKI_JUMP = { ...place(STATIONS[2].s + 260, 330), r: 190, h: 75 };

function terrain(x: number, z: number) {
  const n = nearest(x, z);
  const city = cityAmount(n.s);
  const alps = Math.min(0.45 + 0.65 * smooth(x, -5600, -3700), 1) * (1 - 0.86 * smooth(x, 1500, 4300));
  const ridge = 1 - Math.abs(fbm(x * 0.0042 + 9, z * 0.0042 + 4) * 2 - 1);
  let natural = n.y - 4 + fbm(x * 0.009, z * 0.009) * 17;
  natural += smooth(n.dist, 210 + 170 * city, 800) * (45 + ridge * ridge * 240) * alps;
  for (const w of WATERS) natural = THREE.MathUtils.lerp(natural, w.level - w.depth, waterAmount(w, x, z));

  const onBridge = Math.max(...BRIDGES.map(([a, b]) => smooth(n.s, a - 6, a + 10) * (1 - smooth(n.s, b - 10, b + 6))));
  const bed = (1 - smooth(n.dist, 36 + 185 * city, 95 + 230 * city)) * (1 - onBridge);
  let y = THREE.MathUtils.lerp(natural, n.y - 0.75, bed);
  const depth = tunnelDepth(n.s);
  y += smooth(depth, 0, 48) * 62 * Math.exp(-((n.dist / 75) ** 2)) * (0.8 + 0.4 * noise(x * 0.04, z * 0.04));
  for (const h of [FORTRESS, SKI_JUMP]) y += h.h * (1 - smooth(Math.hypot(x - h.x, z - h.z), h.r * 0.35, h.r));
  return { y, n, depth, city };
}
const heightAt = (x: number, z: number) => terrain(x, z).y;

/** Keeps a low camera above the ground and, in cities, between the houses along the track. */
export function clearView(p: THREE.Vector3) {
  const { y, n, city } = terrain(p.x, p.z);
  p.y = Math.max(p.y, y + 2);
  if (city > 0 && Math.abs(n.lat) > 19 && n.dist < 230 && p.y < n.y + 30) {
    const { right } = mainFrame(n.s);
    p.addScaledVector(right, Math.sign(n.lat) * 19 - n.lat);
  }
}

const MARGIN = 1100;
const X0 = mainFrame(0).pos.x - MARGIN;
const X1 = mainFrame(LENGTH).pos.x + MARGIN;

/** Sideways grid lines: fine next to the track, coarse in the distance. */
const LATS = (() => {
  const half: number[] = [];
  for (let v = 0; v < 1150; v += v < 60 ? 5 : v < 240 ? 12 : 30) half.push(v);
  return [...half.slice(1).reverse().map((v) => -v), ...half];
})();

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
        '#include <clipping_planes_fragment>\nif (vCut.z > -1.0 && abs(vCut.x) < 4.6 && vCut.y > -0.7 && vCut.y < 7.8) discard;',
      );
  };
  const [grassA, grassB, rock, snow, sand, street] =
    ['#6fa04a', '#8fb85a', '#85817a', '#f6f9fc', '#cdbd8d', '#aaa89f'].map((v) => new THREE.Color(v));
  const crops = ['#d8c25a', '#a9bf52', '#7fa545', '#c9a955', '#8fb85a'].map((v) => new THREE.Color(v));
  const cell = 6;
  const chunk = 100;
  const w = LATS.length;
  const c = new THREE.Color();
  const total = Math.round((X1 - X0) / cell);
  for (let start = 0; start < total; start += chunk) {
    const rows = Math.min(chunk, total - start) + 1;
    const position = new Float32Array(rows * w * 3);
    const color = new Float32Array(rows * w * 3);
    const cut = new Float32Array(rows * w * 3);
    const city = new Float32Array(rows * w);
    const dist = new Float32Array(rows * w);
    const level = new Float32Array(rows * w).fill(-999);
    const index: number[] = [];
    for (let r = 0; r < rows; r++) {
      const x = X0 + (start + r) * cell;
      const centre = nearest(x, 0);
      const zc = centreZ(x, centre.s);
      for (let k = 0; k < w; k++) {
        const i = r * w + k;
        const z = zc + LATS[k];
        const t = terrain(x, z);
        position.set([x, t.y, z], i * 3);
        cut.set([t.n.lat, t.y - t.n.y, t.depth], i * 3);
        city[i] = t.city;
        dist[i] = t.n.dist;
        for (const v of WATERS) if (waterAmount(v, x, z) > 0) level[i] = v.level;
        if (r && k) index.push(i - w - 1, i - w, i - 1, i - w, i, i - 1);
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < w; k++) {
        const i = r * w + k;
        const [x, h, z] = position.subarray(i * 3, i * 3 + 3);
        const a = (r + 1 < rows ? i + w : i - w) * 3;
        const b = (k + 1 < w ? i + 1 : i - 1) * 3;
        const slope = Math.hypot((position[a + 1] - h) / cell, (position[b + 1] - h) / Math.abs(position[b + 2] - z));
        c.copy(grassA).lerp(grassB, noise(x * 0.03, z * 0.03));
        const farm = smooth(x, 2900, 3500) * (dist[i] > 24 ? 1 : 0);
        if (farm > 0) c.lerp(crops[Math.floor(hash(Math.floor(x / 84), Math.floor(z / 66)) * crops.length)], farm * 0.75);
        c.lerp(street, city[i] * (1 - smooth(dist[i], 205, 235)));
        c.lerp(rock, Math.max(smooth(slope, 0.75, 1.15), smooth(h, 85, 125)));
        c.lerp(snow, smooth(h + noise(x * 0.05, z * 0.05) * 40, 135, 160) * (1 - smooth(slope, 1.6, 2.4)));
        c.lerp(sand, 1 - smooth(h, level[i] + 0.5, level[i] + 2.5));
        c.offsetHSL(0, 0, (random() - 0.5) * 0.025);
        color.set([c.r, c.g, c.b], i * 3);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setAttribute('cut', new THREE.BufferAttribute(cut, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const water = new THREE.MeshStandardMaterial({ color: '#2f7fa3', roughness: 0.12, metalness: 0.35 });
  for (const v of WATERS) {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(v.rx * 1.15, 1, v.rz * 1.15), water);
    mesh.position.set(v.x, v.level, v.z);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}

/** Sideways position of the line at a given x. */
function centreZ(x: number, guess: number) {
  let s = guess;
  for (let i = 0; i < 6; i++) {
    const f = mainFrame(s);
    s += (x - f.pos.x) / Math.max(f.tan.x, 0.3);
  }
  return mainFrame(s).pos.z;
}

const CHUNK = 700;

/** Sweeps a profile of [sideways, height] points along a track, in chunks so that distant parts are not drawn. */
function sweep(
  group: THREE.Group, frame: (u: number) => Frame, from: number, to: number, step: number,
  profile: [number, number][], material: THREE.Material, shadow = false,
) {
  for (let start = from; start < to - 0.01; start += CHUNK) {
    const end = Math.min(to, start + CHUNK);
    const rows = Math.max(1, Math.round((end - start) / step));
    const position: number[] = [];
    const index: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const f = frame(start + ((end - start) * r) / rows);
      for (let k = 0; k < profile.length - 1; k++) {
        for (const [lat, y] of [profile[k], profile[k + 1]]) {
          position.push(f.pos.x + f.right.x * lat, f.pos.y + y, f.pos.z + f.right.z * lat);
        }
      }
    }
    const w = (profile.length - 1) * 2;
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < w; k += 2) {
        const a = r * w + k;
        index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = shadow;
    group.add(mesh);
  }
}

const VERTEX = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });

/** Draws many copies of one shape, grouped by region so that distant copies are not drawn. */
function instances(
  parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[],
  places: THREE.Matrix4[], tint?: (i: number) => THREE.Color,
) {
  const buckets = new Map<number, number[]>();
  places.forEach((m, i) => {
    const key = Math.floor(m.elements[12] / CHUNK);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(i);
  });
  for (const list of buckets.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((i, k) => {
      mesh.setMatrixAt(k, places[i]);
      if (tint) mesh.setColorAt(k, tint(i));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    parent.add(mesh);
  }
}
const scatter = (parent: THREE.Object3D, parts: THREE.BufferGeometry[], places: THREE.Matrix4[]) =>
  instances(parent, mergeGeometries(parts), VERTEX, places);

const matrix = (x: number, y: number, z: number, turn = 0, scale = 1) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
    new THREE.Vector3(scale, scale, scale),
  );

/** Placement next to the line. +z runs along the track, +x points left. */
function trackMatrix(f: Frame, lat: number, y: number) {
  const p = f.pos.clone().addScaledVector(f.right, lat);
  return matrix(p.x, p.y + y, p.z, Math.atan2(f.tan.x, f.tan.z));
}
const TURN = new THREE.Matrix4().makeRotationY(Math.PI);
/** Like trackMatrix, but +x always points towards the track. */
function facingTrack(s: number, lat: number, y: number) {
  const m = trackMatrix(mainFrame(s), lat, y);
  return lat < 0 ? m.multiply(TURN) : m;
}

function gable(w: number, h: number, d: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(0, h);
  s.lineTo(w / 2, 0);
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
}

function buildTracks(group: THREE.Group) {
  const ballast = mat('#8d867c', 1);
  const rail = mat('#a5a9ad', 0.3, 0.85);
  const ties: THREE.Matrix4[] = [];
  const stops: THREE.Matrix4[] = [];
  const lines: [(u: number) => Frame, number, number][] = [
    [mainFrame, 0, LENGTH],
    [(d) => yardFrame(1, d), 0, YARD_LENGTH + 3],
    [(d) => yardFrame(-1, d), 0, YARD_LENGTH + 3],
  ];
  for (const [frame, from, to] of lines) {
    sweep(group, frame, from, to, 3, [[-2.7, -0.75], [-1.75, -0.2], [1.75, -0.2], [2.7, -0.75]], ballast);
    for (const x of [-0.75, 0.75]) {
      sweep(group, frame, from, to, 3, [[x - 0.06, -0.18], [x - 0.04, 0], [x + 0.04, 0], [x + 0.06, -0.18]], rail);
    }
    for (let u = from; u < to; u += 0.8) ties.push(trackMatrix(frame(u), 0, -0.2));
    stops.push(trackMatrix(frame(to - 2), 0, 0));
    if (frame === mainFrame) stops.push(trackMatrix(frame(2), 0, 0));
  }
  scatter(group, [part(new THREE.BoxGeometry(2.5, 0.14, 0.26), '#6f655a')], ties);
  scatter(group, [
    part(new THREE.BoxGeometry(2.4, 0.5, 0.4), '#d3122a', 0, 1.0),
    part(new THREE.BoxGeometry(0.3, 1.2, 1.2), '#4d5157', -0.8, 0.4),
    part(new THREE.BoxGeometry(0.3, 1.2, 1.2), '#4d5157', 0.8, 0.4),
  ], stops);

  const masts: THREE.Matrix4[] = [];
  const count = Math.round(LENGTH / 48);
  for (let i = 0; i < count; i++) {
    const s = 6 + (i * (LENGTH - 12)) / count;
    if (tunnelDepth(s) > -3) continue;
    // Masts stand on the left, on the side away from the platform in Wien, and never on a yard switch.
    const [a, b] = [JUNCTION - s, JUNCTION - (LENGTH - s)];
    const right = (a > -4 && a < 74) || b >= 74;
    const m = trackMatrix(mainFrame(s), 0, 0);
    masts.push(right ? m.multiply(TURN) : m);
  }
  scatter(group, [
    part(new THREE.BoxGeometry(0.2, 7.9, 0.2), '#7c858d', 3, 3.2),
    part(new THREE.BoxGeometry(3.1, 0.09, 0.09), '#7c858d', 1.5, 6.6),
    part(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6).rotateZ(1.25), '#7c858d', 1.5, 6.1),
    part(new THREE.CylinderGeometry(0.12, 0.12, 0.4, 8), '#7a4a2a', 0, 6.4),
  ], masts);
  const wire = mat('#3c4147', 0.5, 0.5);
  sweep(group, mainFrame, 0, LENGTH, 4, [[-0.025, 5.6], [0.025, 5.6]], wire);
  sweep(group, mainFrame, 0, LENGTH, 4, [[-0.02, 6.25], [0.02, 6.25]], wire);
}

function buildBridges(group: THREE.Group) {
  for (const [a, b] of BRIDGES) {
    const [from, to] = [a - 8, b + 8];
    sweep(group, mainFrame, from, to, 3, [[-3.1, -2.2], [-3.1, 0.5], [-2.8, 0.5], [-2.8, -0.7], [2.8, -0.7], [2.8, 0.5], [3.1, 0.5], [3.1, -2.2]], STONE, true);
    const spans = Math.round((to - from) / 18);
    const span = (to - from) / spans;
    for (let i = 0; i < spans; i++) {
      const f = mainFrame(from + span * (i + 0.5));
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
        new THREE.ExtrudeGeometry(arch, { depth: 5.4, bevelEnabled: false, curveSegments: 14 }).translate(0, -height - 1.2, -2.7).rotateY(Math.PI / 2),
        STONE,
      );
      mesh.applyMatrix4(trackMatrix(f, 0, 0));
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
}

function buildTunnels(group: THREE.Group) {
  const ring: [number, number][] = [];
  for (let i = 0; i <= 14; i++) {
    const a = (Math.PI * i) / 14;
    ring.push([Math.cos(a) * 4, 3.4 + Math.sin(a) * 3.8]);
  }
  const inside: [number, number][] = [[4, -0.7], ...ring, [-4, -0.7], [4, -0.7]];
  const lining = mat('#6b6861', 1);
  const front = new THREE.Shape();
  front.moveTo(-9, -1.5);
  front.lineTo(-9, 8.5);
  front.lineTo(-5, 10.5);
  front.lineTo(5, 10.5);
  front.lineTo(9, 8.5);
  front.lineTo(9, -1.5);
  front.lineTo(4, -1.5);
  front.lineTo(4, 3.4);
  front.absellipse(0, 3.4, 4, 3.8, 0, Math.PI, false, 0);
  front.lineTo(-4, -1.5);
  const portal = new THREE.ExtrudeGeometry(front, { depth: 2.4, bevelEnabled: false }).translate(0, 0, -1.2);
  const lamps: THREE.Matrix4[] = [];
  for (const [from, to] of TUNNELS) {
    sweep(group, mainFrame, from, to, 4, inside, lining, true);
    sweep(group, mainFrame, from, to, 4, [[-5, -1.5], [-5, 8.1], [5, 8.1], [5, -1.5]], STONE);
    for (let s = from + 6; s < to; s += 12) lamps.push(trackMatrix(mainFrame(s), 0, 0));
    for (const s of [from, to]) {
      const mesh = new THREE.Mesh(portal, STONE);
      mesh.applyMatrix4(trackMatrix(mainFrame(s), 0, 0));
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  instances(group, new THREE.BoxGeometry(0.08, 0.16, 1.4).translate(3.75, 3.9, 0), new THREE.MeshBasicMaterial({ color: '#ffe2a0' }), lamps);
}

function signTexture(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 160;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#1b3f94';
  c.fillRect(0, 0, 1024, 160);
  c.fillStyle = '#fff';
  c.font = 'bold 104px "Helvetica Neue", Arial, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 512, 86);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5 });
}

function buildStations(group: THREE.Group) {
  const paving = mat('#b4b0a8');
  const line = mat('#f4f1e6');
  const y = PLATFORM_Y;
  STATIONS.forEach((station, index) => {
    const side = station.side;
    const across = (points: [number, number][]) => points.map(([lat, h]): [number, number] => [lat * side, h]);
    const [a, b] = [station.s - PLATFORM_HALF, station.s + PLATFORM_HALF];
    sweep(group, mainFrame, a, b, 5, across([[1.72, -0.75], [1.72, y], [8, y], [8, -0.75]]), paving, true);
    sweep(group, mainFrame, a, b, 5, across([[2.3, y + 0.015], [2.5, y + 0.015]]), line);
    sweep(group, mainFrame, station.s - 32, station.s + 32, 4, across([[8, -0.6], [24, -0.6]]), paving);

    const lamps: THREE.Matrix4[] = [];
    const benches: THREE.Matrix4[] = [];
    for (let s = -77.5; s <= 77.5; s += 15.5) lamps.push(facingTrack(station.s + s, 7.8 * side, y));
    for (let s = -75; s <= 75; s += 25) benches.push(facingTrack(station.s + s, 7.1 * side, y));
    scatter(group, [
      part(new THREE.CylinderGeometry(0.07, 0.1, 4.6, 8), '#59636c', 0, 2.3),
      part(new THREE.BoxGeometry(1.3, 0.12, 0.3), '#59636c', 0.5, 4.6),
      part(new THREE.BoxGeometry(0.9, 0.05, 0.24), '#fff3cf', 0.6, 4.52),
    ], lamps);
    scatter(group, [
      part(new THREE.BoxGeometry(0.5, 0.08, 2), '#9a6a3c', 0, 0.45),
      part(new THREE.BoxGeometry(0.08, 0.5, 2), '#9a6a3c', -0.25, 0.75),
      part(new THREE.BoxGeometry(0.4, 0.45, 0.1), '#444a50', 0, 0.22, -0.8),
      part(new THREE.BoxGeometry(0.4, 0.45, 0.1), '#444a50', 0, 0.22, 0.8),
    ], benches);

    const sign = signTexture(station.name);
    for (const ds of [-62, -20, 20, 62]) {
      const board = new THREE.Group();
      for (const turn of [1, -1]) {
        const face = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 0.85), sign);
        face.rotation.y = (turn * Math.PI) / 2;
        face.position.set(turn * 0.04, 2.9, 0);
        board.add(face);
      }
      for (const z of [-2.4, 2.4]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 3.3, 0.1), METAL);
        post.position.set(0, 1.65, z);
        board.add(post);
      }
      board.applyMatrix4(facingTrack(station.s + ds, 6.2 * side, y));
      group.add(board);
    }

    const wall = ['#e8d9b5', '#f0e3cf', '#e9c98a', '#f3ead6', '#e6dcc6'][index];
    const trim = '#6a4a36';
    const parts = [
      part(new THREE.BoxGeometry(11, 9, 34), wall, 0, 3.6),
      part(gable(12.4, 4.2, 35.4), '#8b3f2e', 0, 8.1),
      part(new THREE.BoxGeometry(12, 12.5, 9), wall, 0, 5.3),
      part(gable(13.2, 4.6, 10), '#8b3f2e', 0, 11.5),
    ];
    for (let z = -14.5; z <= 14.5; z += 4.15) {
      parts.push(part(new THREE.BoxGeometry(0.2, 1.9, 1.5), '#33495c', Math.abs(z) < 4.6 ? 6 : 5.5, 5.8, z));
      parts.push(part(new THREE.BoxGeometry(0.2, 2.6, 1.7), Math.abs(z) < 4.6 ? trim : '#33495c', Math.abs(z) < 4.6 ? 6 : 5.5, 2.2, z));
    }
    parts.push(part(new THREE.CylinderGeometry(1.1, 1.1, 0.2, 24).rotateZ(Math.PI / 2), '#ffffff', 6.05, 9.6));
    parts.push(part(new THREE.BoxGeometry(0.1, 0.85, 0.12), '#d3122a', 6.2, 9.9));
    parts.push(part(new THREE.BoxGeometry(0.1, 0.12, 0.6), '#222222', 6.2, 9.6, 0.25));
    scatter(group, parts, [facingTrack(station.s, 29 * side, 0)]);
    const name = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 1.3), sign);
    name.applyMatrix4(facingTrack(station.s, 29 * side, 0).multiply(new THREE.Matrix4().makeTranslation(6.12, 7.7, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2))));
    group.add(name);
  });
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
  const free = (s: number, lat: number) => {
    const p = place(s, lat);
    return Math.hypot(p.x - FORTRESS.x, p.z - FORTRESS.z) > FORTRESS.r + 8
      && Math.hypot(p.x - SKI_JUMP.x, p.z - SKI_JUMP.z) > SKI_JUMP.r + 8
      && !LANDMARKS.some((l) => Math.hypot(s - l.s, lat - l.lat) < l.clear);
  };
  const lawn = mat('#7fae55', 1);
  const bushes: THREE.Matrix4[] = [];
  for (const city of CITIES) {
    for (const side of [-1, 1]) {
      for (let s = Math.max(city.from, 0); s < Math.min(city.to, LENGTH) - 20; s += 60) {
        if (STATIONS.some((st) => st.side === side && Math.abs(s + 26 - st.s) < PLATFORM_HALF + 26)) continue;
        sweep(group, mainFrame, s, s + 52, 6, [[side * 11, -0.7], [side * 20, -0.7]], lawn);
        for (let k = 4; k < 50; k += 9) bushes.push(trackMatrix(mainFrame(s + k), side * (12.5 + random() * 6), -0.7));
      }
      for (let row = 0; row < 6; row++) {
        const lat = side * (31 + row * 31);
        for (let s = city.from + 12; s < city.to - 8; s += 22) {
          const slot = Math.round((s - city.from) / 22);
          if (slot % 6 === 5 || random() < 0.06 + row * 0.03 || !free(s, lat)) continue;
          if (row === 0 && STATIONS.some((st) => st.side === side && Math.abs(s - st.s) < 34)) continue;
          if (row > 0 && random() < city.towers) {
            high[Math.floor(random() * 2)].push(facingTrack(s, lat, 0));
            continue;
          }
          const kind = Math.min(2, Math.floor(random() * 3));
          homes[kind].push(facingTrack(s, lat, 0));
          tints[kind].push(new THREE.Color(city.walls[Math.floor(random() * city.walls.length)]));
        }
        if (row === 5) continue;
        // Street behind each row of houses.
        const road = side * (46.5 + row * 31);
        for (let s = city.from; s < city.to; s += 40) {
          const end = Math.min(s + 40, city.to);
          if (!free(s + 20, road)) continue;
          sweep(group, mainFrame, s, end, 10, [[road - 4.2, -0.66], [road + 4.2, -0.66]], asphalt);
          sweep(group, mainFrame, s + 4, Math.min(s + 12, end), 8, [[road - 0.12, -0.63], [road + 0.12, -0.63]], marks);
          cars.push(trackMatrix(mainFrame(s + random() * 38), road + (random() < 0.5 ? -2 : 2), -0.66));
          if (random() < 0.7) trees.push(trackMatrix(mainFrame(s + 8), road + side * 6, -0.8).scale(new THREE.Vector3(0.7, 0.7, 0.7)));
        }
      }
    }
    // Houses behind the buffer stops at both ends of the line.
    for (const end of [-1, 1]) {
      const s = end < 0 ? -42 : LENGTH + 42;
      if (s < city.from || s > city.to) continue;
      for (const lat of [-11, 11]) {
        homes[1].push(trackMatrix(mainFrame(s), lat, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)));
        tints[1].push(new THREE.Color(city.walls[0]));
      }
    }
  }
  houses.forEach((g, i) => instances(group, g, [wall, shop, roofs[i]], homes[i], (k) => tints[i][k]));
  towers.forEach((g, i) => instances(group, g, glass, high[i]));
  scatter(group, leafyTree(), trees);
  scatter(group, [
    part(new THREE.IcosahedronGeometry(0.9, 1).scale(1, 0.75, 1), '#4f8a3c', 0, 0.45),
    part(new THREE.IcosahedronGeometry(0.6, 1).scale(1, 0.8, 1), '#c9506a', 0.8, 0.35, 0.5),
  ], bushes);
  ['#c9342c', '#f1f1ee', '#2f64a8', '#3a3f45'].forEach((color, i) => {
    scatter(group, [
      part(new THREE.BoxGeometry(1.8, 0.7, 4.2), color, 0, 0.7),
      part(new THREE.BoxGeometry(1.6, 0.6, 2.2), '#2a3947', 0, 1.3, -0.2),
      part(new THREE.BoxGeometry(1.5, 0.08, 1.9), color, 0, 1.63, -0.2),
      part(new THREE.BoxGeometry(1.9, 0.55, 0.6), '#17191b', 0, 0.35, 1.3),
      part(new THREE.BoxGeometry(1.9, 0.55, 0.6), '#17191b', 0, 0.35, -1.3),
    ], cars.filter((_, k) => k % 4 === i));
  });
}

const LANDMARKS = [
  { s: 430, lat: 66, clear: 34 },
  { s: STATIONS[2].s + 130, lat: 33, clear: 22 },
  { s: LENGTH - 520, lat: 74, clear: 48 },
  { s: LENGTH - 330, lat: -70, clear: 40 },
];

/** Returns the turning part of the Ferris wheel. */
function buildLandmarks(group: THREE.Group) {
  const [minster, goldenRoof, wheelPlace, dome] = LANDMARKS;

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
  ], [facingTrack(minster.s, minster.lat, 0)]);

  // Innsbruck: Golden Roof and ski jump
  const gold = new THREE.MeshStandardMaterial({ color: '#f2b933', metalness: 0.85, roughness: 0.25 });
  const at = facingTrack(goldenRoof.s, goldenRoof.lat, 0);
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
  const hill = nearest(SKI_JUMP.x, SKI_JUMP.z);
  const turn = facingTrack(hill.s, hill.lat, 0).setPosition(SKI_JUMP.x, heightAt(SKI_JUMP.x, SKI_JUMP.z), SKI_JUMP.z);
  scatter(group, [
    ...slide,
    part(new THREE.BoxGeometry(7, 50, 7), '#dfe3e6', -4, 24),
    part(new THREE.CylinderGeometry(8.5, 6, 7, 16), '#33495c', -4, 52),
    part(new THREE.CylinderGeometry(9, 9, 1, 16), '#eef1f3', -4, 56),
    part(new THREE.BoxGeometry(1.4, 22, 3), '#b9c0c6', 40, 6),
  ], [turn]);

  // Salzburg: fortress on its rock
  const white = '#ece7da';
  const slate = '#6b6f75';
  const rock = nearest(FORTRESS.x, FORTRESS.z);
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
  ], [facingTrack(rock.s, rock.lat, 0).setPosition(FORTRESS.x, heightAt(FORTRESS.x, FORTRESS.z), FORTRESS.z)]);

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
  ], [facingTrack(dome.s, dome.lat, 0)]);

  // Wien: Ferris wheel
  const stand = facingTrack(wheelPlace.s, wheelPlace.lat, 0);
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
  group.add(holder);
  return (time: number) => {
    wheel.rotation.x = time * 0.12;
    for (const c of cabins) c.rotation.x = -wheel.rotation.x;
  };
}

const leafyTree = () => [
  part(new THREE.CylinderGeometry(0.28, 0.42, 3.2, 6), '#735238', 0, 1.5),
  part(new THREE.IcosahedronGeometry(2.4, 1), '#5c9440', 0, 4.8),
  part(new THREE.IcosahedronGeometry(1.7, 1), '#6ba54a', 1.3, 5.9, 0.5),
  part(new THREE.IcosahedronGeometry(1.5, 1), '#548a3b', -1.3, 5.4, -0.7),
];

function buildNature(group: THREE.Group) {
  const firs: THREE.Matrix4[] = [];
  const leafy: THREE.Matrix4[] = [];
  const houses: THREE.Matrix4[][] = [[], [], []];
  const cows: THREE.Matrix4[] = [];
  const taken: [number, number][] = [];

  const tryHouse = (s: number, lat: number) => {
    const { x, z } = place(s, lat);
    const t = terrain(x, z);
    if (t.city > 0 || t.n.dist < 30 || t.depth > -20 || WATERS.some((w) => waterAmount(w, x, z) > 0) || t.y > t.n.y + 30) return;
    if (taken.some(([a, b]) => Math.hypot(a - x, b - z) < 18)) return;
    taken.push([x, z]);
    houses[taken.length % 3].push(matrix(x, t.y, z, Math.floor(random() * 8) * (Math.PI / 4), 0.9 + random() * 0.35));
  };

  // Villages, each around a church
  const churches: THREE.Matrix4[] = [];
  const villages: [number, number][] = [
    [1750, 95], [2650, -120], [STATIONS[1].s - 60, -85], [STATIONS[1].s + 40, 110], [STATIONS[1].s + 420, 90], [5250, -110],
    [STATIONS[2].s + 1050, -100], [STATIONS[2].s + 2150, -120], [STATIONS[3].s + 900, 110], [STATIONS[3].s + 1750, -110],
    [LENGTH - 2150, 100],
  ];
  for (const [s, lat] of villages) {
    const { x, z } = place(s, lat);
    const t = terrain(x, z);
    churches.push(matrix(x, t.y, z, 0.5 + s));
    taken.push([x, z]);
    for (let i = 0; i < 80; i++) tryHouse(s + (random() - 0.5) * 300, lat + (random() - 0.5) * 170);
  }
  for (const [s, lat] of [[1500, -70], [2350, 70], [STATIONS[1].s + 760, -80], [STATIONS[2].s + 800, 80], [STATIONS[3].s + 1300, 70], [LENGTH - 1950, -80]]) {
    for (let i = 0; i < 14; i++) {
      const { x, z } = place(s + (random() - 0.5) * 120, lat + (random() - 0.5) * 60);
      const t = terrain(x, z);
      if (t.n.dist < 20 || WATERS.some((w) => waterAmount(w, x, z) > 0)) continue;
      cows.push(matrix(x, t.y, z, random() * 6.3));
      taken.push([x, z]);
    }
  }
  for (let i = 0; i < 24000; i++) {
    const s = -300 + random() * (LENGTH + 600);
    const lat = (random() < 0.5 ? -1 : 1) * (11 + random() ** 1.5 * 560);
    const { x, z } = place(s, lat);
    if (fbm(x * 0.012 + 50, z * 0.012) < 0.47 + 0.1 * smooth(x, 2900, 3500)) continue;
    const t = terrain(x, z);
    if (t.y > 105 || t.n.dist < 11 || (t.city > 0.02 && t.n.dist < 235)) continue;
    if (t.depth > -6 && t.n.dist < 14) continue;
    if (WATERS.some((w) => waterAmount(w, x, z) > 0 && t.y < w.level + 2)) continue;
    if (t.n.dist < 42 && STATIONS.some((st) => Math.abs(t.n.s - st.s) < PLATFORM_HALF + 20)) continue;
    if ([FORTRESS, SKI_JUMP].some((h) => Math.hypot(h.x - x, h.z - z) < h.r * 0.5)) continue;
    if (taken.some(([a, b]) => Math.abs(a - x) < 12 && Math.abs(b - z) < 12)) continue;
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
  for (let i = 0; i < 120; i++) {
    clouds.push(matrix(X0 + random() * (X1 - X0), 230 + random() * 90, (random() - 0.5) * 2200, random() * 6.3, 0.8 + random() * 1.3));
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
  buildTerrain(group);
  buildTracks(group);
  buildBridges(group);
  buildTunnels(group);
  buildStations(group);
  buildCities(group);
  const turnWheel = buildLandmarks(group);
  buildNature(group);
  return { group, turnWheel };
}
