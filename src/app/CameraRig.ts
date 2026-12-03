// Orbit controls plus smooth "fly to" transitions that can track moving targets
// (e.g. a panel mounted on a cabinet door that is still swinging).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export interface Goal {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class CameraRig {
  controls: OrbitControls;
  private flight: { p0: THREE.Vector3; t0: THREE.Vector3; goal: () => Goal; t: number; dur: number; arc: number } | null = null;

  constructor(
    private camera: THREE.PerspectiveCamera,
    dom: HTMLElement,
  ) {
    const c = new OrbitControls(camera, dom);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.minDistance = 0.12;
    c.maxDistance = 260;
    // allow looking up at signal heads and cabinet fans; the ground clamp in update() keeps us above grade
    c.maxPolarAngle = Math.PI * 0.94;
    c.zoomToCursor = true;
    c.screenSpacePanning = true;
    c.target.set(0, 1, 0);
    c.addEventListener('start', () => (this.flight = null));
    this.controls = c;
  }

  get flying() {
    return this.flight !== null;
  }

  flyTo(goal: () => Goal, dur = 1.5) {
    const g = goal();
    const dist = this.camera.position.distanceTo(g.pos);
    this.flight = {
      p0: this.camera.position.clone(),
      t0: this.controls.target.clone(),
      goal,
      t: 0,
      dur: THREE.MathUtils.clamp(0.7 + dist / 40, 0.8, dur + 0.6),
      arc: Math.min(dist * 0.18, 12),
    };
  }

  update(dt: number) {
    const f = this.flight;
    if (f) {
      f.t = Math.min(1, f.t + dt / f.dur);
      const e = easeInOut(f.t);
      const g = f.goal();
      this.camera.position.lerpVectors(f.p0, g.pos, e);
      this.camera.position.y += Math.sin(Math.PI * e) * f.arc;
      this.controls.target.lerpVectors(f.t0, g.target, e);
      if (f.t >= 1) {
        this.camera.position.copy(g.pos);
        this.controls.target.copy(g.target);
        this.flight = null;
      }
      this.camera.lookAt(this.controls.target);
    }
    this.controls.update(dt);
    if (this.camera.position.y < 0.35) this.camera.position.y = 0.35;
  }
}
