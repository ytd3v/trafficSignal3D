// Ties everything together: picking, selection, the guided tour, camera flights,
// cabinet doors, the signal simulation, and the UI.
import * as THREE from 'three';
import { Stage, TimeOfDay } from './Stage';
import { CameraRig, Goal } from './CameraRig';
import { Registry, Entry } from './registry';
import { tourSteps, Step } from './tour';
import { buildIntersection, IntersectionBuild } from '../world/Intersection';
import { SignalSim } from '../sim/SignalSim';
import { UI } from '../ui/UI';
import { setLampBrightness } from '../materials/materials';
import { patchTree, updateStreetLights } from '../materials/streetLights';
import { applyPhotoTextures } from '../materials/photo';
import { natureAssetsReady } from '../world/Nature';
import { updateNature } from '../materials/natureShaders';
import { Traffic } from '../world/Traffic';

export type Variant = 'ts2' | 'atc';

export class App {
  stage: Stage;
  rig: CameraRig;
  registry = new Registry();
  sim = new SignalSim();
  world: IntersectionBuild;
  ui: UI;
  variant: Variant = 'ts2';
  selected: Entry | null = null;
  hovered: Entry | null = null;
  openCabinet: string | null = null;
  paused = false;
  time: TimeOfDay = 'day';
  enlarged = true;
  traffic: Traffic;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDirty = false;
  private downAt: { x: number; y: number } | null = null;
  private timer = new THREE.Timer();
  private elapsed = 0;
  /** Resolves once the photo textures and the first HDRI sky are in (or have failed and fallen back). */
  ready: Promise<void>;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.stage = new Stage(canvas);
    this.rig = new CameraRig(this.stage.camera, canvas);
    this.world = buildIntersection(this.registry, this.sim);
    this.stage.scene.add(this.world.group);
    // modeled cars place the vehicle calls from now on
    this.traffic = new Traffic(this.sim);
    this.world.group.add(this.traffic.group);
    this.sim.trafficDrivesDemand = true;
    // warm up so the signal is mid-cycle and traffic is already flowing on load
    for (let i = 0; i < 1100; i++) {
      this.sim.step(0.05);
      this.traffic.step(0.05, this.sim.snapshot(), false);
    }
    patchTree(this.stage.scene);
    // photo textures and the HDRI sky stream in after the procedural scene is up
    const photos = applyPhotoTextures(this.stage.scene, this.stage.renderer).catch((e) => console.warn('Photo textures unavailable; keeping procedural ones.', e));
    this.ready = Promise.all([photos, this.stage.skyReady, natureAssetsReady]).then(() => undefined);
    this.ui = new UI(uiRoot, this);
    window.addEventListener('resize', () => this.updateCenterShift());
    this.bindPointer(canvas);

