import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const paint = (color: THREE.ColorRepresentation, roughness = 0.45, metalness = 0.1) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

export const DARK = paint('#25272b', 0.8);
export const INSULATOR = paint('#8a4a2a', 0.4);
export const STEEL = paint('#8f959c', 0.35, 0.8);
export const GLASS = new THREE.MeshStandardMaterial({ color: '#1b2a38', roughness: 0.06, metalness: 0.85 });
export const LAMP = new THREE.MeshBasicMaterial({ color: '#fff6d8' });
export const RED_LAMP = new THREE.MeshBasicMaterial({ color: '#ff2a1a' });

export interface Model {
  group: THREE.Group;
  /** Hidden while the camera is inside the vehicle. */
  exterior: THREE.Object3D;
  bogies: THREE.Object3D[];
  bogieOffset: number;
  doors: { mesh: THREE.Object3D; z: number; sign: number; side: number }[];
  /** Driver's eye position. */
  cab?: THREE.Vector3;
  spin?: (metres: number) => void;
  chimney?: THREE.Vector3;
}

export function box(parent: THREE.Object3D, mat: THREE.Material | THREE.Material[], size: number[], pos: number[]) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function solid(parent: THREE.Object3D, geometry: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[]) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** The player's train gets sharper pictures than the many trains around it. */
export const quality = { fine: false };

/** Side panel textures are drawn in metres: x from the panel centre, y upwards from the rail. */
export function sideTexture(length: number, y0: number, y1: number, draw: (c: CanvasRenderingContext2D) => void) {
  const w = quality.fine ? 4096 : 2048;
  const h = quality.fine ? 512 : 256;
  return canvasTexture(w, h, (c) => {
    c.setTransform(w / length, 0, 0, -h / (y1 - y0), w / 2, (h * y1) / (y1 - y0));
    draw(c);
  });
}

export function label(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, font = 'bold') {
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

export function badge(text: string, color: string) {
  const map = canvasTexture(256, 96, (c) => {
    c.fillStyle = color;
    c.fillRect(0, 0, 256, 96);
    c.font = 'bold 72px "Helvetica Neue", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#fff';
    c.fillText(text, 128, 52);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(1, 0.375), new THREE.MeshStandardMaterial({ map, roughness: 0.4 }));
}

const merged = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.clearGroups();
  return flat;
}));
const rod = (r: number, length: number) => new THREE.CylinderGeometry(r, r, length, 10);

const wheelGeometry = (axles: number[]) => merged(axles.flatMap((z) => [
  rod(0.08, 1.5).rotateZ(Math.PI / 2).translate(0, 0.46, z),
  ...[-1, 1].flatMap((x) => [
    new THREE.CylinderGeometry(0.46, 0.46, 0.12, 28).rotateZ(Math.PI / 2).translate(x * 0.76, 0.46, z),
    // Flange on the inside, rim and hub on the outside
    new THREE.CylinderGeometry(0.5, 0.5, 0.04, 28).rotateZ(Math.PI / 2).translate(x * 0.69, 0.46, z),
    new THREE.TorusGeometry(0.4, 0.035, 6, 28).rotateY(Math.PI / 2).translate(x * 0.83, 0.46, z),
    new THREE.CylinderGeometry(0.15, 0.19, 0.12, 14).rotateZ(x * Math.PI / 2).translate(x * 0.86, 0.46, z),
    // Brake discs
    new THREE.CylinderGeometry(0.32, 0.32, 0.05, 20).rotateZ(Math.PI / 2).translate(x * 0.3, 0.46, z),
    // Axle box with its cover
    new THREE.CylinderGeometry(0.14, 0.14, 0.1, 14).rotateZ(Math.PI / 2).translate(x * 1.1, 0.46, z),
    new THREE.CylinderGeometry(0.06, 0.06, 0.13, 6).rotateZ(Math.PI / 2).translate(x * 1.1, 0.46, z),
  ]),
]));
const spring = (r: number, h: number, x: number, y: number, z: number) =>
  Array.from({ length: 5 }, (_, i) => new THREE.TorusGeometry(r, 0.022, 5, 14).rotateX(Math.PI / 2).translate(x, y + (i * h) / 4, z));
