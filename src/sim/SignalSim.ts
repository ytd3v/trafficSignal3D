// A teaching-grade NEMA dual-ring, 8-phase actuated controller, plus a
// malfunction monitor (MMU/CMU) and a flasher. It is deliberately simple, but
// it follows the real rules:
//   • phases in the same ring run in sequence; rings cross the barrier together
//   • every green ends with a full yellow change + red clearance
//   • left turns are skipped when nobody is waiting; the main street rests in green
//   • "dual entry": if one ring has a call on a barrier side, the other ring
//     serves its through phase too
//   • pedestrians: concurrent WALK with the parallel through, or an exclusive
//     pedestrian phase (very common in Massachusetts)
//   • flashing yellow arrows are driven by the *opposing* through phase
//   • the monitor checks the outputs against a compatibility "program card" and
//     latches the cabinet into flash on a conflict, red fail, or short yellow

export interface ChannelOut {
  r: boolean;
  y: boolean;
  g: boolean;
}

export type Interval = 'G' | 'Y' | 'R' | 'off';
export type PedInterval = 'WALK' | 'FDW' | 'DW' | 'dark';
export type CabinetMode = 'normal' | 'mmu-flash' | 'police-flash' | 'startup-flash' | 'signals-off';
export type PedMode = 'concurrent' | 'exclusive';
export type FlashPattern = 'all-red' | 'yellow-main';
export type FaultKind = 'conflict' | 'red-fail' | 'short-yellow';

export interface PhaseTiming {
  minGreen: number;
  green: number; // planned green when served (simplified split)
  yellow: number;
  red: number;
}

// Main street 30 mph, side street 25 mph. Yellow from the ITE kinematic equation
// Y = t + 1.47v / (2a + 2Gg) with t = 1.0 s, a = 10 ft/s², G = 0:
//   30 mph → 1 + 44.1/20 = 3.2 s (rounded up to 3.5); 25 mph → 2.8 s (3.0 used)
// Red clearance = (W + L) / 1.47v ≈ (70 ft + 20 ft) / 44 ft/s ≈ 2.0 s.
export const TIMING: Record<number, PhaseTiming> = {
  1: { minGreen: 6, green: 8, yellow: 3.0, red: 2.0 },
  2: { minGreen: 8, green: 22, yellow: 3.5, red: 2.0 },
  3: { minGreen: 6, green: 7, yellow: 3.0, red: 2.0 },
  4: { minGreen: 8, green: 14, yellow: 3.0, red: 2.0 },
  5: { minGreen: 6, green: 8, yellow: 3.0, red: 2.0 },
  6: { minGreen: 8, green: 22, yellow: 3.5, red: 2.0 },
  7: { minGreen: 6, green: 7, yellow: 3.0, red: 2.0 },
  8: { minGreen: 8, green: 14, yellow: 3.0, red: 2.0 },
};

export const WALK = 7; // seconds (MUTCD minimum, normally)
// Pedestrian clearance (flashing don't walk) at 3.5 ft/s. Crossing the 4-lane
// main street ≈ 54 ft → 15.4 s → 16 s. Crossing the side street ≈ 54 ft too.
export const FDW: Record<number, number> = { 2: 16, 4: 16, 6: 16, 8: 16 };
export const EXCL_FDW = 20; // exclusive phase: longest crossing (some allow diagonal crossing)

export const PHASE_NAMES: Record<number, string> = {
  1: 'WB left',
  2: 'EB through',
  3: 'SB left',
  4: 'NB (all moves)',
  5: 'EB left',
  6: 'WB through',
  7: 'NB left',
  8: 'SB (all moves)',
};

/**
 * Elm St is one lane each way with no left-turn lanes, so its left turns are
 * permissive from the shared lane and phases 3 and 7 are not used. Their load
 * switches / switch packs are spares and stay dark.
 */
export const UNUSED_PHASES = new Set<number>([3, 7]);

// Ring/barrier structure
const RING = { A: [[1, 2], [5, 6]], B: [[3, 4], [7, 8]] } as const;
const OPPOSING_THRU: Record<number, number> = { 1: 2, 5: 6, 3: 4, 7: 8 };
const FYA_CHANNEL: Record<number, number> = { 1: 9, 3: 10, 5: 11, 7: 12 };
const PED_CHANNEL: Record<number, number> = { 2: 13, 4: 14, 6: 15, 8: 16 };
const MAIN_PHASES = [1, 2, 5, 6];

