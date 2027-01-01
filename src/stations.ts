import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type Cover, type Front, frontOf } from './fronts';
import { canvasTexture } from './parts';
import {
  GAP, METAL, PLATFORM_Y, facingTrack, mat, part, scatter, signTexture, sweep, trackMatrix,
} from './shapes';
import { type Country, PLATFORM_HALF, STATIONS, YARDS, type Station, ladderAt, routeFrame, yardFrame } from './track';

const HALL_HALF = 70;
const HALL_WIDTH = 23.6;
const WINDOW = '#33495c';

const LOOK: Record<Country, { sign: [string, string] }> = {
  SBB: { sign: ['#1b3f94', '#ffffff'] }, ÖBB: { sign: ['#ffffff', '#b3122a'] }, ČD: { sign: ['#0b3f7d', '#ffffff'] }, DB: { sign: ['#1a2f7a', '#ffffff'] },
};
const GLASSY = new THREE.MeshStandardMaterial({ color: '#7fb0c6', roughness: 0.08, metalness: 0.55, transparent: true, opacity: 0.72 });
const HALL_GLASS = new THREE.MeshStandardMaterial({
  color: '#b4d6e4', transparent: true, opacity: 0.4, roughness: 0.1, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false,
});

/** Flag on a pole. The cloth points along +z. */
function flag(country: Country, x: number, y: number, z: number) {
  const parts = [part(new THREE.CylinderGeometry(0.07, 0.09, 9, 8), '#d5d9dc', x, y + 4.5, z)];
  if (country === 'SBB') {
    parts.push(part(new THREE.BoxGeometry(0.06, 2.4, 2.4), '#d8121f', x, y + 7.6, z + 1.25));
    parts.push(part(new THREE.BoxGeometry(0.1, 1.5, 0.46), '#ffffff', x, y + 7.6, z + 1.25));
    parts.push(part(new THREE.BoxGeometry(0.1, 0.46, 1.5), '#ffffff', x, y + 7.6, z + 1.25));
  } else if (country === 'ČD') {
    for (const k of [-0.5, 0.5]) parts.push(part(new THREE.BoxGeometry(0.06, 1.05, 3), k > 0 ? '#ffffff' : '#d7141a', x, y + 7.8 + k * 1.05, z + 1.55));
    const wedge = new THREE.Shape([new THREE.Vector2(0, -1.05), new THREE.Vector2(1.6, 0), new THREE.Vector2(0, 1.05)]);
    parts.push(part(new THREE.ExtrudeGeometry(wedge, { depth: 0.1, bevelEnabled: false }).translate(0, 0, -0.05).rotateY(-Math.PI / 2), '#11457e', x, y + 7.8, z + 0.05));
  } else if (country === 'DB') {
    ['#f2c500', '#d8121f', '#1d1d1b'].forEach((color, k) => parts.push(part(new THREE.BoxGeometry(0.06, 0.7, 3), color, x, y + 7.1 + k * 0.7, z + 1.55)));
  } else {
    for (const k of [-1, 0, 1]) parts.push(part(new THREE.BoxGeometry(0.06, 0.7, 3), k ? '#d8121f' : '#ffffff', x, y + 7.8 + k * 0.7, z + 1.55));
  }
  return parts;
}

/** Name board of `width` metres on a wall that faces +x. */
function wallSign(group: THREE.Group, sign: THREE.Material, at: THREE.Matrix4, x: number, y: number, width: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 0.156).rotateY(Math.PI / 2).translate(x, y, 0), sign);
  mesh.applyMatrix4(at);
  group.add(mesh);
}

/** Station building at `at`, with its name on both sides. */
function buildFront(group: THREE.Group, { parts, glass, sign: board }: Front, sign: THREE.Material, at: THREE.Matrix4, flags: THREE.BufferGeometry[]) {
  scatter(group, [...parts, ...flags], [at]);
  if (glass.length) {
    const mesh = new THREE.Mesh(mergeGeometries(glass), GLASSY);
    mesh.applyMatrix4(at);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  const turned = at.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI));
  for (const m of [at, turned]) wallSign(group, sign, m, board.x + 0.1, board.y - 0.8, board.width);
}

