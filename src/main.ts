import * as THREE from 'three';
import { buildVehicle } from './engines';
import { type CabInside, type CarInside, buildCab, buildCarInside } from './inside';
import type { Model } from './parts';
import { buildPerson } from './people';
import { Sim, type Vehicle } from './sim';
import { PLATFORM_Y } from './shapes';
import { CROSSINGS, type Facing, type Frame, LENGTH, STATIONS, YARDS, hallFrame, mainFrame, tunnelDepth, yardFrame } from './track';
import { type Kind, TRAINS, type Train, isUnit, pitchOf, seatsOf } from './trains';
import { buildSky, buildWorld, clearView } from './world';

const $ = (id: string) => document.getElementById(id)!;

const renderer = new THREE.WebGLRenderer({ antialias: true, reversedDepthBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#cfe1ee', 450, 2300);
const camera = new THREE.PerspectiveCamera(55, 1, 0.08, 3500);

const sky = buildSky();
const skyScene = new THREE.Scene();
skyScene.add(sky.clone());
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(skyScene, 0, 1, 4000).texture;
scene.environmentIntensity = 0.55;
const world = buildWorld();
scene.add(sky, world.group);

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

const sim = new Sim(say, TRAINS[0]);
let playing = false;

interface View {
  model: Model;
  train: Train;
  last: boolean;
  cab?: CabInside;
  car?: CarInside;
}
const views = new Map<number, View>();
const people = new Map<number, ReturnType<typeof buildPerson>>();

/** The last car of a train unit has its own cab, so its model depends on its place in the train. */
function viewOf(v: Vehicle, last = false) {
  let view = views.get(v.id);
  const cabEnd = last && isUnit(sim.train);
  if (!view || view.train !== sim.train || view.last !== cabEnd) {
    if (view) scene.remove(view.model.group);
    view = { model: buildVehicle(sim.train, v.kind, cabEnd), train: sim.train, last: cabEnd };
    views.set(v.id, view);
    scene.add(view.model.group);
  }
  return view;
}

function placeVehicle(m: Model, centre: number, frame: (u: number) => Frame) {
  const front = frame(centre + m.bogieOffset);
  const back = frame(centre - m.bogieOffset);
  m.group.position.copy(front.pos).add(back.pos).multiplyScalar(0.5);
  m.group.lookAt(front.pos.clone().sub(back.pos).add(m.group.position));
  const heading = Math.atan2(front.pos.x - back.pos.x, front.pos.z - back.pos.z);
  m.bogies.forEach((bogie, i) => {
    const f = i ? back : front;
    bogie.rotation.y = Math.atan2(f.tan.x, f.tan.z) - heading;
  });
}

/** Which side the platform is on in driving direction: 1 is right, -1 is left. */
const platformSide = () => {
  const at = sim.station;
  return ((at >= 0 ? STATIONS[at] : sim.next)?.side ?? 1) * sim.facing;
};
let doorSide = 1;

function syncTrain() {
  const centres = sim.centres();
  if (sim.door === 0) doorSide = platformSide();
  const slide = THREE.MathUtils.smoothstep(sim.door, 0, 1) * 0.7;
  sim.vehicles.forEach((v, i) => {
    const { model } = viewOf(v, i === sim.vehicles.length - 1);
    placeVehicle(model, centres[i], (u) => sim.frame(u));
    for (const d of model.doors) d.mesh.position.z = d.z + (d.side === -doorSide ? d.sign * slide : 0);
    model.spin?.(sim.travelled);
  });
  for (const facing of [1, -1] as Facing[]) {
    sim.yards[facing].forEach((cars, track) => {
      for (const { v, d } of cars) {
        placeVehicle(viewOf(v).model, -d - pitchOf(sim.train, v.kind) / 2, (u) => yardFrame(facing, track, -u));
      }
    });
  }
}

/** Trains of the home country that wait on the other tracks of the big stations. */
const guests = STATIONS.filter((st) => !st.village).flatMap((st, n) => {
  const own = TRAINS.filter((t) => t.operator === st.country && !t.freight);
  return [14.6, -15.6].map((offset, i) => {
    const train = own[(n * 2 + i) % own.length];
    const group = new THREE.Group();
    let s = st.s + 34;
    (['loco', 'coach', 'coach'] as Kind[]).forEach((kind, k) => {
      const pitch = pitchOf(train, kind);
      const model = buildVehicle(train, kind, k === 2 && isUnit(train));
      placeVehicle(model, s - pitch / 2, (u) => hallFrame(st, offset, u));
      s -= pitch;
      group.add(model.group);
    });
    scene.add(group);
    return { s: st.s, group };
  });
});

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
    const { side } = STATIONS[p.station];
    group.position.copy(f.pos).addScaledVector(f.right, p.lat * side);
    group.position.y += p.lat < 1.7 ? 1.1 : PLATFORM_Y;
    const moved = group.position.clone().sub(before);
    if (p.moving && Math.hypot(moved.x, moved.z) > 0.001) group.rotation.y = Math.atan2(moved.x, moved.z);
    else if (!p.moving) group.rotation.y = Math.atan2(-f.right.x * side, -f.right.z * side);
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

// Smoke of the steam engine
const puffs = Array.from({ length: 110 }, () => {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 10, 8),
    new THREE.MeshStandardMaterial({ color: '#c9cdd1', transparent: true, depthWrite: false, roughness: 1 }),
  );
  mesh.visible = false;
  scene.add(mesh);
  return { mesh, age: 9 };
});
let nextPuff = 0;
let puffTimer = 0;

