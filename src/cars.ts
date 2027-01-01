import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  DARK, GLASS, LAMP, RED_LAMP, STEEL, type Model, addBogies, addCouplings, addPantograph, badge, box, canvasTexture, label,
  paint, sideTexture, solid,
} from './parts';
import { type Kind, type Nose, type Train, doorOffsets, isUnit, noseLength, pitchOf } from './trains';

const FLOOR = 0.95;
/** Height where the side wall ends, and top of the roof. */
const heights = (t: Train) => (t.double ? { side: 3.92, wall: 3.97, top: 4.62 } : { side: 3.3, wall: 3.35, top: 4.02 });

/** Outline of the car body: up the left side, over the roof and down the right side. */
function outlineOf(t: Train) {
  const { side: s, top } = heights(t);
  const side = Array.from({ length: 7 }, (_, i): [number, number] => [-1.42, FLOOR + ((s - FLOOR) * i) / 6]);
  const roof = new THREE.CubicBezierCurve(
    new THREE.Vector2(-1.42, s), new THREE.Vector2(-1.4, s + (top - s) * 0.7), new THREE.Vector2(-1, top), new THREE.Vector2(0, top),
  ).getPoints(8).slice(1).map((p): [number, number] => [p.x, p.y]);
  const left = [...side, ...roof];
  return [...left, ...left.slice(0, -1).reverse().map(([x, y]): [number, number] => [-x, y])];
}

/** Width and height of the nose, `k` runs from the body (0) to the tip (1). `glass` is the part with the windscreen. */
const NOSES: Record<Nose, { width: (k: number) => number; height: (k: number) => number; glass?: [number, number]; lamp: [number, number]; sign: number }> = {
  sharp: { width: (k) => Math.sqrt(1 - 0.93 * k ** 2.6), height: (k) => 1 - 0.68 * k ** 1.35, glass: [0.2, 0.62], lamp: [0.42, 1.62], sign: 1.3 },
  tilt: { width: (k) => Math.sqrt(1 - 0.8 * k ** 2.8), height: (k) => 1 - 0.62 * k ** 1.7, glass: [0.22, 0.7], lamp: [0.58, 1.72], sign: 1.32 },
  round: { width: (k) => 1 - 0.36 * k ** 2.6, height: (k) => 1 - 0.55 * k ** 1.9, glass: [0.16, 0.76], lamp: [0.74, 1.68], sign: 1.3 },
  blunt: { width: (k) => 1 - 0.24 * k ** 3, height: (k) => 1 - 0.42 * k ** 1.7, glass: [0.12, 0.72], lamp: [0.82, 1.75], sign: 1.35 },
  flat: { width: (k) => 1 - 0.1 * k ** 2, height: (k) => 1 - 0.14 * k ** 2, lamp: [0.95, 1.6], sign: 1.62 },
  arrow: {
    width: (k) => 1 - 0.3 * k ** 3, height: (k) => 1 - 0.5 * THREE.MathUtils.smoothstep(k, 0.02, 0.3) - 0.12 * k ** 3, glass: [0.04, 0.24], lamp: [0.62, 1.55], sign: 1.5,
  },
};