/** Platforms of a city station: sideways position of both edges, seen from its platform side. */
const PLATFORMS = [[1.72, 8], [-13.9, -7.7], [16.35, 22.6]];
const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

/** Roof over a single platform, on a row of columns. */
function buildCanopy(group: THREE.Group, st: Station, [a, b]: number[], { kind, color }: Cover, reach: number) {
  const { side } = st;
  const { frame } = st.line;
  const middle = ((a + b) / 2) * side;
  const half = (b - a) / 2 - 0.15;
  const old = kind === 'iron';
  // Modern roofs are lower in the middle, old ones higher.
  const [edge, ridge] = old ? [4.9, 6.1] : [5.35, 4.95];
  const profile: [number, number][] = [[middle - half, edge], [middle, ridge], [middle + half, edge]];
  sweep(group, frame, st.s - reach, st.s + reach, 6, profile, mat(old ? '#7b6a5c' : color, 0.6), true);
  for (const x of [-half, half]) sweep(group, frame, st.s - reach, st.s + reach, 6, [[middle + x, edge - 0.14], [middle + x, edge + 0.16]], mat(old ? color : '#e9ecec'), true);
  const beam = (x: number) => {
    const g = new THREE.BoxGeometry(Math.hypot(half, edge - ridge), 0.16, 0.14).rotateZ(Math.atan2(edge - ridge, half) * x);
    return part(g, color, (x * half) / 2, (edge + ridge) / 2 - 0.12);
  };
  const columns = range(-reach + 4, reach - 4, 10.5).map((s) => trackMatrix(frame(st.s + s), middle, 0));
  scatter(group, [
    part(new THREE.CylinderGeometry(0.13, 0.16, ridge, 10), old ? color : '#aab0b4', 0, ridge / 2),
    part(new THREE.BoxGeometry(0.5, 0.3, 0.5), '#6d6a64', 0, PLATFORM_Y + 0.15),
    beam(-1), beam(1),
    ...(old ? [-1, 1].map((x) => part(new THREE.TorusGeometry(0.9, 0.06, 6, 12, Math.PI / 2).rotateY(x > 0 ? Math.PI : 0), color, x * 0.9, ridge - 1.35)) : []),
    part(new THREE.BoxGeometry(0.16, 0.07, 3), '#fff6d8', -1.5, edge - 0.25, 5), part(new THREE.BoxGeometry(0.16, 0.07, 3), '#fff6d8', 1.5, edge - 0.25, 5),
  ], columns);
}

/** Outline of a hall roof. Several bays stand on pillars on the platforms. */
function hallOutline({ kind, wall = 10, rise = 10, splits = [] }: Cover, side: number) {
  const ends = [-HALL_WIDTH, ...splits.map((x) => x * side).sort((a, b) => a - b), HALL_WIDTH];
  const shape = (t: number) => {
    if (kind === 'pitched') return 1 - Math.abs(2 * t - 1);
    if (kind === 'flat') return Math.min(1, 8 * t, 8 * (1 - t));
    if (kind === 'pointed') return Math.sin(Math.PI * Math.min(t, 1 - t)) ** 0.62;
    return Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
  };
  const points: [number, number][] = [];
  ends.slice(1).forEach((to, i) => {
    const from = ends[i];
    // Wide bays are higher than narrow ones.
    const h = rise * Math.min(1, (to - from) / (splits.length ? 22 : 1));
    const n = kind === 'pitched' ? 2 : 16;
    for (let k = i ? 1 : 0; k <= n; k++) {
      const t = kind === 'arch' || kind === 'bridges' ? (1 - Math.cos((Math.PI * k) / n)) / 2 : k / n;
      points.push([from + (to - from) * t, wall + h * shape(t)]);
    }
  });
  return { points, pillars: ends };
}