/** Channel pairs the "program card" allows to be active together. */
const COMPAT_PAIRS: [number, number][] = [
  // vehicles
  [1, 5], [1, 6], [2, 5], [2, 6], [3, 7], [3, 8], [4, 7], [4, 8],
  // flashing yellow arrows (9: WBL, 11: EBL, 10: SBL, 12: NBL)
  [9, 2], [9, 5], [9, 6], [9, 11], [11, 1], [11, 2], [11, 6],
  [10, 4], [10, 7], [10, 8], [10, 12], [12, 3], [12, 4], [12, 8],
  // pedestrians (13: P2 south xwalk, 15: P6 north, 14: P4 east, 16: P8 west)
  [13, 2], [13, 5], [13, 6], [13, 9], [13, 11],
  [15, 1], [15, 2], [15, 6], [15, 9], [15, 11],
  [14, 4], [14, 7], [14, 8], [14, 10], [14, 12],
  [16, 3], [16, 4], [16, 8], [16, 10], [16, 12],
  [13, 14], [13, 15], [13, 16], [14, 15], [14, 16], [15, 16],
];
const compat = new Set<string>();
for (const [a, b] of COMPAT_PAIRS) {
  compat.add(`${a}-${b}`);
  compat.add(`${b}-${a}`);
}
export function compatible(a: number, b: number) {
  return a === b || compat.has(`${a}-${b}`);
}

interface RingState {
  queue: number[];
  phase: number | null;
  interval: Interval;
  t: number; // time in interval
  plannedGreen: number;
  done: boolean; // finished its barrier group (waiting at barrier)
}

type Group = 'A' | 'B' | 'X';

export interface SimSnapshot {
  time: number;
  cycleTime: number;
  mode: CabinetMode;
  group: Group;
  phases: Record<number, Interval>;
  phaseTimer: Record<number, number>;
  peds: Record<number, PedInterval>;
  pedCountdown: Record<number, number>;
  calls: Record<number, boolean>;
  pedCalls: Record<number, boolean>;
  exclusiveCall: boolean;
  detectorActive: Record<number, boolean>;
  channels: ChannelOut[]; // 1..16 (index 0 unused)
  fyaActive: Record<number, boolean>;
  flashOn: boolean;
  fault: string | null;
  faultChannels: number[];
  pedMode: PedMode;
  flashPattern: FlashPattern;
  ftrTransferred: boolean;
}

export class SignalSim {
  time = 0;
  speed = 1;
  pedMode: PedMode = 'concurrent';
  flashPattern: FlashPattern = 'all-red';
  autoDemand = true;
  /** When modeled cars are present they place the vehicle calls; random demand is then pedestrians only. */
  trafficDrivesDemand = false;
  mode: CabinetMode = 'startup-flash';
  private modeT = 0;

  private group: Group = 'A';
  private rings: RingState[] = [this.newRing(), this.newRing()];
  private groupActive = false;
  private cycleStart = 0;
  private exclT = 0;
  private exclInterval: PedInterval | 'R' = 'DW';

  calls: Record<number, boolean> = { 1: false, 2: true, 3: false, 4: false, 5: false, 6: true, 7: false, 8: false };
  pedCalls: Record<number, boolean> = { 2: false, 4: false, 6: false, 8: false };
  exclusiveCall = false;
  private pedState: Record<number, PedInterval> = { 2: 'DW', 4: 'DW', 6: 'DW', 8: 'DW' };
  private pedT: Record<number, number> = { 2: 0, 4: 0, 6: 0, 8: 0 };
  private pedServing: Record<number, boolean> = { 2: false, 4: false, 6: false, 8: false };
  detectorActive: Record<number, boolean> = {};
  private detT: Record<number, number> = {};

  // monitor
  fault: string | null = null;
  faultChannels: number[] = [];
  private injected: FaultKind | null = null;
  private conflictT = 0;
  private redFailT: number[] = new Array(17).fill(0);
  private yellowT: number[] = new Array(17).fill(0);

  private nextDemand = 6;
  private flashClock = 0;

  constructor() {
    this.modeT = 0;
  }

  private newRing(): RingState {
    return { queue: [], phase: null, interval: 'R', t: 0, plannedGreen: 0, done: true };
  }

  // ───────────────────────── public controls ─────────────────────────

  placeCall(phase: number) {
    if (UNUSED_PHASES.has(phase)) return;
    this.calls[phase] = true;
    this.pulseDetector(phase);
  }