/** `half` is half of the distance between the outer axles. */
const frameGeometry = (half: number, axles: number[]) => merged([
  ...[-1, 1].flatMap((x) => [
    // Side frame: low in the middle, raised over the axles
    new THREE.BoxGeometry(0.12, 0.26, half * 1.1).translate(x * 0.97, 0.56, 0),
    ...[-1, 1].flatMap((z) => [
      new THREE.BoxGeometry(0.12, 0.2, 0.7).rotateX(z * 0.42).translate(x * 0.97, 0.68, z * half * 0.66),
      new THREE.BoxGeometry(0.12, 0.18, 0.7).translate(x * 0.97, 0.8, z * (half + 0.06)),
      // Dampers, steps and sand pipes
      rod(0.045, 0.5).rotateX(z * 0.5).translate(x * 1.06, 0.72, z * (half + 0.34)),
      new THREE.BoxGeometry(0.05, 0.5, 0.05).translate(x * 0.8, 0.3, z * (half + 0.58)),
      new THREE.BoxGeometry(0.1, 0.1, 0.24).translate(x * 0.76, 0.14, z * (half + 0.56)),
    ]),
    ...axles.flatMap((z) => [
      new THREE.BoxGeometry(0.16, 0.24, 0.3).translate(x * 1.0, 0.46, z),
      ...[-0.24, 0.24].flatMap((dz) => spring(0.075, 0.2, x * 1.02, 0.5, z + dz)),
      // Brake blocks
      ...[-1, 1].map((k) => new THREE.BoxGeometry(0.1, 0.3, 0.06).translate(x * 0.76, 0.5, z + k * 0.53)),
    ]),
    // Air springs that carry the body, and the long damper against swaying
    new THREE.CylinderGeometry(0.24, 0.24, 0.16, 18).translate(x * 0.92, 0.84, 0), new THREE.TorusGeometry(0.22, 0.05, 8, 18).rotateX(Math.PI / 2).translate(x * 0.92, 0.84, 0),
    rod(0.05, 1).rotateX(Math.PI / 2).translate(x * 1.14, 0.78, 0.1), new THREE.CylinderGeometry(0.075, 0.075, 0.5, 10).rotateX(Math.PI / 2).translate(x * 1.14, 0.78, -0.1),
  ]),
  new THREE.BoxGeometry(1.8, 0.25, 0.7).translate(0, 0.72, 0),
  ...[-1, 1].map((z) => rod(0.06, 1.9).rotateZ(Math.PI / 2).translate(0, 0.8, z * (half + 0.36))),
  ...(axles.length > 2 ? [] : [-0.62, 0.62].map((z) => new THREE.BoxGeometry(0.7, 0.42, 0.5).translate(0, 0.5, z))),
]);
const BOGIES = {
  two: [wheelGeometry([-1.25, 1.25]), frameGeometry(1.25, [-1.25, 1.25])],
  three: [wheelGeometry([-1.75, 0, 1.75]), frameGeometry(1.75, [-1.75, 0, 1.75])],
};

export function addBogies(group: THREE.Group, offsets: number[], threeAxles = false) {
  const [wheels, frame] = threeAxles ? BOGIES.three : BOGIES.two;
  return offsets.map((z) => {
    const bogie = new THREE.Group();
    solid(bogie, wheels, STEEL);
    solid(bogie, frame, DARK);
    bogie.position.z = z;
    group.add(bogie);
    return bogie;
  });
}

const buffers = merged([-0.85, 0.85].flatMap((x) => [
  new THREE.CylinderGeometry(0.13, 0.16, 0.3, 16).rotateX(Math.PI / 2).translate(x, 1.02, -0.06),
  new THREE.CylinderGeometry(0.09, 0.09, 0.24, 14).rotateX(Math.PI / 2).translate(x, 1.02, 0.13),
  new THREE.CylinderGeometry(0.23, 0.2, 0.06, 24).rotateX(Math.PI / 2).translate(x, 1.02, 0.22),
  new THREE.BoxGeometry(0.4, 0.4, 0.05).translate(x, 1.02, -0.19),
  ...[-0.15, 0.15].flatMap((dx) => [-0.15, 0.15].map((dy) => rod(0.025, 0.05).rotateX(Math.PI / 2).translate(x + dx, 1.02 + dy, -0.15))),
]));
const hoses = merged([
  new THREE.BoxGeometry(0.16, 0.22, 0.5).translate(0, 0.98, -0.06),
  new THREE.TorusGeometry(0.09, 0.035, 6, 14, 4).rotateY(Math.PI / 2).translate(0, 0.98, 0.24),
  // Screw coupling that hangs down
  ...[-0.07, 0.07].map((x) => new THREE.BoxGeometry(0.03, 0.34, 0.05).translate(x, 0.78, 0.22)),
  rod(0.035, 0.3).rotateZ(Math.PI / 2).translate(0, 0.62, 0.22), new THREE.TorusGeometry(0.09, 0.025, 6, 14).translate(0, 0.52, 0.22),
  ...[-0.52, -0.34, 0.34, 0.52].map((x) => new THREE.TorusGeometry(0.15, 0.028, 6, 14, Math.PI).rotateX(Math.PI).rotateY(0.9).translate(x, 0.84, 0.12)),
]);
const taps = merged([-0.44, 0.3].flatMap((x) => [new THREE.BoxGeometry(0.05, 0.06, 0.14).translate(x - 0.02, 0.9, 0.04), new THREE.BoxGeometry(0.03, 0.03, 0.16).translate(x + 0.16, 0.92, 0.04)]));
const TAP = paint('#d3122a', 0.5);

