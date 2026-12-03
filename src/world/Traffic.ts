// Traffic that obeys the signals.
//   • Each car follows a route: inbound lane (through the bends and vertical
//     curves) → a curved path through the intersection → outbound lane.
//   • Car following uses the Intelligent Driver Model (smooth acceleration,
//     safe time headway, queues that discharge realistically).
//   • Signal rules: go on green; on yellow, stop if you comfortably can,
//     otherwise go (the "dilemma zone"); stop on red. Left turns go on a green
//     arrow, or on a flashing yellow arrow when there is a gap in oncoming traffic.
//   • In flash, red-flash approaches act like a stop sign and yellow-flash
//     approaches proceed with caution.
//   • Waiting cars place calls in the controller, just as loops and cameras do.
import * as THREE from 'three';
import { Car, randomKind } from './Cars';
import { LEGS, roadPoint, frameAt, ROAD } from './Roads';
import { THRU_PHASE, LEFT_PHASE, HAS_LEFT_LANE, LANE } from './layout';
import type { SignalSim, SimSnapshot } from '../sim/SignalSim';

type Move = 'left' | 'thru' | 'right';

const STOP_S = 14.6; // stop line, measured from the intersection center
const SPAWN_S = 322;
const END_S = 324;

class Route {
  pts: THREE.Vector3[] = [];
  cum: number[] = [];
  seg: number[] = []; // 0 inbound, 1 through the intersection, 2 outbound
  sv: number[] = []; // distance from the center along the leg (inbound/outbound)
  dStop = 0;
  dTurnEnd = 0;
  total = 0;
  constructor(
    public k: number,
    public exit: number,
    public move: Move,
  ) {
    const latIn = (_s: number) => (HAS_LEFT_LANE[k] ? (move === 'left' ? LANE.left : LANE.thru) : LANE.single);
    const latOut = lateralOutFor(exit, move);
    const push = (p: THREE.Vector3, seg: number, s: number) => {
      this.pts.push(p);
      this.seg.push(seg);
      this.sv.push(s);
    };
    for (let s = SPAWN_S; s > STOP_S; s -= 2) push(roadPoint(k, s, latIn(s)), 0, s);
    push(roadPoint(k, STOP_S, latIn(STOP_S)), 0, STOP_S);
    const p0 = roadPoint(k, STOP_S, latIn(STOP_S));
    const p3 = roadPoint(exit, STOP_S, latOut);
    const f0 = frameAt(k, STOP_S);
    const f3 = frameAt(exit, STOP_S);
    const d = p0.distanceTo(p3) * (move === 'thru' ? 0.33 : 0.42);
    const c1 = p0.clone().add(new THREE.Vector3(-f0.t.x, 0, -f0.t.y).multiplyScalar(d));
    const c2 = p3.clone().add(new THREE.Vector3(-f3.t.x, 0, -f3.t.y).multiplyScalar(d));
    const curve = new THREE.CubicBezierCurve3(p0, c1, c2, p3);
    const n = move === 'thru' ? 10 : 16;
    for (let i = 1; i < n; i++) push(curve.getPoint(i / n), 1, 0);
    for (let s = STOP_S; s <= END_S; s += 2) push(roadPoint(exit, s, latOut), 2, s);
    let acc = 0;
    this.pts.forEach((p, i) => {
      if (i > 0) acc += p.distanceTo(this.pts[i - 1]);
      this.cum.push(acc);
      if (this.seg[i] === 0) this.dStop = acc;
      if (this.seg[i] === 1) this.dTurnEnd = acc;
    });
    this.dTurnEnd = this.cum[this.seg.indexOf(2)];
    this.total = acc;
  }

  /** Index of the segment containing distance d. */
  private find(d: number) {
    let lo = 0;
    let hi = this.cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= d) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  sample(d: number, out: THREE.Vector3): THREE.Vector3 {
    const i = this.find(THREE.MathUtils.clamp(d, 0, this.total));
    const j = Math.min(i + 1, this.pts.length - 1);
    const span = this.cum[j] - this.cum[i] || 1;
    return out.lerpVectors(this.pts[i], this.pts[j], (d - this.cum[i]) / span);
  }

  /** Distance from the intersection center along the current leg (inbound or outbound). */
  legS(d: number): { seg: number; s: number } {
    const i = this.find(THREE.MathUtils.clamp(d, 0, this.total));
    const j = Math.min(i + 1, this.pts.length - 1);
    const span = this.cum[j] - this.cum[i] || 1;
    const t = (d - this.cum[i]) / span;
    return { seg: this.seg[i], s: THREE.MathUtils.lerp(this.sv[i], this.sv[j], t) };
  }
}

