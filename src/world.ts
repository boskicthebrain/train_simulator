import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BRIDGE, JUNCTION, LAKE, LENGTH, PLATFORM_HALF, STATIONS, TUNNEL, YARD_LENGTH,
  type Frame, along, lakeAmount, mainFrame, nearest, smooth, yardFrame,
} from './track';

const WATER = -3;
const SIZE = 1900;
const CELLS = 320;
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

const inTunnel = (s: number) => along(s, (TUNNEL[0] + TUNNEL[1]) / 2);
const tunnelHalf = (TUNNEL[1] - TUNNEL[0]) / 2;

function terrain(x: number, z: number) {
  const n = nearest(x, z);
  const r = Math.hypot(x, z * 1.35);
  const ridge = 1 - Math.abs(fbm(x * 0.0042 + 9, z * 0.0042 + 4) * 2 - 1);
  let natural = 3 + fbm(x * 0.009, z * 0.009) * 17;
  natural += smooth(r, 600, 960) * (50 + ridge * ridge * 210);
  natural = THREE.MathUtils.lerp(natural, -17, lakeAmount(x, z));

  const onBridge = smooth(n.s, BRIDGE[0] - 6, BRIDGE[0] + 10) * (1 - smooth(n.s, BRIDGE[1] - 10, BRIDGE[1] + 6));
  const bed = (1 - smooth(n.dist, 36, 95)) * (1 - onBridge);
  let y = THREE.MathUtils.lerp(natural, n.y - 0.75, bed);
  const depth = tunnelHalf - Math.abs(inTunnel(n.s));
  y += smooth(depth, 0, 48) * 62 * Math.exp(-((n.dist / 75) ** 2)) * (0.8 + 0.4 * noise(x * 0.04, z * 0.04));
  return { y, n, depth };
}
export const heightAt = (x: number, z: number) => Math.max(terrain(x, z).y, WATER);

function buildTerrain() {
  const geometry = new THREE.PlaneGeometry(SIZE, SIZE, CELLS, CELLS).rotateX(-Math.PI / 2);
  const pos = geometry.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const cut = new Float32Array(pos.count * 3);
  const heights = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const t = terrain(pos.getX(i), pos.getZ(i));
    heights[i] = t.y;
    pos.setY(i, t.y);
    cut.set([t.n.lat, t.y - t.n.y, t.depth], i * 3);
  }
  const grassA = new THREE.Color('#6fa04a');
  const grassB = new THREE.Color('#8fb85a');
  const rock = new THREE.Color('#85817a');
  const snow = new THREE.Color('#f6f9fc');
  const sand = new THREE.Color('#cdbd8d');
  const c = new THREE.Color();
  const row = CELLS + 1;
  const cell = SIZE / CELLS;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = heights[i];
    const slope = Math.hypot(
      (heights[Math.min(i + 1, pos.count - 1)] ?? h) - h,
      (heights[Math.min(i + row, pos.count - 1)] ?? h) - h,
    ) / cell;
    c.copy(grassA).lerp(grassB, noise(x * 0.03, z * 0.03));
    c.lerp(rock, Math.max(smooth(slope, 0.75, 1.15), smooth(h, 85, 125)));
    c.lerp(snow, smooth(h + noise(x * 0.05, z * 0.05) * 40, 135, 160) * (1 - smooth(slope, 1.6, 2.4)));
    c.lerp(sand, 1 - smooth(h, WATER + 0.5, WATER + 2.5));
    c.offsetHSL(0, 0, (random() - 0.5) * 0.025);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('cut', new THREE.BufferAttribute(cut, 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  // Cuts the tunnel opening out of the hillside.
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
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

/** Sweeps a profile of [sideways, height] points along a track. */
function sweep(
  frame: (u: number) => Frame, from: number, to: number, step: number,
  profile: [number, number][], material: THREE.Material, shadow = false,
) {
  const rows = Math.max(1, Math.round((to - from) / step));
  const position: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const f = frame(from + ((to - from) * r) / rows);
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
  return mesh;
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

function scatter(parent: THREE.Object3D, parts: THREE.BufferGeometry[], places: THREE.Matrix4[], flat = true) {
  const mesh = new THREE.InstancedMesh(
    mergeGeometries(parts),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: flat }),
    places.length,
  );
  places.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  parent.add(mesh);
}

const matrix = (x: number, y: number, z: number, turn = 0, scale = 1) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
    new THREE.Vector3(scale, scale, scale),
  );

