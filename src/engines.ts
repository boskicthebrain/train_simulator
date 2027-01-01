import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildCoach, buildFreight } from './cars';
import {
  DARK, GLASS, INSULATOR, LAMP, RED_LAMP, STEEL, type Model, addBogies, addCouplings, addPantograph, addUnderfloor, badge, box, display, label, paint,
  quality, sideTexture, solid,
} from './parts';
import { type Kind, type Train, isUnit, pitchOf } from './trains';

/** Side view of the front of a box locomotive: distance from the end and height. The windscreen is between points 2 and 3. */
const FACES: Record<string, [number, number][]> = {
  taurus: [[0.25, 0.85], [0, 1.25], [0, 2.1], [0.95, 3.5], [1.7, 3.95]],
  vectron: [[0.15, 0.85], [0, 1.15], [0, 2.3], [0.55, 3.55], [1.15, 3.95]],
  classic: [[0.1, 0.85], [0, 1.05], [0, 2.35], [0.3, 3.5], [0.95, 3.95]],
  rounded: [[0.55, 0.85], [0.08, 1.2], [0, 2.1], [0.85, 3.35], [1.9, 3.95]],
  goggles: [[0.05, 0.85], [0, 1.0], [0.42, 2.38], [0.02, 3.42], [0.75, 3.95]],
};

