// Building blocks for cabinet electronics: LCDs, plug-in cards, connectors, keypads.
import * as THREE from 'three';
import { M } from '../../materials/materials';
import { toTexture } from '../../materials/textures';
import { box, cyl, label, led, plane } from '../parts';

/** A small LCD whose text can be redrawn cheaply (only when content changes). */
export class Lcd {
  mesh: THREE.Mesh;
  private ctx: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private last = '';
  constructor(
    w: number,
    h: number,
    px = 384,
    private scheme: { bg: string; fg: string; dim: string } = { bg: '#9fc28a', fg: '#14210f', dim: '#86a873' },
  ) {
    const c = document.createElement('canvas');
    c.width = px;
    c.height = Math.round((px * h) / w);
    this.ctx = c.getContext('2d')!;
    this.tex = toTexture(c, true, false);
    const mat = new THREE.MeshStandardMaterial({ map: this.tex, emissive: 0xffffff, emissiveMap: this.tex, emissiveIntensity: 0.55, roughness: 0.2 });
    this.mesh = plane(w, h, mat);
    this.mesh.receiveShadow = false;
  }
  draw(lines: string[], highlight: number[] = []) {
    const key = lines.join('\n') + highlight.join(',');
    if (key === this.last) return;
    this.last = key;
    const c = this.ctx;
    const W = c.canvas.width;
    const H = c.canvas.height;
    c.fillStyle = this.scheme.bg;
    c.fillRect(0, 0, W, H);
    const lh = H / Math.max(lines.length, 4);
    c.font = `700 ${Math.floor(lh * 0.78)}px "Courier New", monospace`;
    c.textBaseline = 'middle';
    lines.forEach((ln, i) => {
      if (highlight.includes(i)) {
        c.fillStyle = this.scheme.fg;
        c.fillRect(0, i * lh, W, lh);
        c.fillStyle = this.scheme.bg;
      } else c.fillStyle = this.scheme.fg;
      c.fillText(ln, 6, i * lh + lh / 2);
    });
    this.tex.needsUpdate = true;
  }
}

/** A plug-in card's front panel (faces +Z) with LEDs. Origin at the panel's center-back. */
export function card(
  w: number,
  h: number,
  depth: number,
  opts: { face?: THREE.Material; leds?: ('red' | 'green' | 'amber' | 'yellow')[]; title?: string; handle?: boolean },
): { group: THREE.Group; leds: THREE.Mesh[] } {
  const grp = new THREE.Group();
  const face = opts.face ?? M.equipBlack();
  grp.add(box(w * 0.92, h * 0.94, depth, M.pcbGreen(), 0, 0, -depth / 2)); // the board
  grp.add(box(w, h, 0.004, face, 0, 0, 0.002));
  const leds: THREE.Mesh[] = [];
  (opts.leds ?? []).forEach((c, i) => {
    const l = led(c, Math.min(0.0025, w * 0.12));
    l.position.set(0, h / 2 - 0.018 - i * Math.min(0.012, (h * 0.5) / Math.max(1, opts.leds!.length)), 0.004);
    grp.add(l);
    leds.push(l);
  });
  if (opts.title) {
    if (w < 0.035) {
      // narrow card: vertical label
      const lb = label([opts.title], h * 0.42, w * 0.62, { bg: '#1a1b1d', fg: '#d6d6d6' });
      lb.rotation.z = Math.PI / 2;
      lb.position.set(0, -h * 0.1, 0.0045);
      grp.add(lb);
    } else {
      const lb = label([opts.title], w * 0.9, Math.min(0.016, h * 0.12), { bg: '#1a1b1d', fg: '#d6d6d6' });
      lb.position.set(0, -h / 2 + 0.02, 0.0045);
      grp.add(lb);
    }
  }
  if (opts.handle !== false) grp.add(box(w * 0.5, 0.012, 0.012, M.equipGray(), 0, -h / 2 + 0.008, 0.009));
  return { group: grp, leds };
}

