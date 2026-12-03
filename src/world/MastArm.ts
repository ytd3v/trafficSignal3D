// One corner's mast-arm structure (built in the canonical SE frame, then rotated):
// pole + foundation, cantilever arm, overhead heads, a pole-mounted secondary
// head, street name sign, FYA sign, two pedestrian heads, two APS push buttons
// (one on the pole, one on a pedestal), a luminaire, and detection hardware.
import * as THREE from 'three';
import { M } from '../materials/materials';
import { LAY, derived, CROSS_STREET, polePos, cornerGeo, curbA, HAS_LEFT_LANE, LANE } from './layout';
import { box, cyl, nut, at } from './parts';
import { VehicleHead, PedHead, apsButton, apsPost } from './SignalHeads';
import { videoCamera, radarSensor, evpDetector, luminaire, streetSign, fyaSignBoard } from './Devices';

export interface CornerBuild {
  k: number;
  group: THREE.Group;
  pole: THREE.Group;
  thruHead: VehicleHead;
  sideHead: VehicleHead;
  fyaHead?: VehicleHead; // Main St approaches only
  pedA: PedHead;
  pedB: PedHead;
  apsA: THREE.Group; // pedestal button for crosswalk a
  apsB: THREE.Group; // pole button for crosswalk b
  sign: THREE.Group;
  fyaSign?: THREE.Group;
  luminaire: THREE.Group;
  lumLens: THREE.Mesh;
  evp: THREE.Group;
  camera?: THREE.Group;
  radar?: THREE.Group;
  /** Objects that grow when "enlarge equipment" is on, with their enlargement factor. */
  scalables: { obj: THREE.Object3D; s: number }[];
}

const POLE_H = 9.6;
const POLE_R0 = 0.17;
const POLE_R1 = 0.11;
const ARM_RISE = 0.35;

function poleRadiusAt(y: number) {
  return POLE_R0 + (POLE_R1 - POLE_R0) * (y / POLE_H);
}