function buildBoxLoco(t: Train): Model {
  const group = new THREE.Group();
  const exterior = new THREE.Group();
  group.add(exterior);
  const half = (pitchOf(t, 'loco') - 0.8) / 2;
  const face = FACES[t.face ?? 'taurus'];
  const outline = face.map(([back, y]): [number, number] => [half - back, y]);
  if (t.face === 'goggles') outline.splice(2, 0, [half, 2.3]);
  const shape = new THREE.Shape();
  outline.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)));
  [...outline].reverse().forEach(([z, y]) => shape.lineTo(-z, y));
  const retro = t.face === 'classic' || t.face === 'goggles';
  const roundLamps = retro || t.face === 'rounded';

  const bevel = 0.12;
  const width = 2.9;
  solid(
    exterior,
    new THREE.ExtrudeGeometry(shape, {
      depth: width - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3,
    }).translate(0, 0, -width / 2 + bevel).rotateY(-Math.PI / 2),
    paint(t.slant && !retro ? t.slant : t.loco, 0.35),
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
    if (t.slant) {
      for (const [x, wide, color] of [[half - 3.4, 9, t.slant], [half - 4.1, 0.35, '#ffffff'], [half - 4.8, 0.35, t.slant]] as const) {
        for (const side of [-1, 1]) {
          c.fillStyle = color;
          c.beginPath();
          c.moveTo(side * x, 0.8);
          c.lineTo(side * (x + wide), 0.8);
          c.lineTo(side * (x + wide + 1.2), 4.1);
          c.lineTo(side * (x + 1.2), 4.1);
          c.fill();
        }
      }
    }
    c.fillStyle = t.locoSkirt;
    c.fillRect(-half, 0.8, half * 2, 0.35);
    if (t.line) {
      c.fillStyle = t.line;
      c.fillRect(-half, 1.72, half * 2, 0.09);
      if (!t.portholes) c.fillRect(-half, 3.5, half * 2, 0.05);
    }
    const middle = half - 3.4;
    if (t.portholes) {
      for (let x = -middle + 0.6; x <= middle - 0.5; x += (2 * middle - 1.2) / 5) {
        for (const [r, color] of [[0.36, t.line ?? '#cfd4d8'], [0.28, '#1b2a38']] as const) {
          c.fillStyle = color;
          c.beginPath();
          c.arc(x, 2.95, r, 0, 7);
          c.fill();
        }
      }
    } else {
      for (const x of [-middle + 0.55, -middle + 1.9, middle - 1.9, middle - 0.55]) {
        c.fillStyle = '#5b6068';
        c.fillRect(x - 0.55, 2.75, 1.1, 0.7);
        c.fillStyle = '#33373d';
        for (let y = 2.8; y < 3.4; y += 0.13) c.fillRect(x - 0.5, y, 1, 0.05);
      }
    }
    for (const side of [-1, 1]) {
      const x = side * (half - 2.05);
      c.fillStyle = 'rgba(0,0,0,0.35)';
      for (const dx of [-0.42, 0.4]) c.fillRect(x + dx - side * 0.95, 1.15, 0.025, 2.2);
      c.fillRect(x - 0.42 - side * 0.95, 3.33, 0.84, 0.025);
      c.fillStyle = '#16202a';
      c.fillRect(x - 0.4, 2.4, 0.8, 0.85);
      c.fillRect(x - 0.25 - side * 0.95, 2.45, 0.5, 0.75);
    }
    // Seams, bolts, hatches and dirt
    c.fillStyle = 'rgba(0,0,0,0.22)';
    for (let x = -middle + 2.6; x < middle - 2.4; x += 1.9) c.fillRect(x, 1.18, 0.014, 2.3);
    c.fillRect(-half, 1.17, half * 2, 0.02);
    c.fillRect(-half, 3.62, half * 2, 0.014);
    for (let x = -half + 0.2; x < half; x += 0.3) for (const y of [1.24, 3.68]) c.fillRect(x, y, 0.03, 0.03);
    for (const x of [-1.6, 1.6]) {
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.lineWidth = 0.018;
      c.strokeRect(x - 0.3, 1.25, 0.6, 0.36);
      c.fillStyle = '#ffd23a';
      c.beginPath();
      c.moveTo(x - 0.1, 1.68);
      c.lineTo(x + 0.1, 1.68);
      c.lineTo(x, 1.86);
      c.fill();
    }
    const dirt = c.createLinearGradient(0, 0.85, 0, 1.8);
    dirt.addColorStop(0, 'rgba(60,48,36,0.42)');
    dirt.addColorStop(1, 'rgba(60,48,36,0)');
    c.fillStyle = dirt;
    c.fillRect(-half, 0.8, half * 2, 1);
    const y = t.portholes ? 2.3 : 2.35;
    label(c, t.locoText, 0, y, t.locoTextSize, '#ffffff');
    label(c, t.type, 0, 1.4, 0.3, '#ffffff', 'normal');
    for (const x of [1.9 - middle, middle - 1.9]) label(c, t.badge, x, 1.4, 0.26, '#ffffff');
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

  const frame = paint(retro ? t.line ?? '#c9cdd1' : '#15191d', 0.5);
  const [[z0, y0], [z1, y1]] = [face[2], face[3]].map(([back, y]) => [half - back, y]);
  const lean = Math.atan2(z0 - z1, y1 - y0);
  const tall = Math.hypot(z1 - z0, y1 - y0);
  for (const end of [0, Math.PI]) {
    const nose = new THREE.Group();
    nose.rotation.y = end;
    const screen = new THREE.Group();
    screen.position.set(0, (y0 + y1) / 2, (z0 + z1) / 2);
    screen.rotation.x = -lean;
    nose.add(screen);
    if (retro) {
      for (const x of [-0.62, 0.62]) {
        box(screen, frame, [1.1, tall * 0.78, 0.04], [x, 0, 0.01]);
        box(screen, GLASS, [0.98, tall * 0.66, 0.05], [x, 0, 0.02]);
      }
    } else {
      box(screen, frame, [2.5, tall * 0.86, 0.04], [0, 0, 0]);
      box(screen, GLASS, [2.3, tall * 0.74, 0.05], [0, 0, 0.02]);
    }
    for (const x of [-0.6, 0.6]) box(screen, DARK, [0.03, tall * 0.55, 0.03], [x, -tall * 0.14, 0.06]).rotation.z = 0.5;

    const sign = badge(t.badge, t.locoLow);
    sign.position.set(0, 1.78, half + 0.015);
    sign.scale.setScalar(0.85);
    nose.add(sign);
    if (t.line) box(nose, paint(t.line, 0.5), [2.6, 0.09, 0.02], [0, 2.12, half + (t.face === 'goggles' ? -0.02 : 0)]);
    if (roundLamps) {
      const lens = new THREE.CylinderGeometry(0.17, 0.17, 0.1, 18).rotateX(Math.PI / 2);
      const rim = new THREE.CylinderGeometry(0.22, 0.22, 0.09, 18).rotateX(Math.PI / 2);
      for (const x of [-1, 1]) {
        solid(nose, rim, STEEL).position.set(x, 1.5, half + 0.02);
        solid(nose, lens, LAMP).position.set(x, 1.5, half + 0.03);
        box(nose, RED_LAMP, [0.14, 0.14, 0.05], [x * 0.68, 1.5, half + 0.02]);
      }
    } else {
      for (const x of [-1, 1]) {
        box(nose, frame, [0.62, 0.3, 0.04], [x * 0.92, 1.72, half + 0.005]);
        box(nose, LAMP, [0.32, 0.18, 0.05], [x * 1.02, 1.72, half + 0.01]);
        box(nose, RED_LAMP, [0.16, 0.18, 0.05], [x * 0.72, 1.72, half + 0.01]);
      }
    }
    box(nose, LAMP, [0.3, 0.14, 0.14], [0, y1 + 0.13, z1 - 0.1]);
    // Display behind the windscreen, sockets for cables, a step across the front and a cover for the coupling
    if (t.shows && !t.freight) {
      const board = display(t.shows.split(' ').slice(0, 2).join(' '), 0.9, 0.2);
      board.position.set(0, tall * 0.3, 0.05);
      screen.add(board);
    }
    for (const x of [-1, 1]) {
      box(nose, DARK, [0.2, 0.24, 0.12], [x * 0.46, 1.36, half + 0.04]);
      box(nose, STEEL, [0.14, 0.04, 0.06], [x * 0.46, 1.5, half + 0.09]);
      box(nose, STEEL, [0.9, 0.035, 0.05], [x * 0.62, face[2][1] - 0.05, half + 0.07]);
      for (const dx of [0.2, 1.04]) box(nose, STEEL, [0.035, 0.05, 0.09], [x * dx, face[2][1] - 0.05, half + 0.03]);
      box(nose, DARK, [0.44, 0.04, 0.2], [x * 1.05, 0.5, half + 0.02]);
    }
    for (let y = 1.02; y < 1.2; y += 0.06) box(nose, DARK, [1.1, 0.025, 0.03], [0, y, half + 0.0]);
    for (const x of [-1.2, 1.2]) {
      box(nose, STEEL, [0.04, 0.6, 0.04], [x, 1.35, half + 0.09]);
      box(nose, STEEL, [0.07, 0.07, 0.12], [x, 1.62, half + 0.04]);
    }
    box(nose, DARK, [2.5, 0.45, 0.2], [0, 0.6, half - 0.3]);
    const plough = box(nose, DARK, [2.4, 0.5, 0.06], [0, 0.42, half - 0.06]);
    plough.rotation.x = 0.35;
    for (const x of [-1, 1]) {
      const z = half - 3;
      box(nose, paint('#e3b53a', 0.4), [0.04, 1.5, 0.04], [x * 1.5, 1.9, z + 0.52]);
      box(nose, paint('#e3b53a', 0.4), [0.04, 1.5, 0.04], [x * 1.5, 1.9, z - 0.52]);
      for (const y of [0.45, 0.75]) box(nose, DARK, [0.25, 0.05, 0.6], [x * 1.4, y, z]);
      box(nose, DARK, [0.16, 0.3, 0.06], [x * 1.52, 2.85, half - 1.35]);
    }
    for (const x of [-0.28, 0.28]) solid(nose, new THREE.CylinderGeometry(0.05, 0.1, 0.36, 10).rotateX(Math.PI / 2), STEEL).position.set(x, 4.08, half - 2);
    exterior.add(nose);
  }

  const roof = paint('#7d838a', 0.7);
  const span = half * 2 - 7.6;
  box(exterior, roof, [1.9, 0.2, span], [0, 4.0, 0]);
  const fans = t.diesel ? 3 : 2;
  for (let i = 0; i < fans; i++) {
    const z = (i - (fans - 1) / 2) * 1.75 + (t.diesel ? -2 : 0);
    solid(exterior, new THREE.CylinderGeometry(0.66, 0.7, 0.16, 24), DARK).position.set(0, 4.16, z);
    for (const a of [0, Math.PI / 2]) box(exterior, STEEL, [1.25, 0.03, 0.06], [0, 4.26, z]).rotation.y = a + 0.4;
  }
  // Louvres along the edge of the roof, hatches and aerials
  const slats: THREE.BufferGeometry[] = [];
  for (let z = -span / 2 + 0.3; z < span / 2 - 0.2; z += 0.26) for (const x of [-1, 1]) slats.push(new THREE.BoxGeometry(0.28, 0.03, 0.14).rotateZ(-x * 0.5).translate(x * 1.06, 4.0, z));
  solid(exterior, mergeGeometries(slats), DARK);
  for (const z of [-span / 2 + 0.8, span / 2 - 0.8]) {
    box(exterior, paint('#8f959c', 0.6), [1.2, 0.08, 0.9], [0, 4.13, z]);
    solid(exterior, new THREE.SphereGeometry(0.13, 12, 8, 0, 7, 0, Math.PI / 2), paint('#f1f1ee', 0.5)).position.set(-0.3, 4.17, z);
    solid(exterior, new THREE.CylinderGeometry(0.012, 0.02, 0.6, 6), DARK).position.set(0.35, 4.4, z);
  }
  let chimney: THREE.Vector3 | undefined;
  if (t.diesel) {
    for (const x of [-0.35, 0.35]) solid(exterior, new THREE.CylinderGeometry(0.15, 0.18, 0.5, 14), DARK).position.set(x, 4.25, 2.6);
    chimney = new THREE.Vector3(0, 4.5, 2.6);
    solid(group, new THREE.CapsuleGeometry(0.42, 2.6, 6, 14).rotateX(Math.PI / 2), paint('#3a3f45', 0.6)).position.set(0, 0.72, 0);
  } else {
    const at = half - 3.8;
    addPantograph(exterior, -at, true);
    addPantograph(exterior, at, false);
    box(exterior, paint('#b06a3a', 0.4, 0.6), [0.05, 0.05, at * 2 - 2], [0.55, 4.42, 0]);
    for (let z = -at + 1.3; z < at - 1; z += 1.6) solid(exterior, new THREE.CylinderGeometry(0.06, 0.09, 0.3, 10), INSULATOR).position.set(0.55, 4.24, z);
  }
  addUnderfloor(group, t.sixAxles ? 1.4 : half - 6);
  addCouplings(group, half);
  const offset = t.sixAxles ? half - 4.2 : half - 4;
  return {
    group, exterior, doors: [], bogieOffset: offset, bogies: addBogies(group, [offset, -offset], t.sixAxles), chimney,
    cab: new THREE.Vector3(0, 2.8, half - 2.1),
  };
}

