// Vehicle signal heads (3-section and 4-section FYA), pedestrian countdown
// heads, and accessible pedestrian push buttons.
import * as THREE from 'three';
import { M, lampMaterial, LampColor, LampShape } from '../materials/materials';
import { drawHand, drawWalkingPerson, pushButtonSign, toTexture } from '../materials/textures';
import { box, cyl, disk, rbox, plane, tag, IN } from './parts';

const SEC_H = 14 * IN; // one 12-inch section is ~14 in tall
const SEC_W = 14 * IN;
const SEC_D = 9.5 * IN;
const LENS_R = 6 * IN; // 12-inch lens
const BP_MARGIN = 5 * IN; // backplate extends ~5 in beyond the housing
const BORDER = 2 * IN; // 2-inch retroreflective border

const visorMat = new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.5, side: THREE.DoubleSide });

interface Lens {
  mesh: THREE.Mesh;
  color: LampColor;
  shape: LampShape;
  on: boolean;
}

/**
 * A vertical vehicle signal head. Origin = top center of the housing; lenses face +Z.
 * kind '3'   → red / yellow / green balls
 * kind 'fya' → red arrow / yellow arrow / flashing yellow arrow / green arrow
 */
export class VehicleHead {
  group = new THREE.Group();
  backplate = new THREE.Group();
  lenses: Lens[] = [];
  height: number;

  constructor(public kind: '3' | 'fya', opts: { hanger?: number } = {}) {
    const sections: { color: LampColor; shape: LampShape }[] =
      kind === '3'
        ? [
            { color: 'red', shape: 'ball' },
            { color: 'yellow', shape: 'ball' },
            { color: 'green', shape: 'ball' },
          ]
        : [
            { color: 'red', shape: 'arrowLeft' },
            { color: 'yellow', shape: 'arrowLeft' },
            { color: 'yellow', shape: 'arrowLeft' },
            { color: 'green', shape: 'arrowLeft' },
          ];
    const n = sections.length;
    this.height = n * SEC_H;
    sections.forEach((s, i) => {
      const yc = -SEC_H * (i + 0.5);
      // housing section with slightly rounded edges
      this.group.add(rbox(SEC_W, SEC_H - 0.004, SEC_D, 0.02, M.housing(), 0, yc, 0));
      // door frame ring
      const ring = new THREE.Mesh(new THREE.TorusGeometry(LENS_R + 0.012, 0.012, 8, 32), M.housing());
      ring.position.set(0, yc, SEC_D / 2 + 0.004);
      this.group.add(ring);
      // tunnel visor, open at the bottom
      const visor = new THREE.Mesh(new THREE.CylinderGeometry(LENS_R + 0.022, LENS_R + 0.03, 9 * IN, 28, 1, true, Math.PI * 0.2, Math.PI * 1.6), visorMat);
      visor.rotation.x = Math.PI / 2;
      visor.position.set(0, yc, SEC_D / 2 + (9 * IN) / 2);
      visor.castShadow = true;
      this.group.add(visor);
      // lens
      const lens = disk(LENS_R, lampMaterial(s.color, s.shape, false), 40);
      lens.position.set(0, yc, SEC_D / 2 + 0.006);
      this.group.add(lens);
      this.lenses.push({ mesh: lens, ...s, on: false });
    });
    // backplate: black plate + yellow retroreflective border, behind the housing
    const bpW = SEC_W + BP_MARGIN * 2;
    const bpH = this.height + BP_MARGIN * 2;
    const z = -SEC_D / 2 + 0.03;
    this.backplate.add(box(bpW, bpH, 0.006, M.backplate(), 0, -this.height / 2, z));
    const bz = z + 0.0045;
    this.backplate.add(box(bpW, BORDER, 0.003, M.retroYellow(), 0, -this.height / 2 + bpH / 2 - BORDER / 2, bz));
    this.backplate.add(box(bpW, BORDER, 0.003, M.retroYellow(), 0, -this.height / 2 - bpH / 2 + BORDER / 2, bz));
    this.backplate.add(box(BORDER, bpH - BORDER * 2, 0.003, M.retroYellow(), -bpW / 2 + BORDER / 2, -this.height / 2, bz));
    this.backplate.add(box(BORDER, bpH - BORDER * 2, 0.003, M.retroYellow(), bpW / 2 - BORDER / 2, -this.height / 2, bz));
    this.group.add(this.backplate);
    // rigid mount hanger: pipe up to the arm, plus a top cap
    if (opts.hanger) {
      this.group.add(cyl(0.03, 0.03, opts.hanger, M.housing(), 12, 0, opts.hanger / 2, 0));
      this.group.add(box(0.1, 0.03, 0.12, M.housing(), 0, 0.015, 0));
    }
  }

  /** Set lamps from top to bottom. */
  set(states: boolean[]) {
    states.forEach((on, i) => {
      const l = this.lenses[i];
      if (!l || l.on === on) return;
      l.on = on;
      l.mesh.material = lampMaterial(l.color, l.shape, on);
    });
  }
}

// ───────────────────────────── pedestrian head ─────────────────────────────

const PED_PX = 256;

/** 16-inch pedestrian countdown head. Origin = center; face +Z. */
export class PedHead {
  group = new THREE.Group();
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private state = '';

