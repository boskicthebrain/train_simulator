import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  DARK, GLASS, LAMP, RED_LAMP, STEEL, type Model, addBogies, addCouplings, addPantograph, badge, box, canvasTexture, label,
  paint, sideTexture, solid,
} from './parts';
import { type Kind, type Train, doorOffsets, isUnit, noseLength, pitchOf } from './trains';

const FLOOR = 0.95;
const TOP = 4.02;

/** Outline of the car body: up the left side, over the roof and down the right side. */
const OUTLINE: [number, number][] = (() => {
  const side = Array.from({ length: 7 }, (_, i): [number, number] => [-1.42, FLOOR + (2.35 * i) / 6]);
  const roof = new THREE.CubicBezierCurve(
    new THREE.Vector2(-1.42, 3.3), new THREE.Vector2(-1.4, 3.8), new THREE.Vector2(-1, TOP), new THREE.Vector2(0, TOP),
  ).getPoints(8).slice(1).map((p): [number, number] => [p.x, p.y]);
  const left = [...side, ...roof];
  return [...left, ...left.slice(0, -1).reverse().map(([x, y]): [number, number] => [-x, y])];
})();

/** Doors, windows and body ends of a passenger car. Also used for its interior. */
export function carLayout(t: Train, kind: Kind, last: boolean) {
  const half = (pitchOf(t, kind) - 0.8) / 2;
  const noseFront = isUnit(t) && kind === 'loco';
  const noseBack = isUnit(t) && kind !== 'loco' && last;
  const from = -half + (noseBack ? noseLength(t) : 0);
  const to = half - (noseFront ? noseLength(t) : 0);
  const doors = doorOffsets(t, kind, last);
  const windows: [number, number][] = [];
  const fill = (a: number, b: number) => {
    const n = Math.floor((b - a) / 1.7);
    for (let i = 0; i < n; i++) windows.push([a + ((b - a) * i) / n + 0.14, a + ((b - a) * (i + 1)) / n - 0.14]);
  };
  if (noseBack) fill(from + 1.1, doors[0] - 1.2);
  fill(doors[0] + 1.3, doors[1] - 1.3);
  if (noseFront) fill(doors[1] + 1.2, to - 1.1);
  return { half, from, to, doors, windows, noseFront, noseBack };
}