/** Spoked driving wheels with moving side rods. */
function addDrivers(group: THREE.Group, axles: number[], radius: number, color: string, piston?: number) {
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
  // Connecting rod from the middle wheel to the piston, and the small rod of the valve gear
  const crank = axles[Math.floor(axles.length / 2)];
  const reach = piston === undefined ? 0 : piston - 1.5 - crank;
  const gear = piston === undefined ? [] : [-1, 1].map((x) => ({
    main: box(group, STEEL, [0.07, 0.15, reach], [x * 1.02, radius, 0]),
    head: box(group, STEEL, [0.16, 0.26, 0.34], [x * 1.08, 0.95, 0]),
    bar: box(group, STEEL, [0.06, 0.06, 1.5], [x * 1.08, 0.95, 0]),
    valve: box(group, STEEL, [0.05, 0.07, reach * 0.8], [x * 1.1, 1.35, 0]),
  }));
  return (metres: number) => {
    const a = metres / radius;
    const [py, pz] = [radius + Math.cos(a) * radius * 0.5, crank + Math.sin(a) * radius * 0.5];
    const tilt = Math.asin((0.95 - py) / (reach || 1));
    const hz = pz + Math.cos(tilt) * reach;
    for (const { main, head, bar, valve } of gear) {
      main.position.set(main.position.x, (py + 0.95) / 2, (pz + hz) / 2);
      main.rotation.x = -tilt;
      head.position.z = hz;
      bar.position.z = hz + 0.75;
      valve.position.z = crank + reach * 0.55 + Math.cos(a) * 0.16;
      valve.rotation.x = -0.08 + Math.sin(a) * 0.04;
    }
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
  const modern = !!t.sixAxles;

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
  [[3.1, 1.15], [half - 0.7, 1.15], [half - 0.6, 1.9], [half - 1.0, modern ? 2.5 : 2.25], [3.1, 2.65]].forEach(([z, y], i) =>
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
  for (const end of [-1, 1]) {
    for (const x of [-1, 1]) {
      box(group, STEEL, [0.04, 0.6, 0.04], [x * 1.3, 1.5, end * (half - 0.75)]);
      box(group, STEEL, [0.04, 1.7, 0.04], [x * 1.46, 2.1, end * 3.0]);
      box(group, DARK, [0.3, 0.05, 0.6], [x * 1.3, 0.6, end * 2.9]);
    }
    const plate = badge(t.type, t.loco);
    plate.scale.set(1.6, 1.2, 1);
    plate.rotation.y = (end * Math.PI) / 2;
    plate.position.set(end * 1.435, 2.1, 0);
    exterior.add(plate);
  }
  const studs: THREE.BufferGeometry[] = [];
  for (const x of [-1.44, 1.44]) for (let z = -3; z <= 3; z += 0.2) for (const y of [1.2, 3.58]) studs.push(new THREE.BoxGeometry(0.035, 0.035, 0.035).translate(x, y, z));
  solid(exterior, mergeGeometries(studs), green);
  for (const end of [-1, 1]) for (const x of [-1, 1]) {
    for (let y = 0.6; y < 3.2; y += 0.34) box(group, STEEL, [0.03, 0.03, 0.4], [x * 1.45, y, end * 2.75]);
    for (const dx of [-0.25, 0.25]) box(exterior, DARK, [0.03, 0.4, 0.03], [x * 0.85 + dx, 3.15, end * 3.14]).rotation.z = 0.4;
    solid(group, new THREE.TorusGeometry(0.2, 0.03, 8, 18), STEEL).position.set(x * 0.8, 1.45, end * (half - 0.46));
  }
  const wheels = t.wheels ?? '#7d2a22';
  const front = modern ? undefined : addDrivers(group, [3.6, 5.3, 7.0], 0.62, wheels);
  const back = modern ? undefined : addDrivers(group, [-3.6, -5.3, -7.0], 0.62, wheels);
  addCouplings(group, half - 0.4);
  return {
    group, exterior, doors: [], bogies: modern ? addBogies(group, [5.6, -5.6], true) : [], bogieOffset: 5.3, cab: new THREE.Vector3(0, 3.1, 1.5),
    spin: (m) => { front?.(m); back?.(m); },
  };
}

function buildSteam(t: Train): Model {
  // The engine is built around the size of the big one with a tender. The tank engine moves back to its own middle.
  const outer = new THREE.Group();
  const group = new THREE.Group();
  const exterior = new THREE.Group();
  outer.add(group);
  group.add(exterior);
  const half = 11.3;
  const own = (pitchOf(t, 'loco') - 0.8) / 2;
  const back = half - own;
  group.position.z = -back;
  const black = paint(t.loco, 0.42, 0.35);
  const red = t.wheels ?? '#b3241c';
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
  sign.position.set(0, t.cover ? 1.75 : 2.75, t.cover ? half - 0.05 : 10.4);
  group.add(sign);

  box(exterior, black, [2.8, 1.5, 2.6], [0, 2.3, 0.1]);
  for (const z of [-1.1, 1.3]) for (const x of [-1.3, 1.3]) box(exterior, black, [0.16, 1.1, 0.2], [x, 3.55, z]);
  box(exterior, black, [2.8, 1.1, 0.06], [0, 3.55, 1.38]);
  box(exterior, black, [3.0, 0.12, 3.1], [0, 4.12, 0]);

  // Rivets, cab windows, steps, whistle and lamps with rims
  const rivets: THREE.BufferGeometry[] = [];
  const stud = new THREE.BoxGeometry(0.035, 0.035, 0.035).toNonIndexed();
  for (const z of [1.8, 3.5, 5.3, 7.1, 8.7]) for (let a = -1.9; a <= 1.9; a += 0.2) rivets.push(stud.clone().translate(Math.sin(a) * 0.95, 2.75 + Math.cos(a) * 0.95, z));
  for (const x of [-1.42, 1.42]) for (let z = -1.1; z <= 1.35; z += 0.18) for (const y of [1.65, 2.95]) rivets.push(stud.clone().translate(x, y, z));
  if (!t.tank) for (const x of [-1.36, 1.36]) for (let z = -10.4; z <= -2.2; z += 0.2) for (const y of [1.48, 3.02]) rivets.push(stud.clone().translate(x, y, z));
  solid(group, mergeGeometries(rivets), black);
  for (const x of [-1, 1]) {
    box(exterior, GLASS, [0.03, 0.62, 0.75], [x * 1.3, 3.45, 0.45]);
    box(exterior, STEEL, [0.04, 0.04, 0.9], [x * 1.33, 3.1, 0.45]);
    for (const y of [0.55, 0.95, 1.35]) box(group, black, [0.3, 0.05, 0.55], [x * 1.25, y, -0.75]);
    box(group, STEEL, [0.04, 1.6, 0.04], [x * 1.42, 2.3, -1.25]);
    solid(group, new THREE.TorusGeometry(0.2, 0.035, 8, 20), STEEL).position.set(x * 0.95, 1.55, half - 0.28);
  }
  solid(group, new THREE.TorusGeometry(0.2, 0.035, 8, 20), STEEL).position.set(0, 3.95, 10.27);
  solid(group, new THREE.TorusGeometry(0.36, 0.05, 8, 24).rotateX(Math.PI / 2), STEEL).position.set(0, 4.44, 9.4);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    box(group, STEEL, [0.12, 0.12, 0.08], [Math.cos(a) * 0.72, 2.75 + Math.sin(a) * 0.72, 10.4]);
  }

  // Pipes, handrails, pumps and ladders
  const brass = paint('#c99a45', 0.3, 0.8);
  for (const x of [-1, 1]) {
    solid(group, new THREE.CylinderGeometry(0.03, 0.03, 7.6, 8).rotateX(Math.PI / 2), STEEL).position.set(x * 1.02, 3.05, 5.6);
    solid(group, new THREE.CylinderGeometry(0.05, 0.05, 6.4, 8).rotateX(Math.PI / 2), brass).position.set(x * 0.97, 2.4, 5.4);
    solid(group, new THREE.CylinderGeometry(0.2, 0.2, 1, 12), black).position.set(x * 1.12, 2.35, 7.3);
    solid(group, new THREE.CylinderGeometry(0.24, 0.24, 1.8, 14).rotateX(Math.PI / 2), black).position.set(x * 1.15, 1.45, 3.2);
    box(group, STEEL, [0.05, 0.1, 2.2], [x * 1.2, 0.95, 7.8]);
  }
  solid(group, new THREE.CylinderGeometry(0.07, 0.09, 0.4, 10), brass).position.set(0, 3.95, 2.1);
  solid(group, new THREE.CylinderGeometry(0.62, 0.62, 0.05, 24).rotateX(Math.PI / 2), STEEL).position.set(0, 2.75, 10.36);
  if (t.cover) {
    const cover = paint(t.cover, 0.3, 0.2);
    const white = paint('#f1f1ee', 0.4);
    box(group, cover, [0.9, 0.5, 8.6], [0, 3.72, 5.4]);
    for (const x of [-1, 1]) {
      box(group, cover, [0.06, 1.05, 9.2], [x * 1.42, 1.5, 5.5]);
      box(group, white, [0.07, 0.07, 9.2], [x * 1.43, 1.98, 5.5]);
      box(group, cover, [0.06, 2.1, 2.6], [x * 1.36, 2.95, 9.6]);
      box(group, white, [0.07, 0.07, 2.6], [x * 1.37, 3.3, 9.6]);
    }
    solid(group, new THREE.ConeGeometry(0.98, 0.9, 28).rotateX(Math.PI / 2), cover).position.set(0, 2.75, 10.7);
  }

  if (t.tank) {
    for (const x of [-1, 1]) {
      box(group, black, [0.62, 1.35, 5.4], [x * 1.12, 2.45, 4.3]);
      box(group, STEEL, [0.64, 0.04, 5.4], [x * 1.12, 3.14, 4.3]);
      const plate = badge(t.locoText, t.loco);
      plate.scale.set(1.4, 1.4, 1);
      plate.rotation.y = (x * Math.PI) / 2;
      plate.position.set(x * 1.45, 2.5, 4.3);
      group.add(plate);
    }
    box(group, black, [2.7, 1.7, 1.7], [0, 2.3, -2.1]);
    for (let i = 0; i < 14; i++) {
      solid(group, new THREE.DodecahedronGeometry(0.28), paint('#101012', 0.95)).position.set(Math.sin(i * 5.1) * 0.95, 3.2, -2.1 + Math.cos(i * 2.7) * 0.5);
    }
    box(group, paint(red, 0.6), [2.5, 0.3, 0.3], [0, 1.05, -2.9]);
    const drive = addDrivers(group, [2.6, 4.6, 6.6], 0.72, red, 9.3);
    const small = addDrivers(group, [9.4], 0.44, red);
    const rear = addDrivers(group, [-0.9], 0.44, red);
    addCouplings(outer, own);
    return {
      group: outer, exterior, doors: [], bogies: [], bogieOffset: 4.5, cab: new THREE.Vector3(0, 3.1, 0.1 - back),
      chimney: new THREE.Vector3(0, 4.5, 9.4 - back),
      spin: (m) => { drive(m); small(m); rear(m); },
    };
  }

  box(group, black, [2.7, 1.75, 8.6], [0, 2.25, -6.3]);
  for (const x of [-1, 1]) for (const z of [-10.4, -2.2]) box(group, STEEL, [0.04, 1.5, 0.04], [x * 1.4, 2.3, z]);
  if (t.cover) for (const x of [-1, 1]) box(group, paint('#f1f1ee', 0.4), [0.03, 0.07, 8.6], [x * 1.36, 1.98, -6.3]);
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
  const drive = t.cover ? addDrivers(group, [1.7, 3.7, 5.7, 7.6], 0.86, red) : addDrivers(group, [1.5, 3.1, 4.7, 6.3, 7.9], 0.7, red, 9.3);
  const pilot = addDrivers(group, t.cover ? [9.2, 10.5] : [9.9], 0.42, red);
  const tender = addDrivers(group, [-3.2, -5, -7.6, -9.4], 0.46, red);
  addCouplings(outer, own);
  return {
    group: outer, exterior, doors: [], bogies: [], bogieOffset: 7, cab: new THREE.Vector3(0, 3.1, 0.1),
    chimney: new THREE.Vector3(0, 4.5, 9.4),
    spin: (m) => { drive(m); pilot(m); tender(m); },
  };
}

export function buildVehicle(t: Train, kind: Kind, last: boolean, fine = false): Model {
  quality.fine = fine;
  if (kind !== 'loco' && kind !== 'coach' && kind !== 'bistro') return buildFreight(t, kind);
  if (kind !== 'loco' || isUnit(t)) return buildCoach(t, kind, last);
  if (t.engine === 'crocodile') return buildCrocodile(t);
  return t.engine === 'steam' ? buildSteam(t) : buildBoxLoco(t);
}
