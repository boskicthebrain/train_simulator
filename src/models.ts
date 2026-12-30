import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DOOR_INSET, PITCH, type Kind } from './sim';

export type Skin = 'sbb' | 'obb';

const SKINS = {
  sbb: {
    loco: '#dc0018', locoLow: '#dc0018', locoSkirt: '#3b3f45', body: '#f1f1ee', band: '#23272e', stripe: '#dc0018',
    skirt: '#8b9097', door: '#dc0018', roof: '#9aa0a6', text: '#23272e', brand: 'SBB CFF FFS',
    bistro: 'Restaurant', box: '#1d4f91', boxText: 'SBB CARGO',
  },
  obb: {
    loco: '#d3122a', locoLow: '#7a1526', locoSkirt: '#2c2e33', body: '#7a1526', band: '#26282d', stripe: '#d3122a',
    skirt: '#4b1019', door: '#d3122a', roof: '#6d7177', text: '#ffffff', brand: 'ÖBB',
    bistro: 'Bordrestaurant', box: '#d3122a', boxText: 'RAIL CARGO',
  },
} as const;
type Livery = (typeof SKINS)[Skin];

const paint = (color: THREE.ColorRepresentation, roughness = 0.45, metalness = 0.1) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

const DARK = paint('#25272b', 0.8);
const STEEL = paint('#8f959c', 0.35, 0.8);
const GLASS = new THREE.MeshStandardMaterial({ color: '#1b2a38', roughness: 0.06, metalness: 0.85 });
const LAMP = new THREE.MeshBasicMaterial({ color: '#fff6d8' });
const RED_LAMP = new THREE.MeshBasicMaterial({ color: '#ff2a1a' });

export interface Model {
  group: THREE.Group;
  bogies: THREE.Object3D[];
  bogieOffset: number;
  doors: { mesh: THREE.Object3D; z: number; sign: number }[];
}

function box(parent: THREE.Object3D, mat: THREE.Material | THREE.Material[], size: number[], pos: number[]) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const wheelGeometry = (() => {
  const parts: THREE.BufferGeometry[] = [];
  for (const z of [-1.25, 1.25]) {
    for (const x of [-0.75, 0.75]) {
      parts.push(new THREE.CylinderGeometry(0.46, 0.46, 0.13, 20).rotateZ(Math.PI / 2).translate(x, 0.46, z));
    }
    parts.push(new THREE.CylinderGeometry(0.08, 0.08, 1.5, 8).rotateZ(Math.PI / 2).translate(0, 0.46, z));
  }
  return mergeGeometries(parts);
})();

function addBogies(group: THREE.Group, offset: number) {
  return [offset, -offset].map((z) => {
    const bogie = new THREE.Group();
    const wheels = new THREE.Mesh(wheelGeometry, STEEL);
    wheels.castShadow = true;
    bogie.add(wheels);
    for (const x of [-0.95, 0.95]) box(bogie, DARK, [0.14, 0.32, 3.3], [x, 0.58, 0]);
    box(bogie, DARK, [1.8, 0.25, 0.8], [0, 0.72, 0]);
    bogie.position.z = z;
    group.add(bogie);
    return bogie;
  });
}

function addCouplings(group: THREE.Group, half: number) {
  for (const end of [-1, 1]) {
    box(group, DARK, [0.28, 0.28, 0.8], [0, 0.95, end * (half + 0.15)]);
    for (const x of [-0.85, 0.85]) box(group, STEEL, [0.4, 0.3, 0.3], [x, 1.02, end * (half + 0.15)]);
  }
}

/** Side panel textures are drawn in metres: x along the car, y upwards from the rail. */
function sideTexture(length: number, y0: number, y1: number, draw: (c: CanvasRenderingContext2D) => void) {
  const w = 2048;
  const h = 256;
  return canvasTexture(w, h, (c) => {
    c.setTransform(w / length, 0, 0, -h / (y1 - y0), w / 2, (h * y1) / (y1 - y0));
    draw(c);
  });
}

