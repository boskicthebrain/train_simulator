import * as THREE from 'three';
import { gable, part } from './shapes';
import type { Station } from './track';

/** What covers the platforms. `splits` are the pillars between several arches. */
export interface Cover {
  kind: 'arch' | 'pointed' | 'pitched' | 'flat' | 'canopy' | 'iron' | 'diamond' | 'bridges';
  color: string;
  wall?: number;
  rise?: number;
  splits?: number[];
}
/** Station building. It faces +x and -x, z runs along it. */
export interface Front {
  parts: THREE.BufferGeometry[];
  glass: THREE.BufferGeometry[];
  sign: { x: number; y: number; width: number };
  cover: Cover;
}

const WINDOW = '#33495c';
const GROUND = -0.8;
type Parts = THREE.BufferGeometry[];

/** Box whose bottom is `y` metres above the ground. */
const block = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0) =>
  part(new THREE.BoxGeometry(w, h, d), color, x, GROUND + y + h / 2, z);
const cylinder = (r0: number, r1: number, h: number, color: string, x = 0, y = 0, z = 0, sides = 20) =>
  part(new THREE.CylinderGeometry(r1, r0, h, sides), color, x, GROUND + y + h / 2, z);
const ball = (r: number, color: string, x: number, y: number, z: number, tall = 1) =>
  part(new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, tall, 1), color, x, GROUND + y, z);
const roofOf = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0) => part(gable(w, h, d), color, x, GROUND + y, z);
/** Roof with four slopes that ends in a smaller flat top. */
function hipped(w: number, h: number, d: number, color: string, y: number, z = 0, top = 0.55) {
  const g = new THREE.BoxGeometry(w, h, d);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) pos.setXYZ(i, pos.getX(i) * top, pos.getY(i), pos.getZ(i) - Math.sign(pos.getZ(i)) * (w / 2) * (1 - top));
  }
  return part(g, color, 0, GROUND + y + h / 2, z);
}
const disc = (r: number, t: number, color: string, x: number, y: number, z: number) =>
  part(new THREE.CylinderGeometry(r, r, t, 28).rotateZ(Math.PI / 2), color, x, GROUND + y, z);

/** Window with a round top on both long sides of a building. */
function archWindow(half: number, z: number, y: number, r: number, h: number, frame: string): Parts {
  const parts: Parts = [];
  for (const side of [-1, 1]) {
    const x = side * half;
    parts.push(block(0.5, h, 2 * r + 0.9, frame, x, y, z), disc(r + 0.45, 0.5, frame, x, y + h, z));
    parts.push(block(0.64, h, 2 * r, WINDOW, x, y, z), disc(r, 0.64, WINDOW, x, y + h, z));
    for (const k of r > 2 ? [-0.5, 0, 0.5] : [0]) parts.push(block(0.76, h + r * 0.8, 0.16, frame, x, y, z + k * r));
    parts.push(block(0.76, 0.18, 2 * r, frame, x, y + h, z));
  }
  return parts;
}
/** Rows of windows on both long sides. */
function rows(half: number, z0: number, z1: number, heights: number[], h: number, frame: string, gap = 3.4): Parts {
  const parts: Parts = [];
  const n = Math.max(1, Math.round((z1 - z0) / gap));
  for (let i = 0; i < n; i++) {
    const z = z0 + ((i + 0.5) * (z1 - z0)) / n;
    for (const side of [-1, 1]) for (const y of heights) {
      parts.push(block(0.24, h + 0.4, 1.9, frame, side * half, y - 0.2, z), block(0.36, h, 1.5, WINDOW, side * half, y, z));
      parts.push(block(0.42, h, 0.1, frame, side * half, y, z), block(0.5, 0.18, 2.1, frame, side * half, y - 0.35, z));
    }
  }
  return parts;
}
export function clock(x: number, y: number, z: number, r: number): Parts {
  const parts: Parts = [];
  for (const side of [-1, 1]) {
    const at = side * x;
    parts.push(disc(r * 1.12, 0.3, '#2b2f34', at - side * 0.06, y, z), disc(r, 0.3, '#ffffff', at, y, z));
    const hand = (h: number, w: number, turn: number, color: string) => part(
      new THREE.BoxGeometry(0.1, h, w).translate(0, h * 0.42, 0).rotateX(turn), color, at + side * 0.2, GROUND + y, z);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      parts.push(part(new THREE.BoxGeometry(0.06, r * 0.2, r * 0.07).translate(0, r * 0.82, 0).rotateX(a), '#222222', at + side * 0.16, GROUND + y, z));
    }
    parts.push(hand(r * 0.6, r * 0.13, -1, '#222222'), hand(r * 0.85, r * 0.09, 1, '#222222'), hand(r * 0.8, r * 0.05, 2.6, '#d3122a'));
  }
  return parts;
}
function statue(x: number, y: number, z: number, scale = 1, color = '#b8ad97'): Parts {
  return [
    block(1.2 * scale, 1 * scale, 1.2 * scale, color, x, y, z), cylinder(0.55 * scale, 0.3 * scale, 2.2 * scale, color, x, y + scale, z, 8),
    part(new THREE.SphereGeometry(0.32 * scale, 8, 6), color, x, GROUND + y + 3.5 * scale, z),
  ];
}

