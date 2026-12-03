// NEMA TS2 Type 1 base-mounted cabinet, laid out after the course slide
// ("Inside the cabinet: what lives where") and a published TS2 cabinet spec
// (LA DOTD TCS No. 155): controller + MMU2 on the top shelf; comms, detector
// racks and power supply on the detector shelf; a 16-position load bay with
// flasher, 8 flash transfer relays and 2 BIUs; field terminals along the bottom;
// detector panel lower-left, power panel lower-right, preempt panel upper-left.
import * as THREE from 'three';
import { M } from '../../materials/materials';
import { box, cyl, label, led, setLed, cable, terminalStrip, toggle, breaker, withShadows, rbox, tag } from '../parts';
import { CabinetHousing } from './Housing';
import { Lcd, card, rj45Row, dsub, keypad, relay, busBar, gfci } from './equipment';
import { controllerLines, mmuLines } from './statusText';
import type { Reg, ViewSpec } from '../../app/registry';
import type { SimSnapshot } from '../../sim/SignalSim';

export interface CabinetBuild {
  id: string;
  housing: CabinetHousing;
  group: THREE.Group;
  update(snap: SimSnapshot, dt: number, t: number): void;
}

export const TS2_DIMS = { w: 1.118, h: 1.651, d: 0.66 };

const CH_DESC: Record<number, string> = {
  1: 'Φ1 WB left (protected arrow)',
  2: 'Φ2 EB through',
  3: 'spare: Φ3 not used (no SB left-turn lane)',
  4: 'Φ4 NB, all moves (shared lane)',
  5: 'Φ5 EB left (protected arrow)',
  6: 'Φ6 WB through',
  7: 'spare: Φ7 not used (no NB left-turn lane)',
  8: 'Φ8 SB, all moves (shared lane)',
  9: 'Overlap A: WB flashing yellow arrow',
  10: 'spare (Elm St has no FYA)',
  11: 'Overlap C: EB flashing yellow arrow',
  12: 'spare (Elm St has no FYA)',
  13: 'Ped 2 (south crosswalk)',
  14: 'Ped 4 (east crosswalk)',
  15: 'Ped 6 (north crosswalk)',
  16: 'Ped 8 (west crosswalk)',
};
export { CH_DESC };

