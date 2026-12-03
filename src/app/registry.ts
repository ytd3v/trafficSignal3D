// Registry of selectable components. Each 3D object that can be clicked is
// registered here with its fact-sheet type, a human label, and camera hints.
import * as THREE from 'three';

export interface ViewSpec {
  /** Direction from target to camera, in the `frame` object's local space. */
  dir?: [number, number, number];
  /** Object whose world rotation defines `dir` (defaults to the entry object). */
  frame?: THREE.Object3D;
  /** Camera distance; otherwise computed from the bounding sphere × fit. */
  dist?: number;
  fit?: number;
  minDist?: number;
  /** Target override, in world space. */
  target?: () => THREE.Vector3;
  /** Overrides used on a tall (portrait) screen, e.g. a phone held upright. */
  portrait?: Omit<ViewSpec, 'portrait'>;
}

export interface Entry {
  id: string;
  type: string;
  label: string;
  object: THREE.Object3D;
  /** Containing component (cabinet) – used for breadcrumbs and click context. */
  parent?: string;
  /** Opening this component opens doors / reveals its children. */
  container?: boolean;
  /** For cabinet children: which door they're reached from. */
  side?: 'front' | 'rear';
  view?: ViewSpec;
  /** Live one-line status shown in the info panel. */
  status?: () => string | null;
  /** Optional actions shown as buttons in the info panel. */
  actions?: { label: string; run: () => void }[];
  /** Sidebar ordering within a category; lower comes first. */
  order?: number;
  /** Which cabinet variant this belongs to (so the sidebar can hide the other). */
  variant?: 'ts2' | 'atc';
}

export class Registry {
  private entries = new Map<string, Entry>();
  private order: string[] = [];

  add(e: Entry): Entry {
    if (this.entries.has(e.id)) throw new Error(`duplicate component id ${e.id}`);
    e.object.userData.componentId = e.id;
    this.entries.set(e.id, e);
    this.order.push(e.id);
    return e;
  }

  get(id: string | null | undefined): Entry | undefined {
    return id ? this.entries.get(id) : undefined;
  }

  all(): Entry[] {
    return this.order.map((id) => this.entries.get(id)!);
  }

  ofType(type: string): Entry[] {
    return this.all().filter((e) => e.type === type);
  }

  /** Walk up from a hit object to the nearest registered component. */
  fromObject(o: THREE.Object3D | null): Entry | undefined {
    while (o) {
      const id = o.userData.componentId as string | undefined;
      if (id && this.entries.has(id)) return this.entries.get(id);
      o = o.parent;
    }
    return undefined;
  }

  /** Chain of ancestors (outermost first), excluding the entry itself. */
  ancestors(e: Entry): Entry[] {
    const chain: Entry[] = [];
    let p = this.get(e.parent);
    while (p) {
      chain.unshift(p);
      p = this.get(p.parent);
    }
    return chain;
  }
}

export type Reg = (e: Entry) => Entry;
