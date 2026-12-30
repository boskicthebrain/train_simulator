import * as THREE from 'three';
import { buildPerson, buildVehicle, type Model, type Skin } from './models';
import { PITCH, Sim } from './sim';
import { JUNCTION, LENGTH, STATIONS, TUNNEL, along, mainFrame, yardFrame } from './track';
import { PLATFORM_Y, buildSky, buildWorld, heightAt } from './world';

const $ = (id: string) => document.getElementById(id)!;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#cfe1ee', 350, 1700);
const camera = new THREE.PerspectiveCamera(55, 1, 0.2, 3500);

const sky = buildSky();
const skyScene = new THREE.Scene();
skyScene.add(sky.clone());
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(skyScene, 0, 1, 4000).texture;
scene.environmentIntensity = 0.55;
scene.add(sky, buildWorld());

scene.add(new THREE.HemisphereLight('#dcecff', '#66733f', 0.7));
const sun = new THREE.DirectionalLight('#fff1d6', 3.1);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.normalBias = 0.06;
sun.shadow.bias = -0.0003;
Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 10, far: 600 });
scene.add(sun, sun.target);

let toast = '';
let toastTime = 0;
const say = (text: string) => {
  toast = text;
  toastTime = 3;
};

const sim = new Sim(say);
let skin: Skin = 'sbb';
let started = false;

const models = new Map<number, Model>();
const people = new Map<number, ReturnType<typeof buildPerson>>();

function modelFor(v: Sim['vehicles'][number]) {
  let m = models.get(v.id);
  if (!m) {
    m = buildVehicle(v.kind, skin);
    models.set(v.id, m);
    scene.add(m.group);
  }
  return m;
}

function setSkin(next: Skin) {
  skin = next;
  for (const m of models.values()) scene.remove(m.group);
  models.clear();
}

function placeVehicle(m: Model, centre: number, frame: (u: number) => ReturnType<typeof mainFrame>) {
  const front = frame(centre + m.bogieOffset);
  const back = frame(centre - m.bogieOffset);
  m.group.position.copy(front.pos).add(back.pos).multiplyScalar(0.5);
  m.group.lookAt(front.pos.clone().sub(back.pos).add(m.group.position));
  const heading = Math.atan2(front.pos.x - back.pos.x, front.pos.z - back.pos.z);
  [front, back].forEach((f, i) => {
    m.bogies[i].rotation.y = Math.atan2(f.tan.x, f.tan.z) - heading;
  });
}

function syncTrain() {
  const centres = sim.centres();
  sim.vehicles.forEach((v, i) => {
    const m = modelFor(v);
    placeVehicle(m, centres[i], (u) => sim.frame(u));
    const slide = THREE.MathUtils.smoothstep(sim.door, 0, 1) * 0.7;
    for (const d of m.doors) d.mesh.position.z = d.z + d.sign * slide;
  });
  for (const { v, d } of sim.parked) {
    placeVehicle(modelFor(v), -d - PITCH[v.kind] / 2, (u) => yardFrame(-u));
  }
}

function syncPeople(time: number) {
  const seen = new Set<number>();
  for (const p of sim.people) {
    seen.add(p.id);
    let view = people.get(p.id);
    if (!view) {
      view = buildPerson(p.id);
      people.set(p.id, view);
      scene.add(view.group);
    }
    const f = mainFrame(p.s);
    const { group, legs } = view;
    const before = group.position.clone();
    group.position.copy(f.pos).addScaledVector(f.right, p.lat);
    group.position.y += p.lat < 1.7 ? 1.1 : PLATFORM_Y;
    const moved = group.position.clone().sub(before);
    if (p.moving && Math.hypot(moved.x, moved.z) > 0.001) group.rotation.y = Math.atan2(moved.x, moved.z);
    else if (!p.moving) group.rotation.y = Math.atan2(-f.right.x, -f.right.z);
    const swing = p.moving ? Math.sin(time * 12 + p.id) * 0.6 : 0;
    legs[0].rotation.x = swing;
    legs[1].rotation.x = -swing;
  }
  for (const [id, view] of people) {
    if (seen.has(id)) continue;
    scene.remove(view.group);
    people.delete(id);
  }
}

