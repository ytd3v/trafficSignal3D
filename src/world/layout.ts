// Geometry of the intersection, in meters. Everything is built once in a
// "canonical" frame and then rotated into place:
//   • canonical corner  = the southeast corner (x > 0, z > 0)
//   • canonical approach = eastbound traffic arriving from the west (x < 0),
//     using the lanes south of the centerline (z > 0)
// World axes: +x = east, −z = north, +y = up.
// Rotating by k·90° about +Y maps SE→NE→NW→SW and EB→NB→WB→SB.

export const LAY = {
  halfW: 7.2, // curb-to-centerline: 11 ft left-turn lane + 12 ft through lane + gutter
  laneLeft: 3.3, // left-turn lane width (11 ft)
  laneThru: 3.6, // through lane width (12 ft)
  curbR: 6.0, // corner curb radius (~20 ft)
  curbH: 0.15, // 6-inch curb reveal
  curbW: 0.15, // granite curb width (6 in)
  sidewalk: 4.0, // sidewalk width measured from the curb
  xwalkCenter: 11.0, // distance from the intersection center line to crosswalk centerline
  xwalkW: 3.0, // 10 ft crosswalk
  stopLineGap: 1.2, // stop line ≥ 4 ft before crosswalk
  stopLineW: 0.6, // 24 in stop line
  rampW: 2.0,
  rampLen: 1.6,
  roadLen: 200,
  slab: 75, // corner sidewalks/lawns end here; beyond, roads continue with grass shoulders and bend away
  pole: 10.0, // canonical pole position (x = z = 10)
  armY: 6.6, // mast arm height at the pole
  headBottom: 5.0, // bottom of overhead signal housings (≈16.4 ft)
};

export const CORNER_NAMES = ['SE', 'NE', 'NW', 'SW'] as const;
export const APPROACH_NAMES = ['Eastbound', 'Northbound', 'Westbound', 'Southbound'] as const;
export const APPROACH_SHORT = ['EB', 'NB', 'WB', 'SB'] as const;
/** Through and left phases for the approach served by corner k. */
export const THRU_PHASE = [2, 4, 6, 8];
export const LEFT_PHASE = [5, 7, 1, 3];
/** Pedestrian phase of crosswalk "a" (canonical south leg) and "b" (canonical east leg) at corner k. */
export const PED_A = [2, 4, 6, 8];
export const PED_B = [4, 6, 8, 2];
export const CROSS_STREET = ['Elm', 'Main', 'Elm', 'Main'];

export const derived = {
  get a() {
    return LAY.halfW + LAY.curbR;
  },
  get xwalkOuter() {
    return LAY.xwalkCenter + LAY.xwalkW / 2;
  },
  get xwalkInner() {
    return LAY.xwalkCenter - LAY.xwalkW / 2;
  },
  get stopLine() {
    // distance from center to the near (downstream) edge of the stop line
    return LAY.xwalkCenter + LAY.xwalkW / 2 + LAY.stopLineGap;
  },
  get backOfWalk() {
    return LAY.halfW + LAY.sidewalk;
  },
};

/** Curb position on the corner arc, canonical frame: x of curb for a given z (z in [halfW, a]). */
export function curbXAtZ(z: number): number {
  const a = derived.a;
  const dz = a - z;
  if (dz >= LAY.curbR) return LAY.halfW;
  if (dz <= 0) return LAY.halfW;
  return a - Math.sqrt(LAY.curbR * LAY.curbR - dz * dz);
}

// ─────────────── street widths: Main St (4 lanes) vs Elm St (2 lanes) ───────────────

/** Curb-to-centerline half width of each leg (leg k = the road approach k arrives on). */
export const LEG_HALF = [7.2, 4.5, 7.2, 4.5];
/** Main St approaches have a left-turn lane (protected/permissive with FYA); Elm St is one lane each way. */
export const HAS_LEFT_LANE = [true, false, true, false];
/** Lateral position (from the centerline, toward the inbound side) of the lane centers on approach k. */
export const LANE = {
  left: 1.65, // Main St left-turn lane
  thru: 5.1, // Main St through/right lane
  single: 1.9, // Elm St shared lane
  outInner: -1.8,
  outOuter: -5.4,
};

export interface CornerGeo {
  ha: number; // side A curb offset (runs along +z in the corner frame)
  hb: number; // side B curb offset (runs along +x)
  ax: number; // arc center x
  az: number; // arc center z
  R: number;
}

/**
 * Corner k joins side A (the inbound side of leg k+1) and side B (the outbound
 * side of leg k+2), in the canonical SE-corner frame rotated by k·90°.
 */
export function cornerGeo(k: number): CornerGeo {
  const ha = LEG_HALF[(k + 1) % 4];
  const hb = LEG_HALF[(k + 2) % 4];
  const R = LAY.curbR;
  return { ha, hb, ax: ha + R, az: hb + R, R };
}
/** x of the side-A curb at a given z (corner frame). */
export function curbA(g: CornerGeo, z: number): number {
  if (z >= g.az || z <= g.az - g.R) return g.ha;
  return g.ax - Math.sqrt(g.R * g.R - (g.az - z) ** 2);
}
/** z of the side-B curb at a given x (corner frame). */
export function curbB(g: CornerGeo, x: number): number {
  if (x >= g.ax || x <= g.ax - g.R) return g.hb;
  return g.az - Math.sqrt(g.R * g.R - (g.ax - x) ** 2);
}
/** Signal pole location in corner k's frame: on the sidewalk ~1.5–2 m behind the curb return. */
export function polePos(k: number): { x: number; z: number } {
  const g = cornerGeo(k);
  if (g.ha < g.hb) return { x: g.ax - 2.7, z: g.az - 3.6 };
  if (g.ha > g.hb) return { x: g.ax - 3.6, z: g.az - 2.7 };
  return { x: g.ax - 3.2, z: g.az - 3.2 };
}
/** Half-span of the road across leg j at distance s from the center: [outbound side, inbound side]. */
export function legSpan(j: number, s: number): [number, number] {
  const inbound = curbA(cornerGeo((j + 3) % 4), s);
  const outbound = curbB(cornerGeo((j + 2) % 4), s);
  return [outbound, inbound];
}