interface Classic {
  d: number;
  h: number;
  depth?: number;
  wall: string;
  trim: string;
  roof: string;
  /** Floors with windows. */
  floors?: number;
  /** Roof height of the wings. */
  pitch?: number;
  /** Middle part. `arch` is the radius of its big window, `arches` how many there are next to each other. */
  middle?: { d: number; h: number; arch?: number; arches?: number; top?: 'gable' | 'dome' | 'flat' | 'hip' | 'step' };
  /** Towers next to the middle part or at the corners. */
  towers?: { z: number; w: number; h: number; top: 'dome' | 'spire' | 'flat' | 'ball' | 'onion' };
  clock?: number;
  statues?: boolean;
  /** Tall round windows in the wings. */
  arcade?: boolean;
}

/** Stone building with two wings and a middle part, as most old stations have. */
function classic(o: Classic): Pick<Front, 'parts' | 'sign'> {
  const depth = o.depth ?? 14;
  const half = depth / 2;
  const pitch = o.pitch ?? 2.6;
  const floors = o.floors ?? 2;
  const middle = o.middle ?? { d: 0, h: o.h };
  const parts: Parts = [
    block(depth, o.h, o.d, o.wall), block(depth + 0.5, 1.1, o.d + 0.5, '#8f887b'),
    block(depth + 1, 0.6, o.d + 1, o.trim, 0, o.h - 0.5), hipped(depth + 0.6, pitch, o.d + 0.6, o.roof, o.h + 0.1),
  ];
  const level = o.h / floors;
  const inner = middle.d / 2 + 1;
  for (const side of [-1, 1]) {
    const [z0, z1] = side < 0 ? [-o.d / 2 + 1, -inner] : [inner, o.d / 2 - 1];
    if (o.arcade) {
      const n = Math.max(1, Math.round((z1 - z0) / 5));
      for (let i = 0; i < n; i++) {
        const z = z0 + ((i + 0.5) * (z1 - z0)) / n;
        parts.push(...archWindow(half, z, 1.4, 1.5, o.h * 0.42, o.trim));
        for (const x of [-half, half]) parts.push(block(0.7, o.h - 0.6, 0.7, o.trim, x, 0, z0 + (i * (z1 - z0)) / n));
      }
    } else {
      parts.push(...rows(half, z0, z1, Array.from({ length: floors }, (_, i) => i * level + level * 0.3), level * 0.5, o.trim));
      for (let i = 1; i < floors; i++) parts.push(block(depth + 0.4, 0.3, o.d + 0.4, o.trim, 0, i * level - 0.1));
    }
    for (let z = z0 + 4; z < z1 - 2; z += 11) parts.push(block(1, 2, 1, '#8a6a58', half * 0.35, o.h + pitch * 0.5, z));
  }
  let signY = o.h - 2;
  let signX = half + 0.35;
  if (middle.d) {
    const m = half + 1.4;
    signX = m + 0.45;
    signY = middle.h - 2.2;
    parts.push(block(2 * m, middle.h, middle.d, o.wall), block(2 * m + 0.9, 0.8, middle.d + 0.9, o.trim, 0, middle.h - 0.6));
    for (const x of [-m, m]) for (const z of [-1, 1]) parts.push(block(0.9, middle.h - 0.4, 1, o.trim, x, 0, z * (middle.d / 2 - 0.6)));
    const n = middle.arches ?? 1;
    const r = middle.arch ?? 0;
    if (r) for (let i = 0; i < n; i++) parts.push(...archWindow(m, (i - (n - 1) / 2) * (2 * r + 1.8), 0.6, r, middle.h - 5.6 - r, o.trim));
    else parts.push(...rows(m, -middle.d / 2 + 1, middle.d / 2 - 1, Array.from({ length: floors }, (_, i) => i * level + level * 0.3), level * 0.5, o.trim));
    const y = middle.h + 0.2;
    if (middle.top === 'gable') parts.push(part(gable(middle.d + 1, middle.d * 0.24, 2 * m + 0.6).rotateY(Math.PI / 2), o.trim, 0, GROUND + y));
    if (middle.top === 'hip') parts.push(hipped(2 * m + 0.4, middle.d * 0.34, middle.d + 0.4, o.roof, y, 0, 0.3));
    if (middle.top === 'dome') {
      parts.push(cylinder(middle.d * 0.34, middle.d * 0.32, 2.4, o.wall, 0, y), ball(middle.d * 0.35, o.roof, 0, y + 2.4, 0, 1.05));
      parts.push(cylinder(0.9, 0.7, 2.6, o.trim, 0, y + 2.2 + middle.d * 0.36), cylinder(0.5, 0.02, 2.6, o.roof, 0, y + 4.6 + middle.d * 0.36));
    }
    if (middle.top === 'step') {
      parts.push(block(2 * m - 1, 2.2, middle.d * 0.6, o.wall, 0, y), part(new THREE.CylinderGeometry(middle.d * 0.26, middle.d * 0.26, 2 * m - 2, 24, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), o.trim, 0, GROUND + y + 2.2));
    }
    if (o.statues) for (const x of [-m, m]) for (const z of [-0.42, 0, 0.42]) parts.push(...statue(x * 0.9, y + (z ? 0 : middle.top === 'gable' ? middle.d * 0.24 : 0), z * middle.d, z ? 1 : 1.5));
    if (o.clock) parts.push(...clock(m + 0.5, middle.h - (r ? 1.4 : 3.6) + (middle.top === 'gable' ? middle.d * 0.11 + 1.5 : 0), 0, o.clock));
    if (o.clock && r && middle.top !== 'gable') signY = middle.h - 4.4;
  } else if (o.clock) parts.push(...clock(half + 0.3, o.h - 2.4, o.d * 0.36, o.clock));
  if (o.towers) {
    const { z, w, h, top } = o.towers;
    for (const side of [-1, 1]) {
      const at = z * side;
      parts.push(block(w + depth - 5, h, w, o.wall, 0, 0, at), block(w + depth - 4.2, 0.7, w + 0.8, o.trim, 0, h - 0.4, at));
      for (const x of [-1, 1]) for (let y = 2.4; y < h - 3; y += 4.4) parts.push(block(0.4, 2.6, 1.3, WINDOW, x * (w + depth - 5) * 0.5, y, at));
      if (top === 'dome') parts.push(ball(w * 0.55, o.roof, 0, h + 0.2, at, 1.15), cylinder(0.3, 0.05, 3, o.trim, 0, h + w * 0.6, at, 8));
      if (top === 'spire') parts.push(part(new THREE.ConeGeometry(w * 0.74, w * 1.5, 4).rotateY(Math.PI / 4), o.roof, 0, GROUND + h + 0.3 + w * 0.75, at));
      if (top === 'onion') parts.push(part(new THREE.SphereGeometry(w * 0.48, 16, 12).scale(1, 1.1, 1), o.roof, 0, GROUND + h + w * 0.4, at), cylinder(w * 0.16, 0.02, w, o.roof, 0, h + w * 0.75, at, 10));
      if (top === 'ball') {
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          parts.push(block(0.4, 4, 0.4, o.trim, Math.cos(a) * w * 0.42, h, at + Math.sin(a) * w * 0.42));
        }
        parts.push(ball(w * 0.56, '#7fa9b5', 0, h + 4, at, 1.2), part(new THREE.SphereGeometry(0.9, 12, 8), '#d9b44a', 0, GROUND + h + 4.8 + w * 0.7, at));
      }
    }
  }
  return { parts, sign: { x: signX, y: signY, width: Math.min(15, (middle.d || o.d * 0.6) * 0.8) } };
}

