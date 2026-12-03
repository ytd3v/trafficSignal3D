// ATC (ATC 5301 v02 / "ATCC") cabinet in a Caltrans-style 24-inch housing,
// composed like a Caltrans Model 352ATC: a 19-inch EIA rack with the ATC
// controller, ADU 2220, two 24-channel input assemblies (SIU 9 & 10), a
// 16-channel output assembly (CMU 2212 + SIU 1 + 8 × HDSP 2202), a 2216 power
// supply, PoE switch, drawer and service assembly on the front; the field output
// termination assembly (with flash transfer relays and flash programming
// blocks) and two field input termination assemblies face the rear door.
import * as THREE from 'three';
import { M } from '../../materials/materials';
import { box, cyl, label, led, setLed, cable, withShadows, rbox, tag, breaker, toggle, IN } from '../parts';
import { CabinetHousing } from './Housing';
import { Lcd, card, rj45Row, dsub, keypad } from './equipment';
import { controllerLines, aduLines } from './statusText';
import type { Reg, ViewSpec } from '../../app/registry';
import type { SimSnapshot } from '../../sim/SignalSim';
import type { CabinetBuild } from './CabinetTS2';

export const ATC_DIMS = { w: 24 * IN, h: 66 * IN, d: 30 * IN };
const U = 1.75 * IN;
const PANEL_W = 19 * IN;