function trackMatrix(f: Frame, lat: number, y: number) {
  const p = f.pos.clone().addScaledVector(f.right, lat);
  return matrix(p.x, p.y + y, p.z, Math.atan2(f.tan.x, f.tan.z));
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
  const lines: [(u: number) => Frame, number, number][] = [
    [mainFrame, 0, LENGTH],
    [yardFrame, 0, YARD_LENGTH + 3],
  ];
  for (const [frame, from, to] of lines) {
    group.add(sweep(frame, from, to, 3, [[-2.7, -0.75], [-1.75, -0.2], [1.75, -0.2], [2.7, -0.75]], ballast));
    for (const x of [-0.75, 0.75]) {
      group.add(sweep(frame, from, to, 3, [[x - 0.06, -0.18], [x - 0.04, 0], [x + 0.04, 0], [x + 0.06, -0.18]], rail));
    }
    for (let u = from; u < to; u += 0.8) ties.push(trackMatrix(frame(u), 0, -0.2));
  }
  scatter(group, [part(new THREE.BoxGeometry(2.5, 0.14, 0.26), '#6f655a')], ties);

  const stop = trackMatrix(yardFrame(YARD_LENGTH + 1), 0, 0);
  scatter(group, [
    part(new THREE.BoxGeometry(2.4, 0.5, 0.4), '#d3122a', 0, 1.0),
    part(new THREE.BoxGeometry(0.3, 1.2, 1.2), '#4d5157', -0.8, 0.4),
    part(new THREE.BoxGeometry(0.3, 1.2, 1.2), '#4d5157', 0.8, 0.4),
  ], [stop]);

  const masts: THREE.Matrix4[] = [];
  const flipped: THREE.Matrix4[] = [];
  const count = Math.round(LENGTH / 48);
  for (let i = 0; i < count; i++) {
    const s = (i * LENGTH) / count;
    if (Math.abs(inTunnel(s)) < tunnelHalf + 3) continue;
    const fromJunction = along(JUNCTION, s);
    const right = fromJunction > -4 && fromJunction < 74;
    const m = trackMatrix(mainFrame(s), 0, 0);
    if (right) flipped.push(m.multiply(new THREE.Matrix4().makeRotationY(Math.PI)));
    else masts.push(m);
  }
  const mast = () => [
    part(new THREE.BoxGeometry(0.2, 7.9, 0.2), '#7c858d', 3, 3.2),
    part(new THREE.BoxGeometry(3.1, 0.09, 0.09), '#7c858d', 1.5, 6.6),
    part(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6).rotateZ(1.25), '#7c858d', 1.5, 6.1),
    part(new THREE.CylinderGeometry(0.12, 0.12, 0.4, 8), '#7a4a2a', 0, 6.4),
  ];
  scatter(group, mast(), masts);
  scatter(group, mast(), flipped);
  const wire = mat('#3c4147', 0.5, 0.5);
  group.add(sweep(mainFrame, 0, LENGTH, 4, [[-0.025, 5.6], [0.025, 5.6]], wire));
  group.add(sweep(mainFrame, 0, LENGTH, 4, [[-0.02, 6.25], [0.02, 6.25]], wire));
}

