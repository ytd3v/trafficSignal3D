// Detection and roadside devices: video camera, radar, optical preemption
// detector, luminaire, signs, and the electrical service pedestal.
import * as THREE from 'three';
import { M, ledMaterial } from '../materials/materials';
import { fyaSign, streetNameSign } from '../materials/textures';
import { box, cyl, rbox, plane, sphere, label, led, IN } from './parts';

/** Video detection camera with sunshield. Looks along +Z, tilted down by `tilt` rad. */
export function videoCamera(tilt = 0.28): THREE.Group {
  const grp = new THREE.Group();
  const head = new THREE.Group();
  head.add(rbox(0.11, 0.1, 0.34, 0.02, M.plasticBeige(), 0, 0, 0));
  head.add(box(0.15, 0.008, 0.42, M.plasticBeige(), 0, 0.058, 0.03)); // sunshield
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.035, 24), M.glassDark());
  glass.position.z = 0.171;
  head.add(glass);
  head.rotation.x = tilt;
  head.position.y = 0.09;
  grp.add(head);
  grp.add(box(0.05, 0.08, 0.05, M.equipGray(), 0, 0.02, -0.04));
  return grp;
}

/** Flat-panel microwave radar sensor facing +Z. */
export function radarSensor(): THREE.Group {
  const grp = new THREE.Group();
  grp.add(rbox(0.26, 0.26, 0.07, 0.025, M.plasticGray(), 0, 0, 0));
  grp.add(rbox(0.22, 0.22, 0.01, 0.02, M.plasticBlack(), 0, 0, 0.036));
  grp.add(box(0.06, 0.06, 0.08, M.equipGray(), 0, 0, -0.07));
  return grp;
}

/** Optical preemption detector: small housing with a lens facing +Z. */
export function evpDetector(): THREE.Group {
  const grp = new THREE.Group();
  grp.add(cyl(0.045, 0.045, 0.16, M.plasticBlack(), 16).rotateX(Math.PI / 2));
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.035, 20), new THREE.MeshStandardMaterial({ color: 0x3a1010, roughness: 0.1 }));
  lens.position.z = 0.081;
  grp.add(lens);
  grp.add(box(0.03, 0.08, 0.03, M.equipGray(), 0, 0.06, 0));
  return grp;
}

/** LED cobra-head luminaire at the end of a davit arm. Light points down. */
export function luminaire(): { group: THREE.Group; lens: THREE.Mesh } {
  const grp = new THREE.Group();
  const body = rbox(0.75, 0.12, 0.34, 0.06, M.equipGray(), 0, 0, 0);
  grp.add(body);
  const lens = plane(0.6, 0.26, M.luminaireLens(false));
  lens.rotation.x = Math.PI / 2;
  lens.position.y = -0.061;
  grp.add(lens);
  return { group: grp, lens };
}

/** Overhead street name sign; face +Z, centered at origin. */
export function streetSign(name: string): THREE.Group {
  const grp = new THREE.Group();
  const w = 6 * 0.3048;
  const h = 18 * IN;
  const face = plane(w, h, M.signFace(streetNameSign(name, 'St'), 'sns' + name));
  face.position.z = 0.004;
  grp.add(face);
  grp.add(box(w, h, 0.006, M.signBack(), 0, 0, 0));
  // brackets to the arm
  grp.add(box(0.04, 0.32, 0.03, M.galvanized(), -w / 3, 0.1, -0.02));
  grp.add(box(0.04, 0.32, 0.03, M.galvanized(), w / 3, 0.1, -0.02));
  return grp;
}

export function fyaSignBoard(): THREE.Group {
  const grp = new THREE.Group();
  const w = 24 * IN;
  const h = 30 * IN;
  const face = plane(w, h, M.signFace(fyaSign(), 'fyasign'));
  face.position.z = 0.004;
  grp.add(face);
  grp.add(box(w, h, 0.006, M.signBack(), 0, 0, 0));
  grp.add(box(0.03, 0.25, 0.03, M.galvanized(), 0, h / 2 + 0.1, -0.02));
  return grp;
}

/** Utility meter pedestal with service disconnect. Origin at grade; faces +Z. */
export function servicePedestal(): THREE.Group {
  const grp = new THREE.Group();
  grp.add(box(0.5, 0.12, 0.4, M.concretePlain(), 0, 0.06, 0));
  grp.add(rbox(0.36, 1.1, 0.26, 0.02, M.galvanized(), 0, 0.67, 0));
  // meter socket + glass meter
  grp.add(cyl(0.11, 0.11, 0.05, M.galvanized(), 24, 0, 0.98, 0.15).rotateX(Math.PI / 2));
  const glass = sphere(0.09, new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.35 }), 20);
  glass.scale.set(1, 1, 0.8);
  glass.position.set(0, 0.98, 0.19);
  grp.add(glass);
  grp.add(box(0.1, 0.06, 0.01, M.plasticBlack(), 0, 0.98, 0.19)); // register face inside
  // disconnect handle
  grp.add(box(0.03, 0.12, 0.04, M.paintedBlack(), 0.14, 0.62, 0.15));
  const l = label(['TRAFFIC SIGNAL', 'SERVICE 120/240V'], 0.24, 0.07, { bg: '#e9e9e3', fg: '#1a1a1a' });
  l.position.set(0, 0.45, 0.131);
  grp.add(l);
  return grp;
}

/** GPS puck antenna. */
export function gpsPuck(): THREE.Group {
  const grp = new THREE.Group();
  grp.add(cyl(0.045, 0.05, 0.03, M.plasticBeige(), 24, 0, 0.015, 0));
  grp.add(cyl(0.012, 0.012, 0.05, M.equipGray(), 10, 0, -0.02, 0));
  return grp;
}

export function cellAntenna(): THREE.Group {
  const grp = new THREE.Group();
  grp.add(cyl(0.012, 0.016, 0.26, M.plasticBlack(), 10, 0, 0.13, 0));
  grp.add(cyl(0.02, 0.02, 0.03, M.equipGray(), 10, 0, 0.0, 0));
  return grp;
}

export { led, ledMaterial };
