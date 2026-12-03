// Text for the live front-panel displays (controller, MMU, ADU).
import type { SimSnapshot, Interval } from '../../sim/SignalSim';

const IV: Record<Interval, string> = { G: 'GRN', Y: 'YEL', R: 'RED', off: '---' };

function activeIn(snap: SimSnapshot, ring: number[]): string {
  for (const p of ring) {
    const iv = snap.phases[p];
    if (iv === 'G' || iv === 'Y') return `PH${p} ${IV[iv]} ${snap.phaseTimer[p].toFixed(1).padStart(4)}`;
  }
  for (const p of ring) if (snap.phaseTimer[p] > 0) return `PH${p} ${IV[snap.phases[p]]} ${snap.phaseTimer[p].toFixed(1).padStart(4)}`;
  return 'ALL RED';
}

export function modeText(snap: SimSnapshot): string {
  switch (snap.mode) {
    case 'normal':
      return snap.group === 'X' ? 'EXCL PED PHASE' : 'NORMAL  FREE';
    case 'mmu-flash':
      return 'MMU FLASH (FAULT)';
    case 'police-flash':
      return 'FLASH (POLICE SW)';
    case 'startup-flash':
      return 'START-UP FLASH';
    case 'signals-off':
      return 'SIGNALS OFF';
  }
}

export function controllerLines(snap: SimSnapshot): string[] {
  const calls = [1, 2, 3, 4, 5, 6, 7, 8].filter((p) => snap.calls[p] && snap.phases[p] === 'R').join(' ');
  const pc = [2, 4, 6, 8].filter((p) => snap.pedCalls[p]).map((p) => 'P' + p);
  if (snap.exclusiveCall) pc.push('XPED');
  const peds = [2, 4, 6, 8]
    .filter((p) => snap.peds[p] === 'WALK' || snap.peds[p] === 'FDW')
    .map((p) => `P${p} ${snap.peds[p] === 'WALK' ? 'WALK' : 'FDW ' + snap.pedCountdown[p]}`)
    .join(' ');
  if (snap.mode !== 'normal') {
    return ['ATC CONTROLLER  STATUS', modeText(snap), 'TIMING STOPPED', snap.fault ? snap.fault.slice(0, 22) : '', `T ${snap.time.toFixed(0)}s`];
  }
  return [
    `STATUS ${modeText(snap)}`,
    `R1 ${activeIn(snap, [1, 2, 3, 4])}`,
    `R2 ${activeIn(snap, [5, 6, 7, 8])}`,
    `CALLS ${calls || '-'} ${pc.join(' ')}`.trim(),
    `PED ${peds || 'DON\'T WALK'}`,
    `CYC ${snap.cycleTime.toFixed(0)}s  BARR ${snap.group}`,
  ];
}

export function mmuLines(snap: SimSnapshot): string[] {
  if (snap.fault) {
    const m = snap.fault.split(':');
    return ['** FAULT **', m[0], (m[1] ?? '').trim().slice(0, 18), 'RESET REQUIRED'];
  }
  if (snap.mode === 'normal') return ['MMU2  16 CH', 'STATUS: OK', 'NO FAULT', 'FYA MODE ON'];
  return ['MMU2  16 CH', 'FLASH', snap.mode.toUpperCase(), ''];
}

export function aduLines(snap: SimSnapshot): string[] {
  const rows: string[] = ['CH  R Y G   VOLT  AMP'];
  for (let c = 1; c <= 16; c += 2) {
    const fmt = (ch: number) => {
      const o = snap.channels[ch];
      const s = (o.r ? 'R' : '.') + (o.y ? 'Y' : '.') + (o.g ? 'G' : '.');
      const on = o.r || o.y || o.g;
      return `${String(ch).padStart(2)} ${s} ${on ? '120' : '  0'} ${on ? '.08' : '.00'}`;
    };
    rows.push(`${fmt(c)} |${fmt(c + 1)}`);
  }
  if (snap.fault) rows[0] = 'CMU FAULT: ' + snap.fault.split(':')[0];
  return rows;
}
