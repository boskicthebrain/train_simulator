import * as THREE from 'three';
import { carLayout } from './cars';
import { LAMP, STEEL, box, paint, solid } from './parts';
import { buildPerson } from './people';
import type { Kind, Train } from './trains';

const FLOOR = 1.15;

export interface CarInside {
  group: THREE.Group;
  eye: THREE.Vector3;
  /** Shows this many seated travellers. */
  seat: (count: number) => void;
}

export function buildCarInside(t: Train, kind: Kind, last: boolean): CarInside {
  const group = new THREE.Group();
  const { from, to, doors, windows } = carLayout(t, kind, last);
  const length = to - from;
  const middle = (from + to) / 2;
  const wall = paint(t.old ? '#b98a55' : '#e9e6df', 0.7);
  const trim = paint(t.old ? '#7a5230' : '#c3c7ca', 0.6);
  const seatPaint = paint(t.seat, 0.95);

  box(group, paint(t.old ? '#6b5138' : '#5d646b', 0.95), [2.8, 0.06, length], [0, FLOOR - 0.03, middle]);
  box(group, paint(t.old ? '#8f3b32' : '#7a828a', 0.95), [0.6, 0.02, length], [0, FLOOR + 0.01, middle]);
  box(group, paint('#f4f2ec', 0.9), [2.3, 0.06, length], [0, 3.62, middle]);
  for (const x of [-0.42, 0.42]) box(group, LAMP, [0.12, 0.03, length - 1], [x, 3.575, middle]);

  const holes = [...windows, ...doors.map((z): [number, number] => [z - 0.72, z + 0.72])].sort((a, b) => a[0] - b[0]);
  for (const side of [-1, 1]) {
    const x = side * 1.38;
    const piece = (z0: number, z1: number, y0: number, y1: number, material = wall) => {
      if (z1 - z0 > 0.01) box(group, material, [0.07, y1 - y0, z1 - z0], [x, (y0 + y1) / 2, (z0 + z1) / 2]);
    };
    const slope = box(group, wall, [0.5, 0.05, length], [side * 1.24, 3.46, middle]);
    slope.rotation.z = -side * 0.75;
    piece(from, to, 3.2, 3.36);
    let z = from;
    for (const [a, b] of holes) {
      const isDoor = doors.some((d) => d > a && d < b);
      piece(z, a, FLOOR, 3.2);
      if (!isDoor) {
        piece(a, b, FLOOR, 1.98);
        piece(a, b, 2.95, 3.2);
        box(group, trim, [0.12, 0.04, b - a], [side * 1.33, 2.0, (a + b) / 2]);
      }
      z = b;
    }
    piece(z, to, FLOOR, 3.2);
    box(group, STEEL, [0.34, 0.03, doors[1] - doors[0] - 2.6], [side * 1.14, 3.08, (doors[0] + doors[1]) / 2]);
  }
  for (const z of [from, to]) {
    box(group, wall, [2.8, 2.5, 0.08], [0, 2.4, z]);
    box(group, paint('#39414a', 0.3), [0.85, 2.0, 0.12], [0, FLOOR + 1.0, z]);
  }
  for (const d of doors) for (const x of [-0.75, 0.75]) box(group, paint('#ffd23a', 0.4), [0.04, 2.4, 0.04], [x, 2.35, d + (d > 0 ? -0.85 : 0.85)]);

  const [start, end] = [doors[0] + 1.75, doors[1] - 1.5];
  const rows = Math.floor((end - start) / 1.02);
  const places: THREE.Vector3[] = [];
  for (let r = 0; r <= rows; r++) {
    for (const x of [-1.06, -0.58, 0.58, 1.06]) places.push(new THREE.Vector3(x, FLOOR, start + r * 1.02));
  }
  const parts: [THREE.BufferGeometry, THREE.Material][] = [
    [new THREE.BoxGeometry(0.44, 0.14, 0.46).translate(0, 0.42, 0), seatPaint],
    [new THREE.BoxGeometry(0.44, 0.74, 0.1).rotateX(-0.12).translate(0, 0.82, -0.27), seatPaint],
    [new THREE.BoxGeometry(0.3, 0.17, 0.09).translate(0, 1.24, -0.32), t.old ? trim : paint('#f0f0ec', 0.9)],
    [new THREE.BoxGeometry(0.34, 0.36, 0.3).translate(0, 0.18, -0.05), trim],
  ];
  for (const [geometry, material] of parts) {
    const mesh = new THREE.InstancedMesh(geometry, material, places.length);
    places.forEach((p, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  // Travellers sit in front of the camera, but not right in its view.
  const eye = new THREE.Vector3(0.62, FLOOR + 1.42, start + 0.9);
  const free = places.filter((p) => p.z > eye.z + (p.x > 0 ? 3.5 : 0.8));
  const guests = Array.from({ length: 12 }, (_, i) => {
    const { group: guest, legs } = buildPerson(i * 7 + 1);
    const seat = free[(i * 11 + 3) % free.length];
    for (const leg of legs) leg.rotation.x = -Math.PI / 2;
    guest.position.set(seat.x, FLOOR + 0.52 - 0.8 * guest.scale.y, seat.z - 0.05);
    guest.visible = false;
    group.add(guest);
    return guest;
  });
  return { group, eye, seat: (count) => guests.forEach((g, i) => { g.visible = i < count; }) };
}

export interface CabInside {
  group: THREE.Group;
  eye: THREE.Vector3;
  update: (kmh: number, lever: number) => void;
}

/** Driver's cab around the eye position `at`. */
export function buildCab(t: Train, at: THREE.Vector3): CabInside {
  const group = new THREE.Group();
  const steam = t.engine === 'steam';
  const old = t.old;
  const panel = paint(steam ? '#26282b' : old ? '#3c5a45' : '#d7dadc', 0.7);
  const dark = paint(old ? '#4d3622' : '#2b3036', 0.75);
  const add = (material: THREE.Material, size: number[], pos: number[]) =>
    box(group, material, size, [at.x + pos[0], at.y + pos[1], at.z + pos[2]]);

  add(dark, [2.7, 0.06, 2.8], [0, -1.35, 0]);
  add(panel, [2.7, 0.06, 2.9], [0, 0.86, 0]);
  add(panel, [2.7, 2.3, 0.06], [0, -0.25, -1.35]);
  for (const x of [-1.33, 1.33]) {
    add(panel, [0.06, 1.0, 2.7], [x, -0.85, 0]);
    add(panel, [0.06, 0.24, 2.7], [x, 0.74, 0]);
    for (const z of [-0.95, 1.15]) add(panel, [0.06, 1.1, z < 0 ? 0.8 : 0.34], [x, 0.15, z]);
  }

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const dial = new THREE.Mesh(new THREE.CircleGeometry(steam ? 0.15 : 0.19, 32), new THREE.MeshBasicMaterial({ map }));

  let eye: THREE.Vector3;
  let lever: THREE.Object3D;
  if (steam) {
    // Boiler end with fire door in the middle, small windows on both sides of it.
    solid(group, new THREE.CylinderGeometry(0.88, 0.88, 0.2, 28).rotateX(Math.PI / 2).translate(at.x, at.y - 0.35, at.z + 1.2), dark);
    const fire = new THREE.MeshBasicMaterial({ color: '#ff8a2a' });
    add(fire, [0.42, 0.3, 0.04], [0, -0.75, 1.09]);
    for (const x of [-0.24, 0.24]) add(STEEL, [0.05, 0.4, 0.06], [x, -0.75, 1.08]);
    for (const [x, y] of [[-0.4, -0.05], [-0.1, 0.15], [0.2, 0.18]]) {
      solid(group, new THREE.CylinderGeometry(0.09, 0.09, 0.06, 20).rotateX(Math.PI / 2).translate(at.x + x, at.y + y, at.z + 1.08), paint('#c99a45', 0.3, 0.8));
    }
    for (const x of [-1, 1]) {
      add(panel, [0.36, 0.16, 0.08], [x * 1.12, 0.78, 1.3]);
      add(panel, [0.4, 1.15, 0.08], [x * 1.12, -0.8, 1.3]);
      add(panel, [0.1, 1.3, 0.08], [x * 0.88, 0.2, 1.3]);
    }
    add(panel, [1.8, 0.4, 0.08], [0, 0.68, 1.3]);
    dial.position.set(at.x + 0.52, at.y - 0.12, at.z + 0.94);
    lever = add(paint(t.stripe), [0.05, 0.5, 0.05], [0.55, -0.5, 0.95]);
    eye = new THREE.Vector3(at.x + 0.98, at.y + 0.28, at.z + 0.05);
  } else {
    for (const x of [-1.24, 1.24]) {
      const pillar = add(panel, [0.16, 1.35, 0.12], [x, 0.18, 1.28]);
      pillar.rotation.x = old ? 0 : -0.45;
    }
    if (old) for (const x of [-0.43, 0.43]) add(panel, [0.1, 1.3, 0.1], [x, 0.18, 1.45]);
    add(panel, [2.7, 0.2, 0.5], [0, 0.78, 1.15]);
    add(dark, [2.6, 0.07, 0.75], [0, -0.52, 1.12]).rotation.x = -0.12;
    add(panel, [2.6, 0.85, 0.08], [0, -0.95, 0.85]);
    add(dark, [2.6, 0.24, 0.1], [0, -0.4, 1.42]);
    const slope = add(dark, [1.7, 0.42, 0.05], [0.45, -0.36, 1.3]);
    slope.rotation.x = 0.55;
    const screen = new THREE.MeshBasicMaterial({ color: '#123a5a' });
    const lines = new THREE.MeshBasicMaterial({ color: '#7fd0ff' });
    if (!old) {
      for (const x of [-0.05, 0.95]) {
        box(slope, screen, [0.4, 0.28, 0.02], [x - 0.45, 0, -0.03]);
        for (const y of [-0.07, 0, 0.07]) box(slope, lines, [0.28, 0.015, 0.01], [x - 0.45, y, -0.045]);
      }
    }
    for (let i = 0; i < 7; i++) {
      const color = ['#e33', '#3c6', '#fc3', '#eee'][i % 4];
      add(new THREE.MeshBasicMaterial({ color }), [0.05, 0.03, 0.05], [-1.0 + i * 0.13, -0.46, 0.95]);
    }
    dial.position.set(at.x + 0.45, at.y - 0.34, at.z + 1.24);
    lever = add(paint('#c4121f', 0.4), [0.06, 0.26, 0.06], [1.05, -0.36, 0.92]);
    eye = new THREE.Vector3(at.x + 0.45, at.y + 0.12, at.z + 0.12);
  }
  dial.lookAt(eye);
  group.add(dial);

  const update = (kmh: number, throttle: number) => {
    lever.rotation.x = throttle * 0.6;
    c.fillStyle = old ? '#f6efdc' : '#0e1418';
    c.fillRect(0, 0, 256, 256);
    const ink = old ? '#222' : '#fff';
    const angle = (v: number) => Math.PI * (0.75 + (1.5 * v) / t.max);
    c.strokeStyle = c.fillStyle = ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 20px Helvetica, Arial, sans-serif';
    for (let i = 0; i <= 10; i++) {
      const a = angle((t.max * i) / 10);
      c.lineWidth = i % 2 ? 3 : 6;
      c.beginPath();
      c.moveTo(128 + Math.cos(a) * 118, 128 + Math.sin(a) * 118);
      c.lineTo(128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102);
      c.stroke();
      if (i % 2 === 0) c.fillText(`${(t.max * i) / 10}`, 128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80);
    }
    c.font = 'bold 44px Helvetica, Arial, sans-serif';
    c.fillText(`${Math.round(kmh)}`, 128, 200);
    c.strokeStyle = '#e8232f';
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(128, 128);
    c.lineTo(128 + Math.cos(angle(kmh)) * 96, 128 + Math.sin(angle(kmh)) * 96);
    c.stroke();
    map.needsUpdate = true;
  };
  return { group, eye, update };
}
