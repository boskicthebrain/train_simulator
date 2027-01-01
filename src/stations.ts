import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  METAL, PLATFORM_Y, facingTrack, gable, mat, part, scatter, signTexture, sweep, trackMatrix,
} from './shapes';
import { type Country, PLATFORM_HALF, STATIONS, YARDS, type Station, ladderAt, routeFrame, yardFrame } from './track';

const HALL_HALF = 70;
const HALL_WIDTH = 23.6;
const HALL_WALL = 10;
const HALL_RISE = 10;
const WINDOW = '#33495c';

const LOOK = {
  SBB: { sign: ['#1b3f94', '#ffffff'], wall: '#e9e4d8', roof: '#8b3f2e', trim: '#6a4a36' },
  ÖBB: { sign: ['#ffffff', '#b3122a'], wall: '#efc760', roof: '#6d4b3a', trim: '#5c6b4a' },
  ČD: { sign: ['#0b3f7d', '#ffffff'], wall: '#f0d5b4', roof: '#a5472e', trim: '#2f6b4a' },
};

/** Station clock, facing +x. */
const clock = (x: number, y: number, z: number, r: number) => [
  part(new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.2, 28).rotateZ(Math.PI / 2), '#2b2f34', x - 0.04, y, z),
  part(new THREE.CylinderGeometry(r, r, 0.2, 28).rotateZ(Math.PI / 2), '#ffffff', x, y, z),
  part(new THREE.BoxGeometry(0.1, r * 0.8, r * 0.12), '#222222', x + 0.12, y + r * 0.35, z),
  part(new THREE.BoxGeometry(0.1, r * 0.12, r * 0.6), '#222222', x + 0.12, y, z + r * 0.25),
  part(new THREE.BoxGeometry(0.1, r * 0.7, r * 0.06).rotateX(0.9), '#d3122a', x + 0.15, y - r * 0.2, z - r * 0.28),
];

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

function buildVillageStation(group: THREE.Group, st: Station, sign: THREE.Material) {
  const { wall, roof, trim } = LOOK[st.country];
  const parts = [
    part(new THREE.BoxGeometry(11, 9, 34), wall, 0, 3.6),
    part(gable(12.4, 4.2, 35.4), roof, 0, 8.1),
    part(new THREE.BoxGeometry(12, 12.5, 9), wall, 0, 5.3),
    part(gable(13.2, 4.6, 10), roof, 0, 11.5),
    ...clock(6.05, 9.7, 0, 1.05),
    ...flag(st.country, 11, -0.6, -12),
    ...flag(st.country, 11, -0.6, 12),
  ];
  for (let z = -14.5; z <= 14.5; z += 4.15) {
    const x = Math.abs(z) < 4.6 ? 6 : 5.5;
    for (const wallX of [x, -x]) {
      parts.push(part(new THREE.BoxGeometry(0.2, 1.9, 1.5), WINDOW, wallX, 5.8, z));
      parts.push(part(new THREE.BoxGeometry(0.2, 2.6, 1.7), x === 6 ? trim : WINDOW, wallX, 2.2, z));
    }
  }
  const at = facingTrack(st.line, st.s, 29 * st.side, 0);
  scatter(group, parts, [at]);
  wallSign(group, sign, at, 6.12, 7.6, 8.4);
}

/** Front building of a city station, facing +x. `d` is its length. */
function palace(st: Station, d: number, h: number) {
  const { wall, roof } = LOOK[st.country];
  const stone = { SBB: '#d8d2c4', ÖBB: '#f1e6cf', ČD: '#e3cfae' }[st.country];
  const parts = [
    part(new THREE.BoxGeometry(14, h, d), stone, 0, h / 2 - 0.8),
    part(new THREE.BoxGeometry(15, 0.8, d + 1), wall, 0, h - 0.6),
    part(new THREE.BoxGeometry(12, 2, d - 3), roof, 0, h + 0.6),
    part(new THREE.BoxGeometry(17, h + 5, 20), stone, 0, h / 2 + 1.7),
    part(new THREE.BoxGeometry(18, 1, 21), wall, 0, h + 4.4),
  ];
  for (const x of [-1, 1]) {
    for (let z = 13; z < d / 2 - 2; z += 5) {
      for (const side of [-1, 1]) {
        parts.push(part(new THREE.BoxGeometry(0.3, h * 0.5, 2.8), WINDOW, x * 7, h * 0.4, z * side));
        parts.push(part(new THREE.CylinderGeometry(1.4, 1.4, 0.3, 16).rotateZ(Math.PI / 2), WINDOW, x * 7, h * 0.65, z * side));
        parts.push(part(new THREE.BoxGeometry(0.6, h, 0.8), wall, x * 7, h / 2 - 0.8, (z + 2.5) * side));
      }
    }
    for (const z of [-6, 0, 6]) {
      parts.push(part(new THREE.BoxGeometry(0.3, 7, 4), WINDOW, x * 8.5, 2.9, z));
      parts.push(part(new THREE.CylinderGeometry(2, 2, 0.3, 20).rotateZ(Math.PI / 2), WINDOW, x * 8.5, 6.4, z));
    }
  }
  parts.push(...clock(8.6, h + 1, 0, 1.9));
  for (const z of [-8, 8]) parts.push(...flag(st.country, 0, h + 4, z));
  return parts;
}

