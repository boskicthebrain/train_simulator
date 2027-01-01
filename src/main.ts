import * as THREE from 'three';
import { buildVehicle } from './engines';
import { type CabInside, type CarInside, buildCab, buildCarInside } from './inside';
import { buildMap } from './map';
import { type Model, compact, dispose } from './parts';
import { buildPerson } from './people';
import { Route, walk } from './route';
import { Sim, type Vehicle } from './sim';
import { PLATFORM_Y } from './shapes';
import { type Country, type Dir, type Facing, type Frame, type Line, MAIN, STATIONS, WIEN, YARDS, hallFrame, yardFrame } from './track';
import { bakedVehicle, buildTraffic } from './traffic';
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
    if (view) {
      scene.remove(view.model.group);
      dispose(view.model.group);
    }
    view = { model: compact(buildVehicle(sim.train, v.kind, cabEnd, true)), train: sim.train, last: cabEnd };
    views.set(v.id, view);
    scene.add(view.model.group);
  }
  return view;
}

function placeVehicle(m: Pick<Model, 'group' | 'bogieOffset'> & Partial<Model>, centre: number, frame: (u: number) => Frame) {
  const front = frame(centre + m.bogieOffset);
  const back = frame(centre - m.bogieOffset);
  m.group.position.copy(front.pos).add(back.pos).multiplyScalar(0.5);
  m.group.lookAt(front.pos.clone().sub(back.pos).add(m.group.position));
  const heading = Math.atan2(front.pos.x - back.pos.x, front.pos.z - back.pos.z);
  m.bogies?.forEach((bogie, i) => {
    const f = i ? back : front;
    bogie.rotation.y = Math.atan2(f.tan.x, f.tan.z) - heading;
  });
}

/** Which side the platform is on in driving direction: 1 is right, -1 is left. */
const platformSide = () => {
  const { station, next } = sim;
  const i = station >= 0 ? station : next?.station;
  if (i === undefined) return 1;
  const stops = sim.route.stops.filter((stop) => stop.station === i);
  const at = stops.reduce((a, b) => (Math.abs(b.u - sim.head) < Math.abs(a.u - sim.head) ? b : a));
  return STATIONS[i].side * sim.route.locate(at.u).dir;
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
    const far = yardFrame(facing, 0, 0).pos.distanceTo(camera.position) > 3200;
    sim.yards[facing].forEach((cars, track) => {
      for (const { v, d } of cars) {
        if (far && views.get(v.id)?.train === sim.train) continue;
        placeVehicle(viewOf(v).model, -d - pitchOf(sim.train, v.kind) / 2, (u) => yardFrame(facing, track, -u));
      }
    });
  }
  // Cars of an earlier train that no longer exist
  const used = new Set([...sim.vehicles, ...Object.values(sim.yards).flat(2).map(({ v }) => v)].map((v) => v.id));
  for (const [id, { model }] of views) {
    if (used.has(id)) continue;
    scene.remove(model.group);
    dispose(model.group);
    views.delete(id);
  }
}

/** Trains of the home country that wait on the other tracks of the big stations. */
const guests = STATIONS.filter((st) => !st.village).flatMap((st, n) => {
  const own = TRAINS.filter((t) => t.operator === st.country && !t.freight && !t.old);
  return (st === WIEN ? [15.6, 20.4] : [14.6, -20.4]).map((offset, i) => {
    const train = own[(n * 2 + i) % own.length];
    const group = new THREE.Group();
    let s = st.s + 34;
    (['loco', ...train.cars.slice(0, 2)] as Kind[]).forEach((kind, k, all) => {
      const pitch = pitchOf(train, kind);
      const model = bakedVehicle(train, kind, k === all.length - 1 && isUnit(train));
      placeVehicle(model, s - pitch / 2, (u) => hallFrame(st, offset, u));
      s -= pitch;
      group.add(model.group);
    });
    scene.add(group);
    return { pos: st.line.frame(st.s).pos, group };
  });
});
const traffic = buildTraffic(scene);

