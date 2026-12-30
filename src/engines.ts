import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildCoach, buildFreight } from './cars';
import {
  DARK, GLASS, LAMP, RED_LAMP, STEEL, type Model, addBogies, addCouplings, addPantograph, badge, box, label, paint,
  sideTexture, solid,
} from './parts';
import { type Kind, type Train, isUnit, pitchOf } from './trains';

function buildBoxLoco(t: Train): Model {
  const group = new THREE.Group();
  const exterior = new THREE.Group();
  group.add(exterior);
  const half = (pitchOf(t, 'loco') - 0.8) / 2;
  const outline: [number, number][] = [
    [half - 0.25, 0.85], [half, 1.25], [half, 2.1], [half - 0.95, 3.5], [half - 1.7, 3.95],
  ];
  const shape = new THREE.Shape();
  outline.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)));
  [...outline].reverse().forEach(([z, y]) => shape.lineTo(-z, y));

  const bevel = 0.12;
  const width = 2.9;
  solid(
    exterior,
    new THREE.ExtrudeGeometry(shape, {
      depth: width - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3,
    }).translate(0, 0, -width / 2 + bevel).rotateY(-Math.PI / 2),
    paint(t.loco, 0.35),
  );

  const map = sideTexture(half * 2, 0.85, 3.95, (c) => {
    c.fillStyle = t.loco;
    c.fillRect(-half, 0.8, half * 2, 3.3);
    if (t.stars) {
      c.fillStyle = '#e9edf8';
      for (let i = 0; i < 80; i++) c.fillRect(-half + ((i * 3.717) % (2 * half)), 1.9 + ((i * 1.313) % 1.9), 0.05, 0.05);
    }
    c.fillStyle = t.locoLow;
    c.fillRect(-half, 0.8, half * 2, 1.0);
    c.fillStyle = t.locoSkirt;
    c.fillRect(-half, 0.8, half * 2, 0.35);
    for (const x of [-5.4, -4.1, 4.1, 5.4]) {
      c.fillStyle = '#5b6068';
      c.fillRect(x - 0.55, 2.75, 1.1, 0.7);
      c.fillStyle = '#33373d';
      for (let y = 2.8; y < 3.4; y += 0.13) c.fillRect(x - 0.5, y, 1, 0.05);
    }
    c.fillStyle = '#16202a';
    for (const x of [-7.35, 7.35]) c.fillRect(x - 0.4, 2.4, 0.8, 0.85);
    label(c, t.locoText, 0, 2.35, t.locoTextSize, '#ffffff');
    label(c, t.type, 0, 1.42, 0.3, '#ffffff', 'normal');
  });
  const side = new THREE.ShapeGeometry(shape);
  const pos = side.getAttribute('position');
  const uv = side.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + half) / (2 * half), (pos.getY(i) - 0.85) / 3.1);
  const sideMaterial = new THREE.MeshStandardMaterial({ map, roughness: 0.35, metalness: 0.1 });
  for (const x of [-1, 1]) {
    const panel = solid(exterior, side, sideMaterial);
    panel.castShadow = false;
    panel.scale.set(0.985, 1, 1);
    panel.rotation.y = (x * Math.PI) / 2;
    panel.position.x = x * (width / 2 + 0.01);
  }

  for (const end of [0, Math.PI]) {
    const nose = new THREE.Group();
    nose.rotation.y = end;
    const screen = box(nose, GLASS, [2.3, 1.25, 0.05], [0, 2.82, half - 0.46]);
    screen.rotation.x = -Math.atan2(0.95, 1.4);
    const sign = badge(t.badge, t.locoLow);
    sign.position.set(0, 1.72, half + 0.01);
    nose.add(sign);
    for (const x of [-1, 1]) {
      box(nose, LAMP, [0.34, 0.2, 0.05], [x, 1.72, half + 0.01]);
      box(nose, RED_LAMP, [0.16, 0.2, 0.05], [x * 0.7, 1.72, half + 0.01]);
    }
    box(nose, LAMP, [0.3, 0.14, 0.3], [0, 3.56, half - 1.0]);
    box(nose, DARK, [2.5, 0.45, 0.2], [0, 0.6, half - 0.3]);
    exterior.add(nose);
  }

  box(exterior, paint('#7d838a', 0.7), [1.9, 0.2, 9], [0, 4.0, 0]);
  addPantograph(exterior, -5.6, true);
  addPantograph(exterior, 5.6, false);
  box(group, DARK, [2.4, 0.5, 5], [0, 0.65, 0]);
  addCouplings(group, half);
  const offset = half - 4;
  return {
    group, exterior, doors: [], bogieOffset: offset, bogies: addBogies(group, [offset, -offset]),
    cab: new THREE.Vector3(0, 2.8, half - 2.1),
  };
}

