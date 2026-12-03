// Renderer, scene, camera, lighting, sky, and post-processing.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { setMaxAnisotropy } from '../materials/textures';

/** Vertical field of view: 45° on landscape screens. On a tall phone screen it widens (partway
 *  toward keeping the landscape's horizontal view), so things that fit on a laptop still fit. */
function fovFor(aspect: number) {
  if (aspect >= 1) return 45;
  const t = Math.tan(THREE.MathUtils.degToRad(22.5)) / Math.pow(aspect, 0.6);
  return THREE.MathUtils.radToDeg(2 * Math.atan(t));
}

export type TimeOfDay = 'day' | 'dusk' | 'night';

interface Preset {
  elevation: number;
  azimuth: number;
  sun: number;
  sunColor: number;
  hemi: number;
  env: number;
  bg: number;
  exposure: number;
  fog: number;
  turbidity: number;
  rayleigh: number;
  night: number;
}

// Azimuth is three.js's spherical theta: measured from +z (south) toward +x (east).
//   day  15°  → sun in the south-southeast (late morning, compass ≈165°), shadows fall to the north
//   dusk 295° → setting in the west-southwest (early-fall sunset, compass ≈245°)
const PRESETS: Record<TimeOfDay, Preset> = {
  // The Sky shader outputs large HDR values, so env/background intensities are scaled well below 1.
  day: { elevation: 38, azimuth: 15, sun: 3.2, sunColor: 0xfff4e6, hemi: 0.25, env: 0.3, bg: 0.2, exposure: 1.0, fog: 0xa9bccd, turbidity: 1.5, rayleigh: 1.7, night: 0 },
  dusk: { elevation: 3.5, azimuth: 295, sun: 1.6, sunColor: 0xffb070, hemi: 0.15, env: 0.3, bg: 0.3, exposure: 1.1, fog: 0x7d6e70, turbidity: 6, rayleigh: 2.4, night: 0.6 },
  night: { elevation: -9, azimuth: 295, sun: 0.0, sunColor: 0x9fb4ff, hemi: 0.2, env: 0.14, bg: 1.6, exposure: 1.35, fog: 0x0c1220, turbidity: 2, rayleigh: 0.6, night: 1 },
};

// CC0 pure-sky HDRIs from Poly Haven (see public/assets/CREDITS.md). Each has a 1k .hdr for
// image-based lighting and a sharp sky image (the upper part of the 8k tonemapped panorama,
// zenith down to 6° below the horizon) drawn on a dome around the camera.
const SKY_FILES: Record<TimeOfDay, string> = {
  day: 'kloofendal_38d_partly_cloudy_puresky',
  dusk: 'kloppenheim_06_puresky',
  night: 'qwantani_night_puresky',
};
/** How bright the HDRI lighting, hemisphere fill, and visible sky are for each time of day. */
const SKY_LOOK: Record<TimeOfDay, { env: number; hemi: number; dome: number; tint: [number, number, number] }> = {
  day: { env: 0.85, hemi: 0.06, dome: 1.0, tint: [1, 1, 1] },
  dusk: { env: 1.0, hemi: 0.06, dome: 0.9, tint: [1, 1, 1] },
  // the night photo has a warm, light-polluted cast; a rural New England sky reads darker and bluer
  night: { env: 0.12, hemi: 0.16, dome: 0.17, tint: [0.5, 0.62, 1.0] },
};
const DOME_BELOW = 6; // degrees below the horizon included in the sky images

