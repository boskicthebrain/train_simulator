import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const paint = (color: THREE.ColorRepresentation, roughness = 0.45, metalness = 0.1) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

export const DARK = paint('#25272b', 0.8);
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

export function addBogies(group: THREE.Group, offsets: number[]) {
  return offsets.map((z) => {
    const bogie = new THREE.Group();
    solid(bogie, wheelGeometry, STEEL);
    for (const x of [-0.95, 0.95]) box(bogie, DARK, [0.14, 0.32, 3.3], [x, 0.58, 0]);
    box(bogie, DARK, [1.8, 0.25, 0.8], [0, 0.72, 0]);
    bogie.position.z = z;
    group.add(bogie);
    return bogie;
  });
}

export function addCouplings(group: THREE.Object3D, half: number, ends = [-1, 1]) {
  for (const end of ends) {
    box(group, DARK, [0.28, 0.28, 0.8], [0, 0.95, end * (half + 0.15)]);
    for (const x of [-0.85, 0.85]) box(group, STEEL, [0.4, 0.3, 0.3], [x, 1.02, end * (half + 0.15)]);
  }
}

export function addPantograph(group: THREE.Object3D, z: number, up: boolean, base = 4.1) {
  box(group, DARK, [1.4, 0.12, 1.8], [0, base, z]);
  const lower = box(group, STEEL, [0.1, 0.1, 1.7], [0, up ? 4.55 : base + 0.1, z]);
  const upper = box(group, STEEL, [0.08, 0.08, 1.7], [0, up ? 5.15 : base + 0.18, z]);
  if (up) {
    lower.rotation.x = -0.45;
    upper.rotation.x = 0.4;
  }
  box(group, DARK, [1.7, 0.06, 0.3], [0, up ? 5.5 : base + 0.26, z - (up ? 0.75 : 0)]);
}