// Camera
const VIEWS = ['chase', 'cab', 'sky'] as const;
let view = 0;
const orbit = { yaw: 0.55, pitch: 0.27, dist: 36 };
const focus = new THREE.Vector3();
let heading = 0;
let snap = true;

function inTunnel(s: number) {
  const x = along(s, (TUNNEL[0] + TUNNEL[1]) / 2) * sim.dir;
  const half = (TUNNEL[1] - TUNNEL[0]) / 2;
  return x > -half - 14 && x < half + 55;
}

function moveCamera(dt: number) {
  const reverse = sim.dir === -1;
  const u = reverse ? sim.tail : sim.head;
  const mode = inTunnel(u) ? 'cab' : VIEWS[view];
  const f = sim.frame(u);
  const forward = f.tan.clone().multiplyScalar(sim.dir);

  if (mode === 'cab') {
    camera.position.copy(f.pos).addScaledVector(forward, 0.3);
    camera.position.y += 3.1;
    camera.lookAt(camera.position.clone().addScaledVector(forward, 20).add(new THREE.Vector3(0, -1.6, 0)));
    snap = true;
    return;
  }
  const target = sim.frame(sim.doorsOpen ? sim.head - 31 : u - sim.dir * 9).pos;
  target.y += 2.6;
  const wanted = Math.atan2(forward.x, forward.z);
  const turn = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));
  heading = snap ? wanted : heading + turn * (1 - Math.exp(-2.5 * dt));
  if (snap || focus.distanceTo(target) > 400) focus.copy(target);
  else focus.lerp(target, 1 - Math.exp(-(sim.speed > 0 ? 14 : 3) * dt));
  snap = false;

  const yaw = heading + Math.PI + orbit.yaw;
  const pitch = mode === 'sky' ? 1.05 : orbit.pitch;
  const dist = mode === 'sky' ? orbit.dist * 3.4 : orbit.dist;
  camera.position.set(
    focus.x + Math.sin(yaw) * Math.cos(pitch) * dist,
    focus.y + Math.sin(pitch) * dist,
    focus.z + Math.cos(yaw) * Math.cos(pitch) * dist,
  );
  camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 2);
  camera.lookAt(focus);
}

const canvas = renderer.domElement;
canvas.addEventListener('pointermove', (e) => {
  if (!e.buttons) return;
  orbit.yaw -= e.movementX * 0.006;
  orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + e.movementY * 0.005, 0.03, 1.4);
});
canvas.addEventListener('wheel', (e) => {
  orbit.dist = THREE.MathUtils.clamp(orbit.dist * Math.exp(e.deltaY * 0.001), 14, 140);
});

// Controls
const held = new Set<string>();
const actions: Record<string, () => void> = {
  ' ': () => { sim.stopping = sim.speed > 0; },
  r: () => sim.reverse(),
  d: () => sim.toggleDoors(),
  c: () => sim.couple(),
  u: () => sim.uncouple(),
  v: () => { view = (view + 1) % VIEWS.length; snap = true; },
  t: () => setSkin(skin === 'sbb' ? 'obb' : 'sbb'),
};
const faster = () => held.has('arrowup') || held.has('w');
const slower = () => held.has('arrowdown') || held.has('s');

window.addEventListener('keydown', (e) => {
  if (!started || e.metaKey || e.ctrlKey) return;
  const key = e.key.toLowerCase();
  held.add(key);
  if (key in actions || key.startsWith('arrow')) e.preventDefault();
  if (!e.repeat) actions[key]?.();
});
window.addEventListener('keyup', (e) => {
  held.delete(e.key.toLowerCase());
  if (started && e.key === ' ') e.preventDefault();
});
window.addEventListener('blur', () => held.clear());
document.querySelectorAll<HTMLElement>('[data-key]').forEach((b) => {
  b.addEventListener('click', () => actions[b.dataset.key!]());
});
document.querySelectorAll<HTMLElement>('[data-hold]').forEach((b) => {
  const key = b.dataset.hold!;
  b.addEventListener('pointerdown', (e) => {
    b.setPointerCapture(e.pointerId);
    held.add(key);
  });
  for (const end of ['pointerup', 'pointercancel']) b.addEventListener(end, () => held.delete(key));
});
document.querySelectorAll<HTMLElement>('[data-skin]').forEach((b) => {
  b.addEventListener('click', () => {
    setSkin(b.dataset.skin as Skin);
    started = true;
    snap = true;
    b.blur();
    $('menu').hidden = true;
    $('hud').hidden = false;
  });
});