function syncSmoke(dt: number) {
  const { model } = viewOf(sim.vehicles[0]);
  puffTimer -= dt;
  if (model.chimney && puffTimer <= 0) {
    puffTimer = Math.max(0.016, 0.2 - sim.speed * 0.004);
    const puff = puffs[nextPuff++ % puffs.length];
    puff.age = 0;
    puff.mesh.position.copy(model.group.localToWorld(model.chimney.clone()));
  }
  for (const p of puffs) {
    p.age += dt;
    p.mesh.visible = p.age < 1.8;
    p.mesh.position.y += dt * 3.5;
    p.mesh.scale.setScalar(1 + p.age * 2.6);
    p.mesh.material.opacity = Math.max(0, 0.8 * (1 - p.age / 1.8));
  }
}

// Cameras
const VIEWS = ['outside', 'locomotive', 'car', 'sky'] as const;
const VIEW_NAMES = { outside: 'Outside', locomotive: "Driver's cab", car: 'Inside the train', sky: 'From above' };
let view = 0;
const orbit = { yaw: 0, pitch: 0.27, dist: 36 };
const look = { yaw: 0, pitch: 0 };
const focus = new THREE.Vector3();
let heading = 0;
let sideYaw = 0.55;
let snap = true;
let inside: View | undefined;
let part: THREE.Object3D | undefined;

function hideOutside(next: View | undefined, interior: THREE.Object3D | undefined) {
  if (inside) inside.model.exterior.visible = true;
  if (part) part.visible = false;
  inside = next;
  part = interior;
  if (next) next.model.exterior.visible = false;
  if (interior) interior.visible = true;
}

function insideCamera(v: View, eye: THREE.Vector3, pitch: number) {
  v.model.group.updateMatrixWorld();
  camera.position.copy(v.model.group.localToWorld(eye.clone()));
  camera.quaternion.copy(v.model.group.quaternion)
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch + look.pitch, Math.PI + look.yaw, 0, 'YXZ')));
  snap = true;
}