function buildHall(group: THREE.Group, st: Station, cover: Cover, sign: THREE.Material) {
  const { frame } = st.line;
  const { points, pillars } = hallOutline(cover, st.side);
  const { color, wall = 10 } = cover;
  const solidRoof = cover.kind === 'flat' || cover.kind === 'pitched';
  sweep(group, frame, st.s - HALL_HALF, st.s + HALL_HALF, 7, points, HALL_GLASS);
  if (solidRoof) {
    // Closed strips between the rows of skylights
    sweep(group, frame, st.s - HALL_HALF, st.s + HALL_HALF, 7, points.slice(1).flatMap((p, i) => (
      cover.kind === 'pitched' || i % 4 < 2
        ? [points[i], p].map(([x, y], k): [number, number] => [x + (p[0] - points[i][0]) * (cover.kind === 'pitched' ? (k ? -0.42 : 0.08) : 0), y + 0.06 + (p[1] - points[i][1]) * (cover.kind === 'pitched' ? (k ? -0.42 : 0.08) : 0)]).concat([GAP])
        : [])), mat(color), true);
  }
  const rib = [
    ...points.slice(1).map(([x, h], i) => {
      const [px, ph] = points[i];
      return part(new THREE.BoxGeometry(Math.hypot(x - px, h - ph) + 0.2, 0.5, 0.35).rotateZ(Math.atan2(h - ph, x - px)), color, (x + px) / 2, (h + ph) / 2);
    }),
    ...pillars.flatMap((x, i) => {
      const inner = i > 0 && i < pillars.length - 1;
      return [
        inner ? part(new THREE.CylinderGeometry(0.28, 0.34, wall, 12), color, x, wall / 2) : part(new THREE.BoxGeometry(0.6, wall + 0.8, 0.6), color, x, wall / 2 - 0.4),
        part(new THREE.BoxGeometry(1, inner ? 0.9 : 1.6, 1), '#a59c8c', x, inner ? PLATFORM_Y + 0.4 : 0),
      ];
    }),
  ];
  // Thin bars carry the glass between the main ribs. +x points left here, the outline is given to the right.
  const bars = points.slice(1).map(([x, h], i) => {
    const [px, ph] = points[i];
    return part(new THREE.BoxGeometry(Math.hypot(x - px, h - ph), 0.14, 0.1).rotateZ(Math.atan2(h - ph, x - px)), color, (x + px) / 2, (h + ph) / 2);
  });
  const mirror = new THREE.Matrix4().makeRotationY(Math.PI);
  const at = (s: number) => trackMatrix(frame(st.s + s), 0, 0).multiply(mirror);
  scatter(group, rib, range(-HALL_HALF, HALL_HALF, 10).map(at));
  scatter(group, bars, range(-HALL_HALF + 2.5, HALL_HALF, 2.5).map(at));
  for (const [lat, h] of points.filter((_, i) => i % 3 === 0)) {
    sweep(group, frame, st.s - HALL_HALF, st.s + HALL_HALF, 7, [[lat - 0.14, h], [lat + 0.14, h]], mat(color), true);
  }
  const top = Math.max(...points.map(([, h]) => h));
  if (cover.kind === 'bridges') {
    // The two office buildings that stand across the glass hall in Berlin
    for (const s of [-34, 34]) {
      const windows = range(-30, 30, 2.5).flatMap((x) => range(1.8, 10, 3).flatMap((y) => [-1, 1].map((z) =>
        part(new THREE.BoxGeometry(1.9, 2.1, 0.2), WINDOW, x, top + 1 + y, z * 7))));
      scatter(group, [
        part(new THREE.BoxGeometry(64, 12, 14), '#cdd4d7', 0, top + 7), ...windows,
        ...[-1, 1].flatMap((x) => [part(new THREE.BoxGeometry(5, top + 2, 13.6), '#b9c2c6', x * 29, top / 2), part(new THREE.BoxGeometry(5.2, 0.3, 13.8), '#8f9aa0', x * 29, top * 0.45)]),
      ], [at(s)]);
    }
  }
  for (const end of [-1, 1]) {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.18), sign);
    if (end < 0) board.rotation.y = Math.PI;
    board.position.set(0, Math.max(wall + 0.6, 9), end * 0.4);
    const holder = new THREE.Group();
    holder.add(board);
    holder.applyMatrix4(trackMatrix(frame(st.s + end * HALL_HALF), 0, 0));
    group.add(holder);
  }
}