/** Buffers, hook and brake hoses. */
export function addCouplings(group: THREE.Object3D, half: number, ends = [-1, 1]) {
  for (const end of ends) {
    for (const [geometry, material] of [[buffers, STEEL], [hoses, DARK], [taps, TAP]] as const) {
      const mesh = solid(group, geometry, material);
      mesh.position.z = end * (half + 0.15);
      if (end < 0) mesh.rotation.y = Math.PI;
    }
  }
}

/** Single-arm pantograph. Its contact strips touch the wire when it is up. */
export function addPantograph(group: THREE.Object3D, z: number, up: boolean, base = 4.1) {
  const steel: THREE.BufferGeometry[] = [];
  const insulators: THREE.BufferGeometry[] = [];
  for (const x of [-0.6, 0.6]) for (const dz of [-0.75, 0.75]) {
    insulators.push(new THREE.CylinderGeometry(0.05, 0.06, 0.24, 10).translate(x, base + 0.02, z + dz));
    for (const y of [-0.06, 0, 0.06]) insulators.push(new THREE.CylinderGeometry(0.1, 0.1, 0.025, 14).translate(x, base + 0.02 + y, z + dz));
  }
  const bar = (from: number[], to: number[], r: number) => {
    const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
    const way = b.clone().sub(a);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize());
    steel.push(rod(r, way.length()).applyQuaternion(turn).translate(...a.add(b).multiplyScalar(0.5).toArray()));
  };
  const y = base + 0.16;
  for (const x of [-0.6, 0.6]) bar([x, y, z - 0.9], [x, y, z + 0.9], 0.045);
  for (const dz of [-0.85, 0.6]) bar([-0.6, y, z + dz], [0.6, y, z + dz], 0.045);
  const top = up ? 5.52 : y + 0.26;
  const knee = up ? y + (top - y) * 0.5 : y + 0.14;
  const end = z - (up ? 0.25 : 0.7);
  bar([0, y, z - 0.75], [0, knee, z + 1.05], 0.07);
  bar([0.16, y + 0.03, z - 0.5], [0.05, knee - 0.06, z + 1.15], 0.025);
  for (const x of [-1, 1]) bar([x * 0.05, knee, z + 1.05], [x * 0.5, top - 0.06, end], 0.032);
  bar([-0.24, (knee + top) / 2, z + (1.05 + end - z) / 2], [0.24, (knee + top) / 2, z + (1.05 + end - z) / 2], 0.022);
  for (const dz of [-0.17, 0.17]) {
    steel.push(new THREE.BoxGeometry(1.15, 0.05, 0.05).translate(0, top, end + dz));
    for (const x of [-1, 1]) bar([x * 0.57, top, end + dz], [x * 0.88, top - 0.2, end + dz], 0.022);
  }
  for (const x of [-0.5, 0.5]) bar([x, top - 0.05, end - 0.17], [x, top - 0.05, end + 0.17], 0.025);
  solid(group, merged(steel), STEEL);
  solid(group, merged(insulators), INSULATOR);
  box(group, DARK, [0.34, 0.16, 0.5], [0, y + 0.02, z - 0.55]);
}

const SHELL = paint('#4a4f55', 0.7);
/** Boxes, tanks and pipes that hang between the bogies. */
export function addUnderfloor(group: THREE.Object3D, reach: number) {
  const dark: THREE.BufferGeometry[] = [new THREE.BoxGeometry(2.3, 0.14, 2 * reach).translate(0, 0.98, 0)];
  const grey: THREE.BufferGeometry[] = [];
  const steel: THREE.BufferGeometry[] = [];
  const sizes = [1.5, 0.9, 2.1, 1.2, 1.7];
  let z = -reach + 0.15;
  for (let i = 0; z + sizes[i % 5] < reach; i++) {
    const d = sizes[i % 5];
    const at = z + d / 2;
    if (i % 5 === 3) {
      for (const x of [-0.75, 0.75]) {
        grey.push(new THREE.CapsuleGeometry(0.24, d - 0.5, 6, 14).rotateX(Math.PI / 2).translate(x, 0.66, at));
        for (const dz of [-0.25, 0.25]) dark.push(new THREE.TorusGeometry(0.25, 0.025, 6, 18).translate(x, 0.66, at + dz));
      }
    } else {
      (i % 2 ? dark : grey).push(new THREE.BoxGeometry(2.34, 0.52, d).translate(0, 0.66, at));
      for (const x of [-1.18, 1.18]) {
        if (i % 2) for (let k = 0; k < 6; k++) grey.push(new THREE.BoxGeometry(0.03, 0.03, d - 0.2).translate(x, 0.47 + k * 0.075, at));
        else {
          for (const dz of [-d / 4, d / 4]) dark.push(new THREE.BoxGeometry(0.02, 0.4, d / 2 - 0.1).translate(x, 0.66, at + dz));
          for (const dz of [-0.14, 0.14]) steel.push(new THREE.BoxGeometry(0.05, 0.1, 0.05).translate(x, 0.66, at + dz));
        }
      }
    }
    z += d + 0.22;
  }
  for (const x of [-1.08, 1.08]) steel.push(rod(0.03, 2 * reach).rotateX(Math.PI / 2).translate(x, 0.98, 0));
  for (const [list, material] of [[dark, DARK], [grey, SHELL], [steel, STEEL]] as const) if (list.length) solid(group, merged([...list]), material);
}