/** Doors, windows and body ends of a passenger car. Also used for its interior. */
export function carLayout(t: Train, kind: Kind, last: boolean) {
  const half = (pitchOf(t, kind) - 0.8) / 2;
  const noseFront = isUnit(t) && kind === 'loco';
  const noseBack = isUnit(t) && last;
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
  const outline = outlineOf(t);
  const nose = NOSES[t.engine as Nose];
  const rows = 14;
  const position: number[] = [];
  const index: number[] = [];
  const w = i1 - i0 + 1;
  for (let r = 0; r <= rows; r++) {
    const k = t0 + ((t1 - t0) * r) / rows;
    for (let i = i0; i <= i1; i++) {
      const [x, y] = outline[i];
      position.push(x * nose.width(k) * grow, FLOOR + (y - FLOOR) * nose.height(k) * grow, k * length);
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
  const { glass: pane, lamp, sign: signY, width, height } = NOSES[t.engine as Nose];
  const { top } = heights(t);
  const ends = outlineOf(t).length;
  const skin = paint(t.front, 0.3);
  const glass = GLASS.clone();
  skin.side = glass.side = THREE.DoubleSide;
  solid(nose, loft(t, length, 0, 1, 0, ends - 1, 1), skin);
  if (pane) solid(nose, loft(t, length, pane[0], pane[1], t.engine === 'arrow' ? 6 : 5, t.engine === 'arrow' ? ends - 7 : ends - 6, 1.012), glass);
  else {
    const y = t.double ? 3.15 : 2.75;
    box(nose, DARK, [2.46, 1.12, 0.05], [0, y, length + 0.01]);
    for (const [x, wide] of [[-0.82, 0.68], [0, 0.78], [0.82, 0.68]]) box(nose, GLASS, [wide, 0.94, 0.05], [x, y, length + 0.03]);
    box(nose, LAMP, [0.3, 0.14, 0.06], [0, y + 0.72, length + 0.01]);
    if (t.double) box(nose, paint(t.stripe), [2.4, 0.3, 0.04], [0, 2.3, length + 0.01]);
  }
  // Height and depth where a lamp `x` metres from the middle lies on the skin.
  const [x, y] = lamp;
  for (const side of [-1, 1]) {
    const z = length * (pane ? 0.975 : 1) + 0.01;
    box(nose, DARK, [0.52, 0.36, 0.1], [side * x, y - 0.08, z - 0.03]);
    box(nose, LAMP, [0.36, 0.13, 0.12], [side * x, y, z]);
    box(nose, RED_LAMP, [0.24, 0.08, 0.12], [side * x, y - 0.17, z]);
  }
  const wiperK = pane ? pane[1] - 0.04 : 1;
  for (const side of [-1, 1]) {
    const wiper = box(nose, DARK, [0.03, 0.62, 0.03], [side * 0.36, FLOOR + (top - FLOOR) * height(wiperK) + (pane ? 0.12 : -0.75), length * wiperK - (pane ? 0.12 : -0.08)]);
    wiper.rotation.set(pane ? -0.7 : 0, 0, side * 0.5);
  }
  const sign = badge(t.badge, t.operator === 'ČD' ? '#0b3f7d' : t.operator === 'SBB' ? '#dc0018' : '#d3122a');
  sign.position.set(0, signY, length + 0.03);
  sign.scale.setScalar(Math.min(0.8, width(1) * 1.4));
  nose.add(sign);
  const low = Math.min(1, width(0.9) + 0.1);
  box(nose, DARK, [2.3 * low, 0.4, length * 0.9], [0, 0.75, length * 0.45]);
  box(nose, DARK, [2.1 * low, 0.3, 0.08], [0, 0.42, length * 0.94]).rotation.x = 0.3;
  if (t.engine === 'flat' || t.engine === 'arrow') addCouplings(nose, length - 0.05, [1]);
  else box(nose, STEEL, [0.4, 0.3, 0.34], [0, 0.95, length + 0.02]);
  return nose;
}

export function buildCoach(t: Train, kind: 'loco' | 'coach' | 'bistro', last: boolean): Model {
  const group = new THREE.Group();
  const exterior = new THREE.Group();
  group.add(exterior);
  const { half, from, to, doors: doorZ, windows, noseFront, noseBack } = carLayout(t, kind, last);
  const length = to - from;
  const middle = (from + to) / 2;

  const { wall, top } = heights(t);
  const section = new THREE.Shape(outlineOf(t).map(([x, y]) => new THREE.Vector2(x, y)));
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
    const map = sideTexture(length, FLOOR, wall, (c) => {
      c.fillStyle = t.body;
      c.fillRect(-half, 0.9, 2 * half, 3.2);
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
      c.fillRect(-half, wall - 0.23, 2 * half, t.old ? 0.07 : 0.25);
      if (t.old) c.fillRect(-half, 1.78, 2 * half, 0.06);
      c.fillStyle = t.band;
      const [a, b] = [windows[0][0] - 0.3, windows[windows.length - 1][1] + 0.3];
      const left = Math.min(put(a), put(b));
      if (t.double) {
        c.fillRect(left, 1.42, b - a, 0.85);
        c.fillRect(-length / 2 + 0.4, 2.95, length - 0.8, 0.8);
      } else c.fillRect(left, 1.95, b - a, 1.05);
      if (t.firstClass && kind !== 'coach') {
        c.fillStyle = '#f2c61f';
        c.fillRect(-half, wall - 0.31, 2 * half, 0.09);
      }
      if (t.slant) {
        // Slanted stripes at the front of the first car and at the end of the last one.
        const ends = [...(kind === 'loco' ? [1] : []), ...(last ? [-1] : [])];
        for (const end of ends) {
          const edge = end > 0 ? to : from;
          for (const [d, wide, color] of [[0, 1.7, t.front], [1.7, 0.5, '#ffffff'], [2.2, 0.9, t.slant]] as const) {
            c.fillStyle = color;
            c.beginPath();
            const x = (z: number) => put(edge - end * z);
            c.moveTo(x(d - 0.8), 0.9);
            c.lineTo(x(d + wide - 0.8), 0.9);
            c.lineTo(x(d + wide + 0.8), 4.1);
            c.lineTo(x(d + 0.8), 4.1);
            c.fill();
          }
        }
      }
      if (noseFront || noseBack) {
        c.fillStyle = t.front;
        const [x0, x1] = noseFront ? [put(to), put(to - 0.9)] : [put(from), put(from + 0.9)];
        c.fillRect(Math.min(x0, x1), 0.9, Math.abs(x1 - x0), 3.2);
        if (noseFront && noseBack) c.fillRect(Math.min(put(from), put(from + 0.9)), 0.9, 0.9, 3.2);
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
      const line = t.double ? 2.58 : 1.5;
      label(c, t.brand, centre, line, 0.42, t.text);
      const room = Math.min(4.4, half - 4);
      if (kind === 'bistro') label(c, t.bistro, centre + 4.6, line, 0.34, t.text);
      else for (const x of [-room, room]) label(c, t.firstClass && kind === 'loco' ? '1' : '2', centre + x, line, 0.36, t.text);
      label(c, `${{ SBB: '85', ÖBB: '81', ČD: '54' }[t.operator]} ${t.type}`, centre + half * 0.45, 1.27, 0.12, t.text, 'normal');
    });
    const panel = solid(exterior, new THREE.PlaneGeometry(length, wall - FLOOR), new THREE.MeshStandardMaterial({ map, roughness: 0.4, metalness: 0.1 }));
    panel.castShadow = false;
    panel.rotation.y = (side * Math.PI) / 2;
    panel.position.set(side * 1.43, (wall + FLOOR) / 2, middle);
    for (const [a, b] of windows) {
      panes.push(new THREE.BoxGeometry(0.03, t.double ? 0.62 : 0.85, b - a).translate(side * 1.435, t.double ? 1.85 : 2.48, (a + b) / 2));
    }
    if (t.double) {
      const n = Math.floor((length - 1.4) / 1.7);
      const w = (length - 1.4) / n;
      for (let i = 0; i < n; i++) panes.push(new THREE.BoxGeometry(0.03, 0.6, w - 0.28).translate(side * 1.435, 3.35, from + 0.7 + w * (i + 0.5)));
    }
    for (const z of doorZ) {
      for (const sign of [-1, 1]) {
        const leaf = box(group, doorPaint, [0.06, 2.1, 0.72], [side * 1.47, 2.13, z + sign * 0.36]);
        box(leaf, GLASS, [0.08, 0.95, 0.42], [0, 0.35, 0]);
        box(leaf, STEEL, [0.1, 0.5, 0.04], [0, -0.35, -sign * 0.26]);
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
    for (const x of [-1, 1]) box(exterior, STEEL, [0.04, 1.5, 0.04], [x * 1.3, 2.0, end * (half + 0.06)]);
    for (const x of [-1.1, 1.1]) box(exterior, RED_LAMP, [0.16, 0.16, 0.04], [x, 1.4, end * (half + 0.01)]);
    addCouplings(group, half, [end]);
  }
  // Boxes under the floor and on the roof
  for (const [z, d] of [[-0.29, 0.18], [-0.09, 0.14], [0.08, 0.13], [0.27, 0.2]]) box(group, DARK, [2.3, 0.5, d * half * 2], [0, 0.72, z * half]);
  for (const z of doorZ) for (const x of [-1, 1]) box(group, STEEL, [0.24, 0.05, 1.3], [x * 1.45, 0.82, z]);
  const roof = paint(t.roof, 0.7);
  if (t.old) for (let z = from + 1.6; z < to - 1; z += 2.4) solid(exterior, new THREE.CylinderGeometry(0.2, 0.14, 0.22, 12), roof).position.set(0, top + 0.08, z);
  else for (const z of [-half * 0.45, half * 0.05]) {
    box(exterior, roof, [1.5, 0.22, 2.6], [0, top + 0.04, z]);
    for (const dz of [-0.6, 0.6]) solid(exterior, new THREE.CylinderGeometry(0.42, 0.42, 0.06, 20), DARK).position.set(0, top + 0.17, z + dz);
  }
  let chimney: THREE.Vector3 | undefined;
  if (kind === 'loco' && t.diesel) {
    solid(exterior, new THREE.CylinderGeometry(0.12, 0.14, 0.5, 12), DARK).position.set(0.6, top + 0.1, -half + 1.6);
    chimney = new THREE.Vector3(0.6, top + 0.35, -half + 1.6);
  } else if (kind === 'loco') addPantograph(exterior, t.engine === 'arrow' ? 0 : -half + 3, true, top + 0.08);
  const offset = half - 3.4;
  return {
    group, exterior, doors, bogieOffset: offset, bogies: addBogies(group, [offset, -offset]), chimney,
    cab: noseFront ? new THREE.Vector3(0, 2.75, to - (noseLength(t) > 3 && t.engine !== 'arrow' ? 0.1 : 0.5)) : undefined,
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
    const shell = paint({ SBB: '#8a6a45', ÖBB: '#59636b', ČD: '#7a3b2c' }[t.operator], 0.7);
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
