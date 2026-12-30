import {
  LENGTH, PLATFORM_HALF, STATIONS, YARDS,
  type Facing, type Station, lineS, routeFrame, yardClear, yardFrame,
} from './track';
import { type Kind, type Train, doorOffsets, pitchOf, seatsOf } from './trains';

const MAX_REVERSE = 30 / 3.6;
const LINE_END = 5;
const MAX_COUPLING = 10 / 3.6;
const PLATFORM_CROWD = 14;

export interface Person {
  id: number;
  station: number;
  s: number;
  lat: number;
  home: { s: number; lat: number };
  state: 'wait' | 'board' | 'leave';
  door: number;
  delay: number;
  moving: boolean;
}

export interface Vehicle {
  id: number;
  kind: Kind;
  /** Yard the car comes from. */
  from: Facing;
}

let nextId = 1;
const vehicle = (kind: Kind, from: Facing = 1): Vehicle => ({ id: nextId++, kind, from });

const YARD_CARS: Record<Facing, Kind[][]> = {
  1: [['coach', 'bistro', 'container', 'timber']],
  [-1]: [
    ['coach', 'coach', 'bistro'],
    ['tank', 'tank', 'tank', 'tank'],
    ['container', 'container', 'container', 'container'],
    ['hopper', 'hopper', 'timber', 'timber'],
    ['autos', 'autos', 'autos'],
    [],
  ],
};

export class Sim {
  vehicles = [vehicle('loco'), vehicle('coach'), vehicle('coach')];
  /** Cars on each yard track, nearest to the junction first. `d` is the near end. */
  yards: Record<Facing, { v: Vehicle; d: number }[][]>;
  /** Yard track the switches are set to. */
  track = 0;
  facing: Facing = 1;
  /** Front of the train, in metres along its route. */
  head = STATIONS[0].s + 40;
  travelled = 0;
  speed = 0;
  dir: 1 | -1 = 1;
  /** The back of the train is on the yard track. */
  inYard = false;
  stopping = false;
  touching = false;
  doorsOpen = false;
  door = 0;
  people: Person[] = [];
  onboard: number[] = [];
  delivered = 0;
  carsDelivered = 0;
  private brake = 1;
  private recoil = 0;
  private leaveTimer = 0;
  private arriveTimer = 0;

  constructor(private say: (text: string) => void, public train: Train) {
    const fill = (facing: Facing) => YARD_CARS[facing].map((kinds, track) => {
      const yard = YARDS[facing];
      const total = kinds.reduce((sum, kind) => sum + pitchOf(train, kind), 0);
      let d = Math.min(yardClear(facing, track) + 75, yard.length - 3 - total);
      return kinds.map((kind) => {
        const car = { v: vehicle(kind, facing), d };
        d += pitchOf(train, kind);
        return car;
      });
    });
    this.yards = { 1: fill(1), [-1]: fill(-1) };
    STATIONS.forEach((_, i) => {
      for (let n = 0; n < 11; n++) this.addWaiting(i);
    });
  }

  get parked() {
    return this.yards[this.facing][this.track];
  }
  get yard() {
    return YARDS[this.facing];
  }
  get length() {
    return this.vehicles.reduce((sum, v) => sum + pitchOf(this.train, v.kind), 0);
  }
  get tail() {
    return this.head - this.length;
  }
  get seats() {
    return this.vehicles.reduce((sum, v) => sum + seatsOf(this.train, v.kind), 0);
  }

  frame(u: number) {
    const { junction } = this.yard;
    return this.inYard && u < junction ? yardFrame(this.facing, this.track, junction - u) : routeFrame(this.facing, u);
  }

  lineS(u: number) {
    return lineS(this.facing, u);
  }

  /** Centre of each vehicle, front to back. */
  centres() {
    let u = this.head;
    return this.vehicles.map((v) => {
      const pitch = pitchOf(this.train, v.kind);
      u -= pitch;
      return u + pitch / 2;
    });
  }