export function buildCorner(k: number): CornerBuild {
  const grp = new THREE.Group();
  grp.name = `corner-${k}`;
  const P = polePos(k);
  const g = cornerGeo(k);
  const main = HAS_LEFT_LANE[k]; // the approach this corner's arm serves
  const y0 = LAY.curbH;
  // Structural steel in a dark finish so the system reads clearly against the scenery.
  const galv = M.poleFinish();

  // ── pole + foundation ──
  const pole = new THREE.Group();
  pole.position.set(P.x, y0, P.z);
  pole.add(cyl(0.5, 0.5, 0.06, M.concretePlain(), 32, 0, 0.0, 0)); // exposed foundation top
  pole.add(box(0.56, 0.04, 0.56, galv, 0, 0.07, 0)); // base plate
  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ]) {
    pole.add(at(cyl(0.022, 0.022, 0.16, M.galvanized(), 8), sx * 0.22, 0.11, sz * 0.22)); // anchor bolt
    pole.add(at(nut(0.04, 0.035), sx * 0.22, 0.11, sz * 0.22)); // leveling/top nut
  }
  pole.add(cyl(POLE_R1, POLE_R0, POLE_H, galv, 32, 0, 0.09 + POLE_H / 2, 0));
  pole.add(cyl(POLE_R1 + 0.01, POLE_R1 + 0.01, 0.06, galv, 24, 0, 0.09 + POLE_H + 0.03, 0)); // cap
  const hh = box(0.12, 0.26, 0.03, galv, 0, 0.6, 0); // handhole facing away from the street
  hh.position.set(POLE_R0 * 0.72, 0.6, POLE_R0 * 0.72);
  hh.rotation.y = Math.PI / 4;
  pole.add(hh);
  grp.add(pole);

  // ── mast arm: cantilevers toward −z over the departure side of the approach it faces ──
  const tipZ = main ? 0.3 : 1.0;
  const armLenZ = P.z - tipZ;
  const armRoot = new THREE.Vector3(P.x, y0 + LAY.armY, P.z);
  const armTip = new THREE.Vector3(P.x, y0 + LAY.armY + ARM_RISE, tipZ);
  const armDir = armTip.clone().sub(armRoot);
  const arm = cyl(main ? 0.065 : 0.07, main ? 0.13 : 0.12, armDir.length(), galv, 24);
  arm.position.copy(armRoot).addScaledVector(armDir, 0.5);
  arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), armDir.clone().normalize());
  grp.add(arm);
  grp.add(box(0.42, 0.5, 0.08, galv, P.x, armRoot.y, P.z - POLE_R0 - 0.02)); // arm-to-pole flange
  grp.add(box(0.1, 0.1, 0.25, galv, P.x, armRoot.y, P.z - POLE_R0 - 0.14));
  grp.add(cyl(0.07, 0.07, 0.02, galv, 16, P.x, armTip.y, tipZ - 0.01).rotateX(Math.PI / 2)); // end cap
  const armY = (z: number) => armRoot.y + ARM_RISE * ((P.z - z) / armLenZ);
  const faceWest = -Math.PI / 2; // local +Z → world −x (toward the approaching traffic)
  const hang = 0.18;

  // ── overhead heads ──
  let fyaHead: VehicleHead | undefined;
  let fsign: THREE.Group | undefined;
  const thruZ = main ? LANE.thru : LANE.single;
  if (main) {
    fyaHead = new VehicleHead('fya', { hanger: hang });
    fyaHead.group.position.set(P.x, armY(LANE.left) - 0.07 - hang, LANE.left);
    fyaHead.group.rotation.y = faceWest;
    grp.add(fyaHead.group);
    fsign = fyaSignBoard();
    fsign.position.set(P.x, armY(0.75) - 0.62, 0.75);
    fsign.rotation.y = faceWest;
    grp.add(fsign);
  }
  const thruHead = new VehicleHead('3', { hanger: hang });
  thruHead.group.position.set(P.x, armY(thruZ) - 0.07 - hang, thruZ);
  thruHead.group.rotation.y = faceWest;
  grp.add(thruHead.group);

  // ── pole-mounted second head (second face for the through movement) ──
  const sideHead = new VehicleHead('3');
  const sideMount = new THREE.Group();
  sideMount.position.set(P.x - POLE_R0 + 0.01, y0 + 3.45, P.z - 0.05);
  sideMount.rotation.y = faceWest;
  sideHead.group.position.set(0, sideHead.height, 0.32);
  sideMount.add(sideHead.group);
  for (const dy of [0.12, sideHead.height - 0.12]) sideMount.add(box(0.05, 0.05, 0.36, galv, 0, dy, 0.14));
  grp.add(sideMount);

  // ── street name sign ──
  const signZ = main ? 3.45 : 4.6;
  const sign = streetSign(CROSS_STREET[k]);
  sign.position.set(P.x, armY(signZ) - 0.45, signZ);
  sign.rotation.y = faceWest;
  grp.add(sign);

  // ── optical preemption detector on the arm, aimed at the approach ──
  const evpZ = P.z - (main ? 3.0 : 1.2);
  const evp = evpDetector();
  evp.position.set(P.x - 0.02, armY(evpZ) - 0.18, evpZ);
  evp.rotation.y = faceWest;
  grp.add(evp);

  // ── detection hardware ──
  let camera: THREE.Group | undefined;
  let radar: THREE.Group | undefined;
  if (!main) {
    // Elm St: video detection camera on a riser above the arm
    camera = videoCamera(0.3);
    const cz = P.z - 0.55;
    grp.add(cyl(0.03, 0.03, 0.9, galv, 10, P.x, armY(cz) + 0.45, cz));
    camera.position.set(P.x, armY(cz) + 0.9, cz);
    camera.rotation.y = faceWest;
    grp.add(camera);
  }
  if (k === 2) {
    // westbound Main St: radar for advance (dilemma-zone) detection, on the pole
    radar = radarSensor();
    radar.position.set(P.x - POLE_R0 - 0.1, y0 + 5.6, P.z - 0.25);
    radar.rotation.y = faceWest;
    radar.rotateX(0.08);
    grp.add(radar);
    grp.add(box(0.16, 0.05, 0.05, galv, P.x - POLE_R0 - 0.02, y0 + 5.6, P.z - 0.25));
  }

  // ── pedestrian heads on the pole (mount local +Z = the way the head faces) ──
  const pedY = y0 + 2.5 + 0.23; // bottom of housing ~8.2 ft above the walk
  const pedA = new PedHead(); // crosswalk a (across the side-A leg) faces −x
  const pedMountA = new THREE.Group();
  pedMountA.position.set(P.x, pedY, P.z + POLE_R0 - 0.01);
  pedMountA.rotation.y = faceWest;
  pedA.group.position.set(0.3, 0, 0.05);
  pedMountA.add(pedA.group, box(0.3, 0.06, 0.06, galv, 0.13, 0, 0));
  grp.add(pedMountA);
  const pedB = new PedHead(); // crosswalk b (across the side-B leg) faces −z
  const pedMountB = new THREE.Group();
  pedMountB.position.set(P.x + POLE_R0 - 0.01, pedY, P.z);
  pedMountB.rotation.y = Math.PI;
  pedB.group.position.set(-0.3, 0, 0.05);
  pedMountB.add(pedB.group, box(0.3, 0.06, 0.06, galv, -0.13, 0, 0));
  grp.add(pedMountB);

  // ── APS push buttons ──
  const apsB = apsButton(true, `${CROSS_STREET[(k + 1) % 4] === 'Main' ? 'MAIN' : 'ELM'} ST`);
  apsB.position.set(P.x + poleRadiusAt(1.1) + 0.005, y0 + 1.07, P.z);
  apsB.rotation.y = Math.PI / 2;
  grp.add(apsB);
  // crosswalk a: pedestal at the top of ramp A; faces −z, arrow points along the crosswalk (−x)
  const post = apsPost(true, `${CROSS_STREET[k] === 'Main' ? 'MAIN' : 'ELM'} ST`);
  const zTop = LAY.xwalkCenter + LAY.rampW / 2;
  post.group.position.set(curbA(g, zTop) + LAY.rampLen + 0.55, y0, zTop + 0.45);
  post.group.rotation.y = Math.PI;
  grp.add(post.group);
  const apsA = post.group;

  // ── luminaire on a davit arm pointing at the intersection ──
  const lumGrp = new THREE.Group();
  const dir = new THREE.Vector3(-1, 0, -1).normalize();
  const davitBase = new THREE.Vector3(P.x, y0 + POLE_H - 0.4, P.z);
  const davitEnd = davitBase.clone().addScaledVector(dir, 2.6).add(new THREE.Vector3(0, 0.35, 0));
  const dv = davitEnd.clone().sub(davitBase);
  const davit = cyl(0.04, 0.055, dv.length(), galv, 12);
  davit.position.copy(davitBase).addScaledVector(dv, 0.5);
  davit.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dv.clone().normalize());
  lumGrp.add(davit);
  const lum = luminaire();
  lum.group.position.copy(davitEnd).addScaledVector(dir, 0.3);
  lum.group.rotation.y = Math.atan2(dir.x, dir.z) + Math.PI / 2;
  lumGrp.add(lum.group);
  grp.add(lumGrp);

  grp.rotation.y = (k * Math.PI) / 2;

  return {
    k,
    group: grp,
    pole,
    thruHead,
    sideHead,
    fyaHead,
    pedA,
    pedB,
    apsA,
    apsB,
    sign,
    fyaSign: fsign,
    luminaire: lumGrp,
    lumLens: lum.lens,
    evp,
    camera,
    radar,
    scalables: [
      ...(fyaHead ? [{ obj: fyaHead.group, s: 1.4 }] : []),
      { obj: thruHead.group, s: 1.4 },
      { obj: sideMount, s: 1.4 },
      { obj: pedMountA, s: 1.35 },
      { obj: pedMountB, s: 1.35 },
      { obj: apsB, s: 1.35 },
      { obj: post.group, s: 1.2 },
      { obj: evp, s: 1.7 },
      ...(camera ? [{ obj: camera, s: 1.5 }] : []),
      ...(radar ? [{ obj: radar, s: 1.4 }] : []),
    ],
  };
}

export { derived };
