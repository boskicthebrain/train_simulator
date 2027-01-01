import * as THREE from 'three';
import type { Busy } from './crossings';
import { buildVehicle } from './engines';
import { bake } from './parts';
import { Route } from './route';
import {
  type Dir, FLORIDSDORF, JOINTS, type Joint, LINES, type Line, MAIN, SBAHN, STATIONS, type Station, flip, laneFrame, turnsAt,
} from './track';
import { type Kind, TRAINS, type Train, isUnit, pitchOf } from './trains';

const BRAKE = 1.6;
const GAP = 60;
const VIEW = 2600;
const STATION_TIME = 14;

/** Long-distance and freight trains that drive through the whole network. */
const TYPES = [
  're460', 'pendolino', 'railjet', 'giruno', 'cdcargo', 'nightjet', 'icn', 'comfortjet', 'railcargo', 'cdrailjet',
  'transalpin', 'eso', 'twindexx', 're44', '1144', 'sbbcargo', 'brejlovec', 'hercules', 'panter', 'ae66',
  'ice3', 'ice4', 'br101', 'dbcargo', 'ic2', 'br103',
];
/** These trains go back and forth between Floridsdorf and the airport. */
const SBAHN_TYPES = ['4020', 'cat', 'talent'];

const baked = new Map<string, ReturnType<typeof bake>>();
/** Copies of the same car share their shapes and pictures. */
export function bakedVehicle(t: Train, kind: Kind, last: boolean) {
  const id = `${t.id}/${kind}/${last}`;
  if (!baked.has(id)) baked.set(id, bake(buildVehicle(t, kind, last)));
  const { group, bogieOffset } = baked.get(id)!;
  return { group: group.clone(), bogieOffset };
}

/** Switches next to each other are used by one train of the traffic at a time. */
const groups: Joint[][] = [];
for (const joint of [...JOINTS].sort((a, b) => a.s - b.s)) {
  const last = groups[groups.length - 1];
  if (last && joint.s - last[last.length - 1].s < 500) last.push(joint);
  else groups.push([joint]);
}
/** So far from the switch the tracks of both lines are clearly apart. */
const APART = 270;
const ZONES = groups.map((joints, id) => ({
  id, joints, centre: MAIN.frame(joints[0].s).pos,
  from: Math.min(...joints.map((j) => j.s - (j.end === 'end' ? APART : 60))),
  to: Math.max(...joints.map((j) => j.s + (j.end === 'start' ? APART : 60))),
}));

const inside = (zone: (typeof ZONES)[number], o: Busy) => (o.line === MAIN
  ? o.to > zone.from && o.from < zone.to
  : zone.joints.some((j) => j.branch === o.line && (j.end === 'start' ? o.from < APART : o.to > o.line.length - APART)));

/** Way of a train of the traffic. Only S-Bahn trains use the S-Bahn line, and they never leave it. */
function wayOf(shuttle: boolean, line: Line, s: number, dir: Dir) {
  if (!shuttle) return Route.through(line, s, dir, (joint) => joint.branch !== SBAHN && Math.random() < 0.5);
  const ends = [FLORIDSDORF.s - 110, SBAHN.length];
  const [from, to] = dir > 0 ? ends : [ends[1], ends[0]];
  return { route: new Route([{ line, from, to }]), u: Math.abs(s - from) };
}

export interface Player { route: Route; head: number; tail: number; speed: number; dir: Dir }

export class Runner {
  head: number;
  speed = 0;
  wait = 0;
  served = -1;
  length: number;
  route: Route;
  kinds: Kind[];

  constructor(public train: Train, line: Line, s: number, dir: Dir, public shuttle = false) {
    this.kinds = ['loco', ...train.cars, ...(train.freight ? train.cars.slice(0, 2) : [])];
    this.length = this.kinds.reduce((sum, kind) => sum + pitchOf(train, kind), 0);
    const { route, u } = wayOf(shuttle, line, s, dir);
    this.route = route;
    this.head = u + this.length / 2;
    this.speed = this.top;
  }
  get tail() {
    return this.head - this.length;
  }
  get top() {
    return THREE.MathUtils.clamp(this.train.max * 0.4, 130, 240) / (this.shuttle ? 5.5 : 3.6);
  }
  stopsAt(st: Station) {
    return !!st.terminal || (this.shuttle ? !!st.sbahn : !st.village && !this.train.freight);
  }
  frame(u: number) {
    const { line, s, dir } = this.route.locate(u);
    const f = laneFrame(line, dir, s);
    return dir < 0 ? flip(f) : f;
  }
  /** Parts of the way that lie in the zone of switches. */
  inZone(zone: (typeof ZONES)[number], from: number, to: number) {
    return this.route.occupied(from, to).some((o) => inside(zone, o));
  }
  /** Metres to the zone and to its end, or nothing if it is not ahead. */
  toZone(zone: (typeof ZONES)[number], reach: number) {
    let from: number | undefined;
    for (let d = 0; from !== undefined || d <= reach; d += 30) {
      const inside = this.inZone(zone, this.head + d, this.head + d + 30);
      if (inside) from ??= d;
      else if (from !== undefined) return { from, to: d };
    }
  }
}