export function buildTS2(reg: Reg): CabinetBuild {
  const { w, h, d } = TS2_DIMS;
  const housing = new CabinetHousing({ w, h, d, rearDoor: false, whiteInterior: false, police: 'ts2' });
  const root = housing.group;
  const inside = housing.interior;
  const ID = 'cabinet-ts2';
  const zBack = -d / 2 + housing.t;
  const xL = -w / 2 + housing.t;
  const xR = w / 2 - housing.t;
  const view = (dir: [number, number, number], fit = 2.4, minDist = 0.35): ViewSpec => ({ dir, frame: root, fit, minDist });
  const child = (id: string, type: string, label: string, object: THREE.Object3D, v: ViewSpec, extra: Partial<Parameters<Reg>[0]> = {}) =>
    reg({ id, type, label, object, parent: ID, side: 'front', view: v, variant: 'ts2', ...extra });

  const ledsLS: THREE.Mesh[][] = [];
  const ledsMMU: THREE.Mesh[][] = [];
  const detLeds: { led: THREE.Mesh; phase: number; presence: boolean }[] = [];
  const blinkLeds: THREE.Mesh[] = [];
  let flasherLeds: THREE.Mesh[] = [];
  let mmuFaultLed: THREE.Mesh;
  let ctrlLcd: Lcd;
  let mmuLcd: Lcd;

  withShadows(false, true, () => {
    // ─────────────── load bay (back panel) ───────────────
    const lb = new THREE.Group();
    lb.position.set(0, 0, zBack + 0.004);
    inside.add(lb);
    lb.add(box(1.04, 0.62, 0.006, M.aluminumInner(), 0, 0.57, -0.003));
    const lbTitle = label(['LOAD BAY  ·  16 POSITIONS'], 0.24, 0.022, { bg: '#2d3e57', fg: '#fff' });
    lbTitle.position.set(-0.36, 0.865, 0.001);
    lb.add(lbTitle);
    // load switches
    const lsGroup = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const ch = i + 1;
      const x = -0.45 + i * 0.06;
      const ls = new THREE.Group();
      ls.position.set(x, 0.5, 0);
      ls.add(box(0.052, 0.185, 0.02, M.equipBlack(), 0, 0, 0.01)); // socket
      ls.add(rbox(0.045, 0.17, 0.14, 0.004, M.equipBlack(), 0, 0, 0.02 + 0.07));
      ls.add(box(0.041, 0.165, 0.002, M.equipGray(), 0, 0, 0.161));
      const trio = (['red', 'yellow', 'green'] as const).map((c, k) => {
        const l = led(c, 0.0032);
        l.position.set(0, 0.055 - k * 0.016, 0.162);
        ls.add(l);
        return l;
      });
      ledsLS[ch] = trio;
      const fl = label([`CH ${ch}`], 0.036, 0.012, { bg: '#2a2c2f', fg: '#e8e8e8' });
      fl.position.set(0, -0.02, 0.1625);
      ls.add(fl);
      ls.add(box(0.018, 0.04, 0.016, M.equipGray(), 0, -0.06, 0.168)); // pull handle
      const sl = label([`LS${ch}`], 0.042, 0.014, { bg: '#e9e9e4', fg: '#111' });
      sl.position.set(0, 0.105, 0.001);
      ls.add(sl);
      lsGroup.add(ls);
      child(`ts2-ls-${ch}`, 'load-switch', `Load switch LS${ch}: channel ${ch} (${CH_DESC[ch]})`, ls, view([0.05, 0.2, 1], 3.2, 0.5), {
        order: ch,
      });
    }
    lb.add(lsGroup);
    // flash transfer relays (one per two channels, above each load-switch pair)
    const ftrs = new THREE.Group();
    for (let j = 0; j < 8; j++) {
      const r = relay(0.05, 0.058, 0.075, 0x1d2735);
      r.position.set(-0.42 + j * 0.12, 0.665, 0);
      ftrs.add(r);
      const l = label([`FTR ${j + 1}`], 0.045, 0.012, { bg: '#e9e9e4', fg: '#111' });
      l.position.set(-0.42 + j * 0.12, 0.627, 0.001);
      ftrs.add(l);
    }
    lb.add(ftrs);
    child('ts2-ftr', 'ftr', 'Flash transfer relays (8)', ftrs, view([0, 0.1, 1], 1.6));
    // flasher
    const flasher = new THREE.Group();
    flasher.position.set(-0.36, 0.78, 0);
    flasher.add(box(0.1, 0.12, 0.02, M.equipBlack(), 0, 0, 0.01));
    flasher.add(rbox(0.09, 0.11, 0.14, 0.004, M.equipBlue(), 0, 0, 0.09));
    flasherLeds = [led('amber', 0.004), led('amber', 0.004)];
    flasherLeds[0].position.set(-0.018, 0.025, 0.161);
    flasherLeds[1].position.set(0.018, 0.025, 0.161);
    flasher.add(...flasherLeds);
    const fll = label(['FLASHER', 'TYPE 3 · 2 CKT'], 0.075, 0.035, { bg: '#20324d', fg: '#fff' });
    fll.position.set(0, -0.025, 0.1605);
    flasher.add(fll);
    lb.add(flasher);
    child('ts2-flasher', 'flasher', 'Flasher (Type 3, two-circuit)', flasher, view([0, 0.1, 1], 3, 0.3));
    // terminal & facilities BIUs
    for (const [i, x] of [
      [1, 0.3],
      [2, 0.4],
    ] as const) {
      const cage = new THREE.Group();
      cage.position.set(x, 0.78, 0);
      cage.add(box(0.075, 0.135, 0.18, M.aluminumInner(), 0, 0, 0.09));
      const c = card(0.065, 0.125, 0.16, { leds: ['green', 'amber', 'red'], title: `T&F BIU ${i}` });
      c.group.position.set(0, 0, 0.182);
      cage.add(c.group);
      blinkLeds.push(c.leds[1]);
      setLed(c.leds[0], true);
      lb.add(cage);
      child(`ts2-biu-tf-${i}`, 'biu', `Terminal & facilities BIU ${i} (load bay)`, cage, view([0, 0.1, 1], 3.5, 0.3));
    }
    // field terminals
    const ft = new THREE.Group();
    for (let s = 0; s < 4; s++) {
      const strip = terminalStrip(12, 0.019, 0x3a2f24);
      strip.position.set(-0.375 + s * 0.25, 0.3, 0);
      ft.add(strip);
      // colored conductors fanning down from the strip
      for (let i = 0; i < 12; i++) {
        const col = ['#c0261e', '#e3b21b', '#1f8a43'][i % 3];
        const x = -0.375 + s * 0.25 - 0.114 + i * 0.019 + 0.0095;
        ft.add(cable([new THREE.Vector3(x, 0.285, 0.02), new THREE.Vector3(x, 0.24, 0.05), new THREE.Vector3(-0.375 + s * 0.25, 0.16, 0.07)], 0.0018, col));
      }
    }
    const ftl = label(['FIELD TERMINALS  (to signal heads)'], 0.3, 0.02, { bg: '#e9e9e4', fg: '#111' });
    ftl.position.set(0, 0.338, 0.001);
    ft.add(ftl);
    lb.add(ft);
    child('ts2-field-terminals', 'field-terminals', 'Field terminals', ft, view([0, 0.25, 1], 1.5));
    reg({ id: 'ts2-load-bay', type: 'load-bay', label: 'Load bay (back panel)', object: lb, parent: ID, side: 'front', view: view([0, 0.15, 1], 1.5), variant: 'ts2', order: -1 });

    // field cables up from the conduits
    for (let s = 0; s < 4; s++) {
      const x = -0.375 + s * 0.25;
      inside.add(cable([new THREE.Vector3(x, 0.0, -0.18), new THREE.Vector3(x, 0.08, -0.2), new THREE.Vector3(x, 0.16, zBack + 0.07)], 0.012, '#151515'));
      inside.add(cyl(0.045, 0.045, 0.06, M.plasticGray(), 20, x, 0.03, -0.18));
    }

    // ─────────────── detector shelf ───────────────
    inside.add(box(1.0, 0.006, 0.3, M.aluminumInner(), 0, 0.947, -0.175));
    // comms
    const comms = new THREE.Group();
    comms.position.set(-0.36, 0.95, -0.12);
    comms.add(box(0.2, 0.045, 0.14, M.equipBlack(), 0, 0.0225, 0));
    const ports = rj45Row(8, 0.018);
    ports.position.set(-0.01, 0.022, 0.07);
    comms.add(ports);
    for (let i = 0; i < 8; i++) {
      const l = led('green', 0.0018);
      l.position.set(-0.073 + i * 0.018, 0.036, 0.071);
      comms.add(l);
      if (i < 4) blinkLeds.push(l);
    }
    comms.add(box(0.14, 0.035, 0.1, M.equipBlue(), -0.02, 0.0625, -0.01));
    const ml = label(['LTE MODEM'], 0.07, 0.014, { bg: '#2c4a6e', fg: '#fff' });
    ml.position.set(-0.02, 0.0625, 0.041);
    comms.add(ml);
    const sl = label(['ETHERNET SWITCH'], 0.09, 0.01, { bg: '#232527', fg: '#ddd' });
    sl.position.set(0.0, 0.008, 0.0705);
    comms.add(sl);
    comms.add(box(0.06, 0.04, 0.12, M.equipGray(), 0.07, 0.065, -0.01)); // fiber patch box
    comms.add(cable([new THREE.Vector3(-0.07, 0.08, 0), new THREE.Vector3(-0.12, 0.3, -0.1), new THREE.Vector3(-0.1, 0.62, -0.15)], 0.003, '#111'));
    inside.add(comms);
    child('ts2-comms', 'comms', 'Communications: Ethernet switch, LTE modem, fiber', comms, view([0.15, 0.15, 1], 3, 0.3));

    // detector racks
    const rack = (x: number, n: number) => {
      const g = new THREE.Group();
      g.position.set(x, 0.95, -0.035);
      const rw = 0.26;
      const rh = 0.15;
      const rd = 0.2;
      g.add(box(rw, 0.006, rd, M.aluminumInner(), 0, 0.003, -rd / 2));
      g.add(box(rw, 0.006, rd, M.aluminumInner(), 0, rh - 0.003, -rd / 2));
      g.add(box(0.006, rh, rd, M.aluminumInner(), -rw / 2, rh / 2, -rd / 2));
      g.add(box(0.006, rh, rd, M.aluminumInner(), rw / 2, rh / 2, -rd / 2));
      g.add(box(rw, rh, 0.004, M.pcbGreen(), 0, rh / 2, -rd));
      const t = label([`DETECTOR RACK ${n} · 16 CH`], 0.18, 0.013, { bg: '#2d3e57', fg: '#fff' });
      t.position.set(0, rh + 0.01, 0.001);
      g.add(t);
      inside.add(g);
      return g;
    };
    const r1 = rack(-0.12, 1);
    const r2 = rack(0.165, 2);
    child('ts2-rack-1', 'detector-rack', 'Detector rack 1', r1, view([0, 0.15, 1], 2.4, 0.3));
    child('ts2-rack-2', 'detector-rack', 'Detector rack 2 (mostly spare slots)', r2, view([0, 0.15, 1], 2.4, 0.3));
    const slot = (rk: THREE.Group, x: number, c: ReturnType<typeof card>) => {
      c.group.position.set(x, 0.075, 0);
      rk.add(c.group);
      return c.group;
    };
    // rack 1: BIU, two 4-ch loop cards, video processor, preemption phase selector
    const biu1 = card(0.034, 0.14, 0.18, { leds: ['green', 'amber', 'red'], title: 'BIU' });
    setLed(biu1.leds[0], true);
    blinkLeds.push(biu1.leds[1]);
    child('ts2-biu-det-1', 'biu', 'Detector rack BIU (rack 1)', slot(r1, -0.105, biu1), view([0, 0.1, 1], 5, 0.25));
    const loopA = card(0.03, 0.14, 0.18, { leds: ['red', 'red', 'red', 'red'], title: 'LOOP EB' });
    [5, 2, 2, 0].forEach((p, i) => p && detLeds.push({ led: loopA.leds[i], phase: p, presence: i < 2 }));
    child('ts2-loop-a', 'loop-card', 'Loop detector card A: EB left, EB through, EB advance', slot(r1, -0.068, loopA), view([0, 0.1, 1], 5, 0.25));
    const loopB = card(0.03, 0.14, 0.18, { leds: ['red', 'red', 'red', 'red'], title: 'LOOP WB' });
    [1, 6, 0, 0].forEach((p, i) => p && detLeds.push({ led: loopB.leds[i], phase: p, presence: true }));
    child('ts2-loop-b', 'loop-card', 'Loop detector card B: WB left, WB through', slot(r1, -0.034, loopB), view([0, 0.1, 1], 5, 0.25));
    const vid = card(0.045, 0.14, 0.18, { leds: ['red', 'red', 'red', 'red'], title: 'VIDEO NB/SB', face: M.equipBlue() });
    [4, 0, 8, 0].forEach((p, i) => p && detLeds.push({ led: vid.leds[i], phase: p, presence: true }));
    child('ts2-video-card', 'video-detection', 'Video detection processor card (NB/SB cameras)', slot(r1, 0.008, vid), view([0, 0.1, 1], 5, 0.25));
    const pre = card(0.034, 0.14, 0.18, { leds: ['green', 'green', 'green', 'green'], title: 'PREEMPT' });
    pre.leds.forEach((l) => setLed(l, true));
    child('ts2-preempt-card', 'preempt-card', 'Optical preemption phase selector', slot(r1, 0.05, pre), view([0, 0.1, 1], 5, 0.25));
    for (const x of [0.085, 0.112]) slot(r1, x, card(0.026, 0.14, 0.01, { face: M.equipGray(), handle: false }));
    // rack 2: BIU, radar interface card, blanks
    const biu2 = card(0.034, 0.14, 0.18, { leds: ['green', 'amber', 'red'], title: 'BIU' });
    setLed(biu2.leds[0], true);
    blinkLeds.push(biu2.leds[1]);
    child('ts2-biu-det-2', 'biu', 'Detector rack BIU (rack 2)', slot(r2, -0.105, biu2), view([0, 0.1, 1], 5, 0.25));
    const rad = card(0.034, 0.14, 0.18, { leds: ['red', 'red'], title: 'RADAR WB' });
    detLeds.push({ led: rad.leds[0], phase: 6, presence: false });
    child('ts2-radar-card', 'radar-detection', 'Radar interface card (WB advance)', slot(r2, -0.068, rad), view([0, 0.1, 1], 5, 0.25));
    for (let i = 0; i < 6; i++) slot(r2, -0.034 + i * 0.03, card(0.026, 0.14, 0.01, { face: M.equipGray(), handle: false }));

    // cabinet power supply
    const ps = new THREE.Group();
    ps.position.set(0.41, 0.95, -0.135);
    ps.add(rbox(0.14, 0.2, 0.2, 0.004, M.equipGray(), 0, 0.1, 0));
    const psl = label(['CABINET POWER SUPPLY', '+12 VDC · +24 VDC · 12 VAC'], 0.12, 0.03, { bg: '#2d3033', fg: '#fff' });
    psl.position.set(0, 0.17, 0.101);
    ps.add(psl);
    ['+12V', '+24V', 'LFR', 'AC'].forEach((t, i) => {
      const l = led('green', 0.003, true);
      l.position.set(-0.045 + i * 0.03, 0.13, 0.101);
      ps.add(l);
      const lt = label([t], 0.026, 0.01, { bg: '#2d3033', fg: '#ccc' });
      lt.position.set(-0.045 + i * 0.03, 0.115, 0.101);
      ps.add(lt);
      ps.add(cyl(0.006, 0.006, 0.02, M.plasticBlack(), 10, -0.045 + i * 0.03, 0.075, 0.11).rotateX(Math.PI / 2)); // fuse holder
    });
    const psc = dsub(0.04);
    psc.position.set(0, 0.035, 0.1);
    ps.add(psc);
    inside.add(ps);
    child('ts2-power-supply', 'power-supply-ts2', 'Cabinet power supply', ps, view([0, 0.15, 1], 3, 0.6));

    // drawer under the detector shelf
    const drawer = new THREE.Group();
    drawer.position.set(0.02, 0.92, -0.175);
    drawer.add(box(0.6, 0.045, 0.29, M.aluminumInner(), 0, 0, 0));
    drawer.add(box(0.6, 0.05, 0.008, M.aluminumInner(), 0, 0, 0.149));
    drawer.add(box(0.12, 0.014, 0.02, M.steelScrew(), 0, 0, 0.16));
    const dl = label(['DRAWER · PRINTS & LOG'], 0.16, 0.014, { bg: '#e9e9e4', fg: '#111' });
    dl.position.set(-0.17, 0, 0.1535);
    drawer.add(dl);
    inside.add(drawer);

    // ─────────────── controller shelf ───────────────
    inside.add(box(1.0, 0.006, 0.3, M.aluminumInner(), 0, 1.247, -0.175));
    const ctrl = new THREE.Group();
    ctrl.position.set(-0.24, 1.25, -0.155);
    ctrl.add(rbox(0.44, 0.27, 0.25, 0.006, M.equipBlack(), 0, 0.135, 0));
    ctrl.add(box(0.43, 0.26, 0.003, new THREE.MeshStandardMaterial({ color: 0x2f3236, roughness: 0.5 }), 0, 0.135, 0.126));
    ctrlLcd = new Lcd(0.2, 0.09, 448);
    ctrlLcd.mesh.position.set(-0.09, 0.19, 0.1285);
    ctrl.add(ctrlLcd.mesh);
    const kp = keypad(5, 5, 0.012, 0.004);
    kp.position.set(0.11, 0.19, 0.1275);
    ctrl.add(kp);
    const fk = keypad(6, 1, 0.016, 0.006, M.equipBlue());
    fk.position.set(-0.09, 0.128, 0.1275);
    ctrl.add(fk);
    const cp = rj45Row(3, 0.02);
    cp.position.set(-0.16, 0.05, 0.1275);
    ctrl.add(cp);
    const sd1 = dsub(0.035);
    sd1.position.set(-0.06, 0.05, 0.1275);
    ctrl.add(sd1);
    const sd2 = dsub(0.035);
    sd2.position.set(0.03, 0.05, 0.1275);
    ctrl.add(sd2);
    const usb = box(0.014, 0.006, 0.004, M.steelScrew(), 0.1, 0.05, 0.129);
    ctrl.add(usb);
    const cl = label(['TRAFFIC SIGNAL CONTROLLER', 'NEMA TS2 TYPE 1'], 0.2, 0.03, { bg: '#2f3236', fg: '#e6e6e6' });
    cl.position.set(-0.09, 0.248, 0.128);
    ctrl.add(cl);
    const pl = label(['ETH', 'SDLC 1', 'PORT 2'], 0.24, 0.012, { bg: '#2f3236', fg: '#aaa' });
    pl.position.set(-0.06, 0.028, 0.128);
    ctrl.add(pl);
    inside.add(ctrl);
    child('ts2-controller', 'controller-ts2', 'Traffic signal controller', ctrl, view([0.05, 0.12, 1], 1.9, 1.0));
    // SDLC cables from controller to BIUs, MMU and detector racks
    inside.add(cable([new THREE.Vector3(-0.3, 1.3, -0.025), new THREE.Vector3(-0.25, 1.22, 0.04), new THREE.Vector3(0.1, 1.05, 0.05), new THREE.Vector3(0.3, 0.9, -0.05), new THREE.Vector3(0.33, 0.86, -0.13)], 0.004, '#8a8f95'));
    inside.add(cable([new THREE.Vector3(-0.21, 1.3, -0.025), new THREE.Vector3(-0.2, 1.2, 0.02), new THREE.Vector3(-0.12, 1.12, 0.0)], 0.004, '#8a8f95'));

    // MMU2
    const mmu = new THREE.Group();
    mmu.position.set(0.2, 1.25, -0.155);
    mmu.add(rbox(0.14, 0.26, 0.25, 0.006, M.equipGray(), 0, 0.13, 0));
    mmu.add(box(0.135, 0.255, 0.003, new THREE.MeshStandardMaterial({ color: 0x2b3f63, roughness: 0.45 }), 0, 0.13, 0.126));
    mmuLcd = new Lcd(0.11, 0.04, 320, { bg: '#2a3a20', fg: '#b8f08a', dim: '#3a5a2a' });
    mmuLcd.mesh.position.set(0, 0.225, 0.1285);
    mmu.add(mmuLcd.mesh);
    for (let ch = 1; ch <= 16; ch++) {
      const x = -0.06 + (ch - 1) * 0.008;
      ledsMMU[ch] = (['red', 'yellow', 'green'] as const).map((c, k) => {
        const l = led(c, 0.0022);
        l.position.set(x, 0.175 - k * 0.011, 0.128);
        mmu.add(l);
        return l;
      });
    }
    const chl = label(['1 · · · · · · · · · · · · · · 16'], 0.13, 0.008, { bg: '#2b3f63', fg: '#d8e4ff' });
    chl.position.set(0, 0.188, 0.1285);
    mmu.add(chl);
    const pw = led('green', 0.003, true);
    pw.position.set(-0.04, 0.12, 0.128);
    mmuFaultLed = led('red', 0.003);
    mmuFaultLed.position.set(0, 0.12, 0.128);
    mmu.add(pw, mmuFaultLed);
    const st = label(['POWER   FAULT   RESET'], 0.12, 0.01, { bg: '#2b3f63', fg: '#d8e4ff' });
    st.position.set(0, 0.106, 0.1285);
    mmu.add(st);
    mmu.add(cyl(0.007, 0.007, 0.008, new THREE.MeshStandardMaterial({ color: 0xc0201a }), 14, 0.042, 0.12, 0.13).rotateX(Math.PI / 2));
    const ml2 = label(['MALFUNCTION', 'MANAGEMENT UNIT 2'], 0.12, 0.03, { bg: '#2b3f63', fg: '#fff' });
    ml2.position.set(0, 0.07, 0.1285);
    mmu.add(ml2);
    const md = dsub(0.04);
    md.position.set(0, 0.03, 0.1275);
    mmu.add(md);
    // program card sticking out of the top slot
    mmu.add(box(0.11, 0.05, 0.003, M.pcbGreen(), 0, 0.275, 0.06));
    const pcl = label(['PROGRAM CARD'], 0.08, 0.012, { bg: '#1e5b34', fg: '#fff' });
    pcl.position.set(0, 0.278, 0.0618);
    mmu.add(pcl);
    inside.add(mmu);
    child('ts2-mmu', 'mmu', 'Malfunction Management Unit (MMU2)', mmu, view([0, 0.12, 1], 2.4, 0.62));
    inside.add(cable([new THREE.Vector3(0.2, 1.28, -0.025), new THREE.Vector3(0.24, 1.15, 0.03), new THREE.Vector3(0.42, 0.9, -0.05), new THREE.Vector3(0.42, 0.86, -0.13)], 0.004, '#8a8f95'));

    // ─────────────── left wall: detector panel + preempt panel ───────────────
    const dp = new THREE.Group();
    dp.position.set(xL + 0.002, 0, -0.04);
    dp.rotation.y = Math.PI / 2;
    dp.add(box(0.46, 0.58, 0.006, M.aluminumInner(), 0, 0.41, 0.003));
    const dpt = label(['DETECTOR PANEL  ·  LOOPS + PED'], 0.3, 0.022, { bg: '#2d3e57', fg: '#fff' });
    dpt.position.set(0, 0.68, 0.007);
    dp.add(dpt);
    for (let row = 0; row < 2; row++)
      for (let i = 0; i < 12; i++) {
        const tg = toggle(true);
        tg.position.set(-0.2 + i * 0.036, 0.62 - row * 0.05, 0.006);
        dp.add(tg);
      }
    const tl = label(['TEST SWITCHES: CALL / AUTO / TEST'], 0.26, 0.014, { bg: '#e9e9e4', fg: '#111' });
    tl.position.set(0, 0.545, 0.007);
    dp.add(tl);
    for (let row = 0; row < 3; row++)
      for (let s = 0; s < 2; s++) {
        const strip = terminalStrip(12, 0.016, 0x2a2b2e);
        strip.position.set(-0.11 + s * 0.22, 0.48 - row * 0.07, 0.006);
        dp.add(strip);
      }
    for (let i = 0; i < 8; i++) dp.add(box(0.03, 0.05, 0.035, M.equipBlue(), -0.18 + i * 0.05, 0.22, 0.024)); // loop surge suppressors
    const sp = label(['LOOP SURGE SUPPRESSORS'], 0.2, 0.014, { bg: '#e9e9e4', fg: '#111' });
    sp.position.set(0, 0.18, 0.007);
    dp.add(sp);
    inside.add(dp);
    child('ts2-detector-panel', 'detector-panel', 'Detector panel (loop and pedestrian inputs)', dp, view([1, 0.1, 0.9], 1.8, 0.4));
    inside.add(cable([new THREE.Vector3(xL + 0.08, 0, 0.1), new THREE.Vector3(xL + 0.08, 0.12, 0.05), new THREE.Vector3(xL + 0.03, 0.3, -0.02)], 0.008, '#1a1a1a'));
    inside.add(cyl(0.04, 0.04, 0.06, M.plasticGray(), 20, xL + 0.08, 0.03, 0.1));

    const pp = new THREE.Group();
    pp.position.set(xL + 0.002, 0, 0.12);
    pp.rotation.y = Math.PI / 2;
    pp.add(box(0.2, 0.2, 0.006, M.aluminumInner(), 0, 1.12, 0.003));
    for (let i = 0; i < 3; i++) {
      const r = relay(0.028, 0.032, 0.03, 0x1d2735);
      r.position.set(-0.06 + i * 0.05, 1.16, 0.006);
      pp.add(r);
      const tg = toggle(true);
      tg.position.set(-0.06 + i * 0.05, 1.08, 0.006);
      pp.add(tg);
    }
    const sf = toggle(true);
    sf.position.set(0.07, 1.08, 0.006);
    pp.add(sf);
    const ppl = label(['PREEMPT 1-3   SYSTEM/FREE'], 0.18, 0.014, { bg: '#2d3e57', fg: '#fff' });
    ppl.position.set(0, 1.205, 0.007);
    pp.add(ppl);
    inside.add(pp);

    // ─────────────── right wall: power panel + power strip ───────────────
    const pwr = new THREE.Group();
    pwr.position.set(xR - 0.002, 0, -0.05);
    pwr.rotation.y = -Math.PI / 2;
    pwr.add(box(0.44, 0.5, 0.006, M.aluminumInner(), 0, 0.37, 0.003));
    const pwt = label(['POWER PANEL'], 0.14, 0.02, { bg: '#5a1f1f', fg: '#fff' });
    pwt.position.set(0, 0.6, 0.007);
    pwr.add(pwt);
    [
      ['30A', -0.17],
      ['20A', -0.14],
      ['20A', -0.11],
    ].forEach(([r, x]) => {
      const b = breaker(r as string);
      b.position.set(x as number, 0.5, 0.006);
      pwr.add(b);
    });
    const bl = label(['MAIN · AUX · SPARE'], 0.1, 0.012, { bg: '#e9e9e4', fg: '#111' });
    bl.position.set(-0.14, 0.44, 0.007);
    pwr.add(bl);
    // SPD
    pwr.add(box(0.09, 0.11, 0.06, M.equipGray(), 0.0, 0.5, 0.036));
    const spdl = led('green', 0.004, true);
    spdl.position.set(0.0, 0.53, 0.067);
    pwr.add(spdl);
    const spl = label(['SURGE', 'PROTECTOR'], 0.07, 0.03, { bg: '#8c9096', fg: '#111' });
    spl.position.set(0, 0.49, 0.0665);
    pwr.add(spl);
    // RFI filter
    pwr.add(box(0.07, 0.13, 0.05, M.anodized(), 0.12, 0.5, 0.031));
    const rfl = label(['RFI', 'FILTER 50A'], 0.05, 0.03, { bg: '#b9bdc2', fg: '#111' });
    rfl.position.set(0.12, 0.5, 0.0565);
    pwr.add(rfl);
    // solid-state relay on a finned heat sink
    for (let i = 0; i < 7; i++) pwr.add(box(0.004, 0.1, 0.03, M.equipBlack(), 0.08 + i * 0.012, 0.32, 0.021));
    pwr.add(box(0.06, 0.045, 0.025, M.plasticBlack(), 0.116, 0.32, 0.048));
    const ssl = label(['SIGNAL BUS SSR'], 0.055, 0.012, { bg: '#1c1d1f', fg: '#ddd' });
    ssl.position.set(0.116, 0.32, 0.0606);
    pwr.add(ssl);
    // barrier terminal block, GFCI, buses
    const tb = terminalStrip(3, 0.03, 0x222222);
    tb.position.set(-0.13, 0.33, 0.006);
    pwr.add(tb);
    const g = gfci();
    g.position.set(-0.03, 0.33, 0.006);
    pwr.add(g);
    const nb = busBar(0.16, 8);
    nb.position.set(-0.1, 0.2, 0.006);
    pwr.add(nb);
    const gb = busBar(0.16, 8);
    gb.position.set(-0.1, 0.16, 0.006);
    pwr.add(gb);
    const bul = label(['NEUTRAL BUS (AC−)', 'GROUND BUS'], 0.1, 0.03, { bg: '#e9e9e4', fg: '#111' });
    bul.position.set(0.06, 0.18, 0.007);
    pwr.add(bul);
    // generator twist-lock inlet
    pwr.add(cyl(0.03, 0.03, 0.03, M.plasticBlack(), 20, 0.15, 0.2, 0.02).rotateX(Math.PI / 2));
    // clear protective cover
    const cover = box(0.44, 0.46, 0.003, M.clearCover(), 0, 0.36, 0.1);
    cover.castShadow = false;
    pwr.add(cover);
    inside.add(pwr);
    inside.add(cable([new THREE.Vector3(xR - 0.08, 0, 0.0), new THREE.Vector3(xR - 0.06, 0.1, -0.02), new THREE.Vector3(xR - 0.03, 0.15, -0.05)], 0.012, '#111'));
    inside.add(cyl(0.04, 0.04, 0.06, M.plasticGray(), 20, xR - 0.08, 0.03, 0.0));
    child('ts2-power-panel', 'power-panel', 'Power panel', pwr, view([-1, 0.1, 0.9], 1.7, 0.4));

    const strip = new THREE.Group();
    strip.position.set(xR - 0.002, 1.48, -0.12);
    strip.rotation.y = -Math.PI / 2;
    strip.add(box(0.32, 0.045, 0.04, M.equipGray(), 0, 0, 0.02));
    for (let i = 0; i < 6; i++) strip.add(box(0.03, 0.028, 0.003, M.plasticBeige(), -0.12 + i * 0.048, 0, 0.041));
    inside.add(strip);
  });

  // housing-level components
  const cabEntry = reg({
    id: ID,
    type: 'cabinet-ts2',
    label: 'NEMA TS2 cabinet',
    object: root,
    container: true,
    variant: 'ts2',
    view: { dir: [0.25, 0.28, 1], frame: root, dist: 3.1, target: () => root.localToWorld(new THREE.Vector3(0, 0.9, 0)) },
  });
  void cabEntry;
  child('ts2-police', 'police-panel', 'Police panel', housing.policePanel, view([0, 0.1, 1], 3.2, 0.45));
  tag(root, ID);

  let lcdT = 0;
  return {
    id: ID,
    housing,
    group: root,
    update(snap, dt, t) {
      lcdT -= dt;
      const flash = snap.ftrTransferred;
      for (let ch = 1; ch <= 16; ch++) {
        const o = snap.channels[ch];
        const [r, y, g] = ledsLS[ch];
        setLed(r, !flash && o.r);
        setLed(y, !flash && o.y);
        setLed(g, !flash && o.g);
        const [mr, my, mg] = ledsMMU[ch];
        setLed(mr, o.r);
        setLed(my, o.y);
        setLed(mg, o.g);
      }
      setLed(flasherLeds[0], flash && snap.flashOn);
      setLed(flasherLeds[1], flash && !snap.flashOn);
      setLed(mmuFaultLed, !!snap.fault);
      const blink = Math.floor(t * 4) % 2 === 0;
      blinkLeds.forEach((l, i) => setLed(l, (i % 2 === 0) === blink));
      for (const d of detLeds) {
        const on = !!snap.detectorActive[d.phase] || (d.presence && snap.calls[d.phase] && snap.phases[d.phase] === 'R' && snap.mode === 'normal');
        setLed(d.led, on);
      }
      if (lcdT <= 0) {
        lcdT = 0.2;
        ctrlLcd.draw(controllerLines(snap));
        mmuLcd.draw(mmuLines(snap), snap.fault ? [0] : []);
      }
    },
  };
}