/** A row of RJ45 jacks along X, facing +Z. */
export function rj45Row(n: number, pitch = 0.016): THREE.Group {
  const grp = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * pitch;
    grp.add(box(0.014, 0.012, 0.004, M.steelScrew(), x, 0, 0.002));
    grp.add(box(0.011, 0.008, 0.003, M.equipBlack(), x, -0.001, 0.0045));
  }
  return grp;
}

/** D-sub style connector, facing +Z. */
export function dsub(w = 0.04, h = 0.014): THREE.Group {
  const grp = new THREE.Group();
  grp.add(box(w + 0.012, h + 0.006, 0.003, M.steelScrew(), 0, 0, 0.0015));
  grp.add(box(w, h, 0.006, M.equipBlack(), 0, 0, 0.005));
  grp.add(cyl(0.003, 0.003, 0.008, M.steelScrew(), 8, -w / 2 - 0.004, 0, 0.004).rotateX(Math.PI / 2));
  grp.add(cyl(0.003, 0.003, 0.008, M.steelScrew(), 8, w / 2 + 0.004, 0, 0.004).rotateX(Math.PI / 2));
  return grp;
}

/** Circular MS-style connector (NEMA "A/B/C" connectors), facing +Z. */
export function msConnector(r = 0.022): THREE.Group {
  const grp = new THREE.Group();
  grp.add(cyl(r, r, 0.02, M.equipGray(), 24, 0, 0, 0.01).rotateX(Math.PI / 2));
  grp.add(cyl(r * 0.75, r * 0.75, 0.022, M.equipBlack(), 24, 0, 0, 0.012).rotateX(Math.PI / 2));
  return grp;
}

/** A grid of small keys, facing +Z. */
export function keypad(cols: number, rows: number, key = 0.011, gap = 0.004, mat?: THREE.Material): THREE.Group {
  const grp = new THREE.Group();
  const m = mat ?? M.plasticGray();
  const geo = new THREE.BoxGeometry(key, key * 0.8, 0.004);
  const inst = new THREE.InstancedMesh(geo, m, cols * rows);
  const mtx = new THREE.Matrix4();
  let i = 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      mtx.makeTranslation((c - (cols - 1) / 2) * (key + gap), -(r - (rows - 1) / 2) * (key * 0.8 + gap), 0.002);
      inst.setMatrixAt(i++, mtx);
    }
  inst.castShadow = false;
  grp.add(inst);
  return grp;
}

/** Plug-in relay (cube on a round base), facing +Z out of a back panel. */
export function relay(w = 0.045, h = 0.055, d = 0.07, color = 0x2b3a55): THREE.Group {
  const grp = new THREE.Group();
  grp.add(cyl(w * 0.45, w * 0.45, 0.012, M.equipBlack(), 16, 0, 0, 0.006).rotateX(Math.PI / 2));
  grp.add(box(w, h, d, new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.2 }), 0, 0, 0.012 + d / 2));
  return grp;
}

/** Copper bus bar with screws, along X. */
export function busBar(len: number, n: number): THREE.Group {
  const grp = new THREE.Group();
  grp.add(box(len, 0.012, 0.006, M.copper(), 0, 0, 0.003));
  for (let i = 0; i < n; i++) grp.add(cyl(0.003, 0.003, 0.004, M.steelScrew(), 8, -len / 2 + 0.01 + (i * (len - 0.02)) / Math.max(1, n - 1), 0, 0.008).rotateX(Math.PI / 2));
  return grp;
}

/** Duplex GFCI receptacle, facing +Z. */
export function gfci(): THREE.Group {
  const grp = new THREE.Group();
  grp.add(box(0.07, 0.115, 0.03, M.plasticBeige(), 0, 0, 0.015));
  grp.add(box(0.05, 0.03, 0.004, M.plasticBeige(), 0, 0.032, 0.032));
  grp.add(box(0.05, 0.03, 0.004, M.plasticBeige(), 0, -0.032, 0.032));
  grp.add(box(0.03, 0.01, 0.006, new THREE.MeshStandardMaterial({ color: 0x222222 }), 0, 0.006, 0.032));
  grp.add(box(0.03, 0.01, 0.006, new THREE.MeshStandardMaterial({ color: 0xb02020 }), 0, -0.008, 0.032));
  return grp;
}

export { label, led, box, cyl };
