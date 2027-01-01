import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Frame, Line } from './track';

export const PLATFORM_Y = 0.85;

export const mat = (color: string, roughness = 0.9, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
export const STONE = mat('#a59c8c');
export const METAL = mat('#6d747b', 0.5, 0.6);

export function part(geometry: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  g.translate(x, y, z);
  const c = new THREE.Color(color);
  const count = g.getAttribute('position').count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return g;
}

const CHUNK = 700;

/** Separates the pieces of a profile that has several. */
export const GAP: [number, number] = [NaN, 0];

/** Sweeps a profile of [sideways, height] points along a track, in chunks so that distant parts are not drawn. */
export function sweep(
  group: THREE.Group, frame: (u: number) => Frame, from: number, to: number, step: number,
  profile: [number, number][], material: THREE.Material, shadow = false,
) {
  const pairs = profile.slice(1).map((p, i) => [profile[i], p]).filter((pair) => !pair.some(([lat]) => Number.isNaN(lat)));
  for (let start = from; start < to - 0.01; start += CHUNK) {
    const end = Math.min(to, start + CHUNK);
    const rows = Math.max(1, Math.round((end - start) / step));
    const position: number[] = [];
    const index: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const f = frame(start + ((end - start) * r) / rows);
      for (const pair of pairs) {
        for (const [lat, y] of pair) {
          position.push(f.pos.x + f.right.x * lat, f.pos.y + y, f.pos.z + f.right.z * lat);
        }
      }
    }
    const w = pairs.length * 2;
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < w; k += 2) {
        const a = r * w + k;
        index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = shadow;
    group.add(mesh);
  }
}

const VERTEX = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });

/** Draws many copies of one shape, grouped by region so that distant copies are not drawn. */
export function instances(
  parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[],
  places: THREE.Matrix4[], tint?: (i: number) => THREE.Color,
) {
  const buckets = new Map<number, number[]>();
  places.forEach((m, i) => {
    const key = Math.floor(m.elements[12] / CHUNK) * 1000 + Math.floor(m.elements[14] / CHUNK);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(i);
  });
  for (const list of buckets.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((i, k) => {
      mesh.setMatrixAt(k, places[i]);
      if (tint) mesh.setColorAt(k, tint(i));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    parent.add(mesh);
  }
}
export const scatter = (parent: THREE.Object3D, parts: THREE.BufferGeometry[], places: THREE.Matrix4[]) =>
  instances(parent, mergeGeometries(parts), VERTEX, places);

export const matrix = (x: number, y: number, z: number, turn = 0, scale = 1) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
    new THREE.Vector3(scale, scale, scale),
  );

/** Placement next to the line. +z runs along the track, +x points left. */
export function trackMatrix(f: Frame, lat: number, y: number) {
  const p = f.pos.clone().addScaledVector(f.right, lat);
  return matrix(p.x, p.y + y, p.z, Math.atan2(f.tan.x, f.tan.z));
}
const TURN = new THREE.Matrix4().makeRotationY(Math.PI);
/** Like trackMatrix, but +x always points towards the track. */
export function facingTrack(line: Line, s: number, lat: number, y: number) {
  const m = trackMatrix(line.frame(s), lat, y);
  return lat < 0 ? m.multiply(TURN) : m;
}

export function gable(w: number, h: number, d: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(0, h);
  s.lineTo(w / 2, 0);
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
}

export function signTexture(text: string, ground = '#1b3f94', ink = '#fff', width = 1024) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 160;
  const c = canvas.getContext('2d')!;
  c.fillStyle = ground;
  c.fillRect(0, 0, width, 160);
  c.fillStyle = ink;
  c.font = 'bold 104px "Helvetica Neue", Arial, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, width / 2, 86);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5 });
}


export function vertexMesh(parts: THREE.BufferGeometry[]) {
  const mesh = new THREE.Mesh(mergeGeometries(parts), VERTEX);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