    const wp = (o: THREE.Object3D, y = 0) => () => o.localToWorld(new THREE.Vector3(0, y, 0));
    const reg = this.registry;
    this.ui.addHotspot('Controller cabinet', matchMedia('(pointer: coarse)').matches ? 'Tap to open it' : 'Click to open it', () => (this.variant === 'ts2' ? 'cabinet-ts2' : 'cabinet-atc'), wp(this.world.cabinetSite, 2.9));
    this.ui.addHotspot('Signal heads', null, () => 'head-thru-0', wp(reg.get('head-thru-0')!.object, 0.25));
    this.ui.addHotspot('Push button', null, () => 'aps-a-3', wp(reg.get('aps-a-3')!.object, 1.7));
    this.ui.addHotspot('Pedestrian signal', null, () => 'ped-b-3', wp(reg.get('ped-b-3')!.object, 0.3));
    this.ui.addHotspot('Detector loops', null, () => 'loop-0', () => {
      const o = reg.get('loop-0')!.object;
      return o.localToWorld((o.userData.center as THREE.Vector3).clone());
    });

    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'Escape') this.back();
      if (e.key === 'ArrowRight') this.next();
      if (e.key === 'ArrowLeft') this.prev();
    });
    this.select('intersection', false);
    this.updateCenterShift(true);
    this.loop();
  }

  // ───────────────────────── picking ─────────────────────────

  private bindPointer(canvas: HTMLCanvasElement) {
    canvas.addEventListener('pointermove', (e) => {
      this.pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      this.pointerDirty = true;
      this.ui.moveTooltip(e.clientX, e.clientY);
    });
    canvas.addEventListener('pointerleave', () => this.setHover(null));
    canvas.addEventListener('pointerdown', (e) => {
      this.downAt = { x: e.clientX, y: e.clientY };
      this.ui.dismissHint();
    });
    canvas.addEventListener('wheel', () => this.ui.dismissHint(), { passive: true });
    canvas.addEventListener('pointerup', (e) => {
      if (!this.downAt || e.button !== 0) return;
      const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y);
      this.downAt = null;
      if (moved > 5) return;
      this.pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      const hit = this.pick();
      if (hit) this.select(hit.id);
    });
  }

  private visibleDeep(o: THREE.Object3D | null): boolean {
    while (o) {
      if (!o.visible) return false;
      o = o.parent;
    }
    return true;
  }

  /** Raycast and resolve the hit to the component that should respond in the current context. */
  private pick(): Entry | null {
    this.raycaster.setFromCamera(this.pointer, this.stage.camera);
    const hits = this.raycaster.intersectObject(this.world.group, true);
    for (const h of hits) {
      if (!this.visibleDeep(h.object)) continue;
      if ((h.object as THREE.LineSegments).isLineSegments) continue; // ghost building outlines
      const m = h.object as THREE.Mesh;
      const mat = m.material as THREE.Material | undefined;
      if (mat && mat.transparent && mat.opacity < 0.6 && !m.userData.proxy && !mat.depthWrite) continue; // see-through scenery
      const e = this.registry.fromObject(h.object);
      if (!e) return null; // poles, markings, buildings: scenery, not clickable
      return this.resolve(e);
    }
    return null;
  }

  /** Inside a closed cabinet, clicks go to the cabinet itself; the road itself isn't clickable. */
  private resolve(e: Entry): Entry | null {
    if (e.id === 'intersection') return null;
    const cab = this.cabinetOf(e);
    if (cab && cab.id !== e.id && this.openCabinet !== cab.id) return cab;
    return e;
  }

  cabinetOf(e: Entry): Entry | undefined {
    if (e.container) return e;
    return this.registry.ancestors(e).find((a) => a.container);
  }

  private setHover(e: Entry | null) {
    if (e === this.hovered) return;
    this.hovered = e;
    this.ui.setTooltip(e ? e.label : null);
    this.stage.renderer.domElement.style.cursor = e ? 'pointer' : 'default';
    this.refreshOutline();
  }

  private refreshOutline() {
    const objs: THREE.Object3D[] = [];
    if (this.hovered) objs.push(this.hovered.object);
    if (this.selected && this.selected.id !== 'intersection' && this.selected !== this.hovered) objs.push(this.selected.object);
    this.stage.outline.selectedObjects = objs;
  }

  // ───────────────────────── selection + tour ─────────────────────────

  select(id: string, fly = true) {
    const e = this.registry.get(id);
    if (!e) return;
    if (e.variant && e.variant !== this.variant) this.setVariant(e.variant, false);
    const cab = this.cabinetOf(e);
    for (const c of [this.world.ts2, this.world.atc]) {
      const mine = cab && c.id === cab.id;
      const isPolice = e.type === 'police-panel' || e.type === 'police-panel-atc';
      c.housing.setOpen(!!mine && !isPolice);
      c.housing.setPoliceOpen(!!mine && isPolice);
      c.housing.setRearOpen(!!mine && (e.side === 'rear' || e.container === true) && !isPolice);
    }
    this.openCabinet = cab ? cab.id : null;
    this.selected = e;
    this.refreshOutline();
    if (fly) this.rig.flyTo(() => this.viewFor(e));
    else {
      const g = this.viewFor(e);
      this.stage.camera.position.copy(g.pos);
      this.rig.controls.target.copy(g.target);
    }
    this.ui.showInfo(e);
  }

  tour(): Step[] {
    return tourSteps(this.variant);
  }

  /** Where the current selection sits in the tour (exact match, same kind of part, or its cabinet). */
  stepIndex(): number {
    const steps = this.tour();
    const e = this.selected;
    if (!e) return 0;
    let i = steps.findIndex((s) => s.id === e.id);
    if (i >= 0) return i;
    i = steps.findIndex((s) => this.registry.get(s.id)?.type === e.type);
    if (i >= 0) return i;
    const cab = this.cabinetOf(e);
    i = cab ? steps.findIndex((s) => s.id === cab.id) : -1;
    return Math.max(0, i);
  }

  next() {
    const steps = this.tour();
    const i = this.stepIndex();
    if (i < steps.length - 1) this.select(steps[i + 1].id);
  }

  prev() {
    const steps = this.tour();
    const i = this.stepIndex();
    if (i > 0) this.select(steps[i - 1].id);
  }

  back() {
    const e = this.selected;
    if (!e || e.id === 'intersection') return;
    const parent = this.registry.get(e.parent);
    this.select(parent ? parent.id : 'intersection');
  }

  overview() {
    this.select('intersection');
  }

  setVariant(v: Variant, reselect = true) {
    if (v === this.variant) return;
    this.variant = v;
    this.world.ts2.group.visible = v === 'ts2';
    this.world.atc.group.visible = v === 'atc';
    this.ui.syncVariant();
    if (reselect && this.openCabinet) this.select(v === 'ts2' ? 'cabinet-ts2' : 'cabinet-atc');
  }

  setTime(t: TimeOfDay) {
    this.time = t;
    this.stage.setTimeOfDay(t);
    this.world.setNight(this.stage.night);
    setLampBrightness(t === 'night' ? 0.38 : t === 'dusk' ? 0.65 : 1);
    this.ui.syncTime(t);
  }

  setEnlarged(on: boolean) {
    this.enlarged = on;
    this.world.setEnlarged(on);
    if (this.selected) this.select(this.selected.id);
  }

  /** Dolly the camera toward (factor < 1) or away from (factor > 1) what it's looking at. */
  zoom(factor: number) {
    const cam = this.stage.camera.position.clone();
    const tgt = this.rig.controls.target.clone();
    const off = cam.clone().sub(tgt).multiplyScalar(factor);
    const len = THREE.MathUtils.clamp(off.length(), this.rig.controls.minDistance, this.rig.controls.maxDistance);
    off.setLength(len);
    this.rig.flyTo(() => ({ pos: tgt.clone().add(off), target: tgt }), 0.5);
  }

  /** Keep the focus point centered in the part of the screen the panels don't cover. */
  updateCenterShift(instant = false) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const g = this.ui.guideRect();
    const sheet = this.ui.guideOpen && g.width > W * 0.7; // phone: the guide is a sheet along the bottom
    const right = this.ui.guideOpen && !sheet ? W - g.width - 28 : W;
    const ctrl = this.ui.controllerRect();
    let left = 0;
    let up = 0;
    if (sheet) {
      const top = this.ui.topbarBottom();
      this.stage.setCenterShift(0, Math.round(H / 2 - (top + g.top) / 2), instant);
      return;
    }
    if (ctrl.height > H * 0.4) left = ctrl.right + 14; // tall panel: use the space to its right
    else up = Math.round(ctrl.height * 0.3); // short panel: lift the subject a little above it
    this.stage.setCenterShift(Math.round(W / 2 - (left + right) / 2), up, instant);
  }

  /** Camera goal for an entry (evaluated each frame while flying, so moving doors are tracked). */
  viewFor(e: Entry): Goal {
    const portrait = window.innerWidth < window.innerHeight;
    const v = { ...e.view, ...(portrait ? e.view?.portrait : undefined) };
    let target: THREE.Vector3;
    let radius = 1;
    if (v.target) target = v.target();
    else {
      const box = new THREE.Box3().setFromObject(e.object);
      target = box.getCenter(new THREE.Vector3());
      radius = Math.max(0.02, box.getSize(new THREE.Vector3()).length() / 2);
    }
    const frame = v.frame ?? e.object;
    const q = frame.getWorldQuaternion(new THREE.Quaternion());
    const scale = frame.getWorldScale(new THREE.Vector3()).x; // enlarged equipment → step back proportionally
    const dir = new THREE.Vector3(...(v.dir ?? [0.5, 0.45, 1])).normalize().applyQuaternion(q);
    // phone with the guide sheet up: only the strip above it is free, so fitted close-ups step back
    const g = this.ui.guideRect();
    const sheet = portrait && !e.view?.portrait && this.ui.guideOpen && g.width > window.innerWidth * 0.7;
    const room = sheet ? Math.sqrt(window.innerHeight / Math.max(200, g.top - 50)) : 1;
    const dist = (v.dist !== undefined ? v.dist * scale : Math.max(radius * (v.fit ?? 2.4), (v.minDist ?? 0.5) * scale)) * room;
    return { pos: target.clone().addScaledVector(dir, dist), target };
  }

  // ───────────────────────── frame loop ─────────────────────────

  private loop = (ts?: number) => {
    requestAnimationFrame(this.loop);
    this.timer.update(ts);
    const raw = this.timer.getDelta();
    this.stage.adapt(raw);
    const dt = Math.min(raw, 0.1);
    this.elapsed += dt;
    if (!this.paused) this.sim.step(dt);
    const snap = this.sim.snapshot();
    if (!this.paused) {
      const tdt = dt * this.sim.speed;
      const n = Math.max(1, Math.ceil(tdt / 0.05));
      for (let i = 0; i < n; i++) this.traffic.step(tdt / n, snap, this.stage.night > 0.5);
    }
    this.world.update(snap, dt, this.elapsed, this.stage.night);
    this.world.ts2.housing.update(dt, this.stage.night);
    this.world.atc.housing.update(dt, this.stage.night);
    if (this.pointerDirty && !this.rig.flying) {
      this.pointerDirty = false;
      this.setHover(this.pick());
    }
    this.rig.update(dt);
    this.stage.tick(dt);
    this.stage.camera.updateMatrixWorld();
    updateStreetLights(this.stage.camera, this.time === 'night' ? 430 : this.time === 'dusk' ? 140 : 0);
    updateNature(this.elapsed, this.stage.camera, this.stage.sun);
    this.ui.update(snap);
    this.ui.updateHotspots(this.stage.camera);
    this.stage.render();
  };
}