/** White folded roofs with diamond shapes, as in Wien. */
function buildDiamonds(group: THREE.Group, st: Station, color: string) {
  const white = new THREE.MeshStandardMaterial({ color, roughness: 0.5, side: THREE.DoubleSide, flatShading: true });
  const columns: THREE.Matrix4[] = [];
  const PERIOD = 14;
  for (const [a, b] of PLATFORMS) {
    const middle = ((a + b) / 2) * st.side;
    const position: number[] = [];
    const point = (k: number, lat: number, y: number) => {
      const f = st.line.frame(st.s + k * PERIOD);
      return f.pos.addScaledVector(f.right, middle + lat).add(new THREE.Vector3(0, y, 0)).toArray();
    };
    for (let k = -6; k < 6; k++) {
      const up = k % 2 === 0;
      const [h0, h1] = up ? [12.5, 9] : [9, 12.5];
      const [e0, e1] = up ? [9.4, 11.4] : [11.4, 9.4];
      const [w0, w1] = up ? [7.4, 4.6] : [4.6, 7.4];
      for (const x of [-1, 1]) {
        position.push(...point(k, 0, h0), ...point(k + 1, 0, h1), ...point(k, x * w0, e0));
        position.push(...point(k, x * w0, e0), ...point(k + 1, 0, h1), ...point(k + 1, x * w1, e1));
      }
      if (!up) columns.push(trackMatrix(st.line.frame(st.s + k * PERIOD), middle, 0));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, white);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  scatter(group, [
    part(new THREE.CylinderGeometry(0.3, 0.42, 9, 14), '#dfe3e4', 0, 4.5), part(new THREE.CylinderGeometry(1.5, 0.3, 0.9, 6), '#f4f6f6', 0, 8.7),
  ], columns);
}

const screens = new Map<Country, THREE.MeshBasicMaterial>();
/** Departure board with trains that really run from stations in this country. */
function screenOf(country: Country) {
  if (!screens.has(country)) {
    const rows = {
      SBB: [['12:02', 'IC 1', 'Genève'], ['12:09', 'IC 2', 'Lugano'], ['12:32', 'IC 3', 'Basel SBB'], ['12:40', 'RJX', 'Wien Hbf']],
      ÖBB: [['12:08', 'RJX', 'Zürich HB'], ['12:25', 'RJ', 'Graz Hbf'], ['12:30', 'RJ', 'Praha hl.n.'], ['12:55', 'ICE', 'Nürnberg']],
      ČD: [['12:02', 'SC', 'Brno hl.n.'], ['12:10', 'RJ', 'Wien Hbf'], ['12:22', 'EC', 'Berlin Hbf'], ['12:46', 'R', 'Tábor']],
      DB: [['12:05', 'ICE', 'Berlin Hbf'], ['12:28', 'ICE', 'Köln Hbf'], ['12:34', 'EC', 'Salzburg'], ['12:51', 'RE', 'Nürnberg']],
    }[country];
    const map = canvasTexture(512, 224, (c) => {
      c.fillStyle = '#0c2f8a';
      c.fillRect(0, 0, 512, 224);
      c.textBaseline = 'middle';
      rows.forEach(([time, train, to], i) => {
        if (i % 2) { c.fillStyle = '#153c9e'; c.fillRect(0, i * 56, 512, 56); }
        c.font = 'bold 34px "Helvetica Neue", Arial, sans-serif';
        c.fillStyle = '#ffe14a';
        c.fillText(time, 14, i * 56 + 30);
        c.fillStyle = '#ffffff';
        c.fillText(train, 130, i * 56 + 30);
        c.fillText(to, 226, i * 56 + 30);
      });
    });
    screens.set(country, new THREE.MeshBasicMaterial({ map, toneMapped: false }));
  }
  return screens.get(country)!;
}

/** Clocks, boards, machines and stairs on a platform. */
function furnish(group: THREE.Group, st: Station, [a, b]: number[], number: number) {
  const { frame } = st.line;
  const middle = ((a + b) / 2) * st.side;
  const at = (s: number, lat = middle) => trackMatrix(frame(st.s + s), lat, PLATFORM_Y);
  const edge = (b - 0.9) * st.side;
  scatter(group, [
    part(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 8), '#59636c', 0, 1.7),
    ...[-1, 1].flatMap((z) => [
      part(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 24).rotateX(Math.PI / 2), '#2b2f34', 0, 3.6, z * 0.07), part(new THREE.CylinderGeometry(0.44, 0.44, 0.1, 24).rotateX(Math.PI / 2), '#ffffff', 0, 3.6, z * 0.1),
      part(new THREE.BoxGeometry(0.05, 0.3, 0.04), '#222222', 0, 3.72, z * 0.17), part(new THREE.BoxGeometry(0.24, 0.05, 0.04), '#222222', 0.1, 3.6, z * 0.17), part(new THREE.BoxGeometry(0.03, 0.36, 0.04), '#d3122a', 0, 3.44, z * 0.17),
    ]),
  ], [at(-46), at(46)]);
  // Machines for tickets and drinks, and bins
  scatter(group, [
    part(new THREE.BoxGeometry(0.8, 1.9, 0.9), { SBB: '#1b3f94', ÖBB: '#d3122a', ČD: '#1c6fb8', DB: '#d8121f' }[st.country], 0, 0.95),
    part(new THREE.BoxGeometry(0.84, 0.7, 0.66), '#bfe3f2', 0, 1.35), part(new THREE.BoxGeometry(0.8, 1.9, 0.9), '#e9ecec', 0, 0.95, 1.1), part(new THREE.BoxGeometry(0.84, 1.1, 0.7), '#3a5266', 0, 1.2, 1.1),
    ...[-1.1, -1.5, -1.9].map((z, i) => part(new THREE.CylinderGeometry(0.17, 0.15, 0.8, 10), ['#2f64a8', '#e0b02c', '#4d5157'][i], 0, 0.4, z)),
  ], [at(-34, edge), at(34, edge)]);
  // Stairs down to the passage under the tracks
  scatter(group, [
    part(new THREE.BoxGeometry(2, 0.04, 6), '#33373b', 0, 0.02),
    ...range(0, 8, 1).map((i) => part(new THREE.BoxGeometry(1.9, 0.03, 0.34), '#8f9499', 0, 0.05 - i * 0.002, -2.7 + i * 0.66)),
    ...[-1, 1].flatMap((x) => [
      part(new THREE.BoxGeometry(0.06, 0.9, 6), '#9fc8d8', x, 0.5), part(new THREE.BoxGeometry(0.1, 0.07, 6.1), '#c3c9cd', x, 1),
      ...[-3, -1, 1, 3].map((z) => part(new THREE.BoxGeometry(0.08, 1, 0.08), '#8f979c', x, 0.5, z)),
    ]),
    part(new THREE.BoxGeometry(2, 0.9, 0.06), '#9fc8d8', 0, 0.5, 3), part(new THREE.BoxGeometry(0.1, 2.9, 0.1), '#59636c', 1, 1.45, 3), part(new THREE.BoxGeometry(0.7, 0.7, 0.08), '#1b3f94', 0.7, 2.7, 3),
  ], st.village ? [at(-26, (b - 2.2) * st.side)] : [at(-26), at(26)]);
  const faces = (geometry: THREE.PlaneGeometry, y: number) => mergeGeometries([geometry.clone().translate(0, y, 0.07), geometry.clone().rotateY(Math.PI).translate(0, y, -0.07)]);
  const plate = signTexture(`${number}`, '#1b3f94', '#ffffff', 160);
  for (const s of st.village ? [12] : [-12, 12]) {
    const board = new THREE.Mesh(faces(new THREE.PlaneGeometry(2.6, 1.14), 3.05), screenOf(st.country));
    const tag = new THREE.Mesh(faces(new THREE.PlaneGeometry(0.8, 0.8), 3.2).translate(-1.85, 0, 0), plate);
    for (const mesh of [board, tag]) {
      mesh.applyMatrix4(at(s));
      group.add(mesh);
    }
    scatter(group, [part(new THREE.BoxGeometry(2.7, 1.24, 0.1), '#22272c', 0, 3.05), ...[-1.25, 1.25].map((x) => part(new THREE.BoxGeometry(0.08, 3.1, 0.08), '#59636c', x, 1.55))], [at(s)]);
  }
}