/** Glass wall with posts on both long sides. */
function curtain(half: number, z: number, d: number, y: number, h: number, frame: string, bay = 2.4): { parts: Parts; glass: Parts } {
  const glass = [-1, 1].map((x) => block(0.2, h, d, '#8fc0d4', x * half, y, z));
  const parts: Parts = [];
  const n = Math.round(d / bay);
  for (const x of [-half, half]) {
    for (let i = 0; i <= n; i++) parts.push(block(0.4, h, 0.16, frame, x, y, z - d / 2 + (i * d) / n));
    for (let k = 0; k <= Math.round(h / 3.2); k++) parts.push(block(0.4, 0.16, d, frame, x, y + (k * h) / Math.round(h / 3.2) - 0.08, z));
  }
  return { parts, glass };
}

const S_BLUE = '#1c74bc';
/** Round blue S of the Vienna S-Bahn on a pole. */
function sBahnPole(x: number, z: number): Parts {
  const parts = [cylinder(0.14, 0.14, 7, '#d5d9dc', x, 0, z, 10)];
  for (const side of [-1, 1]) {
    parts.push(disc(1.3, 0.16, S_BLUE, x + side * 0.1, 7.6, z));
    // The letter is made of three bars that are joined alternately.
    for (const k of [-1, 0, 1]) parts.push(block(0.1, 0.3, 1.1, '#ffffff', x + side * 0.2, 7.45 + k * 0.62, z));
    parts.push(block(0.1, 0.62, 0.3, '#ffffff', x + side * 0.2, 7.6, z + side * 0.4), block(0.1, 0.62, 0.3, '#ffffff', x + side * 0.2, 6.98, z - side * 0.4));
  }
  return parts;
}