function hint() {
  if (toastTime > 0) return toast;
  const gap = sim.yardGap;
  if (sim.touching) return 'Press C to connect the car';
  if (gap !== null && sim.dir === -1 && sim.parked.length) return `Car in ${Math.max(0, gap).toFixed(0)} m. Go slower than 10 km/h`;
  if (gap !== null && sim.dir === -1) return 'The yard is empty';
  if (sim.station >= 0) {
    const waiting = sim.people.some((p) => p.station === sim.station && p.state === 'wait');
    if (!sim.doorsOpen && sim.onboard.includes(sim.station)) return 'Travellers want to get out. Open the doors (D)';
    if (!sim.doorsOpen && waiting && sim.onboard.length < sim.seats) return 'Travellers are waiting. Open the doors (D)';
    if (sim.doorsOpen && sim.boarding) return 'Travellers are getting on and off';
    if (sim.doorsOpen) return 'Ready! Close the doors (D) and go faster (↑)';
  }
  const past = along(sim.tail, JUNCTION);
  if (sim.parked.length && sim.yard === null && past > -90 && past < 90 && sim.dir === 1 && sim.speed < 15) {
    return past < 3
      ? `More cars in the yard: drive ${(5 - past).toFixed(0)} m further, then stop`
      : 'Stop, change direction (R) and back into the yard for more cars';
  }
  if (sim.next.distance < 450 && sim.next.distance > 0 && sim.speed > 12) return `${sim.next.name} is close. Slow down`;
  return '';
}

function syncHud() {
  const next = sim.next;
  const place = sim.yard !== null ? 'Zürich yard' : STATIONS[sim.station]?.name;
  const far = next.distance > 995 ? `${(next.distance / 1000).toFixed(1)} km` : `${Math.round(next.distance / 10) * 10} m`;
  $('nextLabel').textContent = place ? 'You are in' : 'Next stop';
  $('nextName').textContent = place ?? next.name;
  $('nextDistance').textContent = place ? '' : next.distance < 0 ? 'You are passing it' : far;
  $('onboard').textContent = `${sim.onboard.length}/${sim.seats}`;
  $('delivered').textContent = `${sim.delivered}`;
  $('cars').textContent = `${sim.vehicles.length - 1}`;
  $('speedText').textContent = `${Math.round(sim.speed * 3.6)}`;
  $('dirText').textContent = sim.dir === 1 ? 'Forward' : 'Backward';
  $('doorText').textContent = sim.doorsOpen ? 'Close doors' : 'Open doors';
  $('hint').textContent = hint();
}

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function step(dt: number, time: number) {
  if (started) sim.update(dt, faster(), slower());
  toastTime -= dt;
  syncTrain();
  syncPeople(time);
  moveCamera(dt);
  const centre = sim.frame(sim.dir === 1 ? sim.head - 40 : sim.tail + 40).pos;
  sun.target.position.copy(centre);
  sun.position.copy(centre).add(new THREE.Vector3(120, 190, 150));
  sky.position.copy(camera.position).setY(0);
  if (started) syncHud();
}

let previous = 0;
renderer.setAnimationLoop((ms) => {
  const time = ms / 1000;
  step(Math.min(time - previous, 0.05), time);
  previous = time;
  renderer.render(scene, camera);
});

if (import.meta.env.DEV) Object.assign(window, { game: { sim, step, held, orbit, camera, scene, renderer, LENGTH, JUNCTION, STATIONS, TUNNEL } });