function buildCityStation(group: THREE.Group, st: Station, sign: THREE.Material) {
  const { frame, length } = st.line;
  const paving = mat('#b4b0a8');
  const line = mat('#f4f1e6');
  const y = PLATFORM_Y;
  const { side } = st;
  const across = (points: [number, number][]) => points.map(([lat, h]): [number, number] => [lat * side, h]);
  for (const [a, b] of PLATFORMS.slice(1)) {
    sweep(group, frame, st.s - PLATFORM_HALF, st.s + PLATFORM_HALF, 5, across([[a, -0.75], [a, y], [b, y], [b, -0.75]]), paving, true);
    for (const x of [a + 0.6, b - 0.8]) sweep(group, frame, st.s - PLATFORM_HALF, st.s + PLATFORM_HALF, 5, across([[x, y + 0.015], [x + 0.2, y + 0.015]]), line);
  }
  PLATFORMS.forEach((p, i) => furnish(group, st, p, i + 1));
  const front = frontOf(st);
  const { cover } = front;
  if (cover.kind === 'canopy' || cover.kind === 'iron') for (const p of PLATFORMS) buildCanopy(group, st, p, cover, HALL_HALF);
  else if (cover.kind === 'diamond') buildDiamonds(group, st, cover.color);
  else buildHall(group, st, cover, sign);

  const flags = [-26, 26].flatMap((z) => flag(st.country, 9.5, -0.6, z));
  if (st.terminal) {
    // Across the end of the tracks, looking into the hall.
    const at = trackMatrix(frame(st.terminal < 0 ? -14 : length + 14), 0, 0)
      .multiply(new THREE.Matrix4().makeRotationY((st.terminal * Math.PI) / 2));
    buildFront(group, front, sign, at, []);
    const [from, to] = st.terminal < 0 ? [-6, 1] : [length - 1, length + 6];
    sweep(group, frame, from, to, 7, [[-HALL_WIDTH, y], [HALL_WIDTH, y]], paving);
  } else buildFront(group, front, sign, facingTrack(st.line, st.s, 35 * side, 0), flags);
}