function buildBridge(group: THREE.Group) {
  const [from, to] = [BRIDGE[0] - 8, BRIDGE[1] + 8];
  group.add(sweep(mainFrame, from, to, 3, [[-3.1, -2.2], [-3.1, 0.5], [-2.8, 0.5], [-2.8, -0.7], [2.8, -0.7], [2.8, 0.5], [3.1, 0.5], [3.1, -2.2]], STONE, true));
  const spans = Math.round((to - from) / 18);
  const span = (to - from) / spans;
  const height = 27;
  for (let i = 0; i < spans; i++) {
    const f = mainFrame(from + span * (i + 0.5));
    const half = span / 2 + 0.15;
    const r = half - 1.7;
    const arch = new THREE.Shape();
    arch.moveTo(-half, 0);
    arch.lineTo(-half, height);
    arch.lineTo(half, height);
    arch.lineTo(half, 0);
    arch.lineTo(r, 0);
    arch.lineTo(r, height - r - 1.4);
    arch.absarc(0, height - r - 1.4, r, 0, Math.PI, false);
    arch.lineTo(-r, 0);
    const mesh = new THREE.Mesh(
      new THREE.ExtrudeGeometry(arch, { depth: 5.4, bevelEnabled: false, curveSegments: 14 }).translate(0, -height - 1.2, -2.7).rotateY(Math.PI / 2),
      STONE,
    );
    mesh.applyMatrix4(trackMatrix(f, 0, 0));
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
}

function buildTunnel(group: THREE.Group) {
  const ring: [number, number][] = [];
  for (let i = 0; i <= 14; i++) {
    const a = (Math.PI * i) / 14;
    ring.push([Math.cos(a) * 4, 3.4 + Math.sin(a) * 3.8]);
  }
  const inside: [number, number][] = [[4, -0.7], ...ring, [-4, -0.7], [4, -0.7]];
  group.add(sweep(mainFrame, TUNNEL[0], TUNNEL[1], 4, inside, mat('#6b6861', 1), true));
  group.add(sweep(mainFrame, TUNNEL[0], TUNNEL[1], 4, [[-5, -1.5], [-5, 8.1], [5, 8.1], [5, -1.5]], STONE));
  const lamps: THREE.Matrix4[] = [];
  for (let s = TUNNEL[0] + 6; s < TUNNEL[1]; s += 12) lamps.push(trackMatrix(mainFrame(s), 0, 0));
  const light = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.08, 0.16, 1.4).translate(3.75, 3.9, 0),
    new THREE.MeshBasicMaterial({ color: '#ffe2a0' }),
    lamps.length,
  );
  lamps.forEach((m, i) => light.setMatrixAt(i, m));
  light.frustumCulled = false;
  group.add(light);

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
  for (const s of TUNNEL) {
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(front, { depth: 2.4, bevelEnabled: false }).translate(0, 0, -1.2), STONE);
    mesh.applyMatrix4(trackMatrix(mainFrame(s), 0, 0));
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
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
    const [a, b] = [station.s - PLATFORM_HALF, station.s + PLATFORM_HALF];
    group.add(sweep(mainFrame, a, b, 5, [[1.72, -0.75], [1.72, y], [8, y], [8, -0.75]], paving, true));
    group.add(sweep(mainFrame, a, b, 5, [[2.3, y + 0.015], [2.5, y + 0.015]], line));
    group.add(sweep(mainFrame, station.s - 32, station.s + 32, 4, [[8, -0.6], [24, -0.6]], paving));

    const lamps: THREE.Matrix4[] = [];
    const benches: THREE.Matrix4[] = [];
    for (let s = -77.5; s <= 77.5; s += 15.5) lamps.push(trackMatrix(mainFrame(station.s + s), 7.8, y));
    for (let s = -75; s <= 75; s += 25) benches.push(trackMatrix(mainFrame(station.s + s), 7.1, y));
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
      board.applyMatrix4(trackMatrix(mainFrame(station.s + ds), 6.2, y));
      group.add(board);
    }

    const wall = ['#e8d9b5', '#f0e3cf', '#d9c0a0'][index];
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
    scatter(group, parts, [trackMatrix(mainFrame(station.s), 29, 0)]);
    const name = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 1.3), sign);
    name.applyMatrix4(trackMatrix(mainFrame(station.s), 29, 0).multiply(new THREE.Matrix4().makeTranslation(6.12, 7.7, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2))));
    group.add(name);
  });
}