  /** Passenger doors that are next to the platform of a station, as positions on the line. */
  doorsAt(station: number) {
    if (this.inYard) return [];
    const doors: number[] = [];
    this.centres().forEach((c, i) => {
      for (const off of doorOffsets(this.train, this.vehicles[i].kind, i === this.vehicles.length - 1)) {
        const s = lineS(this.facing, c + off);
        if (Math.abs(s - STATIONS[station].s) < PLATFORM_HALF - 2) doors.push(s);
      }
    });
    return doors;
  }

  stopsAt(st: Station) {
    return !st.village || st.country === this.train.operator;
  }

  /** Station whose platform the train is standing at, whether it may stop there or not. */
  get platform() {
    if (this.speed > 0 || this.inYard) return -1;
    const cars = this.centres().map((c) => this.lineS(c));
    return STATIONS.findIndex((st) => cars.some((s) => Math.abs(s - st.s) < PLATFORM_HALF));
  }

  /** Index of the station the train is stopping at, or -1. */
  get station() {
    const i = this.platform;
    return i >= 0 && this.stopsAt(STATIONS[i]) ? i : -1;
  }

  /** Next stop in driving direction and the distance to the ideal stopping point. */
  get next() {
    const middle = lineS(this.facing, this.head - this.length / 2);
    return STATIONS.filter((st) => this.stopsAt(st))
      .map((st) => ({ ...st, distance: this.facing * this.dir * (st.s - middle) }))
      .filter((st) => st.distance > -60)
      .sort((a, b) => a.distance - b.distance)[0];
  }

  /** Free track behind the train in the yard, or null when not in the yard. */
  get yardGap() {
    return this.inYard ? (this.parked[0]?.d ?? this.yard.length) - (this.yard.junction - this.tail) : null;
  }

  /** Puts the train into the first station of its country. */
  start(train: Train) {
    this.facing = train.operator === 'SBB' ? 1 : -1;
    this.setTrain(train);
    for (const v of this.vehicles) v.from = this.facing;
    this.head = STATIONS[0].s + 40;
  }

  setTrain(train: Train) {
    if (train.freight !== this.train.freight) {
      this.vehicles = [this.vehicles[0], ...train.cars.map((kind) => vehicle(kind, this.facing))];
      this.onboard = [];
    }
    this.train = train;
    this.onboard = this.onboard.map((i) => (this.stopsAt(STATIONS[i]) ? i : this.destination(-1)));
    if (!this.inYard) this.head = Math.max(this.head, this.length + LINE_END);
  }

  selectTrack(track: number) {
    if (track >= this.yard.tracks.length || track === this.track) return;
    if (this.inYard) return this.say('Drive out of the yard before you change the track');
    this.track = track;
    this.say(`The switches are set to track ${track + 1}`);
  }

  /** Moves the locomotive to the other end, so the train can drive back. */
  turn() {
    if (this.station < 0) return this.say('Stop at a station to drive back');
    if (this.doorsOpen || this.door > 0) return this.say('Close the doors first (D)');
    this.head = LENGTH - this.tail;
    this.facing = this.facing === 1 ? -1 : 1;
    this.dir = 1;
    this.vehicles = [this.vehicles[0], ...this.vehicles.slice(1).reverse()];
    this.track = 0;
    const ahead = STATIONS.filter((st) => this.stopsAt(st) && (st.s - this.lineS(this.head)) * this.facing > 0);
    const target = this.facing === 1 ? ahead[0] : ahead[ahead.length - 1];
    this.say(target ? `Ready to drive to ${target.name}` : 'This is the end of the line');
  }

  /** Distance the train needs to stop with full brakes. */
  get stoppingDistance() {
    return 4 * (this.speed - 12 * Math.log(1 + this.speed / 12));
  }