export function buildStations(group: THREE.Group) {
  const paving = mat('#b4b0a8');
  const line = mat('#f4f1e6');
  const y = PLATFORM_Y;
  for (const st of STATIONS) {
    const { side } = st;
    const { frame } = st.line;
    const across = (points: [number, number][]) => points.map(([lat, h]): [number, number] => [lat * side, h]);
    const [a, b] = [st.s - PLATFORM_HALF, st.s + PLATFORM_HALF];
    sweep(group, frame, a, b, 5, across([[1.72, -0.75], [1.72, y], [8, y], [8, -0.75]]), paving, true);
    sweep(group, frame, a, b, 5, across([[2.3, y + 0.015], [2.5, y + 0.015]]), line);
    if (st.village) sweep(group, frame, st.s - 32, st.s + 32, 4, across([[8, -0.6], [24, -0.6]]), paving);

    const lamps: THREE.Matrix4[] = [];
    const benches: THREE.Matrix4[] = [];
    for (let s = -77.5; s <= 77.5; s += 15.5) lamps.push(facingTrack(st.line, st.s + s, 7.8 * side, y));
    for (let s = -75; s <= 75; s += 25) benches.push(facingTrack(st.line, st.s + s, 7.1 * side, y));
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

    const [ground, ink] = LOOK[st.country].sign;
    const sign = signTexture(st.name, ground, ink);
    const posts: THREE.BufferGeometry[] = [];
    const faces: THREE.BufferGeometry[] = [];
    for (const z of [-2.4, 2.4]) posts.push(new THREE.BoxGeometry(0.06, 3.3, 0.1).translate(0, 1.65, z));
    for (const turn of [1, -1]) faces.push(new THREE.PlaneGeometry(5.4, 0.85).rotateY((turn * Math.PI) / 2).translate(turn * 0.04, 2.9, 0));
    for (const ds of [-62, -20, 20, 62]) {
      for (const [parts, material] of [[posts, METAL], [faces, sign]] as const) {
        const mesh = new THREE.Mesh(mergeGeometries(parts), material);
        mesh.applyMatrix4(facingTrack(st.line, st.s + ds, 6.2 * side, y));
        group.add(mesh);
      }
    }
    if (!st.village) buildCityStation(group, st, sign);
    else {
      const front = frontOf(st);
      buildFront(group, front, sign, facingTrack(st.line, st.s, 29 * side, 0), [-15, 15].flatMap((z) => flag(st.country, 10.5, -0.6, z * 1.9)));
      buildCanopy(group, st, [3.2, 8], front.cover, st.sbahn ? 60 : 26);
      furnish(group, st, [1.72, 8], 1);
    }
  }
}

