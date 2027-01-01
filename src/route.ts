import { type Dir, type Frame, type Joint, JOINTS, type Line, MAIN, STATIONS, YARDS, flip } from './track';

export interface Leg { line: Line; from: number; to: number }
type Choose = (joint: Joint) => boolean;
const dirOf = (leg: Leg): Dir => (leg.to > leg.from ? 1 : -1);

/** Tracks ahead of a position up to the end of the line. `choose` decides at each switch whether to turn off. */
export function walk(line: Line, s: number, dir: Dir, choose: Choose): Leg[] {
  const legs: Leg[] = [];
  for (;;) {
    const turnOff = line === MAIN && JOINTS
      .filter((j) => j.dir === dir && (j.s - s) * dir > 0)
      .sort((a, b) => (a.s - b.s) * dir)
      .find(choose);
    if (turnOff) {
      legs.push({ line, from: s, to: turnOff.s });
      line = turnOff.branch;
      [s, dir] = turnOff.end === 'start' ? [0, 1] : [line.length, -1];
      continue;
    }
    const to = dir > 0 ? line.length : 0;
    legs.push({ line, from: s, to });
    const joint = JOINTS.find((j) => j.branch === line && j.end === (dir > 0 ? 'end' : 'start'));
    if (!joint) return legs;
    line = MAIN;
    s = joint.s;
    dir = -joint.dir as Dir;
  }
}

/** The way a train drives. Positions on it are metres `u` from its beginning. */
export class Route {
  legs: (Leg & { u: number; dir: Dir })[] = [];
  length = 0;
  stops: { station: number; u: number }[] = [];
  joints: { u: number; joint: Joint; taken: boolean }[] = [];

  constructor(legs: Leg[]) {
    for (const leg of legs) {
      const dir = dirOf(leg);
      const last = this.legs[this.legs.length - 1];
      if (last && last.line === leg.line && last.dir === dir && Math.abs(last.to - leg.from) < 0.01) last.to = leg.to;
      else this.legs.push({ ...leg, u: this.length, dir });
      this.length += Math.abs(leg.to - leg.from);
    }
    this.legs.forEach((leg, i) => {
      const at = (s: number) => leg.u + (s - leg.from) * leg.dir;
      const inside = (s: number) => (s - leg.from) * leg.dir > 0 && (leg.to - s) * leg.dir >= -0.01;
      STATIONS.forEach((st, station) => {
        if (st.line === leg.line && inside(st.s)) this.stops.push({ station, u: at(st.s) });
      });
      const next = this.legs[i + 1];
      if (leg.line !== MAIN) return;
      for (const joint of JOINTS) {
        if (joint.dir !== leg.dir || !inside(joint.s)) continue;
        this.joints.push({ u: at(joint.s), joint, taken: Math.abs(joint.s - leg.to) < 0.01 && next?.line === joint.branch });
      }
    });
    this.stops.sort((a, b) => a.u - b.u);
    this.joints.sort((a, b) => a.u - b.u);
  }

  /** Way through a position, from one end of the line to the other. */
  static through(line: Line, s: number, dir: Dir, choose: Choose) {
    const behind = walk(line, s, -dir as Dir, () => false);
    const route = new Route([...reversed(behind), ...walk(line, s, dir, choose)]);
    return { route, u: behind.reduce((sum, leg) => sum + Math.abs(leg.to - leg.from), 0) };
  }

  reversed() {
    return new Route(reversed(this.legs));
  }

  locate(u: number) {
    let leg = this.legs[0];
    for (const next of this.legs) if (next.u <= u) leg = next;
    return { line: leg.line, s: leg.from + (u - leg.u) * leg.dir, dir: leg.dir };
  }

  frame(u: number): Frame {
    const { line, s, dir } = this.locate(u);
    const f = line.frame(s);
    return dir < 0 ? flip(f) : f;
  }

  /** Keeps the way up to `u` and continues with other tracks from there. */
  changedAfter(u: number, ahead: Leg[]) {
    const behind = this.legs.filter((leg) => leg.u < u);
    const cut = behind.map((leg, i): Leg => (i === behind.length - 1 ? { ...leg, to: leg.from + (u - leg.u) * leg.dir } : leg));
    return new Route([...cut, ...ahead]);
  }

  /** Parts of the lines between two positions. */
  occupied(from: number, to: number) {
    return this.legs.filter((leg, i) => leg.u < to && (this.legs[i + 1]?.u ?? this.length) > from).map((leg) => {
      const end = leg.u + Math.abs(leg.to - leg.from);
      const a = leg.from + (Math.max(from, leg.u) - leg.u) * leg.dir;
      const b = leg.from + (Math.min(to, end) - leg.u) * leg.dir;
      return { line: leg.line, from: Math.min(a, b), to: Math.max(a, b) };
    });
  }

  /** The yard this way starts from, seen from a train at `u`. */
  yardAt(u: number) {
    const leg = this.legs.filter((l) => l.line === MAIN && l.u <= u && l.from === (l.dir > 0 ? 0 : MAIN.length)).pop();
    return leg && { ...YARDS[leg.dir], facing: leg.dir, u: leg.u + YARDS[leg.dir].junction };
  }
}
const reversed = (legs: Leg[]) => [...legs].reverse().map(({ line, from, to }) => ({ line, from: to, to: from }));

/** Shortest way to a station that lies ahead, or nothing. */
export function plan(line: Line, s: number, dir: Dir, station: number) {
  let best: { legs: Leg[]; distance: number } | undefined;
  for (let bits = 0; bits < 64; bits++) {
    let k = 0;
    const legs = walk(line, s, dir, () => k < 6 && ((bits >> k++) & 1) === 1);
    const stop = new Route(legs).stops.find((st) => st.station === station);
    if (stop && (!best || stop.u < best.distance - 1)) best = { legs, distance: stop.u };
  }
  return best;
}