const crowds = STATIONS.map((st) => st.line.frame(st.s).pos);
function syncPeople(time: number) {
  const seen = new Set<number>();
  for (const p of sim.people) {
    if (crowds[p.station].distanceTo(camera.position) > 1500) continue;
    seen.add(p.id);
    let view = people.get(p.id);
    if (!view) {
      view = buildPerson(p.id);
      people.set(p.id, view);
      scene.add(view.group);
    }
    const f = STATIONS[p.station].line.frame(p.s);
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
  const { model } = viewOf(sim.vehicles[0], sim.vehicles.length === 1);
  const { diesel } = sim.train;
  puffTimer -= dt;
  if (model.chimney && puffTimer <= 0) {
    puffTimer = diesel ? 0.12 : Math.max(0.016, 0.2 - sim.speed * 0.004);
    const puff = puffs[nextPuff++ % puffs.length];
    puff.age = 0;
    puff.mesh.position.copy(model.group.localToWorld(model.chimney.clone()));
  }
  for (const p of puffs) {
    p.age += dt;
    p.mesh.visible = p.age < 1.8;
    p.mesh.position.y += dt * 3.5;
    p.mesh.scale.setScalar((1 + p.age * 2.6) * (diesel ? 0.35 : 1));
    p.mesh.material.color.set(diesel ? '#6b6f73' : '#c9cdd1');
    p.mesh.material.opacity = Math.max(0, (diesel ? 0.4 : 0.8) * (1 - p.age / 1.8));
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

const depthAt = (u: number) => {
  const { line, s } = sim.route.locate(u);
  return line.tunnelDepth(s);
};

function moveCamera(dt: number) {
  const back = sim.dir === -1;
  const u = back ? sim.tail : sim.head;
  const f = sim.frame(u);
  const forward = f.tan.clone().multiplyScalar(sim.dir);
  let mode: (typeof VIEWS)[number] | 'front' = VIEWS[view];
  const coach = sim.vehicles.findIndex((v) => v.kind === 'coach' || v.kind === 'bistro');
  const carIndex = coach < 0 && seatsOf(sim.train, 'loco') ? 0 : coach;
  if (mode === 'car' && carIndex < 0) mode = 'outside';
  if (mode === 'locomotive' && back) mode = 'front';
  // The hill would hide the train from outside, so tunnels are shown from the front of the train.
  if ((mode === 'outside' || mode === 'sky') && (depthAt(u) > -14 || depthAt(u - sim.dir * 45) > -10)) mode = 'front';

  const fov = (mode === 'locomotive' || mode === 'car' ? 68 : 55) + Math.min(sim.speed / 222, 1) * 26;
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();

  if (mode === 'locomotive') {
    const v = viewOf(sim.vehicles[0], sim.vehicles.length === 1);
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
  arrowleft: () => sim.setSwitch(sim.switchAhead?.joint.side === -1),
  arrowright: () => sim.setSwitch(sim.switchAhead?.joint.side === 1),
  m: () => openMap(true),
  t: () => {
    if (sim.speed > 0 || sim.door > 0) return say('Stop and close the doors to change the train');
    openMenu(true);
  },
};
for (let i = 0; i < 6; i++) actions[`${i + 1}`] = () => sim.selectTrack(i);
const faster = () => held.has('arrowup') || held.has('w');
const slower = () => held.has('arrowdown') || held.has('s');

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (mapOpen && (key === 'm' || key === 'escape')) return openMap(false);
  if (!playing || e.metaKey || e.ctrlKey) return;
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

let mapOpen = false;
/** The player's train waits while the map is open. */
function openMap(open: boolean) {
  mapOpen = open;
  playing = !open;
  held.clear();
  $('map').hidden = !open;
  if (!open) return;
  // On a phone only a part of the map fits on the screen.
  syncMap();
  document.querySelector('#network .me')!.scrollIntoView({ block: 'center', inline: 'center' });
}
const drawMap = buildMap($('network'), (station) => {
  if (sim.driveTo(station)) {
    snap = true;
    openMap(false);
  } else $('mapText').textContent = toast;
});
const syncMap = () => drawMap(sim.route, sim.head, sim.target, traffic.runners, (i) => sim.stopsAt(STATIONS[i]));
$('closeMap').addEventListener('click', () => openMap(false));

/** Takes a picture of a train for the menu. */
function portrait(t: Train) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color('#c4dcec');
  studio.environment = scene.environment;
  const light = new THREE.DirectionalLight('#fff4e0', 3);
  light.position.set(-20, 25, 25);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(200, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8d9a78' }));
  const [next] = t.cars;
  const engine = buildVehicle(t, 'loco', !next && isUnit(t)).group;
  studio.add(light, floor, engine);
  if (next) {
    const car = buildVehicle(t, next, false).group;
    car.position.z = -(pitchOf(t, 'loco') + pitchOf(t, next)) / 2;
    studio.add(car);
  }
  const lens = new THREE.PerspectiveCamera(17, 16 / 9, 1, 500);
  lens.position.set(-17, 6.5, pitchOf(t, 'loco') / 2 + 19);
  lens.lookAt(0, 2, 1.5);
  renderer.render(studio, lens);
  const picture = canvas.toDataURL('image/jpeg', 0.88);
  dispose(studio);
  return picture;
}

let started = false;
function buildMenu() {
  renderer.setPixelRatio(1);
  renderer.setSize(480, 270, false);
  for (const country of ['SBB', 'ÖBB', 'ČD', 'DB'] as Country[]) {
    const title = document.createElement('h2');
    title.textContent = { SBB: 'SBB: Switzerland', ÖBB: 'ÖBB: Austria', ČD: 'ČD: Czechia', DB: 'DB: Germany' }[country];
    $('cards').append(title);
    for (const t of TRAINS.filter((one) => one.operator === country)) addCard(t);
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
}
function addCard(t: Train) {
    const card = document.createElement('button');
    card.className = 'card';
    card.innerHTML = `<img alt="" src="${portrait(t)}"><b>${t.name}</b><small>${t.type.startsWith(t.name) ? '' : `${t.type}, `}${t.freight ? 'freight, ' : ''}up to ${t.max} km/h</small>`;
    card.addEventListener('click', () => {
      const first = !started;
      if (started) sim.setTrain(t);
      else sim.start(t);
      started = true;
      card.blur();
      openMenu(false);
      if (!first) return;
      $('mapText').textContent = 'Where do you want to go? Choose a station';
      openMap(true);
    });
  $('cards').append(card);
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
    if (sim.station === sim.target) {
      return sim.after >= 0
        ? `Press E to turn around and drive to ${STATIONS[sim.after].name}`
        : `You are in ${STATIONS[sim.station].name}! Press M and choose the next station`;
    }
    if (!sim.route.stops.some(({ station, u }) => station !== sim.station && u > sim.head)) return 'End of the line. Press M and choose where to go, or E to drive back';
  }
  const past = sim.yard ? sim.tail - sim.yard.u : Infinity;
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
  const { yard } = sim;
  const tracks = yard ? sim.yards[yard.facing] : [];
  const near = yard && tracks.length > 1 && sim.tail < yard.u + 250;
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

/** Names of the first big stations on both ways after a switch. */
function switchNames(next: NonNullable<Sim['switchAhead']>) {
  const { joint } = next;
  const names = (stops: Route['stops']) => stops.map(({ station }) => STATIONS[station]).filter((st) => !st.village).slice(0, 2).map((st) => st.name.replace(/ (HB|Hbf|SBB|hl\.n\.)$/, '')).join(', ');
  const cities = (line: Line, s: number, dir: Dir) => names(new Route(walk(line, s, dir, () => false)).stops);
  // The way that is set also shows what comes after the following switches.
  const chosen = names(sim.route.stops.filter(({ u }) => u > next.u));
  const { branch, end } = joint;
  return {
    branch: next.taken ? chosen : end === 'start' ? cities(branch, 0, 1) : cities(branch, branch.length, -1),
    straight: next.taken ? cities(MAIN, joint.s, joint.dir) : chosen,
  };
}
let shownSwitch = '';

function syncSwitchPanel() {
  const next = sim.switchAhead;
  const near = next && next.distance < 5000 && !sim.inYard;
  $('switch').hidden = !near;
  if (!near) return;
  $('switchDistance').textContent = next.distance > 995 ? `${(next.distance / 1000).toFixed(1)} km` : `${Math.round(next.distance / 10) * 10} m`;
  const state = `${next.joint.branch.id}${next.joint.end}${next.taken}${sim.target}`;
  if (state === shownSwitch) return;
  shownSwitch = state;
  const names = switchNames(next);
  for (const [id, side] of [['switchLeft', -1], ['switchRight', 1]] as const) {
    const turnsOff = side === next.joint.side;
    $(id).querySelector('span')!.textContent = turnsOff ? names.branch : names.straight;
    $(id).classList.toggle('chosen', turnsOff === next.taken);
  }
}

function syncHud() {
  syncSwitchPanel();
  $('goal').textContent = sim.target >= 0 ? `To ${STATIONS[sim.after >= 0 ? sim.after : sim.target].name}` : '';
  const next = sim.next;
  const place = sim.inYard ? sim.yard?.name : STATIONS[sim.station]?.name;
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

const seen = new THREE.Vector3(Infinity, 0, 0);
function step(dt: number, time: number) {
  if (playing) sim.update(dt, faster(), slower());
  toastTime -= dt;
  syncTrain();
  syncPeople(time);
  syncSmoke(dt);
  traffic.update(playing || mapOpen || !started ? dt : 0, sim, camera.position);
  world.setSwitches(sim.yard?.facing === -1 ? sim.track : -1);
  const rear = sim.dir === 1 ? sim.tail : sim.head;
  const reach = sim.speed ? 50 + sim.speed * 7 : 0;
  const [a, b] = [rear - sim.dir * 8, (sim.dir === 1 ? sim.head : sim.tail) + sim.dir * reach];
  for (const g of guests) g.group.visible = g.pos.distanceTo(camera.position) < 1800;
  moveCamera(dt);
  // After a jump to another place the land is built at once.
  const jumped = camera.position.distanceTo(seen) > 700;
  seen.copy(camera.position);
  world.update(dt, time, camera.position, [...sim.route.occupied(Math.min(a, b), Math.max(a, b)), ...traffic.busy()], jumped ? 600 : 3);
  if (mapOpen) syncMap();
  const centre = sim.frame(sim.dir === 1 ? sim.head - 40 : sim.tail + 40).pos;
  sun.target.position.copy(centre);
  sun.position.copy(centre).add(new THREE.Vector3(120, 190, 150));
  sky.position.copy(camera.position).setY(0);
  if (playing || mapOpen) syncHud();
}

let previous = 0;
renderer.setAnimationLoop((ms) => {
  const time = ms / 1000;
  step(Math.min(time - previous, 0.05), time);
  previous = time;
  renderer.render(scene, camera);
});

if (import.meta.env.DEV) Object.assign(window, { game: { sim, step, held, orbit, look, camera, scene, renderer, STATIONS, TRAINS, traffic } });