/** Display with yellow letters. It faces +z. */
export function display(text: string, width: number, height: number) {
  const map = canvasTexture(512, Math.round((512 * height) / width), (c) => {
    const { width: w, height: h } = c.canvas;
    c.fillStyle = '#0b0d0e';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffb52e';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let size = h * 0.78;
    c.font = `bold ${size}px "Helvetica Neue", Arial, sans-serif`;
    size *= Math.min(1, (w * 0.92) / c.measureText(text).width);
    c.font = `bold ${size}px "Helvetica Neue", Arial, sans-serif`;
    c.fillText(text, w / 2, h * 0.54);
    // Rows of small lamps
    c.fillStyle = 'rgba(0,0,0,0.4)';
    for (let y = 0; y < h; y += 5) c.fillRect(0, y, w, 1.5);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
}

/** Frees the memory of a model that is not needed any more. */
export function dispose(object: THREE.Object3D) {
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of [o.material].flat()) (m as THREE.MeshStandardMaterial).map?.dispose();
  });
}

/** Joins meshes that look the same. The result is placed relative to `root`. */
function join(meshes: THREE.Mesh[], root: THREE.Object3D) {
  const inverse = root.matrixWorld.clone().invert();
  const parts = new Map<string, { material: THREE.Material; cast: boolean; receive: boolean; pieces: THREE.BufferGeometry[] }>();
  for (const o of meshes) {
    const source = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    if (!source.getAttribute('uv')) source.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(source.getAttribute('position').count * 2), 2));
    source.applyMatrix4(inverse.clone().multiply(o.matrixWorld));
    const materials = [o.material].flat() as THREE.Material[];
    const pieces = Array.isArray(o.material) ? source.groups : [{ start: 0, count: source.getAttribute('position').count, materialIndex: 0 }];
    for (const { start, count, materialIndex } of pieces) {
      const piece = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) {
        const { array, itemSize } = source.getAttribute(name) as THREE.BufferAttribute;
        piece.setAttribute(name, new THREE.BufferAttribute(array.slice(start * itemSize, (start + count) * itemSize), itemSize));
      }
      const material = materials[materialIndex ?? 0];
      const look = material instanceof THREE.MeshStandardMaterial && !material.map
        ? [material.color.getHex(), material.roughness, material.metalness, material.side].join() : material.uuid;
      const id = `${look}/${o.castShadow}/${o.receiveShadow}`;
      if (!parts.has(id)) parts.set(id, { material, cast: o.castShadow, receive: o.receiveShadow, pieces: [] });
      parts.get(id)!.pieces.push(piece);
    }
  }
  return [...parts.values()].map(({ material, cast, receive, pieces }) => {
    const mesh = new THREE.Mesh(mergeGeometries(pieces), material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
  });
}
const meshesIn = (root: THREE.Object3D, skip: Set<THREE.Object3D>) => {
  const list: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D) => {
    if (skip.has(o)) return;
    if (o instanceof THREE.Mesh) list.push(o);
    o.children.forEach(visit);
  };
  visit(root);
  return list;
};

/** Joins the parts of a vehicle that do not move against each other. */
export function compact(model: Model) {
  const { group, exterior, bogies, doors, spin } = model;
  group.updateMatrixWorld(true);
  const swap = (root: THREE.Object3D, skip: Set<THREE.Object3D>) => {
    const old = meshesIn(root, skip);
    const joined = join(old, root);
    for (const mesh of old) mesh.removeFromParent();
    if (joined.length) root.add(...joined);
  };
  swap(exterior, new Set());
  // The rods and wheels of old engines move one by one.
  if (!spin) swap(group, new Set([exterior, ...bogies, ...doors.map((d) => d.mesh)]));
  return model;
}

/** Joins everything, for trains that are only seen from outside. */
export function bake(model: Model) {
  model.group.updateMatrixWorld(true);
  const group = new THREE.Group();
  group.add(...join(meshesIn(model.group, new Set()), model.group));
  return { group, bogieOffset: model.bogieOffset };
}