function moveCamera(dt: number) {
  const back = sim.dir === -1;
  const u = back ? sim.tail : sim.head;
  const f = sim.frame(u);
  const forward = f.tan.clone().multiplyScalar(sim.dir);
  let mode: (typeof VIEWS)[number] | 'front' = VIEWS[view];
  const carIndex = sim.vehicles.findIndex((v) => v.kind === 'coach' || v.kind === 'bistro');
  if (mode === 'car' && carIndex < 0) mode = 'outside';
  if (mode === 'locomotive' && back) mode = 'front';
  // The hill would hide the train from outside, so tunnels are shown from the front of the train.
  if ((mode === 'outside' || mode === 'sky') && (tunnelDepth(sim.lineS(u)) > -14 || tunnelDepth(sim.lineS(u - sim.dir * 45)) > -10)) mode = 'front';

  const fov = (mode === 'locomotive' || mode === 'car' ? 68 : 55) + Math.min(sim.speed / 222, 1) * 26;
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();

  if (mode === 'locomotive') {
    const v = viewOf(sim.vehicles[0]);
    if (!v.cab) {
      v.cab = buildCab(sim.train, v.model.cab!);
      v.model.group.add(v.cab.group);
    }
    hideOutside(v, v.cab.group);
    v.cab.update(sim.speed * 3.6, faster() ? 1 : slower() || sim.stopping ? -1 : 0);
    return insideCamera(v, v.cab.eye, -0.1);
  }
  if (mode === 'car') {
    const vehicle = sim.vehicles[carIndex];
    const v = viewOf(vehicle, carIndex === sim.vehicles.length - 1);
    if (!v.car) {
      v.car = buildCarInside(sim.train, vehicle.kind, v.last);
      v.model.group.add(v.car.group);
    }
    hideOutside(v, v.car.group);
    v.car.seat(Math.min(sim.onboard.length, seatsOf(sim.train, vehicle.kind)));
    return insideCamera(v, v.car.eye, -0.06);
  }
  hideOutside(undefined, undefined);
  if (mode === 'front') {
    camera.position.copy(f.pos).addScaledVector(forward, 0.6);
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
  const side = 0.55 * platformSide() * sim.dir;
  sideYaw = snap ? side : sideYaw + (side - sideYaw) * (1 - Math.exp(-1.2 * dt));
  if (snap || sim.speed > 25 || focus.distanceTo(target) > 400) focus.copy(target);
  else focus.lerp(target, 1 - Math.exp(-(sim.speed > 0 ? 14 : 3) * dt));
  snap = false;

  const yaw = heading + Math.PI + sideYaw + orbit.yaw;
  const pitch = mode === 'sky' ? 1.05 : orbit.pitch;
  const dist = mode === 'sky' ? orbit.dist * 3.4 : orbit.dist;
  camera.position.set(
    focus.x + Math.sin(yaw) * Math.cos(pitch) * dist,
    focus.y + Math.sin(pitch) * dist,
    focus.z + Math.cos(yaw) * Math.cos(pitch) * dist,
  );
  clearView(camera.position);
  camera.lookAt(focus);
}

const canvas = renderer.domElement;
canvas.addEventListener('pointermove', (e) => {
  if (!e.buttons) return;
  if (inside) {
    look.yaw += e.movementX * 0.004;
    look.pitch = THREE.MathUtils.clamp(look.pitch + e.movementY * 0.004, -0.9, 0.9);
    return;
  }
  orbit.yaw -= e.movementX * 0.006;
  orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + e.movementY * 0.005, 0.03, 1.4);
});
canvas.addEventListener('wheel', (e) => {
  orbit.dist = THREE.MathUtils.clamp(orbit.dist * Math.exp(e.deltaY * 0.001), 14, 140);
});

// Controls
const held = new Set<string>();
const actions: Record<string, () => void> = {
  ' ': () => sim.stop(),
  r: () => sim.reverse(),
  d: () => sim.toggleDoors(),
  c: () => sim.couple(),
  u: () => sim.uncouple(),
  e: () => { sim.turn(); snap = true; },
  v: () => {
    view = (view + 1) % VIEWS.length;
    if (VIEWS[view] === 'car' && !sim.seats) view++;
    look.yaw = VIEWS[view] === 'car' ? 0.5 : 0;
    look.pitch = 0;
    snap = true;
    say(VIEW_NAMES[VIEWS[view]]);
  },
  t: () => {
    if (sim.speed > 0 || sim.door > 0) return say('Stop and close the doors to change the train');
    openMenu(true);
  },
};
for (let i = 0; i < 6; i++) actions[`${i + 1}`] = () => sim.selectTrack(i);
const faster = () => held.has('arrowup') || held.has('w');
const slower = () => held.has('arrowdown') || held.has('s');

