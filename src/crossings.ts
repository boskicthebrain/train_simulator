import * as THREE from 'three';
import { mat, part, scatter, sweep, trackMatrix, vertexMesh } from './shapes';
import { CROSSINGS, type Frame, LANE as TRACKS, type Line, onOtherTracks } from './track';

const ROAD = 170;
const LANE = 1.9;
/** The two traffic tracks lie on the left of the main track. */
const extra = (side: number) => (side < 0 ? -TRACKS[-1] : 0);
/** Cars wait at this distance from the main track. */
const stopLine = (side: number) => 10 + extra(side);
const CAR_GAP = 7.5;
const CAR_SPEED = 13;

export const carParts = (color: string) => [
  part(new THREE.BoxGeometry(1.8, 0.7, 4.2), color, 0, 0.7),
  part(new THREE.BoxGeometry(1.6, 0.6, 2.2), '#2a3947', 0, 1.3, -0.2),
  part(new THREE.BoxGeometry(1.5, 0.08, 1.9), color, 0, 1.63, -0.2),
  part(new THREE.BoxGeometry(1.9, 0.55, 0.6), '#17191b', 0, 0.35, 1.3),
  part(new THREE.BoxGeometry(1.9, 0.55, 0.6), '#17191b', 0, 0.35, -1.3),
];

export interface Busy { line: Line; from: number; to: number }

interface Car {
  mesh: THREE.Object3D;
  /** Driving direction along the road. */
  way: 1 | -1;
  /** Position in driving direction, 0 is the track. */
  u: number;
  speed: number;
}

