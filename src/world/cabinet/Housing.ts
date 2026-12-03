// Parametric aluminum cabinet housing with an animated main door, police door,
// optional rear door, fans, thermostat, and an interior light that switches on
// when the door opens (as real cabinets do via a door switch).
import * as THREE from 'three';
import { M, ledMaterial } from '../../materials/materials';
import { box, cyl, rbox, label, toggle, withShadows, IN } from '../parts';
import { gpsPuck, cellAntenna } from '../Devices';

export interface HousingOpts {
  w: number;
  h: number;
  d: number;
  rearDoor: boolean;
  whiteInterior: boolean;
  police: 'ts2' | 'atc';
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class CabinetHousing {
  group = new THREE.Group();
  /** Parent for interior equipment; origin = inside floor center, +Z toward the front door. */
  interior = new THREE.Group();
  frontDoor = new THREE.Group();
  rearDoor?: THREE.Group;
  policeDoor = new THREE.Group();
  policePanel = new THREE.Group();
  techPanel?: THREE.Group;
  fans = new THREE.Group();
  roofItems = new THREE.Group();
  light: THREE.PointLight;
  private ledStrip: THREE.Mesh;
  private stripOn = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xfff6e8, emissiveIntensity: 1.4 });
  private open = 0;
  private openTarget = 0;
  private rearOpen = 0;
  private rearTarget = 0;
  private pol = 0;
  private polTarget = 0;
  private fanBlades: THREE.Object3D[] = [];
  readonly t = 0.005;

  constructor(public o: HousingOpts) {
    const { w, h, d } = o;
    const t = this.t;
    const alu = M.aluminum();
    const inner = o.whiteInterior ? M.whitePanel() : M.aluminumInner();

    // walls
    this.group.add(box(t, h, d, alu, -w / 2 + t / 2, h / 2, 0));
    this.group.add(box(t, h, d, alu, w / 2 - t / 2, h / 2, 0));
    if (o.whiteInterior) {
      withShadows(false, true, () => {
        this.group.add(box(0.002, h - 0.02, d - 0.02, inner, -w / 2 + t + 0.001, h / 2, 0));
        this.group.add(box(0.002, h - 0.02, d - 0.02, inner, w / 2 - t - 0.001, h / 2, 0));
      });
    }
    if (!o.rearDoor) {
      this.group.add(box(w, h, t, alu, 0, h / 2, -d / 2 + t / 2));
    } else {
      // rear opening frame
      this.group.add(box(w, 0.05, t, alu, 0, h - 0.025, -d / 2 + t / 2));
      this.group.add(box(w, 0.05, t, alu, 0, 0.025, -d / 2 + t / 2));
    }
    // sloped roof with overhang (higher at the front so water runs off the back)
    const roof = box(w + 0.05, 0.03, d + 0.07, alu, 0, h + 0.02, 0.005);
    roof.rotation.x = -0.035;
    this.group.add(roof);
    this.group.add(box(w - 2 * t, t, d - 2 * t, inner, 0, h - t / 2, 0)); // inner ceiling
    // bottom flange (cabinets are open-bottom; conduits come up through the base)
    this.group.add(box(w, 0.03, 0.05, alu, 0, 0.015, d / 2 - 0.025));
    this.group.add(box(w, 0.03, 0.05, alu, 0, 0.015, -d / 2 + 0.025));
    this.group.add(box(0.05, 0.03, d, alu, -w / 2 + 0.025, 0.015, 0));
    this.group.add(box(0.05, 0.03, d, alu, w / 2 - 0.025, 0.015, 0));
    // front frame
    this.group.add(box(w, 0.04, t, alu, 0, h - 0.02, d / 2 - t / 2));
    this.group.add(box(w, 0.04, t, alu, 0, 0.02, d / 2 - t / 2));
    // lifting eyes
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 8, 16), alu);
      eye.position.set(sx * (w / 2 - 0.12), h + 0.06, 0);
      eye.castShadow = true;
      this.group.add(eye);
      this.group.add(box(0.05, 0.03, 0.03, alu, sx * (w / 2 - 0.12), h + 0.035, 0));
    }

    this.buildFrontDoor();
    if (o.rearDoor) this.buildRearDoor();

    // interior: fans + thermostat + light strip
    this.interior.position.set(0, 0, 0);
    this.group.add(this.interior);
    withShadows(false, true, () => {
      for (const sx of o.w > 0.8 ? [-0.22, 0.22] : [0]) {
        const fan = new THREE.Group();
        fan.add(box(0.13, 0.045, 0.13, M.equipGray(), 0, 0, 0));
        const grille = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.055, 24), M.equipBlack());
        grille.rotation.x = Math.PI / 2;
        grille.position.y = -0.024;
        fan.add(grille);
        const blades = new THREE.Group();
        for (let i = 0; i < 5; i++) {
          const b = box(0.05, 0.003, 0.018, M.plasticBlack(), 0.028, 0, 0);
          const pivot = new THREE.Group();
          pivot.rotation.y = (i * Math.PI * 2) / 5;
          b.rotation.x = 0.4;
          pivot.add(b);
          blades.add(pivot);
        }
        blades.position.y = -0.03;
        fan.add(blades);
        this.fanBlades.push(blades);
        fan.position.set(sx, h - t - 0.03, -d / 2 + 0.16);
        this.fans.add(fan);
      }
      // thermostat with press-to-test
      const th = new THREE.Group();
      th.add(box(0.06, 0.09, 0.035, M.plasticBeige(), 0, 0, 0.0175));
      th.add(cyl(0.018, 0.018, 0.01, M.plasticGray(), 20, 0, 0.012, 0.04).rotateX(Math.PI / 2));
      const l = label(['TEST'], 0.03, 0.01, { bg: '#ddd', fg: '#111' });
      l.position.set(0, -0.03, 0.0355);
      th.add(l);
      th.rotation.y = -Math.PI / 2;
      th.position.set(w / 2 - t, h - 0.2, 0.05);
      this.fans.add(th);
    });
    this.group.add(this.fans);

    this.ledStrip = box(w * 0.6, 0.012, 0.025, ledMaterial('white', false), 0, h - t - 0.008, d / 2 - 0.08);
    this.ledStrip.castShadow = false;
    this.group.add(this.ledStrip);
    this.light = new THREE.PointLight(0xfff3e0, 0, 3.2, 1.2);
    this.light.position.set(0, h - 0.12, d / 2 - 0.15);
    this.group.add(this.light);

    // roof equipment: GPS antenna, cellular antenna
    const gps = gpsPuck();
    gps.position.set(w / 2 - 0.1, h + 0.04, -d / 2 + 0.1);
    this.roofItems.add(gps);
    const ant = cellAntenna();
    ant.position.set(-w / 2 + 0.1, h + 0.04, -d / 2 + 0.1);
    this.roofItems.add(ant);
    this.group.add(this.roofItems);
  }

  private buildFrontDoor() {
    const { w, h, d } = this.o;
    const alu = M.aluminum();
    const dw = w - 0.004;
    const dh = h - 0.03;
    const dt = 0.025;
    this.frontDoor.position.set(-w / 2, 0.015, d / 2);
    const door = new THREE.Group();
    door.add(box(dw, dh, dt, alu, dw / 2, dh / 2, dt / 2 + 0.001));
    // inner stiffener frame + gasket
    withShadows(false, true, () => {
      door.add(box(dw - 0.02, 0.04, 0.03, M.aluminumInner(), dw / 2, 0.04, -0.015));
      door.add(box(dw - 0.02, 0.04, 0.03, M.aluminumInner(), dw / 2, dh - 0.04, -0.015));
      door.add(box(0.04, dh - 0.08, 0.03, M.aluminumInner(), 0.03, dh / 2, -0.015));
      door.add(box(0.04, dh - 0.08, 0.03, M.aluminumInner(), dw - 0.03, dh / 2, -0.015));
      door.add(box(dw - 0.01, 0.012, 0.008, M.rubber(), dw / 2, 0.012, -0.002));
    });
    // louvered air intake near the bottom (outside) + washable filter behind it (inside)
    const louW = Math.min(dw * 0.6, 0.6);
    door.add(box(louW, 0.3, 0.002, M.equipBlack(), dw / 2, 0.24, dt + 0.0015));
    for (let i = 0; i < 9; i++) {
      const slat = box(louW, 0.03, 0.006, alu, dw / 2, 0.11 + i * 0.033, dt + 0.008);
      slat.rotation.x = -0.75;
      door.add(slat);
    }
    withShadows(false, true, () => {
      door.add(box(louW + 0.04, 0.34, 0.025, M.aluminumInner(), dw / 2, 0.24, -0.0125));
      door.add(box(louW, 0.3, 0.02, M.filter(), dw / 2, 0.24, -0.026));
      const fl = label(['AIR FILTER', 'WASHABLE'], 0.14, 0.04, { bg: '#4a4d51', fg: '#ddd' });
      fl.rotation.y = Math.PI;
      fl.position.set(dw / 2, 0.24, -0.037);
      door.add(fl);
      // document pouch with the cabinet prints
      door.add(box(0.28, 0.36, 0.025, M.plasticBlack(), dw * 0.62, dh * 0.47, -0.045));
      const pl = label(['CABINET', 'PRINTS'], 0.16, 0.06, { bg: '#2a2c2e', fg: '#e6e6e6' });
      pl.rotation.y = Math.PI;
      pl.position.set(dw * 0.62, dh * 0.47 + 0.08, -0.058);
      door.add(pl);
    });
    // handle + main lock (No. 2 Corbin) near the free edge
    const hx = dw - 0.07;
    door.add(box(0.025, 0.2, 0.02, M.steelScrew(), hx, dh * 0.5, dt + 0.04));
    door.add(box(0.02, 0.02, 0.04, M.steelScrew(), hx, dh * 0.5 + 0.09, dt + 0.02));
    door.add(box(0.02, 0.02, 0.04, M.steelScrew(), hx, dh * 0.5 - 0.09, dt + 0.02));
    door.add(cyl(0.014, 0.014, 0.012, M.brass(), 20, hx, dh * 0.5 + 0.16, dt + 0.006).rotateX(Math.PI / 2));
    // 3-point latch rods (inside)
    withShadows(false, true, () => {
      door.add(cyl(0.005, 0.005, dh - 0.1, M.steelScrew(), 8, hx, dh / 2, -0.035));
    });

    // police door (upper part of main door)
    const pw = Math.min(0.3, dw * 0.5);
    const ph = 0.34;
    const px = this.o.police === 'ts2' ? dw * 0.28 : dw * 0.5 - pw / 2;
    const py = dh * 0.72;
    const PB = 0.032; // the police box stands proud of the door so switches clear the little door
    // police box side walls
    door.add(box(pw, 0.006, PB, alu, px + pw / 2, py + ph / 2 - 0.003, dt + PB / 2));
    door.add(box(pw, 0.006, PB, alu, px + pw / 2, py - ph / 2 + 0.003, dt + PB / 2));
    door.add(box(0.006, ph, PB, alu, px + 0.003, py, dt + PB / 2));
    door.add(box(0.006, ph, PB, alu, px + pw - 0.003, py, dt + PB / 2));
    // back box inside the door (the technician panel is mounted on its rear face)
    withShadows(false, true, () => door.add(box(pw - 0.02, ph - 0.02, 0.07, M.equipGray(), px + pw / 2, py, -0.035)));
    this.policeDoor.position.set(px, py, dt + PB);
    this.policeDoor.add(box(pw, ph, 0.012, alu, pw / 2, 0, 0.006));
    this.policeDoor.add(cyl(0.011, 0.011, 0.01, M.brass(), 16, pw - 0.035, 0, 0.016).rotateX(Math.PI / 2)); // police lock
    this.policeDoor.add(box(0.008, ph * 0.9, 0.012, M.steelScrew(), 0.004, 0, 0.012)); // hinge
    const pdl = label(['POLICE'], 0.1, 0.03, { bg: '#c9cccf', fg: '#222' });
    pdl.position.set(pw / 2, ph / 2 - 0.04, 0.0125);
    this.policeDoor.add(pdl);
    door.add(this.policeDoor);

    // police panel box set into the door (switches face outward)
    const pp = this.policePanel;
    pp.position.set(px + pw / 2, py, dt - 0.008);
    withShadows(false, true, () => {
      pp.add(box(pw - 0.014, ph - 0.014, 0.002, M.whitePanel(), 0, 0, 0.0105));
      const sw =
        this.o.police === 'ts2'
          ? [
              ['SIGNALS', 'ON / OFF'],
              ['EVENT', 'FLASH'],
              ['MANUAL', 'ON / OFF'],
              ['EMERG.', 'AUTO/FLASH'],
            ]
          : [
              ['SIGNALS', 'ON / OFF'],
              ['FLASH', 'AUTO/FLASH'],
              ['MANUAL', 'AUTO/MAN'],
            ];
      sw.forEach((lines, i) => {
        const x = -pw / 2 + 0.05 + (i * (pw - 0.1)) / Math.max(1, sw.length - 1);
        const tg = toggle(true);
        tg.position.set(x, 0.05, 0.011);
        pp.add(tg);
        const l = label(lines, 0.06, 0.03, { bg: '#f1f1ee', fg: '#111' });
        l.position.set(x, 0.0, 0.0115);
        pp.add(l);
      });
      if (this.o.police === 'ts2') {
        // coiled manual-control cord + push button
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 8, 24), M.plasticBlack());
        coil.position.set(-0.05, -0.09, 0.02);
        pp.add(coil);
        pp.add(cyl(0.012, 0.012, 0.06, M.plasticBlack(), 12, 0.06, -0.09, 0.02).rotateZ(Math.PI / 2));
        pp.add(cyl(0.008, 0.008, 0.01, new THREE.MeshStandardMaterial({ color: 0xc0201a, roughness: 0.4 }), 12, 0.095, -0.09, 0.02).rotateZ(Math.PI / 2));
      } else {
        const jack = cyl(0.009, 0.009, 0.01, M.steelScrew(), 16, 0.0, -0.09, 0.012).rotateX(Math.PI / 2);
        pp.add(jack);
        const l = label(['INT. ADV.'], 0.06, 0.018, { bg: '#f1f1ee', fg: '#111' });
        l.position.set(0, -0.115, 0.0115);
        pp.add(l);
      }
      const title = label(['POLICE PANEL'], 0.14, 0.022, { bg: '#1c3d6e', fg: '#fff' });
      title.position.set(0, ph / 2 - 0.035, 0.0115);
      pp.add(title);
    });
    door.add(pp);

    // technician panel on the back of the police panel (TS2)
    if (this.o.police === 'ts2') {
      const tp = new THREE.Group();
      tp.position.set(px + pw / 2, py, -0.0705);
      tp.rotation.y = Math.PI;
      withShadows(false, true, () => {
        tp.add(box(pw - 0.03, ph - 0.05, 0.002, M.whitePanel(), 0, 0, 0));
        const sw = [
          ['STOP', 'TIMING'],
          ['TEST', 'AUTO/FLASH'],
          ['CONTROLLER', 'ON / OFF'],
        ];
        sw.forEach((lines, i) => {
          const x = -0.08 + i * 0.08;
          const tg = toggle(true, true);
          tg.position.set(x, 0.04, 0.001);
          tp.add(tg);
          const l = label(lines, 0.07, 0.03, { bg: '#f1f1ee', fg: '#111' });
          l.position.set(x, -0.015, 0.002);
          tp.add(l);
        });
        const title = label(['TECHNICIAN PANEL'], 0.16, 0.022, { bg: '#5a1f1f', fg: '#fff' });
        title.position.set(0, ph / 2 - 0.05, 0.002);
        tp.add(title);
      });
      door.add(tp);
      this.techPanel = tp;
    }

    this.frontDoor.add(door);
    this.group.add(this.frontDoor);
  }

  private buildRearDoor() {
    const { w, h, d } = this.o;
    const alu = M.aluminum();
    const dw = w - 0.004;
    const dh = h - 0.03;
    const dt = 0.025;
    const rear = new THREE.Group();
    rear.position.set(w / 2, 0.015, -d / 2);
    const door = new THREE.Group();
    door.add(box(dw, dh, dt, alu, -dw / 2, dh / 2, -dt / 2 - 0.001));
    withShadows(false, true, () => {
      door.add(box(dw - 0.02, 0.04, 0.03, M.aluminumInner(), -dw / 2, 0.04, 0.015));
      door.add(box(dw - 0.02, 0.04, 0.03, M.aluminumInner(), -dw / 2, dh - 0.04, 0.015));
    });
    const louW = dw * 0.6;
    door.add(box(louW, 0.3, 0.002, M.equipBlack(), -dw / 2, 0.24, -dt - 0.0015));
    for (let i = 0; i < 9; i++) {
      const slat = box(louW, 0.03, 0.006, alu, -dw / 2, 0.11 + i * 0.033, -dt - 0.008);
      slat.rotation.x = 0.75;
      door.add(slat);
    }
    const hx = -dw + 0.07;
    door.add(box(0.025, 0.2, 0.02, M.steelScrew(), hx, dh * 0.5, -dt - 0.04));
    door.add(cyl(0.014, 0.014, 0.012, M.brass(), 20, hx, dh * 0.5 + 0.16, -dt - 0.006).rotateX(Math.PI / 2));
    rear.add(door);
    this.rearDoor = rear;
    this.group.add(rear);
  }

  setOpen(open: boolean) {
    this.openTarget = open ? 1 : 0;
  }
  setRearOpen(open: boolean) {
    this.rearTarget = open ? 1 : 0;
  }
  setPoliceOpen(open: boolean) {
    this.polTarget = open ? 1 : 0;
  }
  get isOpen() {
    return this.openTarget > 0;
  }

  update(dt: number, nightFactor: number) {
    const sp = dt / 1.1;
    this.open = THREE.MathUtils.clamp(this.open + Math.sign(this.openTarget - this.open) * sp, 0, 1);
    this.rearOpen = THREE.MathUtils.clamp(this.rearOpen + Math.sign(this.rearTarget - this.rearOpen) * sp, 0, 1);
    this.pol = THREE.MathUtils.clamp(this.pol + Math.sign(this.polTarget - this.pol) * dt * 1.5, 0, 1);
    this.frontDoor.rotation.y = -ease(this.open) * THREE.MathUtils.degToRad(110);
    if (this.rearDoor) this.rearDoor.rotation.y = -ease(this.rearOpen) * THREE.MathUtils.degToRad(110);
    this.policeDoor.rotation.y = -ease(this.pol) * THREE.MathUtils.degToRad(100);
    // with both doors shut nothing inside can be seen: skip ~1,500 draw calls
    this.interior.visible = this.open > 0 || this.rearOpen > 0 || this.openTarget > 0 || this.rearTarget > 0;
    const lit = Math.max(this.open, this.rearOpen) > 0.05;
    this.light.intensity = lit ? 0.35 + nightFactor * 0.6 : 0;
    this.ledStrip.material = lit ? this.stripOn : ledMaterial('white', false);
    // fans spin when the cabinet is "warm" (always, in this model)
    for (const b of this.fanBlades) b.rotation.y += dt * 18;
  }
}

export { IN, rbox };