  pushButton(pedPhase: number) {
    if (this.pedMode === 'exclusive') this.exclusiveCall = true;
    else {
      this.pedCalls[pedPhase] = true;
      // a ped call on the side street also needs the side street served
      if (pedPhase === 4 || pedPhase === 8) this.calls[pedPhase] = true;
    }
    this.pulseDetector(100 + pedPhase);
  }

  setPedMode(m: PedMode) {
    if (m === this.pedMode) return;
    this.pedMode = m;
    // clear pending ped service so we don't strand a WALK
    for (const p of [2, 4, 6, 8]) {
      if (this.pedState[p] === 'WALK') {
        this.pedState[p] = 'FDW';
        this.pedT[p] = 0;
      }
    }
  }

  policeFlash(on: boolean) {
    if (on) {
      if (this.mode === 'normal' || this.mode === 'startup-flash') this.enterMode('police-flash');
    } else if (this.mode === 'police-flash') {
      this.enterMode('startup-flash');
    }
  }

  signalsOff(off: boolean) {
    if (off) this.enterMode('signals-off');
    else if (this.mode === 'signals-off') this.enterMode('startup-flash');
  }

  injectFault(kind: FaultKind) {
    if (this.mode !== 'normal') return;
    this.injected = kind;
  }

  resetMonitor() {
    this.fault = null;
    this.faultChannels = [];
    this.injected = null;
    this.conflictT = 0;
    this.redFailT.fill(0);
    if (this.mode === 'mmu-flash') this.enterMode('startup-flash');
  }

  // ───────────────────────── stepping ─────────────────────────

  private enterMode(m: CabinetMode) {
    this.mode = m;
    this.modeT = 0;
    if (m === 'startup-flash' || m === 'police-flash' || m === 'mmu-flash' || m === 'signals-off') {
      for (const r of this.rings) Object.assign(r, this.newRing());
      this.groupActive = false;
      for (const p of [2, 4, 6, 8]) {
        this.pedState[p] = 'DW';
        this.pedServing[p] = false;
      }
      this.exclInterval = 'DW';
    }
  }

  step(dtReal: number) {
    const dt = Math.min(dtReal, 0.1) * this.speed;
    // integrate in small sub-steps for stable timing at high speed
    const n = Math.max(1, Math.ceil(dt / 0.05));
    for (let i = 0; i < n; i++) this.tick(dt / n);
  }

  private tick(dt: number) {
    this.time += dt;
    this.modeT += dt;
    this.flashClock += dt;
    for (const k of Object.keys(this.detT)) {
      const id = Number(k);
      this.detT[id] -= dt;
      this.detectorActive[id] = this.detT[id] > 0;
    }

    if (this.autoDemand) this.generateDemand(dt);

    if (this.mode === 'startup-flash' && this.modeT > 6) {
      this.mode = 'normal';
      this.modeT = 0;
      this.startGroup('A');
    }

    if (this.mode === 'normal') {
      this.runController(dt);
      this.monitor(dt);
    }
  }

  private pulseDetector(id: number, dur = 1.2) {
    this.detT[id] = Math.max(this.detT[id] ?? 0, dur);
    this.detectorActive[id] = true;
  }

  private generateDemand(dt: number) {
    this.nextDemand -= dt;
    // stop-bar presence on any phase currently red with a call
    if (this.nextDemand > 0) return;
    this.nextDemand = 3 + Math.random() * 7;
    if (this.trafficDrivesDemand) {
      if (Math.random() < 0.45) this.pushButton([2, 4, 6, 8][Math.floor(Math.random() * 4)]);
      return;
    }
    const r = Math.random();
    if (r < 0.32) this.placeCall(Math.random() < 0.5 ? 4 : 8);
    else if (r < 0.52) this.placeCall([1, 5][Math.floor(Math.random() * 2)]);
    else if (r < 0.66) this.placeCall([3, 7][Math.floor(Math.random() * 2)]);
    else if (r < 0.78) this.pushButton([2, 4, 6, 8][Math.floor(Math.random() * 4)]);
    else this.pulseDetector([2, 6][Math.floor(Math.random() * 2)], 0.8); // main-street car passing
  }

  private sideDemand(): boolean {
    return this.calls[3] || this.calls[4] || this.calls[7] || this.calls[8] || (this.pedMode === 'concurrent' && (this.pedCalls[4] || this.pedCalls[8]));
  }