interface Agent {
  car: Car;
  route: Route;
  d: number; // distance of the car's center along the route
  v: number;
  v0: number;
  a: number;
  stoppedFor: number;
  passed: boolean; // front has crossed the stop line
  lane: number; // inbound lane index used for following (0 = left/single, 1 = right)
}

const EXITS: Record<Move, (k: number) => number> = {
  thru: (k) => (k + 2) % 4,
  left: (k) => (k + 3) % 4,
  right: (k) => (k + 1) % 4,
};

export class Traffic {
  group = new THREE.Group();
  private agents: Agent[] = [];
  private routes = new Map<string, Route>();
  private spawnT = [0, 3, 1.5, 6];
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  constructor(private sim: SignalSim) {
    this.group.name = 'traffic';
  }

  private route(k: number, move: Move) {
    const key = k + move;
    let r = this.routes.get(key);
    if (!r) {
      r = new Route(k, EXITS[move](k), move);
      this.routes.set(key, r);
    }
    return r;
  }

  get count() {
    return this.agents.length;
  }

  private spawn(k: number) {
    const main = LEGS[k].lanes === 4;
    const x = Math.random();
    const move: Move = main ? (x < 0.14 ? 'left' : x < 0.28 ? 'right' : 'thru') : x < 0.25 ? 'left' : x < 0.5 ? 'right' : 'thru';
    const lane = main ? (move === 'left' ? 0 : 1) : 0;
    // keep spacing at the spawn point
    for (const a of this.agents) {
      if (a.route.k !== k || a.passed) continue;
      const { seg, s } = a.route.legS(a.d);
      if (seg === 0 && s > SPAWN_S - 22 && (main ? a.lane === lane : true)) return;
    }
    const car = new Car(randomKind());
    const r = this.route(k, move);
    const v0 = (main ? 13.4 : 11.2) * (0.9 + Math.random() * 0.2); // 30 / 25 mph ± 10%
    const ag: Agent = { car, route: r, d: car.length / 2, v: v0 * 0.9, v0, a: 0, stoppedFor: 0, passed: false, lane };
    this.agents.push(ag);
    this.group.add(car.group);
    this.place(ag);
  }

  /** Signal indication facing this car's movement: go | caution | stop | stopSign | permissive. */
  private signalFor(ag: Agent, snap: SimSnapshot): 'go' | 'yellow' | 'stop' | 'stopSign' | 'caution' | 'permissive' {
    const k = ag.route.k;
    const thru = THRU_PHASE[k];
    const left = LEFT_PHASE[k];
    if (snap.mode === 'signals-off') return 'stopSign';
    if (snap.mode !== 'normal') {
      const yellowMain = snap.flashPattern === 'yellow-main' && (k === 0 || k === 2) && ag.route.move !== 'left';
      return yellowMain ? 'caution' : 'stopSign';
    }
    if (ag.route.move === 'left' && !HAS_LEFT_LANE[k]) {
      // shared lane: left turns are permissive on the green ball
      const iv = snap.phases[thru];
      return iv === 'G' ? 'permissive' : iv === 'Y' ? 'yellow' : 'stop';
    }
    if (ag.route.move === 'left') {
      const iv = snap.phases[left];
      if (iv === 'G') return 'go';
      if (snap.fyaActive[left]) return 'permissive';
      if (iv === 'Y') return 'yellow';
      return 'stop';
    }
    const iv = snap.phases[thru];
    return iv === 'G' ? 'go' : iv === 'Y' ? 'yellow' : 'stop';
  }

  /** Is oncoming through/right traffic close enough that a permissive left turn should wait? */
  private oncoming(k: number): boolean {
    const o = (k + 2) % 4;
    for (const a of this.agents) {
      if (a.route.k !== o || a.route.move === 'left') continue;
      const { seg, s } = a.route.legS(a.d);
      if (seg === 1) return true;
      if (seg === 0 && s < 60 && a.v > 1.0) return true;
      if (seg === 0 && s < 22) return true;
    }
    return false;
  }

  private intersectionBusy(): boolean {
    return this.agents.some((a) => a.route.legS(a.d).seg === 1);
  }