interface SkyAsset {
  env: THREE.WebGLRenderTarget;
  bg: THREE.Texture;
  fog: THREE.Color; // average sky color just above the horizon (linear)
  sunElev: number | null; // degrees, from the HDRI's brightest spot
  sunColor: THREE.Color | null;
  shiftU: number; // horizontal rotation applied so the HDRI's sun sits at the preset azimuth
}

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  outline: OutlinePass;
  bloom: UnrealBloomPass;
  sun = new THREE.DirectionalLight(0xffffff, 3);
  moon = new THREE.DirectionalLight(0x8fa6ff, 0);
  hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5a5145, 0.4);
  /** Soft "flashlight" that rides with the camera after dark, so whatever you're looking at stays visible. */
  fill = new THREE.PointLight(0xe6eeff, 0, 14, 1.4);
  night = 0;
  private sky = new Sky();
  private skyScene = new THREE.Scene();
  private cubeRT: THREE.WebGLCubeRenderTarget;
  private cubeCam: THREE.CubeCamera;
  private pmrem: THREE.PMREMGenerator;
  private envRT?: THREE.WebGLRenderTarget;
  private dome: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private skyCache = new Map<TimeOfDay, Promise<SkyAsset>>();
  private skyAssets = new Map<TimeOfDay, SkyAsset>();
  time: TimeOfDay = 'day';
  /** Resolves when the daytime HDRI sky is loaded (or failed, leaving the analytic sky). */
  skyReady: Promise<void>;

  constructor(canvas: HTMLCanvasElement) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    r.setSize(window.innerWidth, window.innerHeight);
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = r;
    setMaxAnisotropy(r.capabilities.getMaxAnisotropy());

    this.camera = new THREE.PerspectiveCamera(fovFor(window.innerWidth / window.innerHeight), window.innerWidth / window.innerHeight, 0.05, 2500);
    this.camera.position.set(34, 22, 40);
    this.camera.add(this.fill);
    this.fill.position.set(0.4, 0.6, 0);
    this.scene.add(this.camera);

    // sun with a shadow frustum covering the intersection
    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(4096, 4096);
    const sc = s.shadow.camera;
    sc.left = -42;
    sc.right = 42;
    sc.top = 42;
    sc.bottom = -42;
    sc.near = 10;
    sc.far = 260;
    s.shadow.bias = -0.0003;
    s.shadow.normalBias = 0.03;
    s.shadow.radius = 2;
    this.scene.add(s, s.target, this.moon, this.moon.target, this.hemi);

    // sky → cube texture background + PMREM environment
    this.sky.scale.setScalar(10000);
    this.skyScene.add(this.sky);
    this.cubeRT = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.cubeCam = new THREE.CubeCamera(1, 20000, this.cubeRT);
    this.pmrem = new THREE.PMREMGenerator(r);

    // sky dome for the HDRI photos: u follows three's equirect convention, v covers −6°…zenith
    const R = 1800;
    const dg = new THREE.SphereGeometry(R, 96, 48, 0, Math.PI * 2, 0, THREE.MathUtils.degToRad(90 + DOME_BELOW + 6));
    const duv = dg.attributes.uv as THREE.BufferAttribute;
    const dpos = dg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < duv.count; i++) {
      const elev = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(dpos.getY(i) / R, -1, 1)));
      duv.setXY(i, 1 - duv.getX(i), THREE.MathUtils.clamp((elev + DOME_BELOW) / (90 + DOME_BELOW), 0.002, 1));
    }
    this.dome = new THREE.Mesh(dg, new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false }));
    this.dome.renderOrder = -1000;
    this.dome.frustumCulled = false;
    this.dome.visible = false;
    this.dome.onBeforeRender = (_r, _s, cam) => this.dome.position.copy(cam.position);
    this.scene.add(this.dome);
    this.skyReady = this.loadSky('day').then(
      () => undefined,
      (e) => console.warn('HDRI sky unavailable; using the analytic sky.', e),
    );

    // post-processing
    const size = new THREE.Vector2(window.innerWidth, window.innerHeight);
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(size, 0.55, 0.35, 1.6);
    this.composer.addPass(this.bloom);
    // outline after bloom, so the selection edge stays a crisp line instead of a glow
    this.outline = new OutlinePass(size, this.scene, this.camera);
    this.outline.edgeStrength = 1.4;
    this.outline.edgeGlow = 0;
    this.outline.edgeThickness = 1;
    this.outline.pulsePeriod = 0;
    this.outline.visibleEdgeColor.set(0x8fe4ff);
    this.outline.hiddenEdgeColor.set(0x000000);
    this.composer.addPass(this.outline);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(new SMAAPass());

    this.setTimeOfDay('day');
    window.addEventListener('resize', () => this.resize());
  }

  setTimeOfDay(t: TimeOfDay) {
    const p = PRESETS[t];
    this.time = t;
    this.night = p.night;
    const hdri = this.skyAssets.get(t);
    if (!hdri)
      this.loadSky(t).then(
        () => this.time === t && this.setTimeOfDay(t),
        () => undefined,
      );
    const elevation = hdri?.sunElev ?? p.elevation;
    const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevation), THREE.MathUtils.degToRad(p.azimuth));

    if (hdri) {
      // photographed sky: PMREM lighting from the HDRI, the sharp image on the dome
      const look = SKY_LOOK[t];
      this.scene.environment = hdri.env.texture;
      this.scene.environmentIntensity = look.env;
      this.scene.background = hdri.fog;
      this.dome.material.map = hdri.bg;
      this.dome.material.color.setRGB(...look.tint).multiplyScalar(look.dome / p.exposure);
      this.dome.material.needsUpdate = true;
      this.dome.visible = true;
      this.hemi.intensity = look.hemi;
      this.scene.fog = new THREE.Fog(hdri.fog.clone().multiply(new THREE.Color(...look.tint)).multiplyScalar(look.dome / p.exposure), 120, 560);
    } else {
      // analytic sky (shown until the HDRI loads, or if it can't)
      this.dome.visible = false;
      const u = this.sky.material.uniforms;
      u.turbidity.value = p.turbidity;
      u.rayleigh.value = p.rayleigh;
      u.mieCoefficient.value = 0.004;
      u.mieDirectionalG.value = 0.85;
      // fair-weather cumulus: scattered, puffy, denser near the horizon
      if (u.cloudCoverage) {
        u.cloudCoverage.value = t === 'night' ? 0.3 : t === 'dusk' ? 0.42 : 0.46;
        u.cloudDensity.value = t === 'night' ? 0.35 : 0.62;
        u.cloudScale.value = 0.00028;
        u.cloudElevation.value = 0.62;
        u.time.value = 4200; // a fixed moment, so the sky cubemap stays consistent
      }
      u.sunPosition.value.copy(sunDir);
      // environment (no sun disc, so the sun isn't double-counted in reflections)
      if (u.showSunDisc) u.showSunDisc.value = false;
      this.envRT?.dispose();
      this.envRT = this.pmrem.fromScene(this.skyScene, 0, 1, 20000);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = p.env;
      if (u.showSunDisc) u.showSunDisc.value = t !== 'night';
      this.cubeCam.update(this.renderer, this.skyScene);
      this.scene.background = this.cubeRT.texture;
      this.scene.backgroundIntensity = p.bg;
      this.hemi.intensity = p.hemi;
      this.scene.fog = new THREE.Fog(p.fog, 120, 560);
    }

    const sunPos = sunDir.clone().multiplyScalar(120);
    this.sun.position.copy(sunPos);
    this.sun.target.position.set(0, 0, 0);
    this.sun.intensity = p.sun;
    this.sun.color.set(p.sunColor);
    if (hdri?.sunColor) this.sun.color.lerp(hdri.sunColor, 0.6);
    this.sun.castShadow = p.sun > 0;
    this.moon.position.set(45, 95, 70); // high in the southern sky
    this.moon.intensity = t === 'night' ? 0.4 : 0;
    this.hemi.color.set(t === 'night' ? 0x3a4a78 : 0xcfe3ff);
    this.renderer.toneMappingExposure = p.exposure;
    this.fill.intensity = t === 'night' ? 7 : t === 'dusk' ? 2.5 : 0;
    this.bloom.strength = t === 'night' ? 0.42 : t === 'dusk' ? 0.5 : 0.5;
    // in daylight only the signal lamps should glow, not sunlit white paint or concrete
    this.bloom.threshold = t === 'night' ? 2.5 : t === 'dusk' ? 2.5 : 2.6;
  }

  private loadSky(t: TimeOfDay): Promise<SkyAsset> {
    let p = this.skyCache.get(t);
    if (!p) {
      p = this.buildSky(t);
      this.skyCache.set(t, p);
      p.then((a) => this.skyAssets.set(t, a)).catch(() => undefined);
    }
    return p;
  }

  private async buildSky(t: TimeOfDay): Promise<SkyAsset> {
    const name = SKY_FILES[t];
    const [hdr, bg] = await Promise.all([
      new HDRLoader().setDataType(THREE.FloatType).loadAsync(`./assets/sky/${name}.hdr`),
      new THREE.TextureLoader().loadAsync(`./assets/sky/${name}_sky.jpg`),
    ]);
    const W = hdr.image.width;
    const H = hdr.image.height;
    const src = hdr.image.data as unknown as Float32Array;
    const lum = (i: number) => src[i * 4] * 0.2126 + src[i * 4 + 1] * 0.7152 + src[i * 4 + 2] * 0.0722;

    // the sun = the brightest pixel (rows run zenith → nadir)
    let sunElev: number | null = null;
    let sunColor: THREE.Color | null = null;
    let shift = 0;
    // clamp the brightest spots out of the lighting (the sun, which the directional light
    // supplies; at night, town glow on the horizon): cap at a few times the bright end of the sky
    const sample: number[] = [];
    for (let i = 0; i < (W * H) / 2; i += 7) sample.push(lum(i));
    sample.sort((a, b) => a - b);
    const cap = sample[Math.floor(sample.length * 0.985)] * 3;
    if (t !== 'night') {
      // the sun = the brightest pixel (rows run zenith → nadir)
      let best = -1;
      let bi = 0;
      for (let i = 0; i < W * H; i++) {
        const l = lum(i);
        if (l > best) {
          best = l;
          bi = i;
        }
      }
      const row = Math.floor(bi / W);
      const col = bi % W;
      sunElev = THREE.MathUtils.clamp(90 - ((row + 0.5) / H) * 180, 1.5, 80);
      // rotate the panorama so the photographed sun lines up with the shadow-casting light
      const want = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - sunElev), THREE.MathUtils.degToRad(PRESETS[t].azimuth));
      const aWant = Math.atan2(want.z, want.x);
      const aSun = ((col + 0.5) / W - 0.5) * Math.PI * 2;
      shift = Math.round(((aWant - aSun) / (Math.PI * 2)) * W);
      // the sun's tint, from what the cap removes
      const sc = new THREE.Color(0, 0, 0);
      for (let i = 0; i < W * H; i++) if (lum(i) > cap) sc.r += src[i * 4], sc.g += src[i * 4 + 1], sc.b += src[i * 4 + 2];
      const m = Math.max(sc.r, sc.g, sc.b);
      if (m > 0) sunColor = sc.multiplyScalar(1 / m);
    }
    const out = new Float32Array(W * H * 4);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const si = (y * W + x) * 4;
        const di = (y * W + ((((x + shift) % W) + W) % W)) * 4;
        const l = lum(y * W + x);
        const f = l > cap ? cap / l : 1;
        out[di] = src[si] * f;
        out[di + 1] = src[si + 1] * f;
        out[di + 2] = src[si + 2] * f;
        out[di + 3] = 1;
      }
    const eq = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.FloatType);
    eq.mapping = THREE.EquirectangularReflectionMapping;
    eq.colorSpace = THREE.LinearSRGBColorSpace;
    eq.flipY = hdr.flipY;
    eq.magFilter = eq.minFilter = THREE.LinearFilter;
    eq.needsUpdate = true;
    const env = this.pmrem.fromEquirectangular(eq);
    eq.dispose();
    hdr.dispose();

    // dome image: same rotation, crisp filtering
    bg.colorSpace = THREE.SRGBColorSpace;
    bg.wrapS = THREE.RepeatWrapping;
    bg.offset.x = -shift / W;
    bg.anisotropy = 4;
    bg.needsUpdate = true;

    // fog = the sky just above the horizon (1–4°), so distant trees fade into the real sky
    const img = bg.image as HTMLImageElement;
    const cw = 256;
    const ch = Math.round((cw * img.height) / img.width);
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, cw, ch);
    const yTop = Math.round(ch * (1 - (DOME_BELOW + 4) / (90 + DOME_BELOW)));
    const yBot = Math.round(ch * (1 - (DOME_BELOW + 1) / (90 + DOME_BELOW)));
    const d = ctx.getImageData(0, yTop, cw, Math.max(1, yBot - yTop)).data;
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i];
      g += d[i + 1];
      b += d[i + 2];
    }
    const n = d.length / 4;
    const fog = new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
    return { env, bg, fog, sunElev, sunColor, shiftU: shift / W };
  }

  private shift = new THREE.Vector2();
  private shiftGoal = new THREE.Vector2();
  /**
   * Move the projection center so the focus point sits in the middle of the screen area
   * the panels don't cover (x > 0 shifts it left, y > 0 shifts it up). Eased in tick().
   */
  setCenterShift(px: number, py = 0, instant = false) {
    this.shiftGoal.set(px, py);
    if (instant) {
      this.shift.copy(this.shiftGoal);
      this.applyViewOffset();
    }
  }
  tick(dt: number) {
    if (this.shift.distanceTo(this.shiftGoal) < 0.5) {
      if (!this.shift.equals(this.shiftGoal)) {
        this.shift.copy(this.shiftGoal);
        this.applyViewOffset();
      }
      return;
    }
    this.shift.lerp(this.shiftGoal, 1 - Math.exp(-dt * 8));
    this.applyViewOffset();
  }
  private applyViewOffset() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (this.shift.x || this.shift.y) this.camera.setViewOffset(w, h, this.shift.x, this.shift.y, w, h);
    else this.camera.clearViewOffset();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.fov = fovFor(w / h);
    this.applyViewOffset();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5) * this.quality);
  }

  render() {
    this.composer.render();
  }

  // ── adaptive resolution: keep the frame rate smooth on slower laptops ──
  private quality = 1; // multiplier on the device pixel ratio (cap 1.5)
  private frameSum = 0;
  private frameN = 0;
  private applyPixelRatio() {
    const pr = Math.min(window.devicePixelRatio, 1.5) * this.quality;
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
  }
  /** Feed the real frame interval (s). Renders fewer pixels when frames take too long, more when there's headroom. */
  adapt(frameDt: number) {
    if (frameDt <= 0 || frameDt > 0.2) return; // background/throttled tab: ignore
    this.frameSum += frameDt;
    if (++this.frameN < 90) return;
    const avg = this.frameSum / this.frameN;
    this.frameSum = this.frameN = 0;
    const prev = this.quality;
    if (avg > 0.028) this.quality = Math.max(0.5, this.quality - 0.15);
    else if (avg < 0.0135) this.quality = Math.min(1, this.quality + 0.1);
    if (this.quality !== prev) this.applyPixelRatio();
  }
}