/** Switching yard in Wien. Returns a function that shows which track the switches are set to. */
export function buildYard(group: THREE.Group) {
  const { junction, length, tracks } = YARDS[-1];
  const route = (u: number) => routeFrame(-1, u);
  const outer = tracks[tracks.length - 1];
  sweep(group, route, junction - length - 6, junction - 40, 8, [[-outer - 5, -0.62], [-3, -0.62]], mat('#8f887d', 1));

  const lamps = tracks.map((offset, i) => {
    const at = trackMatrix(yardFrame(-1, i, ladderAt(offset + 5) + 6), 2.5, -0.6);
    scatter(group, [
      part(new THREE.BoxGeometry(0.14, 6.6, 0.14), '#59636c', 0, 3.3),
      part(new THREE.BoxGeometry(0.7, 1.1, 0.3), '#1d2023', 0, 5, 0.1),
    ], [at]);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.56).translate(0, 6.3, 0.12), signTexture(`Track ${i + 1}`));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10).translate(0, 5, 0.28), new THREE.MeshBasicMaterial());
    for (const mesh of [board, lamp]) {
      mesh.applyMatrix4(at);
      group.add(mesh);
    }
    return lamp;
  });

  const towers: THREE.Matrix4[] = [];
  for (let d = 130; d < length; d += 120) towers.push(trackMatrix(route(junction - d), -outer - 4, -0.7));
  scatter(group, [
    part(new THREE.CylinderGeometry(0.2, 0.4, 24, 8), '#7c858d', 0, 12),
    part(new THREE.BoxGeometry(1, 0.5, 5), '#4d5157', -0.4, 24),
    ...[-1.8, -0.6, 0.6, 1.8].map((z) => part(new THREE.BoxGeometry(0.2, 0.7, 0.9), '#fff6d8', -0.95, 23.9, z)),
  ], towers);

  // Crane over the container tracks
  const crane = trackMatrix(route(junction - 520), -18.5, -0.6);
  scatter(group, [
    ...[-5, 5].flatMap((x) => [-4, 4].map((z) => part(new THREE.BoxGeometry(0.6, 11, 0.6), '#e0a21c', x, 5.5, z))),
    ...[-4, 4].map((z) => part(new THREE.BoxGeometry(17, 1, 0.8), '#e0a21c', 0, 11.2, z)),
    ...[-5, 5].map((x) => part(new THREE.BoxGeometry(0.6, 0.6, 8), '#e0a21c', x, 1.1, 0)),
    part(new THREE.BoxGeometry(2.4, 1, 9), '#4d5157', 2.5, 12.2),
    part(new THREE.BoxGeometry(1.8, 1.8, 1.8), '#33495c', 5, 9.4, 5.2),
    ...[-0.8, 0.8].map((z) => part(new THREE.BoxGeometry(0.08, 4.4, 0.08), '#222222', 2.5, 9.2, z)),
    part(new THREE.BoxGeometry(2.44, 0.3, 6), '#d3122a', 2.5, 7),
  ], [crane]);

  // Signal box
  scatter(group, [
    part(new THREE.BoxGeometry(5, 7, 9), '#efc760', 0, 3.5),
    part(new THREE.BoxGeometry(6.4, 3, 11), WINDOW, 0, 8.4),
    part(new THREE.BoxGeometry(7.4, 0.5, 12), '#6d4b3a', 0, 10.1),
    part(new THREE.BoxGeometry(6.6, 0.4, 11.2), '#f1e6cf', 0, 7),
  ], [trackMatrix(route(junction - 60), -26, -0.7)]);

  return (track: number) => lamps.forEach((lamp, i) => lamp.material.color.set(i === track ? '#2dff6a' : '#ff2a1a'));
}