/** Spoked driving wheels with moving side rods. */
function addDrivers(group: THREE.Group, axles: number[], radius: number, color: string) {
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-0.76, 0.76]) {
    parts.push(new THREE.TorusGeometry(radius - 0.07, 0.07, 8, 28).rotateY(Math.PI / 2).translate(x, 0, 0));
    for (let i = 0; i < 6; i++) {
      parts.push(new THREE.BoxGeometry(0.06, 2 * radius - 0.14, 0.07).rotateX((i * Math.PI) / 6).translate(x, 0, 0));
    }
    parts.push(new THREE.BoxGeometry(0.1, 0.34, radius * 0.9).translate(x, -radius * 0.55, 0));
    parts.push(new THREE.CylinderGeometry(0.15, 0.15, 0.16, 12).rotateZ(Math.PI / 2).translate(x, 0, 0));
  }
  const geometry = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
  const material = paint(color, 0.5);
  const wheels = axles.map((z) => {
    const wheel = solid(group, geometry, material);
    wheel.position.set(0, radius, z);
    return wheel;
  });
  const span = axles[axles.length - 1] - axles[0];
  const rods = [-0.92, 0.92].map((x) => box(group, STEEL, [0.07, 0.13, Math.abs(span) + 0.3], [x, radius, 0]));
  const middle = axles[0] + span / 2;
  return (metres: number) => {
    const a = metres / radius;
    for (const w of wheels) w.rotation.x = a;
    for (const rod of rods) rod.position.set(rod.position.x, radius + Math.cos(a) * radius * 0.5, middle + Math.sin(a) * radius * 0.5);
  };
}

function buildCrocodile(t: Train): Model {
  const group = new THREE.Group();
  const exterior = new THREE.Group();
  group.add(exterior);
  const half = (pitchOf(t, 'loco') - 0.8) / 2;
  const green = paint(t.loco, 0.4);
  const black = paint('#1d1f20', 0.7);

  box(exterior, green, [2.85, 2.55, 6.2], [0, 2.4, 0]);
  const roof = solid(exterior, new THREE.CylinderGeometry(2.4, 2.4, 6.7, 24, 1, false, -0.65, 1.3).rotateX(-Math.PI / 2), paint(t.roof, 0.7));
  roof.position.y = 1.72;
  for (const x of [-1.43, 1.43]) {
    for (const z of [-2.3, -0.8, 0.8, 2.3]) box(exterior, GLASS, [0.03, 0.75, 0.95], [x, 3.0, z]);
    for (const y of [1.75, 2.45]) box(exterior, paint(t.stripe), [0.02, 0.04, 6.1], [x, y, 0]);
  }
  for (const z of [-3.11, 3.11]) for (const x of [-0.85, 0, 0.85]) box(exterior, GLASS, [0.62, 0.6, 0.03], [x, 3.2, z]);
  addPantograph(exterior, -1.6, true, 4.2);
  addPantograph(exterior, 1.8, false, 4.2);

  const hood = new THREE.Shape();
  [[3.1, 1.15], [half - 0.7, 1.15], [half - 0.6, 1.9], [half - 1.0, 2.25], [3.1, 2.65]].forEach(([z, y], i) =>
    (i ? hood.lineTo(z, y) : hood.moveTo(z, y)));
  const hoodGeometry = new THREE.ExtrudeGeometry(hood, { depth: 1.8, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 })
    .translate(0, 0, -0.9).rotateY(-Math.PI / 2);
  for (const end of [0, Math.PI]) {
    const part = new THREE.Group();
    part.rotation.y = end;
    solid(part, hoodGeometry, green);
    for (const x of [-1, 1]) {
      for (let z = 3.8; z < half - 1.3; z += 1.15) box(part, black, [0.04, 0.55, 0.8], [x * 0.99, 1.85, z]);
      box(part, LAMP, [0.26, 0.26, 0.08], [x * 0.8, 1.45, half - 0.5]);
      box(part, STEEL, [0.05, 0.6, 5.2], [x * 1.35, 1.5, 6.2]);
    }
    box(part, LAMP, [0.24, 0.24, 0.08], [0, 2.3, half - 0.85]);
    const sign = badge(t.badge, '#8e1b1b');
    sign.scale.setScalar(0.7);
    sign.position.set(0, 1.7, half - 0.5);
    part.add(sign);
    group.add(part);
  }
  box(group, black, [2.7, 0.18, 2 * half - 0.6], [0, 1.1, 0]);
  const front = addDrivers(group, [3.6, 5.3, 7.0], 0.62, '#7d2a22');
  const back = addDrivers(group, [-3.6, -5.3, -7.0], 0.62, '#7d2a22');
  addCouplings(group, half - 0.4);
  return {
    group, exterior, doors: [], bogies: [], bogieOffset: 5.3, cab: new THREE.Vector3(0, 3.1, 1.5),
    spin: (m) => { front(m); back(m); },
  };
}