const CITY: Record<string, () => Front> = {
  'Zürich HB': () => {
    const b = classic({
      d: 62, h: 15, wall: '#cdbd9b', trim: '#e2d6ba', roof: '#6d7a78', arcade: true, statues: true, clock: 1.7,
      middle: { d: 20, h: 23, arch: 5, top: 'step' }, towers: { z: 27, w: 8, h: 18, top: 'flat' },
    });
    return { ...b, glass: [], cover: { kind: 'pitched', color: '#56636b', wall: 8, rise: 3.4, splits: [-10.8, 5] } };
  },
  'Basel SBB': () => ({
    ...classic({
      d: 96, h: 12, wall: '#e8dfcd', trim: '#f6f0e2', roof: '#8a4a3a', arcade: true, clock: 1.8,
      middle: { d: 26, h: 19, arch: 8, top: 'step' }, towers: { z: 17.5, w: 8, h: 26, top: 'dome' },
    }), glass: [], cover: { kind: 'arch', color: '#5f7280', wall: 8, rise: 6, splits: [-10.8, 5] },
  }),
  Bern: () => {
    const c = curtain(8, 0, 84, 1, 8, '#aeb4b8');
    const parts = [...c.parts, block(15, 1, 86, '#8d9296'), block(18, 1.4, 90, '#9fa4a6', 0, 9), block(13, 9, 84, '#7e8488', 0, 10.4), ...rows(6.5, -41, 41, [11.6, 15], 2, '#b9bec1', 2.8), ...clock(6.9, 17.2, 30, 1.4)];
    return { parts, glass: [...c.glass, ...wave()], sign: { x: 9.2, y: 9, width: 12 }, cover: { kind: 'canopy', color: '#8f979c' } };
  },
  'Genève': () => ({
    ...classic({
      d: 62, h: 13, wall: '#d9d0bd', trim: '#ebe4d4', roof: '#7c8078', floors: 3, pitch: 1, clock: 2,
      middle: { d: 24, h: 17, arch: 2.6, arches: 3, top: 'flat' }, towers: { z: 28, w: 6, h: 15, top: 'flat' },
    }), glass: [], cover: { kind: 'canopy', color: '#c4c0b4' },
  }),
  Luzern: () => {
    const c = curtain(8, 0, 80, 1, 14, '#dfe3e4', 3.2);
    const parts = [...c.parts, block(20, 0.8, 84, '#dfe3e4', 0, 15), block(13, 15, 78, '#c9ced0')];
    // Leaning concrete columns of the entrance hall
    for (let z = -38; z <= 38; z += 7.6) for (const x of [-1, 1]) {
      parts.push(part(new THREE.CylinderGeometry(0.28, 0.5, 15.4, 10).rotateZ(x * 0.16), '#f1f2ef', x * 9.6, 6.8, z));
    }
    // Gate of the old station with the statue on top
    parts.push(
      block(6, 15, 4.4, '#cfc3a8', 20, 0, -5.4), block(6, 15, 4.4, '#cfc3a8', 20, 0, 5.4), block(6, 4.6, 15.2, '#cfc3a8', 20, 10.6),
      block(6.8, 0.8, 16, '#e5dcc6', 20, 15), block(4, 2.4, 6, '#b9ad94', 20, 15.8), ...statue(20, 18.2, 0, 1.6, '#5f8a78'),
    );
    return { parts: parts.map((p) => p.rotateY(Math.PI)), glass: c.glass, sign: { x: 10.4, y: 14.6, width: 13 }, cover: { kind: 'canopy', color: '#d3d8da' } };
  },
  Lugano: () => ({
    ...classic({
      d: 78, h: 10, wall: '#e3b877', trim: '#f3ead6', roof: '#a5573a', clock: 1.5,
      middle: { d: 20, h: 14.5, arch: 1.9, arches: 3, top: 'gable' }, towers: { z: 35, w: 8, h: 12.5, top: 'flat' },
    }), glass: [], cover: { kind: 'iron', color: '#4f6b6b' },
  }),
  'Innsbruck Hbf': () => {
    const c = curtain(8.2, -8, 72, 1, 10.5, '#3c4349', 3);
    return {
      parts: [
        ...c.parts, block(15.6, 1, 74, '#6f757a', 0, 0, -8), block(19, 1.2, 76, '#e9ebeb', 0, 11.5, -8), block(12, 4, 60, '#50575d', 0, 12.7, -8),
        block(15, 14, 15, '#b8472f', 0, 0, 37), ...rows(7.5, 31, 43, [2, 6, 10], 2.2, '#e9ebeb'),
        block(4, 30, 4, '#e9ebeb', 0, 0, 27.4), ...clock(2.2, 27, 27.4, 1.6),
      ],
      glass: c.glass, sign: { x: 9.7, y: 12, width: 14 }, cover: { kind: 'canopy', color: '#5b6268' },
    };
  },
  'Salzburg Hbf': () => ({
    ...classic({
      d: 96, h: 10.5, wall: '#f0e0b4', trim: '#fbf5e4', roof: '#7a7f80', arcade: true, clock: 1.4,
      middle: { d: 22, h: 15, arch: 2.3, arches: 3, top: 'gable' }, towers: { z: 43, w: 9, h: 13.5, top: 'flat' },
    }), glass: [], cover: { kind: 'arch', color: '#4d6a62', wall: 8, rise: 9 },
  }),
  'Wien Hbf': () => {
    const c = curtain(8, 4, 50, 1, 15, '#eef1f2', 3.2);
    const parts = [...c.parts, block(20, 1.4, 56, '#f4f6f6', 0, 16, 4), block(15, 1, 52, '#a9afb3', 0, 0, 4)];
    // White folded roof edge over the entrance, and the tower of the ÖBB
    for (let i = 0; i < 7; i++) parts.push(part(new THREE.CylinderGeometry(4.6, 4.6, 20, 4).rotateZ(Math.PI / 2).scale(1, 0.38, 1), '#ffffff', 0, GROUND + 18.3, -19 + i * 7.7));
    parts.push(block(13, 62, 15, '#dfe4e6', -2, 0, -30), ...rows(6.5, -37, -23, Array.from({ length: 17 }, (_, i) => 3 + i * 3.4), 2.2, '#f7f9f9', 2.4).map((p) => p.translate(-2, 0, 0)));
    parts.push(block(5, 3.4, 0.4, '#d3122a', -2, 57, -22.3), block(5, 3.4, 0.4, '#d3122a', -2, 57, -37.7));
    return { parts, glass: c.glass, sign: { x: 10.3, y: 15.4, width: 15 }, cover: { kind: 'diamond', color: '#f2f4f4' } };
  },
  'Graz Hbf': () => {
    const c = curtain(7.6, 0, 30, 1, 12, '#dfe3e4', 3);
    const ring = part(new THREE.TorusGeometry(15, 1.1, 8, 44).rotateX(Math.PI / 2).scale(0.72, 0.9, 1.25), '#e2b234', 0, 15.6, 0);
    return {
      parts: [...c.parts, ring, block(13, 13, 92, '#f0efe9'), block(15.4, 1, 32, '#9da3a6', 0, 13), ...rows(6.5, -45, -17, [2, 6, 9.6], 2.2, '#cfd3d4'), ...rows(6.5, 17, 45, [2, 6, 9.6], 2.2, '#cfd3d4'), ...clock(8, 11, 12, 1.4)],
      glass: c.glass, sign: { x: 8.3, y: 12.4, width: 13 }, cover: { kind: 'canopy', color: '#8f979c' },
    };
  },
  'Villach Hbf': () => {
    const c = curtain(7.4, 0, 26, 1, 10, '#e4e7e7', 2.6);
    return {
      parts: [...c.parts, block(12.6, 9.5, 84, '#efe6d0'), block(13.6, 0.6, 85, '#b9b2a2', 0, 9.5), block(15.4, 1, 28, '#b9b2a2', 0, 11), ...rows(6.3, -41, -15, [1.8, 5.8], 2.2, '#ffffff'), ...rows(6.3, 15, 41, [1.8, 5.8], 2.2, '#ffffff'), ...clock(7.8, 9.6, 9.6, 1.3)],
      glass: c.glass, sign: { x: 8, y: 11.4, width: 12 }, cover: { kind: 'canopy', color: '#a13a34' },
    };
  },
  'Praha hl.n.': () => ({
    ...classic({
      d: 100, h: 13, wall: '#d9c49a', trim: '#f0e4c6', roof: '#6b8a7c', floors: 3, statues: true,
      middle: { d: 24, h: 20, arch: 8, top: 'step' }, towers: { z: 16.5, w: 8.5, h: 29, top: 'ball' },
    }), glass: [], cover: { kind: 'arch', color: '#6e4a3a', wall: 7, rise: 10, splits: [5] },
  }),
  'Brno hl.n.': () => ({
    ...classic({
      d: 88, h: 11, wall: '#efdba0', trim: '#fbf4de', roof: '#5f8a78', clock: 1.7,
      middle: { d: 18, h: 15, arch: 2, arches: 3, top: 'dome' }, towers: { z: 40, w: 8, h: 15, top: 'dome' },
    }), glass: [], cover: { kind: 'iron', color: '#3f6b55' },
  }),
  'Č. Budějovice': () => ({
    ...classic({
      d: 84, h: 11.5, wall: '#f1e3c0', trim: '#fffaf0', roof: '#8d4a38', arcade: true, clock: 1.5,
      middle: { d: 20, h: 16, arch: 4.4, top: 'hip' }, towers: { z: 14, w: 6.4, h: 20, top: 'onion' },
    }), glass: [], cover: { kind: 'iron', color: '#6b4a3a' },
  }),
  'Stuttgart Hbf': () => {
    const stone = '#b9ab90';
    const parts = [
      block(14, 15, 70, stone, 0, 0, -12), block(14.8, 0.6, 70.8, '#a39679', 0, 14.6, -12), block(17, 20, 18, stone, 0, 0, -12),
      // Tower with the star that turns on the real one
      block(13, 54, 13, stone, 0, 0, 34), block(13.8, 0.7, 13.8, '#a39679', 0, 50, 34), ...clock(6.7, 44, 34, 2.9),
      cylinder(0.5, 0.5, 4, '#8f979c', 0, 54, 34, 10), part(new THREE.TorusGeometry(3.6, 0.3, 8, 30).rotateY(Math.PI / 2), '#e9edf0', 0, GROUND + 61.5, 34),
      ...[0, 1, 2].map((i) => part(new THREE.BoxGeometry(0.4, 3.6, 0.6).translate(0, 1.8, 0).rotateX((i * Math.PI * 2) / 3), '#e9edf0', 0, GROUND + 61.5, 34)),
      ...archWindow(8.5, -12, 0.6, 4.6, 9, '#8f8266'),
    ];
    // Rough stone blocks in rows
    for (let y = 1.6; y < 14; y += 1.6) for (const x of [-7.05, 7.05]) parts.push(block(0.1, 0.14, 70, '#9c8f74', x, y, -12));
    for (let y = 1.6; y < 50; y += 2.4) parts.push(block(13.1, 0.14, 13.1, '#9c8f74', 0, y, 34));
    for (const x of [-7, 7]) for (let z = -44; z < 22; z += 4.2) if (Math.abs(z + 12) > 10) parts.push(block(0.5, 10, 1.7, WINDOW, x, 2.4, z), block(0.9, 11.4, 0.9, stone, x, 1, z + 2.1));
    for (const x of [-6.55, 6.55]) for (const z of [30.5, 34, 37.5]) for (let y = 4; y < 38; y += 6) parts.push(block(0.3, 3, 1, WINDOW, x, y, z));
    return { parts, glass: [], sign: { x: 8.9, y: 17.6, width: 15 }, cover: { kind: 'canopy', color: '#9a9482' } };
  },
  'Frankfurt Hbf': () => ({
    ...classic({
      d: 104, h: 14, wall: '#cdb48e', trim: '#e6d6b6', roof: '#5f6a6e', arcade: true, statues: true, clock: 2.1,
      middle: { d: 30, h: 23, arch: 9.4, top: 'step' }, towers: { z: 19.6, w: 8, h: 27, top: 'dome' },
    }), glass: [], cover: { kind: 'arch', color: '#4d6068', wall: 9, rise: 8.5, splits: [-10.8, 5] },
  }),
  'Köln Hbf': () => {
    const c = curtain(8.4, 0, 62, 1, 13, '#3c4349', 2.6);
    const parts = [...c.parts, block(15.6, 1, 64, '#6f757a'), block(12, 11, 96, '#8c8f8e'), ...rows(6, -47, -32, [2, 6.4], 2.4, '#b9bdbc'), ...rows(6, 32, 47, [2, 6.4], 2.4, '#b9bdbc')];
    // Curved shell roof of the entrance hall
    for (let i = 0; i < 4; i++) parts.push(part(new THREE.CylinderGeometry(8.6, 8.6, 19, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 0.42, 1), '#dfe2e1', 0, GROUND + 14, -24 + i * 16));
    return { parts, glass: c.glass, sign: { x: 9, y: 13, width: 15 }, cover: { kind: 'pointed', color: '#4a5a55', wall: 3, rise: 19 } };
  },
  'Berlin Hbf': () => {
    const c = curtain(8.4, 0, 44, 1, 22, '#cfd6d9', 2.6);
    return {
      parts: [...c.parts, block(15.6, 1, 46, '#a9afb3'), block(18, 1, 46, '#e9eced', 0, 23), ...clock(8.9, 19, 0, 2)],
      glass: c.glass, sign: { x: 9.1, y: 24, width: 16 }, cover: { kind: 'bridges', color: '#a9b4b9', wall: 7, rise: 9.5 },
    };
  },
  'Nürnberg Hbf': () => ({
    ...classic({
      d: 100, h: 12.5, wall: '#b8aa8d', trim: '#d6cab0', roof: '#6f5a4a', arcade: true, statues: true, clock: 1.9,
      middle: { d: 24, h: 19, arch: 6.6, top: 'gable' }, towers: { z: 45, w: 10, h: 16, top: 'dome' },
    }), glass: [], cover: { kind: 'iron', color: '#5b6268' },
  }),
  'München Hbf': () => {
    const c = curtain(8, 0, 34, 1, 15, '#f1f1ee', 2.1);
    const parts = [...c.parts, block(20, 0.9, 38, '#dfe2e1', 0, 5), block(15.4, 1.2, 36, '#f1f1ee', 0, 16), block(13, 17, 96, '#dcdcd5'), block(13.6, 0.6, 97, '#a9aba8', 0, 17)];
    parts.push(...rows(6.5, -47, -18, [2.2, 6, 9.6, 13.2], 2.1, '#f6f6f2', 2.5), ...rows(6.5, 18, 47, [2.2, 6, 9.6, 13.2], 2.1, '#f6f6f2', 2.5), ...clock(8.5, 13.4, 0, 2.1));
    return { parts, glass: c.glass, sign: { x: 8.8, y: 17.4, width: 16 }, cover: { kind: 'flat', color: '#6f7a80', wall: 12, rise: 1.6, splits: [-10.8, 5] } };
  },
};