function buildNature(group: THREE.Group) {
  const firs: THREE.Matrix4[] = [];
  const leafy: THREE.Matrix4[] = [];
  const houses: THREE.Matrix4[][] = [[], [], []];
  const cows: THREE.Matrix4[] = [];
  const taken: [number, number][] = [];

  const tryHouse = (x: number, z: number, apart: number) => {
    const t = terrain(x, z);
    if (t.n.dist < 30 || t.y < WATER + 3 || t.y > 40) return;
    if (taken.some(([a, b]) => Math.hypot(a - x, b - z) < apart)) return;
    taken.push([x, z]);
    houses[taken.length % 3].push(matrix(x, t.y, z, Math.floor(random() * 8) * (Math.PI / 4), 0.9 + random() * 0.35));
  };
  const church = { x: -90, z: 40 };
  taken.push([church.x, church.z]);
  for (let i = 0; i < 160; i++) {
    const a = random() * Math.PI * 2;
    const r = 28 + random() * 115;
    tryHouse(church.x + Math.cos(a) * r, church.z + Math.sin(a) * r * 0.8, 19);
  }
  for (const st of STATIONS) {
    for (let i = 0; i < 60; i++) {
      const f = mainFrame(st.s + (random() - 0.5) * 230);
      const p = f.pos.clone().addScaledVector(f.right, 46 + random() * 60);
      tryHouse(p.x, p.z, 18);
    }
  }
  for (let i = 0; i < 26; i++) {
    const [x, z] = [120 + (random() - 0.5) * 130, 70 + (random() - 0.5) * 150];
    const t = terrain(x, z);
    if (t.n.dist > 20 && t.y > WATER + 3) {
      cows.push(matrix(x, t.y, z, random() * 6.3));
      taken.push([x, z]);
    }
  }
  for (let i = 0; i < 6500; i++) {
    const x = (random() - 0.5) * 1500;
    const z = (random() - 0.5) * 1300;
    if (fbm(x * 0.012 + 50, z * 0.012) < 0.46) continue;
    const t = terrain(x, z);
    if (t.y < WATER + 2 || t.y > 105 || t.n.dist < 11) continue;
    if (t.depth > -6 && t.n.dist < 14) continue;
    if (t.n.dist < 42 && STATIONS.some((st) => Math.abs(along(t.n.s, st.s)) < PLATFORM_HALF + 20)) continue;
    if (taken.some(([a, b]) => Math.hypot(a - x, b - z) < 12)) continue;
    const list = t.y > 22 || random() < 0.5 ? firs : leafy;
    list.push(matrix(x, t.y - 0.2, z, random() * 6.3, 0.7 + random() * 0.75));
  }

  scatter(group, [
    part(new THREE.CylinderGeometry(0.3, 0.42, 2.4, 6), '#6b4a30', 0, 1.1),
    part(new THREE.ConeGeometry(2.7, 4.6, 7), '#2f6239', 0, 4),
    part(new THREE.ConeGeometry(2.1, 4.0, 7), '#37703f', 0, 6.3),
    part(new THREE.ConeGeometry(1.4, 3.4, 7), '#417d47', 0, 8.5),
  ], firs);
  scatter(group, [
    part(new THREE.CylinderGeometry(0.28, 0.42, 3.2, 6), '#735238', 0, 1.5),
    part(new THREE.IcosahedronGeometry(2.4, 1), '#5c9440', 0, 4.8),
    part(new THREE.IcosahedronGeometry(1.7, 1), '#6ba54a', 1.3, 5.9, 0.5),
    part(new THREE.IcosahedronGeometry(1.5, 1), '#548a3b', -1.3, 5.4, -0.7),
  ], leafy);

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

  const cy = terrain(church.x, church.z).y;
  scatter(group, [
    part(new THREE.BoxGeometry(9, 9, 18), '#f7f3ea', 0, 3.5, 4),
    part(gable(10, 5, 19), '#7b4132', 0, 8, 4),
    part(new THREE.BoxGeometry(5.6, 20, 5.6), '#f7f3ea', 0, 9, -8),
    part(new THREE.ConeGeometry(4.3, 13, 4).rotateY(Math.PI / 4), '#4f7a68', 0, 25.4, -8),
    part(new THREE.BoxGeometry(5.8, 2.2, 2.2), '#33495c', 0, 15.5, -8),
    part(new THREE.BoxGeometry(2.2, 2.2, 5.8), '#33495c', 0, 15.5, -8),
  ], [matrix(church.x, cy, church.z, 0.5)]);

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
  for (let i = 0; i < 26; i++) {
    clouds.push(matrix((random() - 0.5) * 1700, 230 + random() * 90, (random() - 0.5) * 1700, random() * 6.3, 0.8 + random() * 1.3));
  }
  const cloud = new THREE.InstancedMesh(
    mergeGeometries([
      new THREE.IcosahedronGeometry(16, 2).scale(1.3, 0.6, 1),
      new THREE.IcosahedronGeometry(12, 2).scale(1.3, 0.6, 1).translate(19, -2, 3),
      new THREE.IcosahedronGeometry(11, 2).scale(1.3, 0.6, 1).translate(-19, -2, -3),
    ]),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#aebccb', emissiveIntensity: 0.35, fog: false }),
    clouds.length,
  );
  clouds.forEach((m, i) => cloud.setMatrixAt(i, m));
  cloud.frustumCulled = false;
  group.add(cloud);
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
  group.add(buildTerrain());
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(LAKE.rx * 1.15, 1, LAKE.rz * 1.15),
    new THREE.MeshStandardMaterial({ color: '#2f7fa3', roughness: 0.12, metalness: 0.35 }),
  );
  water.position.set(LAKE.x, WATER, LAKE.z);
  water.receiveShadow = true;
  group.add(water);
  buildTracks(group);
  buildBridge(group);
  buildTunnel(group);
  buildStations(group);
  buildNature(group);
  return group;
}