  /** Place where `stop` would halt the train: the next platform or just behind the yard switch. */
  get stopTarget() {
    if (this.dir === -1 || this.speed === 0) return;
    const reach = (distance: number) => {
      const ratio = this.stoppingDistance / distance;
      return ratio > 0.5 && ratio < 1.25;
    };
    if (this.next && reach(this.next.distance)) return this.next;
    const distance = this.yard.junction + 8 - this.tail;
    if (reach(distance)) return { name: 'The yard switch', distance };
  }

  stop() {
    if (this.speed === 0 || this.stopping) return;
    const target = this.stopTarget;
    this.brake = target ? this.stoppingDistance / target.distance : 1;
    this.stopping = true;
  }

  reverse() {
    if (this.speed > 0) return this.say('Stop the train before you change direction');
    this.dir = this.dir === 1 ? -1 : 1;
    this.stopping = false;
  }

  toggleDoors() {
    if (this.train.freight) return this.say('This is a freight train. It has no doors for travellers');
    if (this.speed > 0) return this.say('Stop the train before you open the doors');
    const st = STATIONS[this.platform];
    if (st && !this.stopsAt(st)) return this.say(`Only ${st.country} trains stop in ${st.name}`);
    this.doorsOpen = !this.doorsOpen;
  }

  couple() {
    if (!this.touching || !this.parked.length) return this.say('Back up slowly until you touch a car in the yard');
    this.vehicles.push(this.parked.shift()!.v);
    this.touching = this.parked.length > 0 && this.yardGap! < 0.3;
    this.say(this.touching ? 'Connected! Press C again for the next car' : 'Connected!');
  }

  uncouple() {
    const last = this.vehicles[this.vehicles.length - 1];
    if (this.vehicles.length === 1) return this.say('There are no cars to leave behind');
    if (this.speed > 0) return this.say('Stop the train first');
    const d = !this.inYard ? -1 : this.yard.junction - this.tail - pitchOf(this.train, last.kind);
    if (d < yardClear(this.facing, this.track)) return this.say('You can only leave cars in the yard. Back up further into it');
    if (this.onboard.length > this.seats - seatsOf(this.train, last.kind)) return this.say('Travellers are still inside this car');
    this.vehicles.pop();
    this.parked.unshift({ v: last, d });
    this.touching = true;
    if (last.from !== this.facing) this.carsDelivered++;
    last.from = this.facing;
    this.say(`Car left on track ${this.track + 1}`);
  }

  update(dt: number, faster: boolean, slower: boolean) {
    this.drive(dt, faster, slower);
    this.door = Math.min(1, Math.max(0, this.door + (this.doorsOpen ? dt : -dt) / 1.2));
    this.movePeople(dt);
  }

  private drive(dt: number, faster: boolean, slower: boolean) {
    if (faster && (this.doorsOpen || this.door > 0)) {
      this.say('Close the doors first (D)');
      faster = false;
    }
    if (faster) this.stopping = false;
    if (this.stopping) this.speed -= (3 + this.speed * 0.25) * this.brake * dt;
    else if (slower) this.speed -= (2.2 + this.speed * 0.2) * dt;
    else if (faster) this.speed += (1.7 + this.speed * 0.18) * dt;
    else this.speed -= 0.04 * dt;
    this.speed = Math.min(Math.max(this.speed, 0), this.dir === 1 ? this.train.max / 3.6 : MAX_REVERSE);
    if (this.speed === 0) this.stopping = false;

    const before = this.tail;
    const move = (this.dir * this.speed + this.recoil) * dt;
    this.head += move;
    this.travelled += move;
    this.recoil -= Math.sign(this.recoil) * Math.min(Math.abs(this.recoil), 1.5 * dt);

    const { junction } = this.yard;
    if (before >= junction && this.tail < junction) this.inYard = true;
    else if (this.tail >= junction) this.inYard = false;

    const over = Math.max(0, this.head - (LENGTH - LINE_END)) || Math.min(0, this.tail - LINE_END);
    if (over && !this.inYard) {
      this.head -= over;
      if (this.speed > MAX_COUPLING) {
        this.recoil = -2 * Math.sign(over);
        this.say('Bump! This is the end of the line');
      }
      this.speed = 0;
    }

    const gap = this.yardGap;
    if (gap !== null && gap <= 0) {
      this.head -= gap;
      if (this.speed > MAX_COUPLING) {
        this.recoil = 2;
        this.say('Bump! Too fast. Go slower than 10 km/h');
      } else if (this.parked.length && this.speed > 0) {
        this.touching = true;
      }
      this.speed = 0;
    } else if (gap === null || gap > 0.3) {
      this.touching = false;
    }
  }