  private startGroup(gp: Group) {
    this.group = gp;
    this.groupActive = true;
    if (gp === 'A') this.cycleStart = this.time;
    if (gp === 'X') {
      this.exclInterval = 'WALK';
      this.exclT = 0;
      this.exclusiveCall = false;
      for (const r of this.rings) Object.assign(r, this.newRing());
      return;
    }
    const sets = RING[gp];
    sets.forEach((phases, ri) => {
      const ring = this.rings[ri];
      const [left, thru] = phases;
      const q: number[] = [];
      if (this.calls[left] && !UNUSED_PHASES.has(left)) q.push(left);
      q.push(thru); // dual entry: the through phase is always served on an active barrier side
      ring.queue = q;
      ring.done = false;
      this.startPhase(ring, q.shift()!);
    });
  }

  private startPhase(ring: RingState, phase: number) {
    ring.phase = phase;
    ring.interval = 'G';
    ring.t = 0;
    let g = TIMING[phase].green;
    // concurrent ped service lengthens the through green so WALK + FDW fit
    if (PED_CHANNEL[phase] && this.pedMode === 'concurrent' && this.pedCalls[phase]) {
      g = Math.max(g, WALK + FDW[phase] + 1);
      this.pedState[phase] = 'WALK';
      this.pedT[phase] = 0;
      this.pedServing[phase] = true;
      this.pedCalls[phase] = false;
    }
    ring.plannedGreen = g;
    this.calls[phase] = phase === 2 || phase === 6; // main street on recall
  }

  private runController(dt: number) {
    if (!this.groupActive) return;

    if (this.group === 'X') {
      this.exclT += dt;
      if (this.exclInterval === 'WALK' && this.exclT >= WALK) {
        this.exclInterval = 'FDW';
        this.exclT = 0;
      } else if (this.exclInterval === 'FDW' && this.exclT >= EXCL_FDW) {
        this.exclInterval = 'R';
        this.exclT = 0;
      } else if (this.exclInterval === 'R' && this.exclT >= 3) {
        this.exclInterval = 'DW';
        this.startGroup('A');
      }
      return;
    }

    // pedestrian timers (concurrent mode)
    for (const p of [2, 4, 6, 8]) {
      if (!this.pedServing[p]) continue;
      this.pedT[p] += dt;
      if (this.pedState[p] === 'WALK' && this.pedT[p] >= WALK) {
        this.pedState[p] = 'FDW';
        this.pedT[p] = 0;
      } else if (this.pedState[p] === 'FDW' && this.pedT[p] >= FDW[p]) {
        this.pedState[p] = 'DW';
        this.pedServing[p] = false;
      }
    }

    const otherSideWaiting =
      this.group === 'A'
        ? this.sideDemand() || this.exclusiveCall
        : true; // the main street is always waiting (recall)

    // Late ped calls on the main street while it rests in green: re-service WALK
    if (this.group === 'A' && this.pedMode === 'concurrent') {
      for (const ri of [0, 1]) {
        const ring = this.rings[ri];
        const p = ring.phase;
        if (p && PED_CHANNEL[p] && ring.interval === 'G' && this.pedCalls[p] && !this.pedServing[p] && ring.queue.length === 0) {
          this.pedState[p] = 'WALK';
          this.pedT[p] = 0;
          this.pedServing[p] = true;
          this.pedCalls[p] = false;
          ring.plannedGreen = Math.max(ring.plannedGreen, ring.t + WALK + FDW[p] + 1);
          // the other ring's last phase must hold too
          const o = this.rings[1 - ri];
          o.plannedGreen = Math.max(o.plannedGreen, ring.plannedGreen - ring.t + o.t);
        }
      }
    }

    for (const ring of this.rings) {
      if (ring.done || ring.phase == null) continue;
      ring.t += dt;
      const p = ring.phase;
      const tm = TIMING[p];
      const isLast = ring.queue.length === 0;
      if (ring.interval === 'G') {
        const met = ring.t >= ring.plannedGreen && !(this.pedServing[p] && this.pedState[p] !== 'DW');
        if (!isLast) {
          if (met) this.toYellow(ring);
        } else {
          // last phase before the barrier: both rings must terminate together
          const other = this.rings[this.rings.indexOf(ring) === 0 ? 1 : 0];
          const otherReady =
            other.done ||
            (other.queue.length === 0 &&
              other.interval === 'G' &&
              other.t >= other.plannedGreen &&
              !(other.phase && this.pedServing[other.phase] && this.pedState[other.phase] !== 'DW'));
          if (met && otherReady && otherSideWaiting) {
            this.toYellow(ring);
            if (!other.done && other.interval === 'G') this.toYellow(other);
          }
        }
      } else if (ring.interval === 'Y' && ring.t >= this.yellowTime(p)) {
        ring.interval = 'R';
        ring.t = 0;
      } else if (ring.interval === 'R' && ring.t >= tm.red) {
        if (ring.queue.length) this.startPhase(ring, ring.queue.shift()!);
        else {
          ring.done = true;
          ring.interval = 'R';
        }
      }
    }

    if (this.rings.every((r) => r.done)) {
      // cross the barrier
      if (this.group === 'A') {
        if (this.sideDemand()) this.startGroup('B');
        else if (this.exclusiveCall && this.pedMode === 'exclusive') this.startGroup('X');
        else this.startGroup('A');
      } else {
        if (this.exclusiveCall && this.pedMode === 'exclusive') this.startGroup('X');
        else this.startGroup('A');
      }
    }
  }