function loft(t: Train, length: number, t0: number, t1: number, i0: number, i1: number, grow: number) {
  const sharp = t.engine === 'sharp';
  const rows = 14;
  const position: number[] = [];
  const index: number[] = [];
  const w = i1 - i0 + 1;
  for (let r = 0; r <= rows; r++) {
    const k = t0 + ((t1 - t0) * r) / rows;
    const width = sharp ? Math.sqrt(1 - 0.93 * k ** 2.6) : 1 - 0.24 * k ** 3;
    const height = sharp ? 1 - 0.68 * k ** 1.35 : 1 - 0.42 * k ** 1.7;
    for (let i = i0; i <= i1; i++) {
      const [x, y] = OUTLINE[i];
      position.push(x * width * grow, FLOOR + (y - FLOOR) * height * grow, k * length);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < w - 1; i++) {
      const a = r * w + i;
      index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }
  const last = rows * w;
  if (t1 === 1) for (let i = 1; i < w - 1; i++) index.push(last, last + i, last + i + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function buildNose(t: Train) {
  const nose = new THREE.Group();
  const length = noseLength(t);
  const sharp = t.engine === 'sharp';
  const skin = paint(t.front, 0.3);
  const glass = GLASS.clone();
  skin.side = glass.side = THREE.DoubleSide;
  solid(nose, loft(t, length, 0, 1, 0, OUTLINE.length - 1, 1), skin);
  solid(nose, loft(t, length, sharp ? 0.2 : 0.12, sharp ? 0.62 : 0.72, 5, OUTLINE.length - 6, 1.012), glass);
  const x = sharp ? 0.42 : 0.82;
  for (const side of [-1, 1]) {
    box(nose, LAMP, [0.34, 0.12, 0.12], [side * x, sharp ? 1.62 : 1.75, length * (sharp ? 0.955 : 0.985)]);
    box(nose, RED_LAMP, [0.2, 0.08, 0.12], [side * x, sharp ? 1.45 : 1.55, length * (sharp ? 0.97 : 0.99)]);
  }
  const sign = badge(t.badge, t.operator === 'SBB' ? '#dc0018' : '#d3122a');
  sign.position.set(0, sharp ? 1.3 : 1.35, length + 0.02);
  sign.scale.setScalar(sharp ? 0.6 : 0.8);
  nose.add(sign);
  box(nose, DARK, [sharp ? 1.3 : 2.1, 0.4, length * 0.9], [0, 0.75, length * 0.45]);
  return nose;
}

export function buildCoach(t: Train, kind: 'loco' | 'coach' | 'bistro', last: boolean): Model {
  const group = new THREE.Group();
  const exterior = new THREE.Group();
  group.add(exterior);
  const { half, from, to, doors: doorZ, windows, noseFront, noseBack } = carLayout(t, kind, last);
  const length = to - from;
  const middle = (from + to) / 2;

  const section = new THREE.Shape(OUTLINE.map(([x, y]) => new THREE.Vector2(x, y)));
  solid(
    exterior,
    new THREE.ExtrudeGeometry(section, { depth: length, bevelEnabled: false }).translate(0, 0, from),
    [paint(t.body), paint(t.roof, 0.6)],
  );

  const panes: THREE.BufferGeometry[] = [];
  const doors: Model['doors'] = [];
  const doorPaint = paint(t.door);
  for (const side of [-1, 1]) {
    // The texture runs front to back on the left side and back to front on the right side.
    const put = (z: number) => -side * (z - middle);
    const map = sideTexture(length, FLOOR, 3.35, (c) => {
      c.fillStyle = t.body;
      c.fillRect(-half, 0.9, 2 * half, 2.5);
      if (t.stars) {
        c.fillStyle = '#e9edf8';
        for (let i = 0; i < 90; i++) {
          const size = 0.03 + ((i * 7) % 5) * 0.012;
          c.fillRect(-half + ((i * 3.717) % (2 * half)), 1.25 + ((i * 1.313) % 1.95), size, size);
        }
      }
      c.fillStyle = t.skirt;
      c.fillRect(-half, 0.9, 2 * half, 0.28);
      c.fillStyle = t.stripe;
      c.fillRect(-half, 3.12, 2 * half, t.old ? 0.07 : 0.25);
      if (t.old) c.fillRect(-half, 1.78, 2 * half, 0.06);
      c.fillStyle = t.band;
      const [a, b] = [windows[0][0] - 0.3, windows[windows.length - 1][1] + 0.3];
      c.fillRect(Math.min(put(a), put(b)), 1.95, b - a, 1.05);
      if (noseFront || noseBack) {
        c.fillStyle = t.front;
        const [x0, x1] = noseFront ? [put(to), put(to - 0.9)] : [put(from), put(from + 0.9)];
        c.fillRect(Math.min(x0, x1), 0.9, Math.abs(x1 - x0), 2.5);
      }
      for (const z of doorZ) {
        const light = c.createLinearGradient(0, 1.1, 0, 3.2);
        light.addColorStop(0, '#6b5a45');
        light.addColorStop(0.15, '#d8c39a');
        light.addColorStop(1, '#fff0cc');
        c.fillStyle = light;
        c.fillRect(put(z) - 0.72, 1.08, 1.44, 2.1);
      }
      const centre = put((doorZ[0] + doorZ[1]) / 2);
      label(c, t.brand, centre, 1.5, 0.42, t.text);
      if (kind === 'bistro') label(c, t.bistro, centre + 4.6, 1.5, 0.34, t.text);
      else for (const x of [-4.4, 4.4]) label(c, '2', centre + x, 1.5, 0.36, t.text);
    });
    const panel = solid(exterior, new THREE.PlaneGeometry(length, 2.4), new THREE.MeshStandardMaterial({ map, roughness: 0.4, metalness: 0.1 }));
    panel.castShadow = false;
    panel.rotation.y = (side * Math.PI) / 2;
    panel.position.set(side * 1.43, 2.15, middle);
    for (const [a, b] of windows) {
      panes.push(new THREE.BoxGeometry(0.03, 0.85, b - a).translate(side * 1.435, 2.48, (a + b) / 2));
    }
    for (const z of doorZ) {
      for (const sign of [-1, 1]) {
        const leaf = box(group, doorPaint, [0.06, 2.1, 0.72], [side * 1.47, 2.13, z + sign * 0.36]);
        box(leaf, GLASS, [0.08, 0.95, 0.42], [0, 0.35, 0]);
        doors.push({ mesh: leaf, z: z + sign * 0.36, sign, side });
      }
    }
  }
  exterior.add(new THREE.Mesh(mergeGeometries(panes), GLASS));

  for (const end of [-1, 1]) {
    if (end === 1 ? noseFront : noseBack) {
      const nose = buildNose(t);
      nose.position.z = end === 1 ? to : from;
      if (end === -1) nose.rotation.y = Math.PI;
      exterior.add(nose);
      continue;
    }
    box(exterior, DARK, [1.5, 2.3, 0.5], [0, 2.2, end * (half + 0.15)]);
    for (const x of [-1.1, 1.1]) box(exterior, RED_LAMP, [0.16, 0.16, 0.04], [x, 1.4, end * (half + 0.01)]);
    addCouplings(group, half, [end]);
  }
  box(group, DARK, [2.3, 0.5, 7], [0, 0.72, 0]);
  if (!t.old) for (const z of [-5, 0.5]) box(exterior, paint(t.roof, 0.7), [1.5, 0.22, 2.6], [0, 4.06, z]);
  if (kind === 'loco') addPantograph(exterior, -8, true);
  const offset = half - 3.4;
  return {
    group, exterior, doors, bogieOffset: offset, bogies: addBogies(group, [offset, -offset]),
    cab: noseFront ? new THREE.Vector3(0, 2.75, to - (t.engine === 'sharp' ? 0.1 : 0.5)) : undefined,
  };
}

export function buildFreight(t: Train, kind: Exclude<Kind, 'loco' | 'coach' | 'bistro'>): Model {
  const group = new THREE.Group();
  const length = pitchOf(t, kind) - 0.8;
  const half = length / 2;
  box(group, paint('#4d5157', 0.8), [2.6, 0.28, length], [0, 1.1, 0]);
  if (kind === 'container') {
    const map = canvasTexture(1024, 384, (c) => {
      c.fillStyle = t.box;
      c.fillRect(0, 0, 1024, 384);
      for (let x = 0; x < 1024; x += 24) {
        c.fillStyle = 'rgba(0,0,0,0.18)';
        c.fillRect(x, 0, 8, 384);
        c.fillStyle = 'rgba(255,255,255,0.12)';
        c.fillRect(x + 8, 0, 4, 384);
      }
      c.font = 'bold 120px "Helvetica Neue", Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#fff';
      c.fillText(t.boxText, 512, 200);
    });
    const material = new THREE.MeshStandardMaterial({ roughness: 0.6, map });
    const plain = paint(t.box, 0.6);
    for (const z of [-half / 2, half / 2]) {
      box(group, [material, material, plain, plain, plain, plain], [2.44, 2.5, half - 0.3], [0, 2.5, z]);
    }
  } else if (kind === 'tank') {
    const shell = paint('#d5d9dc', 0.3, 0.5);
    solid(group, new THREE.CapsuleGeometry(1.25, length - 4, 8, 24).rotateX(Math.PI / 2).translate(0, 2.55, 0), shell);
    const stripe = paint(t.box, 0.5);
    for (const z of [-4.5, 0, 4.5]) {
      solid(group, new THREE.CylinderGeometry(1.28, 1.28, 0.35, 28).rotateX(Math.PI / 2).translate(0, 2.55, z), stripe);
    }
    box(group, STEEL, [0.9, 0.25, 0.9], [0, 3.9, 1.8]);
    for (const x of [-0.45, 0.45]) box(group, STEEL, [0.05, 0.05, 9], [x, 4.0, 0]);
  } else if (kind === 'hopper') {
    const shell = paint(t.operator === 'SBB' ? '#8a6a45' : '#59636b', 0.7);
    const side = new THREE.Shape([[-0.7, 1.2], [-1.4, 2.1], [-1.4, 3.4], [1.4, 3.4], [1.4, 2.1], [0.7, 1.2]].map(([x, y]) => new THREE.Vector2(x, y)));
    solid(group, new THREE.ExtrudeGeometry(side, { depth: length - 1.6, bevelEnabled: false }).translate(0, 0, 0.8 - half), shell);
    for (let z = 1.6 - half; z < half - 1; z += 1.9) for (const x of [-1.43, 1.43]) box(group, shell, [0.1, 1.35, 0.14], [x, 2.75, z]);
    const gravel = paint('#a8a297', 1);
    for (let i = 0; i < 4; i++) {
      solid(group, new THREE.ConeGeometry(1.75, 0.9, 9), gravel).position.set(0, 3.8, (i - 1.5) * (length - 4) / 4);
    }
  } else if (kind === 'autos') {
    const frame = paint(t.box, 0.6);
    for (const y of [1.3, 2.95]) box(group, frame, [2.7, 0.12, length - 0.4], [0, y, 0]);
    for (let i = 0; i < 6; i++) {
      for (const x of [-1.32, 1.32]) box(group, frame, [0.1, 2.3, 0.18], [x, 2.4, (i - 2.5) * (length - 1) / 5]);
    }
    const colors = ['#c9342c', '#f1f1ee', '#2f64a8', '#3a3f45', '#e0b02c', '#4d8f5a'].map((c) => paint(c, 0.3, 0.3));
    for (let i = 0; i < 8; i++) {
      const y = i < 4 ? 1.36 : 3.01;
      const z = ((i % 4) - 1.5) * (length - 2) / 4;
      box(group, colors[(i * 5 + 1) % 6], [1.75, 0.5, 4.2], [0, y + 0.55, z]);
      box(group, GLASS, [1.55, 0.42, 2.2], [0, y + 0.98, z - 0.2]);
      box(group, DARK, [1.8, 0.45, 3.2], [0, y + 0.24, z]);
    }
  } else {
    const bark = paint('#7a5433', 0.95);
    const cut = paint('#d9b27c', 0.9);
    const log = new THREE.CylinderGeometry(0.36, 0.36, half - 0.5, 10).rotateX(Math.PI / 2);
    for (const z of [-half / 2, half / 2]) {
      [3, 2, 3, 2].forEach((n, row) => {
        for (let i = 0; i < n; i++) {
          solid(group, log, [bark, cut, cut]).position.set((i - (n - 1) / 2) * 0.74, 1.62 + row * 0.62, z + ((i + row) % 2) * 0.12);
        }
      });
      for (const dz of [-half / 3, half / 3]) {
        for (const x of [-1.22, 1.22]) box(group, STEEL, [0.1, 2.6, 0.14], [x, 2.4, z + dz]);
      }
    }
  }
  addCouplings(group, half);
  const offset = half - 2.6;
  return { group, exterior: new THREE.Group(), bogies: addBogies(group, [offset, -offset]), bogieOffset: offset, doors: [] };
}