  step(dt: number, snap: SimSnapshot, night: boolean) {
    // spawn
    for (let k = 0; k < 4; k++) {
      this.spawnT[k] -= dt;
      if (this.spawnT[k] <= 0) {
        const mean = LEGS[k].lanes === 4 ? 6.5 : 12;
        this.spawnT[k] = mean * (0.4 + Math.random() * 1.2);
        if (this.agents.length < 46) this.spawn(k);
      }
    }

    const busy = this.intersectionBusy();
    for (const ag of this.agents) {
      const r = ag.route;
      const L = ag.car.length;
      const pos = r.legS(ag.d);
      const front = ag.d + L / 2;
      if (!ag.passed && front >= r.dStop) ag.passed = true;

      // ── leader: nearest car ahead in the same lane ──
      let gap = Infinity;
      let lv = 0;
      for (const o of this.agents) {
        if (o === ag) continue;
        let g = Infinity;
        if (o.route === r) {
          if (o.d > ag.d) g = o.d - o.car.length / 2 - front;
        } else {
          const op = o.route.legS(o.d);
          if (pos.seg === 0 && op.seg === 0 && o.route.k === r.k) {
            const sameLane = o.lane === ag.lane; // Elm St: everyone shares lane 0
            if (sameLane && op.s < pos.s) g = pos.s - L / 2 - (op.s + o.car.length / 2);
          } else if (pos.seg >= 1 && op.seg === 2 && o.route.exit === r.exit) {
            const sameLane = Math.abs(lateralOut(o.route) - lateralOut(r)) < 1;
            const myS = pos.seg === 2 ? pos.s : 14.6 - (r.dTurnEnd - ag.d);
            if (sameLane && op.s > myS) g = op.s - o.car.length / 2 - (myS + L / 2);
          }
        }
        if (g < gap) {
          gap = g;
          lv = o.v;
        }
      }

      // ── signal ──
      let v0 = ag.v0;
      if (r.move !== 'thru') {
        const toTurn = r.dStop - front;
        const turnV = r.move === 'left' ? 7 : 5;
        if (pos.seg === 1) v0 = Math.min(v0, turnV);
        else if (!ag.passed) v0 = Math.min(v0, turnV + Math.max(0, toTurn) * 0.35);
      }
      if (!ag.passed) {
        const gapStop = r.dStop - front;
        const sig = this.signalFor(ag, snap);
        let mustStop = false;
        if (sig === 'stop') mustStop = true;
        else if (sig === 'yellow') mustStop = gapStop > (ag.v * ag.v) / (2 * 3.4) - 1;
        else if (sig === 'permissive') mustStop = this.oncoming(r.k) && gapStop < 30;
        else if (sig === 'caution') v0 = Math.min(v0, 8);
        else if (sig === 'stopSign') mustStop = !(ag.stoppedFor > 2 && gapStop < 2.5 && !busy);
        if (mustStop && gapStop < gap) {
          gap = gapStop;
          lv = 0;
        }
        // detection: a waiting or approaching car places a call on its phase
        if (snap.mode === 'normal' && gapStop < 40 && (sig === 'stop' || sig === 'yellow' || (sig === 'permissive' && ag.v < 2))) {
          this.sim.placeCall(r.move === 'left' && HAS_LEFT_LANE[r.k] ? LEFT_PHASE[r.k] : THRU_PHASE[r.k]);
        }
      }

      // ── IDM ──
      const s0 = 2.2;
      const T = 1.3;
      const aMax = 2.2;
      const b = 3.2;
      const dv = ag.v - lv;
      const sStar = s0 + Math.max(0, ag.v * T + (ag.v * dv) / (2 * Math.sqrt(aMax * b)));
      let acc = aMax * (1 - Math.pow(ag.v / v0, 4) - (gap < 200 ? Math.pow(sStar / Math.max(gap, 0.1), 2) : 0));
      acc = THREE.MathUtils.clamp(acc, -8, aMax);
      ag.v = Math.max(0, ag.v + acc * dt);
      if (gap < 0.3) ag.v = 0;
      ag.d += ag.v * dt;
      ag.a = acc;
      ag.stoppedFor = ag.v < 0.15 ? ag.stoppedFor + dt : 0;
    }

    // move meshes, retire cars that left
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const ag = this.agents[i];
      if (ag.d > ag.route.total - ag.car.length) {
        this.group.remove(ag.car.group);
        this.agents.splice(i, 1);
        continue;
      }
      this.place(ag);
      ag.car.setLights(night, ag.a < -0.6 || ag.v < 0.3);
    }
  }

  private place(ag: Agent) {
    const r = ag.route;
    const L = ag.car.length;
    const p = r.sample(ag.d, this.tmp);
    const ahead = r.sample(ag.d + L * 0.35, this.tmp2).sub(r.sample(ag.d - L * 0.35, new THREE.Vector3()));
    const len = ahead.length() || 1;
    ahead.divideScalar(len);
    const g = ag.car.group;
    g.position.copy(p);
    g.rotation.set(0, Math.atan2(-ahead.z, ahead.x), Math.asin(THREE.MathUtils.clamp(ahead.y, -1, 1)));
  }
}

function lateralOutFor(exit: number, move: Move) {
  return HAS_LEFT_LANE[exit] ? (move === 'left' ? LANE.outInner : LANE.outOuter) : -LANE.single;
}
function lateralOut(r: Route) {
  return lateralOutFor(r.exit, r.move);
}

export { ROAD };
