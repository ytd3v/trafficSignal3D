// Wood utility poles along every approach: crossarm with three primaries,
// a secondary/neutral, a communications cable, an occasional transformer, and a
// cobra-head LED street light on a davit arm (the usual way streets are lit in
// Massachusetts towns). At night each light casts a soft pool on the pavement.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M } from '../materials/materials';
import * as T from '../materials/textures';
import { LAY } from './layout';
import { frameAt, halfWidth } from './Roads';
import { addStreetLight } from '../materials/streetLights';
import { luminaire } from './Devices';
import { mergeStatic } from './parts';

const POLE_H = 11.5;
const SPANS = [26, 62, 98, 134, 170, 206, 242];

export interface UtilitiesBuild {
  group: THREE.Group;
  setNight(n: number): void;
}

export function buildUtilities(): UtilitiesBuild {
  const grp = new THREE.Group();
  grp.name = 'utilities';
  const wood = new THREE.MeshStandardMaterial({ map: T.woodPole(), roughness: 0.95 });
  const hardware = new THREE.MeshStandardMaterial({ color: 0x6d7277, roughness: 0.5, metalness: 0.6 });
  const porcelain = new THREE.MeshStandardMaterial({ color: 0x8a6a4c, roughness: 0.35 });
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x222426, roughness: 0.6, metalness: 0.3 });
  const lenses: THREE.Mesh[] = [];
  const wires: THREE.BufferGeometry[] = [];
  const poleGeo = new THREE.CylinderGeometry(0.13, 0.17, POLE_H, 10);
  poleGeo.translate(0, POLE_H / 2, 0);

  for (let k = 0; k < 4; k++) {
    let prev: THREE.Vector3[] | null = null;
    SPANS.forEach((s, i) => {
      const f = frameAt(k, s);
      const lat = -(halfWidth(k, s) + 1.3);
      const base = f.p.clone().addScaledVector(f.n, lat);
      const y0 = f.y + LAY.curbH; // set in the sidewalk
      const pole = new THREE.Group();
      pole.position.set(base.x, y0, base.y);
      // local +X = across the road (toward the lanes), local +Z = along the road
      pole.rotation.y = Math.atan2(-f.n.y, f.n.x);
      const shaft = new THREE.Mesh(poleGeo, wood);
      shaft.castShadow = shaft.receiveShadow = true;
      pole.add(shaft);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 0.1), wood);
      arm.position.set(0, POLE_H - 0.6, 0);
      arm.castShadow = true;
      pole.add(arm);
      const attach: THREE.Vector3[] = [];
      for (const x of [-1.05, 0.25, 1.05]) {
        const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.2, 10), porcelain);
        ins.position.set(x, POLE_H - 0.45, 0);
        pole.add(ins);
        attach.push(new THREE.Vector3(x, POLE_H - 0.34, 0));
      }
      attach.push(new THREE.Vector3(-0.2, POLE_H - 2.3, 0)); // secondary / neutral
      attach.push(new THREE.Vector3(-0.2, POLE_H - 4.5, 0)); // communications cable
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), hardware);
      rack.position.set(-0.17, POLE_H - 2.3, 0);
      pole.add(rack);
      if (i % 3 === 1) {
        const tx = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.95, 16), new THREE.MeshStandardMaterial({ color: 0x8b9095, roughness: 0.5, metalness: 0.4 }));
        tx.position.set(-0.5, POLE_H - 1.6, 0);
        tx.castShadow = true;
        pole.add(tx);
      }
      // davit arm + cobra-head light reaching over the road
      const davit = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.6, 8), hardware);
      davit.rotation.z = -Math.PI / 2 + 0.12;
      davit.position.set(1.3, POLE_H - 3.2, 0);
      pole.add(davit);
      const lum = luminaire();
      lum.group.position.set(2.75, POLE_H - 3.05, 0);
      pole.add(lum.group);
      lenses.push(lum.lens);
      grp.add(pole);
      pole.updateMatrixWorld(true);

      // the light this head throws across the road (see materials/streetLights.ts)
      const head = lum.group.getWorldPosition(new THREE.Vector3());
      addStreetLight(head.add(new THREE.Vector3(0, -0.15, 0)), new THREE.Vector3(f.n.x, 0, f.n.y));

      // wires sag between this pole and the previous one
      const pts = attach.map((a) => pole.localToWorld(a.clone()));
      if (prev) {
        pts.forEach((b, w) => {
          const a = prev![w];
          const sag = w >= 3 ? 0.9 : 0.6;
          const path: THREE.Vector3[] = [];
          for (let j = 0; j <= 16; j++) {
            const t = j / 16;
            path.push(new THREE.Vector3().lerpVectors(a, b, t).add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0)));
          }
          wires.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 16, w === 4 ? 0.025 : 0.012, 5, false));
        });
      }
      prev = pts;
    });
  }
  const wireMesh = new THREE.Mesh(mergeGeometries(wires)!, wireMat);
  wireMesh.castShadow = true;
  grp.add(wireMesh);

  // ~260 pole parts → one mesh per material (the lenses stay separate: they switch on at night)
  return {
    group: mergeStatic(grp, new Set(lenses)),
    setNight(n: number) {
      const on = n > 0.5;
      for (const l of lenses) l.material = M.luminaireLens(on);
    },
  };
}