function label(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, font = 'bold') {
  c.save();
  c.translate(x, y);
  c.scale(0.01, -0.01);
  c.font = `${font} ${size * 100}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(text, 0, 0);
  c.restore();
}

function buildCoach(kind: 'coach' | 'bistro', skin: Livery): Model {
  const group = new THREE.Group();
  const length = PITCH[kind] - 0.8;
  const half = length / 2;
  const doorZ = PITCH[kind] / 2 - DOOR_INSET;

  const section = new THREE.Shape();
  section.moveTo(-1.42, 0.95);
  section.lineTo(-1.42, 3.3);
  section.bezierCurveTo(-1.4, 3.75, -1.0, 4.0, 0, 4.02);
  section.bezierCurveTo(1.0, 4.0, 1.4, 3.75, 1.42, 3.3);
  section.lineTo(1.42, 0.95);
  const shell = new THREE.Mesh(
    new THREE.ExtrudeGeometry(section, { depth: length, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -half),
    [paint(skin.body), paint(skin.roof, 0.6)],
  );
  shell.castShadow = shell.receiveShadow = true;
  group.add(shell);

  const windowFrom = -doorZ + 1.7;
  const windowTo = doorZ - 1.7;
  const count = 7;
  const pitch = (windowTo - windowFrom) / count;
  const side = sideTexture(length, 0.95, 3.35, (c) => {
    c.fillStyle = skin.body;
    c.fillRect(-half, 0.9, length, 2.5);
    c.fillStyle = skin.skirt;
    c.fillRect(-half, 0.9, length, 0.28);
    c.fillStyle = skin.stripe;
    c.fillRect(-half, 3.12, length, 0.25);
    c.fillStyle = skin.band;
    c.fillRect(windowFrom - 0.25, 1.95, windowTo - windowFrom + 0.5, 1.05);
    for (const z of [-doorZ, doorZ]) {
      const light = c.createLinearGradient(0, 1.1, 0, 3.2);
      light.addColorStop(0, '#6b5a45');
      light.addColorStop(0.15, '#d8c39a');
      light.addColorStop(1, '#fff0cc');
      c.fillStyle = light;
      c.fillRect(z - 0.72, 1.08, 1.44, 2.1);
    }
    label(c, skin.brand, 0, 1.57, 0.42, skin.text);
    label(c, kind === 'bistro' ? skin.bistro : '2', 5.6, 1.57, 0.36, skin.text);
    if (kind === 'coach') label(c, '2', -5.6, 1.57, 0.36, skin.text);
    else label(c, '☕', -5.6, 1.57, 0.5, skin.text);
  });
  const sideMaterial = new THREE.MeshStandardMaterial({ map: side, roughness: 0.4, metalness: 0.1 });
  const panes: THREE.BufferGeometry[] = [];
  const doors: Model['doors'] = [];
  for (const x of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(length, 2.4), sideMaterial);
    panel.rotation.y = (x * Math.PI) / 2;
    panel.position.set(x * 1.43, 2.15, 0);
    panel.receiveShadow = true;
    group.add(panel);
    for (let i = 0; i < count; i++) {
      panes.push(new THREE.BoxGeometry(0.03, 0.85, pitch - 0.3).translate(x * 1.435, 2.48, windowFrom + pitch * (i + 0.5)));
    }
    for (const z of [-doorZ, doorZ]) {
      for (const sign of [-1, 1]) {
        const leaf = box(group, paint(skin.door), [0.06, 2.1, 0.72], [x * 1.47, 2.13, z + sign * 0.36]);
        box(leaf, GLASS, [0.08, 0.95, 0.42], [0, 0.35, 0]);
        if (x === -1) doors.push({ mesh: leaf, z: z + sign * 0.36, sign });
      }
    }
  }
  group.add(new THREE.Mesh(mergeGeometries(panes), GLASS));

  for (const end of [-1, 1]) {
    box(group, DARK, [1.5, 2.3, 0.5], [0, 2.2, end * (half + 0.15)]);
    for (const x of [-1.1, 1.1]) box(group, RED_LAMP, [0.16, 0.16, 0.04], [x, 1.4, end * (half + 0.01)]);
  }
  box(group, DARK, [2.3, 0.5, 7], [0, 0.72, 0]);
  for (const z of [-6, 0, 6]) box(group, paint(skin.roof, 0.7), [1.5, 0.22, 2.6], [0, 4.06, z]);
  addCouplings(group, half);
  return { group, bogies: addBogies(group, half - 3.4), bogieOffset: half - 3.4, doors };
}

function buildLoco(skin: Livery, id: Skin): Model {
  const group = new THREE.Group();
  const half = (PITCH.loco - 0.8) / 2;
  const outline: [number, number][] = [
    [half - 0.25, 0.85], [half, 1.25], [half, 2.1], [half - 0.95, 3.5], [half - 1.7, 3.95],
  ];
  const shape = new THREE.Shape();
  outline.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)));
  [...outline].reverse().forEach(([z, y]) => shape.lineTo(-z, y));

  const bevel = 0.12;
  const width = 2.9;
  const hull = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, {
      depth: width - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3,
    })
      .translate(0, 0, -width / 2 + bevel)
      .rotateY(-Math.PI / 2),
    paint(skin.loco, 0.35),
  );
  hull.castShadow = hull.receiveShadow = true;
  group.add(hull);

  const texture = sideTexture(half * 2, 0.85, 3.95, (c) => {
    c.fillStyle = skin.loco;
    c.fillRect(-half, 0.8, half * 2, 3.3);
    c.fillStyle = skin.locoLow;
    c.fillRect(-half, 0.8, half * 2, 1.0);
    c.fillStyle = skin.locoSkirt;
    c.fillRect(-half, 0.8, half * 2, 0.35);
    c.fillStyle = '#5b6068';
    for (const x of [-5.4, -4.1, 4.1, 5.4]) {
      c.fillRect(x - 0.55, 2.75, 1.1, 0.7);
      c.fillStyle = '#33373d';
      for (let y = 2.8; y < 3.4; y += 0.13) c.fillRect(x - 0.5, y, 1, 0.05);
      c.fillStyle = '#5b6068';
    }
    c.fillStyle = '#16202a';
    for (const x of [-7.35, 7.35]) c.fillRect(x - 0.4, 2.4, 0.8, 0.85);
    label(c, skin.brand, 0, 2.35, id === 'sbb' ? 0.95 : 1.45, '#ffffff');
    label(c, id === 'sbb' ? 'Re 460' : '1116 Taurus', 0, 1.42, 0.3, '#ffffff', 'normal');
  });
  const sideGeometry = new THREE.ShapeGeometry(shape);
  const pos = sideGeometry.getAttribute('position');
  const uv = sideGeometry.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + half) / (2 * half), (pos.getY(i) - 0.85) / 3.1);
  for (const x of [-1, 1]) {
    const panel = new THREE.Mesh(sideGeometry, new THREE.MeshStandardMaterial({ map: texture, roughness: 0.35, metalness: 0.1 }));
    panel.scale.set(0.985, 1, 1);
    panel.rotation.y = (x * Math.PI) / 2;
    panel.position.x = x * (width / 2 + 0.01);
    panel.receiveShadow = true;
    group.add(panel);
  }

  const badge = canvasTexture(256, 96, (c) => {
    c.fillStyle = skin.locoLow;
    c.fillRect(0, 0, 256, 96);
    c.font = 'bold 72px "Helvetica Neue", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#fff';
    c.fillText(id === 'sbb' ? 'SBB' : 'ÖBB', 128, 52);
  });
  for (const end of [0, Math.PI]) {
    const nose = new THREE.Group();
    nose.rotation.y = end;
    const screen = box(nose, GLASS, [2.3, 1.25, 0.05], [0, 2.82, half - 0.46]);
    screen.rotation.x = -Math.atan2(0.95, 1.4);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.375), new THREE.MeshStandardMaterial({ map: badge, roughness: 0.4 }));
    sign.position.set(0, 1.72, half + 0.01);
    nose.add(sign);
    for (const x of [-1, 1]) {
      box(nose, LAMP, [0.34, 0.2, 0.05], [x, 1.72, half + 0.01]);
      box(nose, RED_LAMP, [0.16, 0.2, 0.05], [x * 0.7, 1.72, half + 0.01]);
    }
    box(nose, LAMP, [0.3, 0.14, 0.3], [0, 3.56, half - 1.0]);
    box(nose, DARK, [2.5, 0.45, 0.2], [0, 0.6, half - 0.3]);
    group.add(nose);
  }

  box(group, paint('#7d838a', 0.7), [1.9, 0.2, 9], [0, 4.0, 0]);
  for (const z of [-5.6, 5.6]) {
    box(group, DARK, [1.4, 0.12, 1.8], [0, 4.1, z]);
    const up = z < 0;
    const lower = box(group, STEEL, [0.1, 0.1, 1.7], [0, up ? 4.55 : 4.2, z]);
    const upper = box(group, STEEL, [0.08, 0.08, 1.7], [0, up ? 5.15 : 4.28, z]);
    if (up) {
      lower.rotation.x = -0.45;
      upper.rotation.x = 0.4;
    }
    box(group, DARK, [1.7, 0.06, 0.3], [0, up ? 5.5 : 4.36, z - (up ? 0.75 : 0)]);
  }
  box(group, DARK, [2.4, 0.5, 5], [0, 0.65, 0]);
  addCouplings(group, half);
  return { group, bogies: addBogies(group, half - 4), bogieOffset: half - 4, doors: [] };
}

function buildFreight(kind: 'container' | 'timber', skin: Livery): Model {
  const group = new THREE.Group();
  const length = PITCH[kind] - 0.8;
  const half = length / 2;
  box(group, paint('#4d5157', 0.8), [2.6, 0.28, length], [0, 1.1, 0]);
  if (kind === 'container') {
    const material = new THREE.MeshStandardMaterial({
      roughness: 0.6,
      map: canvasTexture(1024, 384, (c) => {
        c.fillStyle = skin.box;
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
        c.fillText(skin.boxText, 512, 200);
      }),
    });
    const plain = paint(skin.box, 0.6);
    for (const z of [-half / 2, half / 2]) {
      box(group, [material, material, plain, plain, plain, plain], [2.44, 2.5, half - 0.3], [0, 2.5, z]);
    }
  } else {
    const bark = paint('#7a5433', 0.95);
    const cut = paint('#d9b27c', 0.9);
    const log = new THREE.CylinderGeometry(0.36, 0.36, half - 0.5, 10).rotateX(Math.PI / 2);
    for (const z of [-half / 2, half / 2]) {
      [3, 2, 3, 2].forEach((n, row) => {
        for (let i = 0; i < n; i++) {
          const mesh = new THREE.Mesh(log, [bark, cut, cut]);
          mesh.position.set((i - (n - 1) / 2) * 0.74, 1.62 + row * 0.62, z + ((i + row) % 2) * 0.12);
          mesh.castShadow = mesh.receiveShadow = true;
          group.add(mesh);
        }
      });
      for (const dz of [-half / 3, half / 3]) {
        for (const x of [-1.22, 1.22]) box(group, STEEL, [0.1, 2.6, 0.14], [x, 2.4, z + dz]);
      }
    }
  }
  addCouplings(group, half);
  return { group, bogies: addBogies(group, half - 2.6), bogieOffset: half - 2.6, doors: [] };
}

export function buildVehicle(kind: Kind, id: Skin): Model {
  const skin = SKINS[id];
  if (kind === 'loco') return buildLoco(skin, id);
  if (kind === 'coach' || kind === 'bistro') return buildCoach(kind, skin);
  return buildFreight(kind, skin);
}

const SHIRTS = ['#d94f3d', '#2f6fb5', '#e8b23a', '#3f9160', '#8a4fa3', '#e07f9b', '#f2f2f2', '#33475b'].map((c) => paint(c, 0.9));
const TROUSERS = ['#2b3444', '#5a4632', '#6d7480'].map((c) => paint(c, 0.9));
const FACES = ['#f3cfae', '#d9a47a', '#8d5a3a'].map((c) => paint(c, 0.8));
const HAIR = ['#2a1c14', '#7b4a22', '#d8b25a', '#9a9a9a'].map((c) => paint(c, 0.9));
const G = {
  leg: new THREE.BoxGeometry(0.17, 0.8, 0.2).translate(0, -0.4, 0),
  body: new THREE.CapsuleGeometry(0.24, 0.42, 4, 10),
  head: new THREE.SphereGeometry(0.17, 12, 10),
  hair: new THREE.SphereGeometry(0.185, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  bag: new THREE.BoxGeometry(0.22, 0.5, 0.36),
};

export function buildPerson(seed: number) {
  const group = new THREE.Group();
  const pick = <T,>(list: T[], salt: number) => list[Math.floor(Math.abs(Math.sin(seed * salt) * 1000)) % list.length];
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };
  const legs = [-0.12, 0.12].map((x) => add(G.leg, pick(TROUSERS, 3.3), x, 0.8));
  add(G.body, pick(SHIRTS, 1.7), 0, 1.1);
  add(G.head, pick(FACES, 5.1), 0, 1.62);
  add(G.hair, pick(HAIR, 7.7), 0, 1.65, -0.02);
  if (seed % 3 === 0) add(G.bag, pick(SHIRTS, 9.1), 0.42, 0.26);
  group.scale.setScalar(seed % 4 === 0 ? 0.72 : 1);
  return { group, legs };
}