function buildSteam(t: Train): Model {
  const group = new THREE.Group();
  const exterior = new THREE.Group();
  group.add(exterior);
  const half = (pitchOf(t, 'loco') - 0.8) / 2;
  const black = paint(t.loco, 0.42, 0.35);
  const red = '#b3241c';
  const tube = (r: number, length: number, y: number, z: number, mat = black) =>
    solid(group, new THREE.CylinderGeometry(r, r, length, 28).rotateX(Math.PI / 2).translate(0, y, z), mat);

  tube(0.92, 7.4, 2.75, 5.2);
  tube(0.98, 1.7, 2.75, 9.4, paint('#141517', 0.8));
  tube(0.8, 0.15, 2.75, 10.3);
  for (const z of [2.6, 4.4, 6.2, 8]) tube(0.95, 0.09, 2.75, z, STEEL);
  solid(group, new THREE.CylinderGeometry(0.36, 0.28, 0.9, 18).translate(0, 4.0, 9.4), black);
  for (const z of [4.2, 6.9]) solid(group, new THREE.SphereGeometry(0.42, 18, 12).scale(1, 0.95, 1.1).translate(0, 3.7, z), black);
  for (const x of [-1, 1]) {
    box(group, black, [0.05, 1.3, 2.2], [x * 1.32, 3.0, 9.2]);
    box(group, black, [0.7, 0.08, 9.4], [x * 1.05, 1.75, 5.6]);
    solid(group, new THREE.CylinderGeometry(0.36, 0.36, 1.3, 16).rotateX(Math.PI / 2).translate(x * 1.15, 0.95, 9.3), black);
    box(group, LAMP, [0.3, 0.3, 0.12], [x * 0.95, 1.55, half - 0.35]);
  }
  box(group, LAMP, [0.3, 0.3, 0.12], [0, 3.95, 10.2]);
  box(group, paint(red, 0.6), [2.5, 0.3, 0.3], [0, 1.05, half - 0.25]);
  box(group, black, [1.3, 0.5, 12], [0, 1.2, 4.6]);
  const sign = badge(t.badge, red);
  sign.scale.setScalar(0.7);
  sign.position.set(0, 2.75, 10.4);
  group.add(sign);

  box(exterior, black, [2.8, 1.5, 2.6], [0, 2.3, 0.1]);
  for (const z of [-1.1, 1.3]) for (const x of [-1.3, 1.3]) box(exterior, black, [0.16, 1.1, 0.2], [x, 3.55, z]);
  box(exterior, black, [2.8, 1.1, 0.06], [0, 3.55, 1.38]);
  box(exterior, black, [3.0, 0.12, 3.1], [0, 4.12, 0]);

  box(group, black, [2.7, 1.75, 8.6], [0, 2.25, -6.3]);
  box(group, black, [1.36, 0.8, 8.2], [0, 1.0, -6.3]);
  box(group, paint('#0c0c0d', 1), [2.3, 0.5, 6], [0, 3.2, -5.4]);
  for (let i = 0; i < 26; i++) {
    solid(group, new THREE.DodecahedronGeometry(0.3), paint('#101012', 0.95)).position.set(Math.sin(i * 5.1) * 0.9, 3.45, -5.4 + Math.cos(i * 2.7) * 2.7);
  }
  for (const x of [-1, 1]) {
    const plate = badge(t.locoText, t.loco);
    plate.scale.set(2.2, 2.2, 1);
    plate.rotation.y = (x * Math.PI) / 2;
    plate.position.set(x * 1.36, 2.35, -6.3);
    group.add(plate);
  }
  const drive = addDrivers(group, [1.5, 3.1, 4.7, 6.3, 7.9], 0.7, red);
  const pilot = addDrivers(group, [9.9], 0.42, red);
  const tender = addDrivers(group, [-3.2, -5, -7.6, -9.4], 0.46, red);
  addCouplings(group, half);
  return {
    group, exterior, doors: [], bogies: [], bogieOffset: 7, cab: new THREE.Vector3(0, 3.1, 0.1),
    chimney: new THREE.Vector3(0, 4.5, 9.4),
    spin: (m) => { drive(m); pilot(m); tender(m); },
  };
}

export function buildVehicle(t: Train, kind: Kind, last: boolean): Model {
  if (kind === 'container' || kind === 'timber' || kind === 'tank') return buildFreight(t, kind);
  if (kind !== 'loco' || isUnit(t)) return buildCoach(t, kind, last);
  if (t.engine === 'crocodile') return buildCrocodile(t);
  return t.engine === 'steam' ? buildSteam(t) : buildBoxLoco(t);
}