  /** Travellers prefer stations ahead of the train. */
  private destination(here: number) {
    const others = STATIONS.map((_, i) => i).filter((i) => i !== here && this.stopsAt(STATIONS[i]));
    const ahead = others.filter((i) => (i - here) * this.facing > 0);
    const options = ahead.length ? ahead : others;
    return options[Math.floor(Math.random() * options.length)];
  }

  private addWaiting(station: number) {
    const s = STATIONS[station].s + (Math.random() - 0.5) * 130;
    const lat = 3.4 + Math.random() * 3.2;
    this.people.push({
      id: nextId++, station, s, lat, home: { s, lat }, state: 'wait', door: 0, delay: 0, moving: false,
    });
  }

  private movePeople(dt: number) {
    const here = this.station;
    const doors = here >= 0 && this.doorsOpen && this.door === 1 ? this.doorsAt(here) : [];
    const open = doors.length > 0;

    if (open) {
      this.leaveTimer -= dt;
      const i = this.onboard.indexOf(here);
      if (i >= 0 && this.leaveTimer <= 0) {
        this.onboard.splice(i, 1);
        this.delivered++;
        this.leaveTimer = 0.3;
        const door = doors[Math.floor(Math.random() * doors.length)];
        this.people.push({
          id: nextId++, station: here, s: door, lat: 1.3, state: 'leave', door, delay: 0, moving: true,
          home: { s: door + (Math.random() - 0.5) * 20, lat: 7.6 },
        });
      }
      if (i < 0) {
        let free = this.seats - this.onboard.length - this.people.filter((p) => p.state === 'board').length;
        for (const p of this.people) {
          if (free <= 0) break;
          if (p.state !== 'wait' || p.station !== here) continue;
          p.state = 'board';
          p.delay = Math.random() * 1.5;
          p.door = doors.reduce((a, b) => (Math.abs(b - p.s) < Math.abs(a - p.s) ? b : a));
          free--;
        }
      }
    }

    this.people = this.people.filter((p) => {
      if (p.state === 'board' && !open) p.state = 'wait';
      p.delay -= dt;
      let goal = p.home;
      if (p.state === 'board') {
        if (p.delay > 0) return true;
        goal = { s: p.door, lat: Math.abs(p.door - p.s) > 0.3 ? 2.6 : 1.2 };
      } else if (p.state === 'leave' && p.lat < 2.5) {
        goal = { s: p.door, lat: 2.6 };
      }
      const ds = goal.s - p.s;
      const dl = goal.lat - p.lat;
      const dist = Math.hypot(ds, dl);
      const step = Math.min(dist, 3.6 * dt);
      p.moving = dist > 0.05;
      if (p.moving) {
        p.s += (ds / dist) * step;
        p.lat += (dl / dist) * step;
      }
      if (p.state === 'leave' && p.lat >= 7.5) return false;
      if (p.state === 'board' && p.lat <= 1.25) {
        this.onboard.push(this.destination(here));
        return false;
      }
      return true;
    });

    this.arriveTimer -= dt;
    if (this.arriveTimer <= 0) {
      this.arriveTimer = 3;
      STATIONS.forEach((_, i) => {
        if (i !== here && this.people.filter((p) => p.station === i).length < PLATFORM_CROWD) this.addWaiting(i);
      });
    }
  }

  get boarding() {
    return this.people.some((p) => p.state !== 'wait') || (this.station >= 0 && this.onboard.includes(this.station));
  }
}