window.addEventListener('keydown', (e) => {
  if (!playing || e.metaKey || e.ctrlKey) return;
  const key = e.key.toLowerCase();
  held.add(key);
  if (key in actions || key.startsWith('arrow')) e.preventDefault();
  if (!e.repeat) actions[key]?.();
});
window.addEventListener('keyup', (e) => {
  held.delete(e.key.toLowerCase());
  if (playing && e.key === ' ') e.preventDefault();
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
function openMenu(open: boolean) {
  playing = !open;
  held.clear();
  snap = true;
  $('menu').hidden = !open;
  $('hud').hidden = open;
}

/** Takes a picture of a train for the menu. */
function portrait(t: Train) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color('#c4dcec');
  studio.environment = scene.environment;
  const light = new THREE.DirectionalLight('#fff4e0', 3);
  light.position.set(-20, 25, 25);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(200, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8d9a78' }));
  const engine = buildVehicle(t, 'loco', false).group;
  const car = buildVehicle(t, t.cars[0], false).group;
  car.position.z = -(pitchOf(t, 'loco') + pitchOf(t, t.cars[0])) / 2;
  studio.add(light, floor, engine, car);
  const lens = new THREE.PerspectiveCamera(17, 16 / 9, 1, 500);
  lens.position.set(-17, 6.5, pitchOf(t, 'loco') / 2 + 19);
  lens.lookAt(0, 2, 1.5);
  renderer.render(studio, lens);
  return canvas.toDataURL('image/jpeg', 0.9);
}

let started = false;
function buildMenu() {
  renderer.setPixelRatio(1);
  renderer.setSize(640, 360, false);
  for (const t of TRAINS) {
    const card = document.createElement('button');
    card.className = 'card';
    card.innerHTML = `<img alt="" src="${portrait(t)}"><b>${t.name}</b><small>${t.operator}, up to ${t.max} km/h</small>`;
    card.addEventListener('click', () => {
      if (started) sim.setTrain(t);
      else sim.start(t);
      started = true;
      card.blur();
      openMenu(false);
    });
    $('cards').append(card);
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
}
buildMenu();

function hint() {
  if (toastTime > 0) return toast;
  const next = sim.next;
  const gap = sim.yardGap;
  if (sim.touching) return 'Press C to connect the car';
  if (gap !== null && sim.dir === -1 && sim.parked.length) return `Car in ${Math.max(0, gap).toFixed(0)} m. Go slower than 10 km/h`;
  if (gap !== null && sim.dir === -1) return `Track ${sim.track + 1} is empty. You can leave cars here (U)`;
  const passing = STATIONS[sim.platform];
  if (passing && !sim.stopsAt(passing)) return `Only ${passing.country} trains stop in ${passing.name}. Drive on!`;
  if (sim.station >= 0) {
    const waiting = sim.people.some((p) => p.station === sim.station && p.state === 'wait');
    if (!sim.doorsOpen && sim.onboard.includes(sim.station)) return 'Travellers want to get out. Open the doors (D)';
    if (!sim.doorsOpen && waiting && sim.onboard.length < sim.seats) return 'Travellers are waiting. Open the doors (D)';
    if (sim.doorsOpen && sim.boarding) return 'Travellers are getting on and off';
    if (sim.doorsOpen) return 'Ready! Close the doors (D)';
    if (!STATIONS.some((st) => (st.s - STATIONS[sim.station].s) * sim.facing > 0)) return 'End of the line. Press E to drive back';
  }
  const past = sim.tail - sim.yard.junction;
  if (!sim.inYard && past > -90 && past < 90 && sim.speed < 15) {
    if (past < 3) return sim.dir === 1 ? `Yard: drive ${(5 - past).toFixed(0)} m further, then stop` : '';
    return sim.dir === 1 ? 'Stop, change direction (R) and back into the yard' : `Back up into track ${sim.track + 1}`;
  }
  const target = sim.stopTarget;
  if (sim.speed > 12 && !sim.stopping && target && (target === next || sim.train.freight || target.name === next?.name)) {
    return `${target.name} is close. Press Stop (Space)!`;
  }
  return '';
}

const CAR_NAMES: Record<Kind, string> = {
  loco: '', coach: 'Coach', bistro: 'Restaurant', container: 'Container', timber: 'Wood', tank: 'Tank', hopper: 'Gravel', autos: 'Autos',
};
const trackButtons = YARDS[-1].tracks.map((_, i) => {
  const button = document.createElement('button');
  button.addEventListener('click', () => sim.selectTrack(i));
  $('tracks').append(button);
  return button;
});
let shownTracks = '';

function syncYardPanel() {
  const tracks = sim.yards[sim.facing];
  const near = tracks.length > 1 && sim.tail < sim.yard.junction + 250;
  $('yard').hidden = !near;
  if (!near) return;
  const text = tracks.map((cars) => {
    const names = cars.map(({ v }) => CAR_NAMES[v.kind]);
    return [...new Set(names)].map((name) => `${names.filter((n) => n === name).length} × ${name}`).join(', ') || 'Empty';
  });
  const state = `${sim.track}|${text.join('|')}`;
  if (state === shownTracks) return;
  shownTracks = state;
  trackButtons.forEach((button, i) => {
    button.innerHTML = `<kbd>${i + 1}</kbd><span>${text[i]}</span>`;
    button.classList.toggle('chosen', i === sim.track);
  });
}

function syncHud() {
  const next = sim.next;
  const place = sim.inYard ? sim.yard.name : STATIONS[sim.station]?.name;
  const far = !next ? '' : next.distance > 995 ? `${(next.distance / 1000).toFixed(1)} km` : `${Math.round(next.distance / 10) * 10} m`;
  $('nextLabel').textContent = place ? 'You are in' : 'Next stop';
  $('nextName').textContent = place ?? next?.name ?? 'End of the line';
  $('nextDistance').textContent = place || !next ? '' : next.distance < 0 ? 'You are passing it' : far;
  $('onboard').textContent = `${sim.onboard.length}/${sim.seats}`;
  const { freight } = sim.train;
  $('onboardBox').hidden = freight;
  $('delivered').textContent = `${freight ? sim.carsDelivered : sim.delivered}`;
  $('deliveredText').textContent = freight ? 'delivered' : 'arrived';
  syncYardPanel();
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
  if (playing) sim.update(dt, faster(), slower());
  toastTime -= dt;
  syncTrain();
  syncPeople(time);
  syncSmoke(dt);
  world.turnWheel(time);
  world.setSwitches(sim.facing === -1 ? sim.track : -1);
  const rear = sim.dir === 1 ? sim.tail : sim.head;
  const reach = sim.speed ? 50 + sim.speed * 7 : 0;
  const [a, b] = [sim.lineS(rear - sim.dir * 8), sim.lineS((sim.dir === 1 ? sim.head : sim.tail) + sim.dir * reach)];
  world.updateCrossings(dt, time, Math.min(a, b), Math.max(a, b));
  for (const g of guests) g.group.visible = Math.abs(g.s - sim.lineS(sim.head)) < 1800;
  moveCamera(dt);
  const centre = sim.frame(sim.dir === 1 ? sim.head - 40 : sim.tail + 40).pos;
  sun.target.position.copy(centre);
  sun.position.copy(centre).add(new THREE.Vector3(120, 190, 150));
  sky.position.copy(camera.position).setY(0);
  if (playing) syncHud();
}

let previous = 0;
renderer.setAnimationLoop((ms) => {
  const time = ms / 1000;
  step(Math.min(time - previous, 0.05), time);
  previous = time;
  renderer.render(scene, camera);
});

if (import.meta.env.DEV) Object.assign(window, { game: { sim, step, held, orbit, look, camera, scene, renderer, LENGTH, STATIONS, TRAINS, CROSSINGS } });
