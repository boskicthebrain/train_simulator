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

/** Side panel textures are drawn in metres: x from the panel centre, y upwards from the rail. */
export function sideTexture(length: number, y0: number, y1: number, draw: (c: CanvasRenderingContext2D) => void) {
  const w = 2048;
  const h = 256;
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

const wheelGeometry = (axles: number[]) => {
  const parts: THREE.BufferGeometry[] = [];
  for (const z of axles) {
    for (const x of [-0.75, 0.75]) {
      parts.push(new THREE.CylinderGeometry(0.46, 0.46, 0.13, 20).rotateZ(Math.PI / 2).translate(x, 0.46, z));
      parts.push(new THREE.CylinderGeometry(0.13, 0.13, 0.34, 10).rotateZ(Math.PI / 2).translate(x * 1.3, 0.46, z));
    }
    parts.push(new THREE.CylinderGeometry(0.08, 0.08, 1.5, 8).rotateZ(Math.PI / 2).translate(0, 0.46, z));
  }
  return mergeGeometries(parts);
};
const frameGeometry = (half: number) => mergeGeometries([
  ...[-0.95, 0.95].flatMap((x) => [
    new THREE.BoxGeometry(0.14, 0.3, 2 * half + 0.8).translate(x, 0.6, 0),
    new THREE.CylinderGeometry(0.15, 0.15, 0.36, 10).translate(x * 1.08, 0.86, 0.42),
    new THREE.CylinderGeometry(0.15, 0.15, 0.36, 10).translate(x * 1.08, 0.86, -0.42),
    new THREE.BoxGeometry(0.1, 0.12, 0.5).translate(x, 0.3, half + 0.62),
  ]),
  new THREE.BoxGeometry(1.8, 0.25, 0.8).translate(0, 0.72, 0),
]);
const BOGIES = {
  two: [wheelGeometry([-1.25, 1.25]), frameGeometry(1.25)],
  three: [wheelGeometry([-1.75, 0, 1.75]), frameGeometry(1.75)],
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

const buffers = mergeGeometries([-0.85, 0.85].flatMap((x) => [
  new THREE.CylinderGeometry(0.11, 0.13, 0.42, 14).rotateX(Math.PI / 2).translate(x, 1.02, 0),
  new THREE.CylinderGeometry(0.22, 0.22, 0.07, 18).rotateX(Math.PI / 2).translate(x, 1.02, 0.22),
]));
const hoses = mergeGeometries([
  new THREE.BoxGeometry(0.16, 0.22, 0.7).translate(0, 0.98, 0.02),
  new THREE.TorusGeometry(0.12, 0.035, 6, 14).translate(0, 0.72, 0.28),
  ...[-0.42, 0.42].map((x) => new THREE.TorusGeometry(0.16, 0.03, 6, 12, Math.PI).rotateX(Math.PI).rotateY(0.6).translate(x, 0.82, 0.14)),
]);

/** Buffers, hook and brake hoses. */
export function addCouplings(group: THREE.Object3D, half: number, ends = [-1, 1]) {
  for (const end of ends) {
    for (const [geometry, material] of [[buffers, STEEL], [hoses, DARK]] as const) {
      const mesh = solid(group, geometry, material);
      mesh.position.z = end * (half + 0.15);
      if (end < 0) mesh.rotation.y = Math.PI;
    }
  }
}

export function addPantograph(group: THREE.Object3D, z: number, up: boolean, base = 4.1) {
  box(group, DARK, [1.4, 0.08, 1.8], [0, base + 0.12, z]);
  for (const x of [-0.6, 0.6]) {
    for (const dz of [-0.75, 0.75]) {
      solid(group, new THREE.CylinderGeometry(0.07, 0.1, 0.2, 10), INSULATOR).position.set(x, base + 0.02, z + dz);
    }
  }
  const reach = (5.5 - base) / 2;
  const lower = box(group, STEEL, [0.1, 0.1, 1.7], [0, up ? base + reach * 0.55 : base + 0.2, z]);
  const upper = box(group, STEEL, [0.08, 0.08, 1.7], [0, up ? base + reach * 1.5 : base + 0.28, z]);
  if (up) {
    lower.rotation.x = -Math.asin(Math.min(0.9, reach / 1.7));
    upper.rotation.x = Math.asin(Math.min(0.9, reach / 1.7));
  }
  box(group, DARK, [1.7, 0.06, 0.3], [0, up ? 5.5 : base + 0.34, z - (up ? 0.75 : 0)]);
}

/** Frees the memory of a model that is not needed any more. */
export function dispose(object: THREE.Object3D) {
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of [o.material].flat()) (m as THREE.MeshStandardMaterial).map?.dispose();
  });
}

/** Joins all parts with the same material, for trains that are only seen from outside. */
export function bake(model: Model) {
  model.group.updateMatrixWorld(true);
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  model.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const source = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    if (!source.getAttribute('uv')) source.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(source.getAttribute('position').count * 2), 2));
    source.applyMatrix4(o.matrixWorld);
    const materials = [o.material].flat() as THREE.Material[];
    const pieces = Array.isArray(o.material) ? source.groups : [{ start: 0, count: source.getAttribute('position').count, materialIndex: 0 }];
    for (const { start, count, materialIndex } of pieces) {
      const piece = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) {
        const { array, itemSize } = source.getAttribute(name) as THREE.BufferAttribute;
        piece.setAttribute(name, new THREE.BufferAttribute(array.slice(start * itemSize, (start + count) * itemSize), itemSize));
      }
      const material = materials[materialIndex ?? 0];
      parts.set(material, [...(parts.get(material) ?? []), piece]);
    }
  });
  const group = new THREE.Group();
  for (const [material, pieces] of parts) solid(group, mergeGeometries(pieces), material);
  return { group, bogieOffset: model.bogieOffset };
}
