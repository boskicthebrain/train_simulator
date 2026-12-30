import {
  JUNCTION, LENGTH, PLATFORM_HALF, STATIONS, YARD_CLEAR, YARD_LENGTH,
  along, mainFrame, mod, yardFrame,
} from './track';

export type Kind = 'loco' | 'coach' | 'bistro' | 'container' | 'timber';

/** Length from coupling to coupling. */
export const PITCH: Record<Kind, number> = { loco: 19.6, coach: 22.8, bistro: 22.8, container: 17.6, timber: 17.6 };
export const SEATS: Record<Kind, number> = { loco: 0, coach: 12, bistro: 6, container: 0, timber: 0 };
export const DOOR_INSET = 3.1;

const MAX_FORWARD = 160 / 3.6;
const MAX_REVERSE = 30 / 3.6;
export const MAX_COUPLING = 10 / 3.6;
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
}

let nextId = 1;
const vehicle = (kind: Kind): Vehicle => ({ id: nextId++, kind });

export class Sim {
  vehicles = [vehicle('loco'), vehicle('coach'), vehicle('coach')];
  /** Cars left in the yard, nearest to the junction first. `d` is the near end. */
  parked: { v: Vehicle; d: number }[] = [];
  head = STATIONS[0].s + 40;
  speed = 0;
  dir: 1 | -1 = 1;
  /** Junction position (unwrapped) while the back of the train is on the yard track. */
  yard: number | null = null;
  stopping = false;
  touching = false;
  doorsOpen = false;
  door = 0;
  people: Person[] = [];
  onboard: number[] = [];
  delivered = 0;
  private recoil = 0;
  private leaveTimer = 0;
  private arriveTimer = 0;

  constructor(private say: (text: string) => void) {
    let d = YARD_LENGTH - 3;
    for (const kind of ['timber', 'container', 'bistro', 'coach'] as Kind[]) {
      d -= PITCH[kind];
      this.parked.unshift({ v: vehicle(kind), d });
    }
    STATIONS.forEach((_, i) => {
      for (let n = 0; n < 11; n++) this.addWaiting(i);
    });
  }

  get length() {
    return this.vehicles.reduce((sum, v) => sum + PITCH[v.kind], 0);
  }
  get tail() {
    return this.head - this.length;
  }
  get seats() {
    return this.vehicles.reduce((sum, v) => sum + SEATS[v.kind], 0);
  }

  frame(u: number) {
    return this.yard !== null && u < this.yard ? yardFrame(this.yard - u) : mainFrame(u);
  }

  /** Centre of each vehicle, front to back. */
  centres() {
    let u = this.head;
    return this.vehicles.map((v) => {
      const c = u - PITCH[v.kind] / 2;
      u -= PITCH[v.kind];
      return c;
    });
  }

  /** Passenger doors that are next to the platform of a station. */
  doorsAt(station: number) {
    if (this.yard !== null) return [];
    const doors: number[] = [];
    this.centres().forEach((c, i) => {
      const { kind } = this.vehicles[i];
      if (!SEATS[kind]) return;
      const off = PITCH[kind] / 2 - DOOR_INSET;
      for (const s of [c - off, c + off]) {
        if (Math.abs(along(s, STATIONS[station].s)) < PLATFORM_HALF - 2) doors.push(s);
      }
    });
    return doors;
  }

  /** Index of the station the train is standing at, or -1. */
  get station() {
    return this.speed > 0 ? -1 : STATIONS.findIndex((_, i) => this.doorsAt(i).length > 0);
  }

  /** Next stop in driving direction and the distance to the ideal stopping point. */
  get next() {
    const middle = this.head - this.length / 2;
    return STATIONS.map((st, i) => {
      const gap = mod(this.dir * (st.s - middle) + 60, LENGTH) - 60;
      return { index: i, name: st.name, distance: gap };
    }).sort((a, b) => a.distance - b.distance)[0];
  }

  /** Free track behind the train in the yard, or null when not in the yard. */
  get yardGap() {
    if (this.yard === null) return null;
    return (this.parked[0]?.d ?? YARD_LENGTH) - (this.yard - this.tail);
  }

  reverse() {
    if (this.speed > 0) return this.say('Stop the train before you change direction');
    this.dir = this.dir === 1 ? -1 : 1;
    this.stopping = false;
  }

  toggleDoors() {
    if (this.speed > 0) return this.say('Stop the train before you open the doors');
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
    const d = this.yard === null ? -1 : this.yard - this.tail - PITCH[last.kind];
    if (d < YARD_CLEAR) return this.say('You can only leave cars in the yard. Back up further into it');
    if (this.onboard.length > this.seats - SEATS[last.kind]) return this.say('Travellers are still inside this car');
    this.vehicles.pop();
    this.parked.unshift({ v: last, d });
    this.touching = true;
    this.say('Car left in the yard');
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
    if (this.stopping) this.speed -= 3 * dt;
    else if (slower) this.speed -= 2.2 * dt;
    else if (faster) this.speed += 1.7 * dt;
    else this.speed -= 0.04 * dt;
    this.speed = Math.min(Math.max(this.speed, 0), this.dir === 1 ? MAX_FORWARD : MAX_REVERSE);
    if (this.speed === 0) this.stopping = false;

    const before = this.tail;
    this.head += this.dir * this.speed * dt + this.recoil * dt;
    this.recoil = Math.max(0, this.recoil - 1.5 * dt);

    if (this.yard === null && this.dir === -1) {
      const j = JUNCTION + Math.floor((before - JUNCTION) / LENGTH) * LENGTH;
      if (this.tail < j) this.yard = j;
    } else if (this.yard !== null && this.tail >= this.yard) {
      this.yard = null;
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

  private addWaiting(station: number) {
    const s = STATIONS[station].s + (Math.random() - 0.5) * 130;
    const lat = 3.4 + Math.random() * 3.2;
    this.people.push({
      id: nextId++, station, s, lat, home: { s, lat }, state: 'wait', door: 0, delay: 0, moving: false,
    });
  }

  private movePeople(dt: number) {
    const here = this.station;
    const open = here >= 0 && this.doorsOpen && this.door === 1;
    const doors = open ? this.doorsAt(here) : [];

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
          p.door = doors.reduce((a, b) => (Math.abs(along(b, p.s)) < Math.abs(along(a, p.s)) ? b : a));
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
        goal = { s: p.door, lat: Math.abs(along(p.door, p.s)) > 0.3 ? 2.6 : 1.2 };
      } else if (p.state === 'leave' && p.lat < 2.5) {
        goal = { s: p.door, lat: 2.6 };
      }
      const ds = along(goal.s, p.s);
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
        this.onboard.push((here + 1 + Math.floor(Math.random() * (STATIONS.length - 1))) % STATIONS.length);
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
