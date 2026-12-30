import * as THREE from 'three';
import { paint } from './parts';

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