  private yellowTime(p: number) {
    return this.injected === 'short-yellow' && (p === 2 || p === 6) ? 1.4 : TIMING[p].yellow;
  }

  private toYellow(ring: RingState) {
    ring.interval = 'Y';
    ring.t = 0;
  }

  // ───────────────────────── outputs ─────────────────────────

  private phaseInterval(p: number): Interval {
    if (this.mode !== 'normal' || UNUSED_PHASES.has(p)) return 'off';
    for (const r of this.rings) if (r.phase === p && !r.done) return r.interval;
    return 'R';
  }

  pedInterval(p: number): PedInterval {
    if (this.mode !== 'normal') return 'dark';
    if (this.group === 'X') {
      if (this.exclInterval === 'WALK') return 'WALK';
      if (this.exclInterval === 'FDW') return 'FDW';
      return 'DW';
    }
    return this.pedState[p];
  }

  flashOn(): boolean {
    // 55 flashes per minute (MUTCD: 50–60), 50% duty
    const period = 60 / 55;
    return this.flashClock % period < period / 2;
  }

  /** Compute the 16 channel outputs (index 1..16). */
  channels(): ChannelOut[] {
    const out: ChannelOut[] = Array.from({ length: 17 }, () => ({ r: false, y: false, g: false }));
    const flash = this.flashOn();
    if (this.mode === 'signals-off') return out;
    if (this.mode !== 'normal') {
      // flash: vehicles flash red (or yellow on main street), peds dark
      for (let ch = 1; ch <= 8; ch++) {
        if (UNUSED_PHASES.has(ch)) continue; // spare channels stay dark in flash too
        const main = ch === 2 || ch === 6;
        const alt = ch % 2 === 0 ? flash : !flash; // two flasher circuits alternate
        if (this.flashPattern === 'yellow-main' && main) out[ch].y = alt;
        else out[ch].r = alt;
      }
      return out;
    }
    for (let p = 1; p <= 8; p++) {
      const iv = this.phaseInterval(p);
      out[p].g = iv === 'G';
      out[p].y = iv === 'Y';
      out[p].r = iv === 'R';
    }
    // flashing yellow arrows: permissive while the opposing through is green and the left itself is red
    for (const left of [1, 3, 5, 7]) {
      const ch = FYA_CHANNEL[left];
      const opp = this.phaseInterval(OPPOSING_THRU[left]);
      const leftIv = this.phaseInterval(left);
      const active = opp === 'G' && leftIv === 'R';
      if (active) {
        out[ch].y = flash;
        out[left].r = false; // red arrow off while FYA shows
      }
    }
    // pedestrians: red circuit = DON'T WALK (hand), green circuit = WALK
    for (const p of [2, 4, 6, 8]) {
      const ch = PED_CHANNEL[p];
      const iv = this.pedInterval(p);
      out[ch].g = iv === 'WALK';
      out[ch].r = iv === 'DW' || (iv === 'FDW' && flash);
    }
    // injected hardware faults
    if (this.injected === 'conflict') out[4].g = true; // load switch 4 stuck on
    if (this.injected === 'red-fail') {
      out[8].r = false;
      out[8].y = false;
      out[8].g = false;
    }
    return out;
  }