  constructor() {
    const W = 18 * IN;
    const H = 18 * IN;
    const D = 7 * IN;
    this.group.add(rbox(W, H, D, 0.015, M.housing(), 0, 0, 0));
    // egg-crate style cap visor
    const cap = box(W, 0.012, 0.16, visorMat, 0, H / 2 - 0.006, D / 2 + 0.08);
    this.group.add(cap);
    this.group.add(box(0.012, H, 0.16, visorMat, -W / 2 + 0.006, 0, D / 2 + 0.08));
    this.group.add(box(0.012, H, 0.16, visorMat, W / 2 - 0.006, 0, D / 2 + 0.08));

    [this.canvas, this.ctx] = (() => {
      const c = document.createElement('canvas');
      c.width = PED_PX;
      c.height = PED_PX;
      return [c, c.getContext('2d')!] as const;
    })();
    this.tex = toTexture(this.canvas, true, false);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x111111,
      emissive: 0xffffff,
      emissiveMap: this.tex,
      emissiveIntensity: 2.6,
      roughness: 0.15,
    });
    const face = plane(16 * IN, 16 * IN, mat);
    face.position.z = D / 2 + 0.003;
    this.group.add(face);
    this.draw('dark', 0, false);
  }

  /** WALK | FDW | DW | dark; countdown number shown during FDW. */
  set(iv: string, countdown: number, flashOn: boolean) {
    const key = `${iv}|${countdown}|${iv === 'FDW' ? flashOn : ''}`;
    if (key === this.state) return;
    this.state = key;
    this.draw(iv, countdown, flashOn);
  }

  private draw(iv: string, countdown: number, flashOn: boolean) {
    const c = this.ctx;
    const S = PED_PX;
    c.fillStyle = '#000';
    c.fillRect(0, 0, S, S);
    const orange = '#ff6a13';
    const white = '#d8dee8';
    const faint = 'rgba(22,22,22,1)';
    // left half: hand / person (overlaid icons), right half: countdown
    const handOn = iv === 'DW' || (iv === 'FDW' && flashOn);
    const walkOn = iv === 'WALK';
    if (!handOn && !walkOn) {
      drawHand(c, 10, 74, 108, faint);
    }
    if (handOn) drawHand(c, 10, 74, 108, orange);
    if (walkOn) drawWalkingPerson(c, 6, 66, 118, white);
    // countdown digits
    c.font = '700 100px "Courier New", monospace';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (iv === 'FDW' && countdown > 0) {
      c.fillStyle = orange;
      c.fillText(String(countdown).padStart(2, ' '), 192, 130);
    } else {
      c.fillStyle = 'rgba(18,18,18,1)';
      c.fillText('88', 192, 130);
    }
    this.tex.needsUpdate = true;
  }
}

// ───────────────────────────── APS push button ─────────────────────────────

/**
 * Accessible pedestrian signal push button with its R10-3e-style sign.
 * Origin at the mounting surface; the button faces +Z. `arrowRight`: the tactile
 * arrow points to the viewer's right.
 */
export function apsButton(arrowRight: boolean, street: string): THREE.Group {
  const grp = new THREE.Group();
  const housingMat = M.plasticBlack();
  // housing
  grp.add(rbox(0.12, 0.2, 0.075, 0.012, housingMat, 0, 0, 0.0375));
  // speaker grille
  for (let i = 0; i < 5; i++) grp.add(box(0.06, 0.004, 0.002, M.plasticGray(), 0, 0.06 - i * 0.008, 0.0755));
  // 2-inch button with a raised tactile arrow
  const btn = cyl(0.028, 0.028, 0.012, M.anodized(), 32);
  btn.rotation.x = Math.PI / 2;
  btn.position.set(0, -0.025, 0.081);
  grp.add(btn);
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(-0.016, -0.003);
  arrowShape.lineTo(0.006, -0.003);
  arrowShape.lineTo(0.006, -0.009);
  arrowShape.lineTo(0.018, 0);
  arrowShape.lineTo(0.006, 0.009);
  arrowShape.lineTo(0.006, 0.003);
  arrowShape.lineTo(-0.016, 0.003);
  arrowShape.closePath();
  const arrow = new THREE.Mesh(new THREE.ExtrudeGeometry(arrowShape, { depth: 0.003, bevelEnabled: false }), M.equipBlack());
  arrow.position.set(0, -0.025, 0.087);
  if (!arrowRight) arrow.rotation.z = Math.PI;
  grp.add(arrow);
  // sign above
  const sign = plane(9 * IN, 13.5 * IN, M.signFace(pushButtonSign(arrowRight, street), `pbs${arrowRight}${street}`));
  sign.position.set(0, 0.29, 0.005);
  grp.add(sign);
  grp.add(box(9 * IN, 13.5 * IN, 0.003, M.signBack(), 0, 0.29, 0.002));
  return grp;
}

/** A push-button post (pedestal) with the APS on top. Origin at sidewalk level. */
export function apsPost(arrowRight: boolean, street: string): { group: THREE.Group; button: THREE.Group } {
  const grp = new THREE.Group();
  grp.add(cyl(0.11, 0.13, 0.08, M.paintedBlack(), 20, 0, 0.04, 0));
  grp.add(cyl(0.045, 0.05, 1.45, M.paintedBlack(), 16, 0, 0.75, 0));
  grp.add(cyl(0.05, 0.05, 0.03, M.paintedBlack(), 16, 0, 1.48, 0));
  const b = apsButton(arrowRight, street);
  b.position.set(0, 1.07, 0.05); // button center ≈ 42 in above the walk
  grp.add(b);
  return { group: grp, button: b };
}

export { tag };
