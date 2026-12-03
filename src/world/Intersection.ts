// Assembles the whole scene: ground, four corner structures, surroundings, both
// cabinets (NEMA TS2 and ATC, one visible at a time) and the service pedestal.
// Registers every clickable component and maps simulation outputs to lamps.
import * as THREE from 'three';
import { buildGround } from './Ground';
import { buildCorner, CornerBuild } from './MastArm';
import { buildNature } from './Nature';
import { buildOuterRoads } from './Roads';
import { buildRoadDetails } from './RoadDetails';
import { buildUtilities } from './Utilities';
import { addStreetLight } from '../materials/streetLights';
import { buildTS2, CabinetBuild } from './cabinet/CabinetTS2';
import { buildATC } from './cabinet/CabinetATC';
import { servicePedestal } from './Devices';
import { box } from './parts';
import { M } from '../materials/materials';
import { LAY, HAS_LEFT_LANE, APPROACH_NAMES, CORNER_NAMES, THRU_PHASE, LEFT_PHASE, PED_A, PED_B } from './layout';
import type { Registry, ViewSpec } from '../app/registry';
import { SignalSim, FYA_CHANNEL, PED_CHANNEL, SimSnapshot } from '../sim/SignalSim';

const PED_XWALK: Record<number, string> = { 2: 'south', 4: 'east', 6: 'north', 8: 'west' };

export interface IntersectionBuild {
  group: THREE.Group;
  corners: CornerBuild[];
  ts2: CabinetBuild;
  atc: CabinetBuild;
  cabinetSite: THREE.Group;
  /** Enlarge the key equipment (not to scale) so it is easy to see. */
  setEnlarged(on: boolean): void;
  setNight(night: number): void;
  update(snap: SimSnapshot, dt: number, t: number, night: number): void;
}

function lampWord(o: { r: boolean; y: boolean; g: boolean }) {
  return o.g ? 'green' : o.y ? 'yellow' : o.r ? 'red' : 'dark';
}