  fyaActive(left: number): boolean {
    if (this.mode !== 'normal' || UNUSED_PHASES.has(left)) return false;
    return this.phaseInterval(OPPOSING_THRU[left]) === 'G' && this.phaseInterval(left) === 'R';
  }

  // ───────────────────────── monitor (MMU / CMU) ─────────────────────────

  private monitor(dt: number) {
    const ch = this.channels();
    // "active" = green, yellow, walk, or a flashing yellow arrow channel
    const active: number[] = [];
    for (let c = 1; c <= 16; c++) {
      const isFya = c >= 9 && c <= 12;
      const on = isFya ? this.fyaActive([1, 3, 5, 7][c - 9]) : ch[c].g || ch[c].y;
      if (on) active.push(c);
    }
    let conflictPair: [number, number] | null = null;
    for (let i = 0; i < active.length && !conflictPair; i++)
      for (let j = i + 1; j < active.length; j++)
        if (!compatible(active[i], active[j])) {
          conflictPair = [active[i], active[j]];
          break;
        }
    this.conflictT = conflictPair ? this.conflictT + dt : 0;
    if (conflictPair && this.conflictT > 0.5) {
      return this.trip(`CONFLICT: channels ${conflictPair[0]} and ${conflictPair[1]} active together`, conflictPair);
    }
    // red fail on vehicle channels 1–8 (FYA channels are monitored in pairs on real units)
    for (let c = 1; c <= 8; c++) {
      if (UNUSED_PHASES.has(c)) continue;
      const dark = !ch[c].r && !ch[c].y && !ch[c].g && !(c % 2 === 1 && this.fyaActive(c));
      this.redFailT[c] = dark ? this.redFailT[c] + dt : 0;
      if (this.redFailT[c] > 1.2) return this.trip(`RED FAIL: channel ${c} has no indication`, [c]);
    }
    // minimum yellow change interval 2.7 s
    for (let c = 1; c <= 8; c++) {
      if (ch[c].y) this.yellowT[c] += dt;
      else {
        if (this.yellowT[c] > 0.2 && this.yellowT[c] < 2.7 && ch[c].r) {
          return this.trip(`CLEARANCE: channel ${c} yellow lasted ${this.yellowT[c].toFixed(1)} s (min 2.7 s)`, [c]);
        }
        this.yellowT[c] = 0;
      }
    }
  }

  private trip(msg: string, chans: number[]) {
    this.fault = msg;
    this.faultChannels = chans;
    this.injected = null;
    this.yellowT.fill(0);
    this.enterMode('mmu-flash');
  }

  // ───────────────────────── snapshot for UI / 3D ─────────────────────────

  snapshot(): SimSnapshot {
    const phases: Record<number, Interval> = {};
    const phaseTimer: Record<number, number> = {};
    for (let p = 1; p <= 8; p++) {
      phases[p] = this.phaseInterval(p);
      const ring = this.rings.find((r) => r.phase === p && !r.done);
      phaseTimer[p] = ring ? ring.t : 0;
    }
    const peds: Record<number, PedInterval> = {};
    const pedCountdown: Record<number, number> = {};
    for (const p of [2, 4, 6, 8]) {
      peds[p] = this.pedInterval(p);
      if (peds[p] === 'FDW') {
        const remain = this.group === 'X' ? EXCL_FDW - this.exclT : FDW[p] - this.pedT[p];
        pedCountdown[p] = Math.max(0, Math.ceil(remain));
      } else pedCountdown[p] = 0;
    }
    const fyaActive: Record<number, boolean> = {};
    for (const l of [1, 3, 5, 7]) fyaActive[l] = this.fyaActive(l);
    return {
      time: this.time,
      cycleTime: this.time - this.cycleStart,
      mode: this.mode,
      group: this.group,
      phases,
      phaseTimer,
      peds,
      pedCountdown,
      calls: { ...this.calls },
      pedCalls: { ...this.pedCalls },
      exclusiveCall: this.exclusiveCall,
      detectorActive: { ...this.detectorActive },
      channels: this.channels(),
      fyaActive,
      flashOn: this.flashOn(),
      fault: this.fault,
      faultChannels: this.faultChannels,
      pedMode: this.pedMode,
      flashPattern: this.flashPattern,
      ftrTransferred: this.mode !== 'normal' && this.mode !== 'signals-off',
    };
  }

  isMainPhase(p: number) {
    return MAIN_PHASES.includes(p);
  }
}

export { FYA_CHANNEL, PED_CHANNEL, OPPOSING_THRU };