/** `heightAt` returns nothing where there is water. */
export function buildCrossings(group: THREE.Group, moving: THREE.Group, heightAt: (x: number, z: number) => number | undefined) {
  const asphalt = mat('#5d6064');
  const marks = mat('#f1efe6');
  const roads: THREE.Vector3[] = [];
  const posts: THREE.Matrix4[] = [];
  const barrier = vertexMesh([
    ...Array.from({ length: 8 }, (_, i) => part(new THREE.BoxGeometry(0.14, 0.18, 1), i % 2 ? '#ffffff' : '#d8121f', 0, 0, 0.6 + i)),
    part(new THREE.BoxGeometry(0.5, 0.5, 1.2), '#4d5157', 0, 0, -0.7),
  ]);
  const colors = ['#c9342c', '#f1f1ee', '#2f64a8', '#3a3f45', '#e0b02c', '#4d8f5a'];
  const cars = colors.map((color) => vertexMesh(carParts(color)));
  const lampShape = new THREE.SphereGeometry(0.2, 12, 8);

  const crossings = CROSSINGS.map(({ line, s }, n) => {
    const f = line.frame(s);
    // Height of the road every 2 m, and how far it goes on both sides.
    const ends = { [-1]: 0, 1: 0 };
    const heights = new Map<number, number>([[0, f.pos.y - 0.03]]);
    for (const side of [-1, 1] as const) {
      for (let lat = 2; lat <= ROAD; lat += 2) {
        const p = f.pos.clone().addScaledVector(f.right, lat * side);
        const ground = heightAt(p.x, p.z);
        if (ground === undefined || Math.abs(ground - f.pos.y) > 24 || onOtherTracks(line, p.x, p.z, 12)) break;
        const ramp = 1 - THREE.MathUtils.smoothstep(lat - extra(side), 3, 11);
        heights.set(lat * side, THREE.MathUtils.lerp(ground + 0.3, f.pos.y - 0.03, ramp));
        ends[side] = lat;
        if (lat % 10 === 0) roads.push(p);
      }
    }
    const height = (lat: number) => {
      const a = THREE.MathUtils.clamp(Math.floor(lat / 2) * 2, -ends[-1], ends[1]);
      const h = heights.get(a)!;
      return THREE.MathUtils.lerp(h, heights.get(a + 2) ?? h, (lat - a) / 2);
    };
    const road = (lat: number): Frame => {
      const pos = f.pos.clone().addScaledVector(f.right, lat).setY(height(lat));
      return { pos, tan: f.right.clone(), right: f.tan.clone().negate() };
    };
    sweep(group, road, -ends[-1], ends[1], 2, [[-4.1, -1.2], [-3.8, 0], [3.8, 0], [4.1, -1.2]], asphalt);
    for (const side of [-1, 1] as const) {
      for (let lat = 12 + extra(side); lat < ends[side] - 4; lat += 9) {
        const [a, b] = side > 0 ? [lat, lat + 4] : [-lat - 4, -lat];
        sweep(group, road, a, b, 2, [[-0.09, 0.03], [0.09, 0.03]], marks);
      }
      const mark = side * (stopLine(side) - 2.6);
      sweep(group, road, mark - 0.2, mark + 0.2, 1, side < 0 ? [[0.2, 0.04], [3.6, 0.04]] : [[-3.6, 0.04], [-0.2, 0.04]], marks);
    }

    const arms: THREE.Object3D[] = [];
    const lamps: THREE.MeshBasicMaterial[] = [];
    for (const side of [-1, 1] as const) {
      // +z of this frame points across the road, away from the post.
      const at = side * (5.2 + extra(side));
      const base = f.pos.clone().addScaledVector(f.right, at).addScaledVector(f.tan, 4.7 * side);
      base.y = height(at);
      const out = f.tan.clone().multiplyScalar(-side);
      const post = new THREE.Group();
      post.position.copy(base);
      post.rotation.y = Math.atan2(out.x, out.z);
      const arm = barrier.clone();
      arm.position.set(0, 1.1, 0);
      post.add(arm);
      arms.push(arm);
      // Lamps and the cross look away from the track.
      const local = post.clone(false);
      local.updateMatrix();
      posts.push(local.matrix.clone());
      for (const x of [-0.45, 0.45]) {
        const material = new THREE.MeshBasicMaterial({ color: '#3a1210' });
        const lamp = new THREE.Mesh(lampShape, material);
        lamp.position.set(0.22, 2.55, x - 0.9);
        post.add(lamp);
        lamps.push(material);
      }
      moving.add(post);
    }

    const traffic: Car[] = [];
    for (const way of [1, -1] as const) {
      for (let k = 0; k < 3; k++) {
        const mesh = cars[(n * 2 + k + (way > 0 ? 0 : 3)) % cars.length].clone();
        moving.add(mesh);
        traffic.push({ mesh, way, u: -ends[-way as 1 | -1] + 20 + k * 48 + n * 7, speed: CAR_SPEED });
      }
    }
    return { line, s, f, ends, height, arms, lamps, traffic, closed: 0 };
  });

  scatter(group, [
    part(new THREE.BoxGeometry(0.16, 4, 0.16), '#d5d9dc', 0, 1.9, -0.9),
    part(new THREE.BoxGeometry(0.1, 0.6, 1.5), '#1d2023', 0.06, 2.55, -0.9),
    ...[-0.55, 0.55].flatMap((a) => [
      part(new THREE.BoxGeometry(0.06, 0.24, 1.9).rotateX(a), '#ffffff', 0.1, 3.6, -0.9),
      ...[-0.78, 0.78].map((z) => part(new THREE.BoxGeometry(0.07, 0.25, 0.36).translate(0, 0, z).rotateX(a), '#d8121f', 0.1, 3.6, -0.9)),
    ]),
  ], posts);

  /** `busy` are the parts of the lines that the trains need. */
  const update = (dt: number, time: number, eye: THREE.Vector3, busy: Busy[]) => {
    for (const c of crossings) {
      if (c.f.pos.distanceTo(eye) > 2600) continue;
      const train = busy.some((b) => b.line === c.line && c.s > b.from && c.s < b.to);
      c.closed = THREE.MathUtils.clamp(c.closed + (train ? dt : -dt) / 1.4, 0, 1);
      for (const arm of c.arms) arm.rotation.x = -(1 - c.closed) * 1.45;
      const shut = train || c.closed > 0.3;
      c.lamps.forEach((lamp, i) => lamp.color.set(shut && (Math.floor(time * 2.5) + i) % 2 ? '#ff2a1a' : '#3a1210'));

      for (const car of c.traffic) {
        const [begin, end] = [-c.ends[-car.way as 1 | -1], c.ends[car.way]];
        let free = Infinity;
        for (const other of c.traffic) {
          if (other !== car && other.way === car.way && other.u > car.u) free = Math.min(free, other.u - car.u - CAR_GAP);
        }
        const stop = stopLine(-car.way);
        if (shut && car.u <= -stop) free = Math.min(free, -stop - car.u);
        const wanted = Math.min(CAR_SPEED, Math.max(0, free) * 1.1);
        car.speed = Math.min(wanted, car.speed + 5 * dt);
        car.u += car.speed * dt;
        if (car.u > end) {
          const last = Math.min(...c.traffic.filter((o) => o !== car && o.way === car.way).map((o) => o.u));
          car.u = Math.min(begin, last - CAR_GAP * 2);
        }
        car.mesh.visible = car.u > begin;
        if (!car.mesh.visible) continue;
        const lat = car.u * car.way;
        // Right-hand traffic: seen from above, right of the driving direction.
        const p = car.mesh.position.copy(c.f.pos).addScaledVector(c.f.right, lat).addScaledVector(c.f.tan, -LANE * car.way);
        p.y = c.height(lat);
        const ahead = c.f.right.clone().multiplyScalar(car.way * 2);
        ahead.y = c.height(lat + car.way) - c.height(lat - car.way);
        car.mesh.lookAt(p.clone().add(ahead));
        car.mesh.scale.setScalar(Math.max(0.01, Math.min(1, (car.u - begin) / 6, (end - car.u) / 6)));
      }
    }
  };
  return { roads, update };
}