export function buildIntersection(reg: Registry, sim: SignalSim): IntersectionBuild {
  const group = new THREE.Group();
  const add = reg.add.bind(reg);
  let snap: SimSnapshot = sim.snapshot();

  // ─────────── ground ───────────
  const ground = buildGround();
  group.add(ground.group);
  add({
    id: 'intersection',
    type: 'intersection',
    label: 'Main St at Elm St',
    object: ground.group,
    // eye level with the signal heads, from the south approach, with the cabinet (NE corner) in view
    view: {
      dist: 30.5,
      dir: [-13, 2.2, 31],
      target: () => new THREE.Vector3(6, 3.5, -6),
      portrait: { dist: 44, dir: [-0.4, 0.5, 0.82], target: () => new THREE.Vector3(4.5, 1.5, -4) },
    },
  });
  const flatView = (o: THREE.Object3D, fit = 1.5, minDist = 5): ViewSpec => ({ dir: [-0.65, 1.0, 0.45], frame: o, fit, minDist });
  ground.loops.forEach((l, i) => {
    const kind = l.kind === 'stopbar' ? 'loop-stopbar' : 'loop-advance';
    const shape = l.kind === 'advance' ? '6 ft × 6 ft advance loop' : l.lane === 'left' ? '6 ft × 40 ft quadrupole loop' : '6 ft × 6 ft loop';
    add({
      id: `loop-${i}`,
      type: kind,
      label: `${APPROACH_NAMES[l.k]} ${l.lane === 'left' ? 'left-turn lane' : 'through lane'}: ${shape} (Φ${l.phase})`,
      object: l.object,
      view: { ...flatView(l.object, 1.6, l.kind === 'advance' ? 7 : 11), target: () => l.object.localToWorld((l.object.userData.center as THREE.Vector3).clone()) },
      status: () => (snap.detectorActive[l.phase] || (l.kind === 'stopbar' && snap.calls[l.phase] && snap.phases[l.phase] === 'R') ? 'Detecting: call placed on Φ' + l.phase : 'No vehicle detected'),
      actions: [{ label: 'Simulate a car on this loop', run: () => sim.placeCall(l.phase) }],
    });
  });

  // ─────────── corners ───────────
  const corners: CornerBuild[] = [];
  for (let k = 0; k < 4; k++) {
    const c = buildCorner(k);
    corners.push(c);
    group.add(c.group);
    const appr = APPROACH_NAMES[k];
    const thru = THRU_PHASE[k];
    const left = LEFT_PHASE[k];
    const front = (o: THREE.Object3D, fit = 3, minDist = 1.4, dy = 0.05): ViewSpec => ({ dir: [0, dy, 1], frame: o, fit, minDist });
    add({
      id: `head-thru-${k}`,
      type: 'signal-head-3',
      label: HAS_LEFT_LANE[k] ? `${appr} through head, overhead (Φ${thru})` : `${appr} head over the shared lane (Φ${thru}; left turns yield on green)`,
      object: c.thruHead.group,
      view: front(c.thruHead.group, 3.2, 2.2, -0.15),
      status: () => `Showing ${lampWord(snap.channels[thru])} (channel ${thru})`,
    });
    add({
      id: `head-side-${k}`,
      type: 'signal-head-3',
      label: HAS_LEFT_LANE[k] ? `${appr} through head, pole-mounted (Φ${thru})` : `${appr} head, pole-mounted (Φ${thru})`,
      object: c.sideHead.group,
      view: front(c.sideHead.group, 3.2, 2.2),
      status: () => `Showing ${lampWord(snap.channels[thru])} (channel ${thru})`,
    });
    if (c.fyaHead) add({
      id: `head-fya-${k}`,
      type: 'signal-head-fya',
      label: `${appr} left-turn FYA head (Φ${left})`,
      object: c.fyaHead.group,
      view: front(c.fyaHead.group, 3, 2.4, -0.15),
      status: () => {
        const ch = snap.channels[left];
        if (snap.channels[FYA_CHANNEL[left]].y || snap.fyaActive[left]) return 'Flashing yellow arrow: turn permitted, yield to oncoming traffic and pedestrians';
        if (ch.g) return 'Green arrow: protected turn';
        if (ch.y) return 'Steady yellow arrow: turn ending';
        if (ch.r) return 'Red arrow: stop';
        return 'Dark';
      },
    });
    const pa = PED_A[k];
    const pb = PED_B[k];
    const pedStatus = (p: number) => () => {
      const iv = snap.peds[p];
      if (iv === 'WALK') return 'WALK (walking person)';
      if (iv === 'FDW') return `Flashing DON'T WALK, countdown ${snap.pedCountdown[p]}`;
      if (iv === 'DW') return "Steady DON'T WALK (hand)";
      return 'Dark (intersection in flash)';
    };
    add({ id: `ped-a-${k}`, type: 'ped-signal', label: `Pedestrian head, ${PED_XWALK[pa]} crosswalk (P${pa}) at ${CORNER_NAMES[k]}`, object: c.pedA.group, view: front(c.pedA.group, 3.6, 2.4), status: pedStatus(pa) });
    add({ id: `ped-b-${k}`, type: 'ped-signal', label: `Pedestrian head, ${PED_XWALK[pb]} crosswalk (P${pb}) at ${CORNER_NAMES[k]}`, object: c.pedB.group, view: front(c.pedB.group, 3.6, 2.4), status: pedStatus(pb) });
    const apsStatus = (p: number) => () => {
      if (snap.pedMode === 'exclusive') return snap.exclusiveCall ? 'Call registered: waiting for the exclusive pedestrian phase' : snap.group === 'X' ? 'Exclusive pedestrian phase running' : 'No call';
      return snap.pedCalls[p] ? `Call registered on P${p}` : snap.peds[p] === 'WALK' ? 'WALK is on: rapid-tick walk tone' : 'No call: locator tone ticking once per second';
    };
    add({
      id: `aps-a-${k}`,
      type: 'aps',
      label: `APS push button (pedestal), ${PED_XWALK[pa]} crosswalk (P${pa})`,
      object: c.apsA,
      view: { dir: [0.3, 0.12, 1], frame: c.apsA, dist: 1.6, target: () => c.apsA.localToWorld(new THREE.Vector3(0, 1.28, 0.05)) },
      status: apsStatus(pa),
      actions: [{ label: 'Push the button', run: () => sim.pushButton(pa) }],
    });
    add({
      id: `aps-b-${k}`,
      type: 'aps',
      label: `APS push button (on pole), ${PED_XWALK[pb]} crosswalk (P${pb})`,
      object: c.apsB,
      view: { dir: [0.3, 0.12, 1], frame: c.apsB, dist: 1.4, target: () => c.apsB.localToWorld(new THREE.Vector3(0, 0.13, 0.05)) },
      status: apsStatus(pb),
      actions: [{ label: 'Push the button', run: () => sim.pushButton(pb) }],
    });
    add({ id: `evp-${k}`, type: 'evp-detector', label: `Preemption detector facing ${appr} traffic`, object: c.evp, view: front(c.evp, 8, 1.4, -0.15) });
    if (c.camera) add({ id: `cam-${k}`, type: 'video-detection', label: `Video detection camera, ${appr} approach`, object: c.camera, view: { dir: [0.4, 0.15, 1], frame: c.camera, fit: 7, minDist: 1.4 } });
    if (c.radar) add({ id: `radar-${k}`, type: 'radar-detection', label: `Radar detector, ${appr} advance detection`, object: c.radar, view: front(c.radar, 6, 1.4) });
  }

  // the four mast-arm street lights feed the shader-based street lighting too
  group.updateMatrixWorld(true);
  for (const c of corners) {
    const p = c.lumLens.getWorldPosition(new THREE.Vector3());
    addStreetLight(p, new THREE.Vector3(-p.x, 0, -p.z));
  }

  // ─────────── setting: bending roads, woods and park, utility poles ───────────
  group.add(buildOuterRoads());
  group.add(buildRoadDetails().group);
  const nature = buildNature();
  group.add(nature.group);
  const utils = buildUtilities();
  group.add(utils.group);

  // ─────────── cabinet site (NE corner, door facing away from the intersection) ───────────
  const site = new THREE.Group();
  const ca = 12.5;
  site.position.set(ca, LAY.curbH + 0.012, -ca);
  site.rotation.y = (3 * Math.PI) / 4; // local +Z → world (+x, −z): northeast, away from the intersection
  group.add(site);
  site.add(box(1.5, 0.2, 1.2, M.concretePlain(), 0, 0.1, 0)); // foundation
  site.add(box(1.6, 0.06, 1.2, M.concrete(), 0, 0.03, 1.2)); // maintenance apron where the tech stands
  const ts2 = buildTS2(add);
  const atc = buildATC(add);
  for (const cab of [ts2, atc]) {
    cab.group.position.set(0, 0.2, 0);
    site.add(cab.group);
  }
  atc.group.visible = false;

  const ped = servicePedestal();
  ped.position.set(ca + 1.9, LAY.curbH + 0.012, -ca + 0.6);
  ped.rotation.y = Math.PI / 2;
  group.add(ped);
  add({ id: 'service', type: 'service-pedestal', label: 'Electrical service and meter pedestal', object: ped, view: { dir: [0, 0.2, 1], frame: ped, fit: 2.4, minDist: 2 } });

  // equipment that grows when "enlarge equipment" is on
  const scalables: { obj: THREE.Object3D; s: number }[] = [...corners.flatMap((c) => c.scalables), { obj: site, s: 1.3 }, { obj: ped, s: 1.2 }];
  const setEnlarged = (on: boolean) => {
    for (const { obj, s } of scalables) obj.scale.setScalar(on ? s : 1);
  };
  setEnlarged(true);

  return {
    group,
    corners,
    ts2,
    atc,
    cabinetSite: site,
    setEnlarged,
    setNight: (n) => {
      nature.setNight(n);
      utils.setNight(n);
    },
    update(s, dt, t, night) {
      snap = s;
      const ch = s.channels;
      for (const c of corners) {
        const thru = THRU_PHASE[c.k];
        const left = LEFT_PHASE[c.k];
        const tc = ch[thru];
        c.thruHead.set([tc.r, tc.y, tc.g]);
        c.sideHead.set([tc.r, tc.y, tc.g]);
        const lc = ch[left];
        c.fyaHead?.set([lc.r, lc.y, ch[FYA_CHANNEL[left]].y, lc.g]);
        for (const [head, p] of [
          [c.pedA, PED_A[c.k]],
          [c.pedB, PED_B[c.k]],
        ] as const) {
          const o = ch[PED_CHANNEL[p]];
          const iv = s.peds[p];
          const shown = iv === 'dark' ? 'dark' : o.g ? 'WALK' : iv === 'FDW' ? 'FDW' : o.r ? 'DW' : 'dark';
          head.set(shown, s.pedCountdown[p], s.flashOn);
        }
        const on = night > 0.5;
        c.lumLens.material = M.luminaireLens(on);
      }
      ts2.update(s, dt, t);
      atc.update(s, dt, t);
    },
  };
}