export function buildATC(reg: Reg): CabinetBuild {
  const { w, h, d } = ATC_DIMS;
  const housing = new CabinetHousing({ w, h, d, rearDoor: true, whiteInterior: true, police: 'atc' });
  const root = housing.group;
  const inside = housing.interior;
  const ID = 'cabinet-atc';
  const zF = 0.27; // front rail plane
  const zR = -0.27; // rear rail plane
  const front = (dir: [number, number, number], fit = 2.4, minDist = 0.3): ViewSpec => ({ dir, frame: root, fit, minDist });
  const child = (id: string, type: string, lbl: string, object: THREE.Object3D, v: ViewSpec, side: 'front' | 'rear' = 'front') =>
    reg({ id, type, label: lbl, object, parent: ID, side, view: v, variant: 'atc' });

  const hdspLeds: THREE.Mesh[][] = []; // [channel] → r,y,g
  const inLeds: { led: THREE.Mesh; phase: number; presence: boolean }[] = [];
  const blink: THREE.Mesh[] = [];
  const ftrLeds: THREE.Mesh[] = [];
  let hdfuLeds: THREE.Mesh[] = [];
  let cmuFault: THREE.Mesh;
  let ctrlLcd: Lcd;
  let aduLcd: Lcd;

  withShadows(false, true, () => {
    // ─────────────── rack cage ───────────────
    for (const z of [zF, zR])
      for (const x of [-0.235, 0.235]) {
        inside.add(box(0.02, 1.52, 0.03, M.rackRail(), x, 0.82, z + (z > 0 ? -0.015 : 0.015)));
      }
    for (const y of [0.06, 1.58]) {
      inside.add(box(0.49, 0.02, 0.02, M.rackRail(), 0, y, zF - 0.015));
      inside.add(box(0.49, 0.02, 0.02, M.rackRail(), 0, y, zR + 0.015));
      inside.add(box(0.02, 0.02, zF - zR, M.rackRail(), -0.235, y, 0));
      inside.add(box(0.02, 0.02, zF - zR, M.rackRail(), 0.235, y, 0));
    }

    /** A rack-mounted chassis: front panel at zF facing +Z, body extending back. */
    const chassis = (yC: number, units: number, depth: number, faceMat: THREE.Material, bodyMat: THREE.Material = M.equipGray()) => {
      const g = new THREE.Group();
      const hh = units * U;
      g.position.set(0, yC, zF);
      g.add(box(0.44, hh - 0.002, depth, bodyMat, 0, 0, -depth / 2));
      g.add(box(PANEL_W, hh - 0.002, 0.004, faceMat, 0, 0, 0.002));
      for (const sx of [-1, 1]) g.add(cyl(0.003, 0.003, 0.006, M.steelScrew(), 8, sx * 0.232, hh / 2 - 0.01, 0.005).rotateX(Math.PI / 2));
      inside.add(g);
      return g;
    };

    // power strip (top)
    const strip = chassis(1.55, 1, 0.12, M.equipBlack());
    for (let i = 0; i < 6; i++) strip.add(box(0.03, 0.026, 0.003, M.plasticBeige(), -0.15 + i * 0.05, 0, 0.005));
    const spl = label(['MANAGED AC POWER STRIP'], 0.12, 0.012, { bg: '#232527', fg: '#ccc' });
    spl.position.set(0.16, 0, 0.0045);
    strip.add(spl);

    // ATC controller (4U)
    const ctrl = chassis(1.42, 4, 0.25, new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.5 }), M.equipBlack());
    ctrlLcd = new Lcd(0.17, 0.075, 448);
    ctrlLcd.mesh.position.set(-0.1, 0.02, 0.0045);
    ctrl.add(ctrlLcd.mesh);
    const kp = keypad(6, 4, 0.012, 0.004);
    kp.position.set(0.09, 0.025, 0.004);
    ctrl.add(kp);
    const p1 = rj45Row(3, 0.02);
    p1.position.set(-0.15, -0.06, 0.004);
    ctrl.add(p1);
    const s1 = dsub(0.03);
    s1.position.set(-0.05, -0.06, 0.004);
    ctrl.add(s1);
    const s2 = dsub(0.03);
    s2.position.set(0.02, -0.06, 0.004);
    ctrl.add(s2);
    ctrl.add(box(0.014, 0.006, 0.004, M.steelScrew(), 0.08, -0.06, 0.006));
    const cl = label(['ATC 5201 CONTROLLER  ·  LINUX'], 0.2, 0.014, { bg: '#2a2d31', fg: '#e0e0e0' });
    cl.position.set(-0.08, 0.072, 0.0045);
    ctrl.add(cl);
    const pl = label(['ENET 1 2 3      SB1      SB2      USB'], 0.25, 0.01, { bg: '#2a2d31', fg: '#9aa' });
    pl.position.set(-0.07, -0.077, 0.0045);
    ctrl.add(pl);
    child('atc-controller', 'atc-controller', 'ATC controller (ATC 5201)', ctrl, front([0.05, 0.1, 1], 1.9));

    // ADU 2220 (2U)
    const adu = chassis(1.27, 2, 0.12, new THREE.MeshStandardMaterial({ color: 0x23344d, roughness: 0.5 }));
    aduLcd = new Lcd(0.16, 0.07, 448, { bg: '#0b1a2a', fg: '#7fd4ff', dim: '#123' });
    aduLcd.mesh.position.set(-0.06, 0, 0.0045);
    adu.add(aduLcd.mesh);
    const ak = keypad(3, 3, 0.012, 0.004);
    ak.position.set(0.09, 0, 0.004);
    adu.add(ak);
    const al = label(['ADU 2220'], 0.05, 0.012, { bg: '#23344d', fg: '#fff' });
    al.position.set(0.18, 0.025, 0.0045);
    adu.add(al);
    child('atc-adu', 'adu', 'Auxiliary Display Unit (ADU 2220)', adu, front([0, 0.1, 1], 2.2));

    // input assemblies
    const detMap: number[][] = [
      [5, 2],
      [2, 1],
      [6, 6],
      [4, 0],
      [8, 0],
    ];
    const inputAssembly = (yC: number, n: number, sAddr: number) => {
      const g = chassis(yC, 3, 0.25, M.anodized());
      const siu = card(0.042, 0.12, 0.22, { leds: ['green', 'amber', 'red'], title: `SIU ${sAddr}`, face: M.equipBlue() });
      siu.group.position.set(-0.205, 0, 0.004);
      g.add(siu.group);
      setLed(siu.leds[0], true);
      blink.push(siu.leds[1]);
      child(`atc-siu-${sAddr}`, 'siu', `Serial Interface Unit 2218 (SIU ${sAddr}, input assembly ${n})`, siu.group, front([0, 0.1, 1], 4.5, 0.25));
      for (let s = 0; s < 12; s++) {
        const x = -0.168 + s * 0.031;
        const isDet = n === 1 && s < 5;
        const isPre = n === 1 && s === 5;
        const c = card(0.028, 0.12, isDet || isPre ? 0.2 : 0.01, {
          leds: isDet ? ['red', 'red'] : isPre ? ['green', 'green'] : [],
          title: isDet ? `CH ${s * 2 + 1},${s * 2 + 2}` : isPre ? 'EVP' : undefined,
          face: isDet || isPre ? M.equipBlack() : M.equipGray(),
          handle: isDet || isPre,
        });
        c.group.position.set(x, 0, 0.004);
        g.add(c.group);
        if (isDet) {
          detMap[s].forEach((p, i) => p && inLeds.push({ led: c.leds[i], phase: p, presence: !(s === 1 && i === 0) && !(s === 2 && i === 1) }));
          if (s === 0) child('atc-loop-card', 'loop-card', 'Loop detector sensor unit (2-channel): EB left + EB through', c.group, front([0, 0.1, 1], 5, 0.25));
        }
        if (isPre) {
          c.leds.forEach((l) => setLed(l, true));
          child('atc-evp-card', 'preempt-card', 'Preemption phase selector (2-channel)', c.group, front([0, 0.1, 1], 5, 0.25));
        }
      }
      // covered test switches (to the SIU's opto inputs)
      for (let i = 0; i < 4; i++) {
        const tg = toggle(true);
        tg.scale.setScalar(0.6);
        tg.position.set(0.21, 0.045 - i * 0.03, 0.004);
        g.add(tg);
      }
      const t = label([`INPUT ASSEMBLY ${n} · 24 CH`], 0.16, 0.011, { bg: '#c9ccd0', fg: '#111' });
      t.position.set(0, 0.0605, 0.0045);
      g.add(t);
      child(`atc-input-${n}`, 'input-assembly', `Input assembly ${n} (24-channel)`, g, front([0, 0.12, 1], 1.9));
      return g;
    };
    inputAssembly(1.135, 1, 9);
    inputAssembly(0.99, 2, 10);

    // output assembly: CMU + SIU 1 + 8 HDSPs
    const out = chassis(0.845, 3, 0.25, M.anodized());
    const cmu = card(0.07, 0.12, 0.22, { leds: ['green', 'red', 'amber'], title: 'CMU 2212', face: new THREE.MeshStandardMaterial({ color: 0x3d2b5a, roughness: 0.45 }) });
    cmu.group.position.set(-0.195, 0, 0.004);
    out.add(cmu.group);
    setLed(cmu.leds[0], true);
    cmuFault = cmu.leds[1];
    // datakey
    cmu.group.add(box(0.012, 0.03, 0.012, new THREE.MeshStandardMaterial({ color: 0xc0201a, roughness: 0.4 }), 0.02, -0.02, 0.012));
    child('atc-cmu', 'cmu', 'Cabinet Monitor Unit 2212 (with red Datakey)', cmu.group, front([0, 0.1, 1], 4, 0.25));
    const siu1 = card(0.042, 0.12, 0.22, { leds: ['green', 'amber', 'red'], title: 'SIU 1', face: M.equipBlue() });
    siu1.group.position.set(-0.135, 0, 0.004);
    out.add(siu1.group);
    setLed(siu1.leds[0], true);
    blink.push(siu1.leds[1]);
    child('atc-siu-1', 'siu', 'Serial Interface Unit 2218 (SIU 1, output assembly)', siu1.group, front([0, 0.1, 1], 4.5, 0.25));
    for (let k = 0; k < 8; k++) {
      const ch1 = k * 2 + 1;
      const hd = new THREE.Group();
      hd.position.set(-0.092 + k * 0.034, 0, 0.004);
      hd.add(box(0.03 * 0.92, 0.12 * 0.94, 0.22, M.pcbGreen(), 0, 0, -0.11));
      hd.add(box(0.031, 0.12, 0.004, M.equipBlack(), 0, 0, 0.002));
      for (const [ci, ch] of [ch1, ch1 + 1].entries()) {
        hdspLeds[ch] = (['red', 'yellow', 'green'] as const).map((c, j) => {
          const l = led(c, 0.0026);
          l.position.set(-0.007 + ci * 0.014, 0.042 - j * 0.011, 0.004);
          hd.add(l);
          return l;
        });
      }
      const hl = label([`${ch1},${ch1 + 1}`], 0.026, 0.012, { bg: '#1a1b1d', fg: '#e6e6e6' });
      hl.position.set(0, -0.005, 0.0045);
      hd.add(hl);
      const hn = label(['2202'], 0.024, 0.01, { bg: '#1a1b1d', fg: '#9aa' });
      hn.position.set(0, -0.035, 0.0045);
      hd.add(hn);
      hd.add(box(0.016, 0.01, 0.012, M.equipGray(), 0, -0.052, 0.009));
      out.add(hd);
      child(`atc-hdsp-${k + 1}`, 'hdsp', `High-Density Switch Pack 2202: channels ${ch1} & ${ch1 + 1}`, hd, front([0, 0.1, 1], 5, 0.25));
    }
    // front-panel switches and breakers
    const fl = toggle(true, true);
    fl.position.set(0.2, 0.035, 0.004);
    out.add(fl);
    const stt = toggle(true, true);
    stt.position.set(0.2, -0.005, 0.004);
    out.add(stt);
    const swl = label(['FLASH', 'STOP TIME', '24V BYPASS'], 0.034, 0.08, { bg: '#c9ccd0', fg: '#111' });
    swl.position.set(0.2, -0.0, 0.0045);
    swl.scale.set(0.9, 0.9, 1);
    swl.position.x = 0.226;
    out.add(swl);
    const t = label(['OUTPUT ASSEMBLY · 16 CH'], 0.16, 0.011, { bg: '#c9ccd0', fg: '#111' });
    t.position.set(0, 0.0605, 0.0045);
    out.add(t);
    child('atc-output', 'output-assembly', 'Output assembly (16-channel)', out, front([0, 0.12, 1], 1.9));

    // power supply 2216 (1U)
    const ps = chassis(0.745, 1, 0.22, M.equipGray());
    ['+24', '+12', '+48'].forEach((v, i) => {
      const l = led('green', 0.0025, true);
      l.position.set(-0.15 + i * 0.03, 0, 0.0045);
      ps.add(l);
      const lt = label([v], 0.022, 0.01, { bg: '#8c9096', fg: '#111' });
      lt.position.set(-0.15 + i * 0.03, -0.013, 0.0045);
      ps.add(lt);
    });
    const psl = label(['POWER SUPPLY 2216'], 0.12, 0.014, { bg: '#8c9096', fg: '#111' });
    psl.position.set(0.08, 0, 0.0045);
    ps.add(psl);
    child('atc-ps', 'atc-power-supply', 'Cabinet power supply (Model 2216)', ps, front([0, 0.1, 1], 3));

    // half-depth shelf: PoE switch + PoE power supply
    inside.add(box(0.44, 0.005, 0.25, M.rackRail(), 0, 0.62, zF - 0.125));
    const poe = new THREE.Group();
    poe.position.set(-0.07, 0.62, zF - 0.08);
    poe.add(box(0.27, 0.042, 0.15, M.equipBlack(), 0, 0.021, 0));
    const pr = rj45Row(8, 0.02);
    pr.position.set(-0.01, 0.02, 0.075);
    poe.add(pr);
    for (let i = 0; i < 8; i++) {
      const l = led('green', 0.0018);
      l.position.set(-0.08 + i * 0.02, 0.035, 0.076);
      poe.add(l);
      if (i % 2 === 0) blink.push(l);
    }
    const pol = label(['PoE SWITCH'], 0.06, 0.01, { bg: '#232527', fg: '#ccc' });
    pol.position.set(0.105, 0.008, 0.0755);
    poe.add(pol);
    poe.add(box(0.1, 0.05, 0.12, M.equipGray(), 0.2, 0.025, -0.01));
    inside.add(poe);
    child('atc-poe', 'network-switch', 'Network switch (PoE) and PoE power supply', poe, front([0, 0.15, 1], 2.6));

    // drawer shelf
    const drawer = new THREE.Group();
    drawer.position.set(0, 0.53, zF - 0.14);
    drawer.add(box(0.44, 0.04, 0.27, M.rackRail(), 0, 0, 0));
    drawer.add(box(0.1, 0.012, 0.02, M.steelScrew(), 0, 0, 0.145));
    inside.add(drawer);

    // service assembly (lower left) with HDFU, breakers and surge suppressor
    const svc = new THREE.Group();
    svc.position.set(-0.12, 0.3, zF - 0.1);
    svc.add(box(0.2, 0.23, 0.19, M.equipGray(), 0, 0, 0));
    const bk: [string, number][] = [
      ['20A', -0.07],
      ['15A', -0.046],
      ['5A', -0.022],
      ['15A', 0.002],
      ['15A', 0.026],
    ];
    bk.forEach(([r, x]) => {
      const b = breaker(r);
      b.scale.setScalar(0.65);
      b.position.set(x, 0.05, 0.095);
      svc.add(b);
    });
    const bl = label(['MAIN  CLEAN  HDFU  OUT  GFI'], 0.13, 0.01, { bg: '#c9ccd0', fg: '#111' });
    bl.position.set(-0.02, 0.006, 0.096);
    svc.add(bl);
    const hdfu = new THREE.Group();
    hdfu.position.set(0.075, -0.03, 0.096);
    hdfu.add(box(0.031, 0.12, 0.004, M.equipBlack(), 0, 0, 0.002));
    hdfuLeds = [led('amber', 0.003), led('amber', 0.003)];
    hdfuLeds[0].position.set(0, 0.04, 0.004);
    hdfuLeds[1].position.set(0, 0.026, 0.004);
    hdfu.add(...hdfuLeds);
    const hfl = label(['HDFU'], 0.026, 0.01, { bg: '#1a1b1d', fg: '#eee' });
    hfl.position.set(0, 0, 0.0045);
    hdfu.add(hfl);
    svc.add(hdfu);
    child('atc-hdfu', 'hdfu', 'High-Density Flasher Unit (HDFU)', hdfu, front([0, 0.1, 1], 5, 0.25));
    svc.add(box(0.05, 0.06, 0.03, M.equipBlue(), -0.05, -0.07, 0.11)); // plug-in surge module
    const sl = led('green', 0.003, true);
    sl.position.set(-0.05, -0.05, 0.126);
    svc.add(sl);
    const stl = label(['SERVICE ASSEMBLY'], 0.12, 0.012, { bg: '#5a1f1f', fg: '#fff' });
    stl.position.set(-0.02, 0.1, 0.0955);
    svc.add(stl);
    inside.add(svc);
    child('atc-service', 'service-assembly', 'Service assembly', svc, front([0.2, 0.15, 1], 2.4));
    inside.add(cable([new THREE.Vector3(-0.15, 0, 0.1), new THREE.Vector3(-0.15, 0.1, 0.12), new THREE.Vector3(-0.15, 0.19, 0.16)], 0.011, '#111'));

    // cabling between front assemblies (serial buses + power)
    inside.add(cable([new THREE.Vector3(0.22, 1.36, zF - 0.02), new THREE.Vector3(0.23, 1.1, zF - 0.06), new THREE.Vector3(0.22, 0.86, zF - 0.06)], 0.004, '#8a8f95'));
    inside.add(cable([new THREE.Vector3(-0.22, 1.36, zF - 0.02), new THREE.Vector3(-0.23, 1.0, zF - 0.06), new THREE.Vector3(-0.22, 0.76, zF - 0.06)], 0.004, '#3b6fb0'));

    // ─────────────── rear: FOTA + FITAs (face −Z) ───────────────
    const rearPanel = (yC: number, hh: number) => {
      const g = new THREE.Group();
      g.position.set(0, yC, zR);
      g.rotation.y = Math.PI;
      g.add(box(PANEL_W, hh, 0.004, M.anodized(), 0, 0, 0.002));
      g.add(box(0.44, hh - 0.01, 0.1, M.anodized(), 0, 0, -0.05));
      inside.add(g);
      return g;
    };
    const fota = rearPanel(1.15, 7.7 * IN);
    const ftrGroup = new THREE.Group();
    for (let i = 0; i < 8; i++) {
      const x = -0.19 + i * 0.054;
      const can = cyl(0.015, 0.015, 0.05, M.anodized(), 16, x, 0.065, 0.029);
      can.rotation.x = Math.PI / 2;
      ftrGroup.add(can);
      const l = led('amber', 0.003);
      l.position.set(x + 0.022, 0.065, 0.006);
      ftrGroup.add(l);
      ftrLeds.push(l);
    }
    fota.add(ftrGroup);
    const labels = ['1', '2', '3', '4', '5', '6', '7', '8', 'A', 'B', 'C', 'D', 'P2', 'P4', 'P6', 'P8'];
    for (let ch = 0; ch < 16; ch++) {
      const x = -0.2 + ch * 0.0267;
      fota.add(box(0.022, 0.022, 0.02, new THREE.MeshStandardMaterial({ color: 0xa61f19, roughness: 0.5 }), x, 0.015, 0.012)); // red plug
      fota.add(box(0.022, 0.022, 0.02, new THREE.MeshStandardMaterial({ color: 0x2f7d3e, roughness: 0.5 }), x, -0.012, 0.012)); // Y/G plug
      fota.add(box(0.008, 0.008, 0.006, ch < 12 ? new THREE.MeshStandardMaterial({ color: 0xd02a20 }) : M.whitePanel(), x, -0.045, 0.004)); // flash program block
      const l = label([labels[ch]], 0.02, 0.01, { bg: '#e9e9e4', fg: '#111' });
      l.position.set(x, 0.035, 0.0045);
      fota.add(l);
      // field cable leaving downward
      fota.add(cable([new THREE.Vector3(x, -0.02, 0.025), new THREE.Vector3(x * 0.7, -0.08, 0.05), new THREE.Vector3(x * 0.3, -0.5, 0.06)], 0.004, '#151515'));
    }
    const fpl = label(['FIELD OUTPUT TERMINATION ASSEMBLY · FLASH PROGRAM BLOCKS'], 0.36, 0.012, { bg: '#e9e9e4', fg: '#111' });
    fpl.position.set(0, -0.075, 0.0045);
    fota.add(fpl);
    child('atc-fota', 'fota', 'Field output termination assembly (FOTA)', fota, { dir: [0, 0.12, 1], frame: fota, dist: 0.85, target: () => fota.localToWorld(new THREE.Vector3(0, 0, 0)) }, 'rear');
    child('atc-ftr', 'ftr-atc', 'Flash transfer relays (8, sealed, with LEDs)', ftrGroup, { dir: [0, 0.1, 1], frame: fota, dist: 0.6, target: () => fota.localToWorld(new THREE.Vector3(0, 0.06, 0)) }, 'rear');

    const fita = (yC: number, n: number) => {
      const g = rearPanel(yC, 7.8 * IN);
      for (let i = 0; i < 12; i++) {
        const x = -0.2 + i * 0.036;
        g.add(box(0.03, 0.03, 0.022, new THREE.MeshStandardMaterial({ color: 0x2f8a46, roughness: 0.5 }), x, 0.0, 0.013));
        for (let p = 0; p < 5; p++) g.add(cyl(0.0022, 0.0022, 0.003, M.steelScrew(), 8, x - 0.01 + p * 0.005, 0.008, 0.0245).rotateX(Math.PI / 2));
        const l = label([`CH${(n - 1) * 24 + i * 2 + 1}-${(n - 1) * 24 + i * 2 + 2}`], 0.032, 0.01, { bg: '#e9e9e4', fg: '#111' });
        l.position.set(x, 0.03, 0.0045);
        g.add(l);
        g.add(cable([new THREE.Vector3(x, -0.016, 0.02), new THREE.Vector3(x * 0.8, -0.06, 0.04), new THREE.Vector3(-0.15, -0.4, 0.05)], 0.003, '#222'));
      }
      const tl = label([`FIELD INPUT TERMINATION ASSEMBLY ${n} (FITA)`], 0.28, 0.012, { bg: '#e9e9e4', fg: '#111' });
      tl.position.set(0, -0.07, 0.0045);
      g.add(tl);
      child(`atc-fita-${n}`, 'fita', `Field input termination assembly ${n}`, g, { dir: [0, 0.12, 1], frame: g, dist: 0.85, target: () => g.localToWorld(new THREE.Vector3(0, 0, 0)) }, 'rear');
    };
    fita(0.88, 1);
    fita(0.64, 2);
    // conduits at the rear
    for (const x of [-0.15, 0, 0.15]) inside.add(cyl(0.045, 0.045, 0.06, M.plasticGray(), 20, x, 0.03, zR + 0.06));
  });

  reg({
    id: ID,
    type: 'cabinet-atc',
    label: 'ATC cabinet',
    object: root,
    container: true,
    variant: 'atc',
    view: { dir: [0.25, 0.28, 1], frame: root, dist: 3.1, target: () => root.localToWorld(new THREE.Vector3(0, 0.95, 0)) },
  });
  child('atc-police', 'police-panel-atc', 'Police panel (ATC)', housing.policePanel, front([0, 0.1, 1], 3.2, 0.45));
  tag(root, ID);
  void rbox;

  let lcdT = 0;
  return {
    id: ID,
    housing,
    group: root,
    update(snap: SimSnapshot, dt: number, t: number) {
      lcdT -= dt;
      const flash = snap.ftrTransferred;
      for (let ch = 1; ch <= 16; ch++) {
        const o = snap.channels[ch];
        const [r, y, g] = hdspLeds[ch];
        setLed(r, !flash && o.r);
        setLed(y, !flash && o.y);
        setLed(g, !flash && o.g);
      }
      ftrLeds.forEach((l) => setLed(l, flash));
      setLed(hdfuLeds[0], flash && snap.flashOn);
      setLed(hdfuLeds[1], flash && !snap.flashOn);
      setLed(cmuFault, !!snap.fault);
      const b = Math.floor(t * 4) % 2 === 0;
      blink.forEach((l, i) => setLed(l, (i % 2 === 0) === b));
      for (const dl of inLeds) {
        const on = !!snap.detectorActive[dl.phase] || (dl.presence && snap.calls[dl.phase] && snap.phases[dl.phase] === 'R' && snap.mode === 'normal');
        setLed(dl.led, on);
      }
      if (lcdT <= 0) {
        lcdT = 0.2;
        ctrlLcd.draw(controllerLines(snap));
        aduLcd.draw(aduLines(snap), snap.fault ? [0] : []);
      }
    },
  };
}