export function buildTraffic(scene: THREE.Scene) {
  const lines = LINES.filter((line) => line !== SBAHN);
  const total = lines.reduce((sum, line) => sum + line.length, 0);
  const runners: Runner[] = [];
  TYPES.forEach((id, i) => {
    let s = ((i + 0.6) / TYPES.length) * total;
    const line = lines.find((l) => (s -= l.length) < 0)!;
    s = THREE.MathUtils.clamp(s + line.length, 900, line.length - 900);
    while (line === MAIN && ZONES.some((z) => s > z.from - 250 && s < z.to + 250)) s += 100;
    runners.push(new Runner(TRAINS.find((t) => t.id === id)!, line, s, i % 2 ? -1 : 1));
  });
  SBAHN_TYPES.forEach((id, i) => runners.push(
    new Runner(TRAINS.find((t) => t.id === id)!, SBAHN, 1900 + i * 1500, i % 2 ? -1 : 1, true),
  ));
  const models = new Map<Runner, { group: THREE.Group; bogieOffset: number }[]>();
  const owners = new Map<number, Runner>();
  const terminals = new Map<number, Runner>();

  /** Metres the runner may still drive. */
  function freeWay(r: Runner, player: Player) {
    const reach = (r.speed * r.speed) / (2 * BRAKE) + 260;
    let free = Infinity;

    for (const o of runners) {
      if (o === r) continue;
      const back = o.route.locate(o.tail);
      for (const leg of r.route.legs) {
        if (leg.line !== back.line || leg.dir !== back.dir) continue;
        const u = leg.u + (back.s - leg.from) * leg.dir;
        if (u < leg.u - 1 || u > leg.u + Math.abs(leg.to - leg.from) || u <= r.head - 5) continue;
        free = Math.min(free, u - GAP - r.head);
      }
    }

    for (const { station, u } of r.route.stops) {
      const st = STATIONS[station];
      const end = u + r.length / 2;
      // Both directions use the same track at a terminal, so only one train may be there.
      if (turnsAt(st)) {
        const last = u > r.route.length - 200;
        if (terminals.get(station) === r) {
          if (!last && r.tail > u + 330) terminals.delete(station);
        } else if (last && u - r.head < reach + 420) {
          const hold = u - 420 - r.head;
          if (!terminals.has(station) && free > hold + 100) terminals.set(station, r);
          else free = Math.min(free, hold);
        }
      }
      if (station === r.served || end < r.head - 1 || end > r.head + reach || !r.stopsAt(st)) continue;
      free = Math.min(free, end - r.head);
    }
    const { line, s } = r.route.locate(r.head);
    const here = line.samples[THREE.MathUtils.clamp(Math.round(s / line.step), 0, line.samples.length - 1)];

    for (const zone of ZONES) {
      const owner = owners.get(zone.id);
      if (here.distanceTo(zone.centre) > reach + 1100) {
        if (owner === r) owners.delete(zone.id);
        continue;
      }
      if (owner === r) {
        if (!r.inZone(zone, r.tail, r.head + reach)) owners.delete(zone.id);
        continue;
      }
      const way = r.toZone(zone, reach);
      if (!way) continue;
      // The player's train always goes first.
      const near = player.dir > 0 ? [player.tail, player.head + 200 + player.speed * 9] : [player.tail - 100, player.head];
      const playerNear = player.route.occupied(near[0], near[1]).some((o) => inside(zone, o));
      // Nobody may stop on the switches, so there has to be room behind them.
      const room = way.to + r.length + 20;
      if (!owner && !playerNear && free > room) owners.set(zone.id, r);
      else free = Math.min(free, way.from - 40);
    }
    return free;
  }

  function drive(r: Runner, dt: number, player: Player) {
    if (r.wait > 0) {
      r.wait -= dt;
      if (r.wait <= 0 && r.route.length - r.head < 260) {
        const { line, s, dir } = r.route.locate(r.tail);
        const { route, u } = wayOf(r.shuttle, line, s, -dir as Dir);
        r.route = route;
        r.head = u;
      }
      return;
    }
    const free = freeWay(r, player);
    const allowed = Math.min(r.top, Math.sqrt(2 * BRAKE * Math.max(0, free - 1)));
    r.speed = r.speed > allowed ? Math.max(allowed, r.speed - 6 * dt) : Math.min(allowed, r.speed + 1.1 * dt);
    r.head += Math.min(r.speed * dt, Math.max(0, free));
    const stop = r.route.stops.find(({ station, u }) => station !== r.served && r.stopsAt(STATIONS[station])
      && Math.abs(u + r.length / 2 - r.head) < 1.6);
    if (stop) {
      r.speed = 0;
      r.served = stop.station;
      r.wait = STATION_TIME;
    }
    // Forget the last station once the train has left it.
    if (r.served >= 0 && !r.route.stops.some(({ station, u }) => station === r.served && Math.abs(u - r.head) < 400)) r.served = -1;
  }

  function show(r: Runner, eye: THREE.Vector3) {
    const visible = r.frame(r.head - r.length / 2).pos.distanceTo(eye) < VIEW;
    let cars = models.get(r);
    if (!cars) {
      if (!visible) return;
      cars = r.kinds.map((kind, i) => bakedVehicle(r.train, kind, i === r.kinds.length - 1 && isUnit(r.train)));
      for (const car of cars) scene.add(car.group);
      models.set(r, cars);
    }
    let u = r.head;
    cars.forEach((car, i) => {
      const pitch = pitchOf(r.train, r.kinds[i]);
      car.group.visible = visible;
      if (visible) {
        const front = r.frame(u - pitch / 2 + car.bogieOffset).pos;
        const back = r.frame(u - pitch / 2 - car.bogieOffset).pos;
        car.group.position.copy(front).add(back).multiplyScalar(0.5);
        car.group.lookAt(front.sub(back).add(car.group.position));
      }
      u -= pitch;
    });
  }

  return {
    runners,
    update(dt: number, player: Player, eye: THREE.Vector3) {
      for (const r of runners) {
        drive(r, dt, player);
        show(r, eye);
      }
    },
    /** Tracks the traffic needs in the next seconds, for the level crossings. */
    busy: () => runners.flatMap((r) => r.route.occupied(r.tail - 8, r.head + (r.speed ? 40 + r.speed * 7 : 0))),
  };
}