/** The glass wave in front of the station in Bern. */
function wave(): Parts {
  const parts: Parts = [];
  for (let i = 0; i < 12; i++) {
    const a = i / 12;
    const h = (t: number) => 12 - 6.5 * t + Math.sin(t * Math.PI * 1.6) * 2.4;
    const [y0, y1] = [h(a), h(a + 1 / 12)];
    const w = 13 / 12;
    parts.push(part(new THREE.BoxGeometry(Math.hypot(w, y1 - y0) + 0.05, 0.2, 56).rotateZ(-Math.atan2(y1 - y0, w)), '#9fc8d8', -8.5 - (a + 1 / 24) * 13, (y0 + y1) / 2));
  }
  return parts;
}

const small = (o: Classic): (() => Omit<Front, 'cover'>) => () => ({ ...classic({ depth: 11, ...o }), glass: [] });
const VILLAGE: Record<string, () => Omit<Front, 'cover'>> = {
  'Buchs SG': small({ d: 40, h: 8.4, wall: '#e9dfc8', trim: '#ffffff', roof: '#8b4a38', clock: 1, middle: { d: 12, h: 10.5, top: 'hip' } }),
  'St. Anton': () => {
    const c = curtain(5.8, 0, 34, 0.6, 6, '#7d858b');
    return {
      parts: [...c.parts, block(11, 0.6, 42, '#8f9499'), block(15, 0.9, 46, '#b0b5b8', 0, 6.6), block(9, 7, 7, '#a8875c', 0, 0, 20), ...Array.from({ length: 12 }, (_, i) => block(9.2, 0.1, 7.2, '#8a6a42', 0, 0.5 + i * 0.52, 20)), block(3, 13, 3, '#9a9fa3', 0, 0, -20), ...clock(1.7, 11, -20, 1.1)],
      glass: c.glass, sign: { x: 7.6, y: 7.05, width: 6 },
    };
  },
  Melk: small({ d: 42, h: 7.6, wall: '#f0c75c', trim: '#fbf3dc', roof: '#7a4a36', clock: 0.95, middle: { d: 13, h: 10.5, arch: 1.3, arches: 3, top: 'gable' } }),
  Montreux: small({ d: 56, h: 11, wall: '#ecdfc4', trim: '#fdf8ea', roof: '#5f666c', floors: 3, clock: 1.2, pitch: 3.6, middle: { d: 14, h: 14, top: 'hip' }, towers: { z: 24, w: 7, h: 13, top: 'spire' } }),
  Göschenen: small({ d: 34, h: 8.4, wall: '#a7a397', trim: '#d5d0c2', roof: '#55524e', clock: 0.95, pitch: 3.6, middle: { d: 11, h: 9.6, top: 'hip' } }),
  'St. Moritz': small({ d: 38, h: 8.6, wall: '#c8b492', trim: '#8a6a48', roof: '#6b5a4c', clock: 1, pitch: 3.4, middle: { d: 9, h: 16, top: 'hip' } }),
  Tábor: small({ d: 46, h: 9.4, wall: '#efd9a6', trim: '#fff8e6', roof: '#9a4a34', clock: 1, middle: { d: 14, h: 12, arch: 1.5, arches: 3, top: 'hip' } }),
  'Kutná Hora': small({ d: 44, h: 8.8, wall: '#e8c49a', trim: '#f8efdc', roof: '#8a4634', clock: 1, middle: { d: 13, h: 11.5, top: 'gable' }, towers: { z: 18, w: 6, h: 10.4, top: 'flat' } }),
  Břeclav: () => {
    const c = curtain(5.9, 0, 22, 1, 8, '#e9e6da', 2.2);
    return { parts: [...c.parts, block(10.6, 7.4, 46, '#e4dcc8'), block(12.6, 0.7, 47, '#bfb7a4', 0, 7.4), block(13, 0.8, 24, '#bfb7a4', 0, 9), ...rows(5.3, -22, -12, [1.4, 4.4], 1.9, '#ffffff'), ...rows(5.3, 12, 22, [1.4, 4.4], 1.9, '#ffffff'), ...clock(6.3, 7.4, 8.6, 1)], glass: c.glass, sign: { x: 6.6, y: 9.4, width: 6 } };
  },
  Bischofshofen: small({ d: 44, h: 9, wall: '#f2e6c6', trim: '#cfa95a', roof: '#6d4b3a', clock: 1, middle: { d: 13, h: 11, top: 'hip' } }),
  Semmering: small({ d: 36, h: 8, wall: '#e9c66a', trim: '#f7ecd0', roof: '#5f4a3c', clock: 0.95, pitch: 3.4, middle: { d: 11, h: 10.4, top: 'gable' } }),
  Lindau: small({ d: 54, h: 9.6, wall: '#dccfae', trim: '#f4ecd6', roof: '#9a4f38', clock: 1.3, middle: { d: 15, h: 13.5, arch: 3.6, top: 'step' }, towers: { z: 10, w: 5, h: 16, top: 'onion' } }),
  Goslar: () => {
    const b = classic({ d: 44, h: 8.6, depth: 11, wall: '#efe7d2', trim: '#5f3f2a', roof: '#4f5358', clock: 1, pitch: 3.8, middle: { d: 12, h: 11, top: 'gable' } });
    // Timber framing of the houses in the Harz mountains
    for (const x of [-5.55, 5.55]) for (let z = -20; z <= 20; z += 3.1) if (Math.abs(z) > 6.5) {
      b.parts.push(block(0.2, 8, 0.3, '#5f3f2a', x, 0.6, z), part(new THREE.BoxGeometry(0.2, 4.4, 0.24).rotateX(0.62), '#5f3f2a', x, 6, z + 1.5));
    }
    return { ...b, glass: [] };
  },
  Prien: small({ d: 38, h: 8, wall: '#f8f2e2', trim: '#8a5f3a', roof: '#9a4a34', clock: 0.95, pitch: 3.8, middle: { d: 8, h: 14, top: 'hip' } }),
  Floridsdorf: () => sBahn(40, 7, '#c9cdd0'),
  Handelskai: () => sBahn(44, 8, '#7f8a92'),
  Praterstern: () => {
    const s = sBahn(52, 13, '#eef1f2');
    // Wide white roof of the hall with its arched windows
    for (let i = 0; i < 4; i++) s.parts.push(part(new THREE.CylinderGeometry(6.4, 6.4, 15, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 0.4, 1), '#dfe4e6', 0, GROUND + 13.9, -19.2 + i * 12.8));
    return s;
  },
  'Wien Mitte': () => {
    const s = sBahn(52, 9, '#3f464c');
    s.parts.push(block(10, 26, 44, '#cfd6d9', 0, 9.9, 0), ...rows(5, -21, 21, Array.from({ length: 7 }, (_, i) => 11.4 + i * 3.5), 2.3, '#eef1f2', 2.6));
    return s;
  },
  Rennweg: () => sBahn(30, 5.4, '#9aa3a8'),
  'Flughafen Wien': () => sBahn(54, 10, '#4a5157'),
};
function sBahn(d: number, h: number, frame: string) {
  const c = curtain(5.8, 0, d, 0.6, h, frame, 2.6);
  return {
    parts: [...c.parts, block(11, 0.6, d + 1, '#8f9499'), block(10.4, h, 0.4, frame, 0, 0.6, d / 2), block(10.4, h, 0.4, frame, 0, 0.6, -d / 2), block(14, 0.9, d + 4, frame, 0, h + 0.6), block(14.2, 0.35, d + 4.2, '#d3122a', 0, h + 0.85), ...sBahnPole(9, d / 2 + 4), ...sBahnPole(9, -d / 2 - 4), ...clock(6.1, h - 0.8, d * 0.36, 1)],
    glass: c.glass, sign: { x: 7.2, y: h + 1.05, width: Math.min(6.5, 0.8 * d) },
  };
}

export const frontOf = (st: Station): Front => (st.village
  ? { ...VILLAGE[st.name](), cover: { kind: 'canopy', color: st.sbahn ? '#dfe4e6' : '#8f979c' } }
  : CITY[st.name]());
export const coverOf = (st: Station) => frontOf(st).cover;
/** The wires hang on portals where no hall covers the tracks. */
const OPEN = new Set(['Bern', 'Genève', 'Luzern', 'Lugano', 'Innsbruck Hbf', 'Graz Hbf', 'Villach Hbf', 'Brno hl.n.', 'Č. Budějovice', 'Stuttgart Hbf', 'Nürnberg Hbf']);
export const isOpen = (st: Station) => OPEN.has(st.name);