function buildCityStation(group: THREE.Group, st: Station, sign: THREE.Material) {
  const { frame, length } = st.line;
  const paving = mat('#b4b0a8');
  const line = mat('#f4f1e6');
  const y = PLATFORM_Y;
  const { side } = st;
  const across = (points: [number, number][]) => points.map(([lat, h]): [number, number] => [lat * side, h]);
  for (const [a, b] of [[-13.9, -7.7], [16.35, 22.6]]) {
    sweep(group, frame, st.s - PLATFORM_HALF, st.s + PLATFORM_HALF, 5, across([[a, -0.75], [a, y], [b, y], [b, -0.75]]), paving, true);
    sweep(group, frame, st.s - PLATFORM_HALF, st.s + PLATFORM_HALF, 5, across([[a + 0.6, y + 0.015], [a + 0.8, y + 0.015]]), line);
  }

  const arc = Array.from({ length: 17 }, (_, i): [number, number] => {
    const a = Math.PI * (1 - i / 16);
    return [Math.cos(a) * HALL_WIDTH, HALL_WALL + Math.sin(a) * HALL_RISE];
  });
  const glass = new THREE.MeshStandardMaterial({
    color: '#bfe0ee', transparent: true, opacity: 0.22, roughness: 0.1, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false,
  });
  sweep(group, frame, st.s - HALL_HALF, st.s + HALL_HALF, 7, arc, glass);
  const iron = { SBB: '#59707f', ÖBB: '#4f6b5c', ČD: '#7a4a3c' }[st.country];
  const rib = [
    ...arc.slice(1).map(([x, h], i) => {
      const [px, ph] = arc[i];
      return part(new THREE.BoxGeometry(Math.hypot(x - px, h - ph) + 0.2, 0.55, 0.35).rotateZ(Math.atan2(h - ph, x - px)), iron, (x + px) / 2, (h + ph) / 2);
    }),
    ...[-1, 1].flatMap((x) => [
      part(new THREE.BoxGeometry(0.6, HALL_WALL + 0.8, 0.6), iron, x * HALL_WIDTH, HALL_WALL / 2 - 0.4),
      part(new THREE.BoxGeometry(1.2, 1.6, 1.2), '#a59c8c', x * HALL_WIDTH, 0),
    ]),
  ];
  const ribs: THREE.Matrix4[] = [];
  for (let s = -HALL_HALF; s <= HALL_HALF; s += 10) ribs.push(trackMatrix(frame(st.s + s), 0, 0));
  scatter(group, rib, ribs);
  for (const [lat, h] of [arc[0], arc[4], arc[8], arc[12], arc[16]]) {
    sweep(group, frame, st.s - HALL_HALF, st.s + HALL_HALF, 7, [[lat - 0.2, h], [lat + 0.2, h]], mat(iron), true);
  }

  for (const end of [-1, 1]) {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(17, 2.65), sign);
    if (end < 0) board.rotation.y = Math.PI;
    board.position.set(0, 14.4, end * 0.3);
    const holder = new THREE.Group();
    holder.add(board);
    holder.applyMatrix4(trackMatrix(frame(st.s + end * HALL_HALF), 0, 0));
    group.add(holder);
  }

  if (st.terminal) {
    // Across the end of the tracks, looking into the hall.
    const at = trackMatrix(frame(st.terminal < 0 ? -14 : length + 14), 0, 0)
      .multiply(new THREE.Matrix4().makeRotationY((st.terminal * Math.PI) / 2));
    scatter(group, palace(st, 62, 16), [at]);
    wallSign(group, sign, at, 8.75, 13.2, 15);
    const [from, to] = st.terminal < 0 ? [-6, 1] : [length - 1, length + 6];
    sweep(group, frame, from, to, 7, [[-HALL_WIDTH, y], [HALL_WIDTH, y]], paving);
  } else {
    const at = facingTrack(st.line, st.s, 34 * side, 0);
    scatter(group, palace(st, 96, 15), [at]);
    wallSign(group, sign, at, 8.75, 12.2, 15);
  }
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
    if (st.village) buildVillageStation(group, st, sign);
    else buildCityStation(group, st, sign);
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
