import type { Kit, V3 } from "./kit";

/** Material keys shared by every builder so the town merges into few draws. */
export const M = {
  trim: "paint|#ecebe4|0.55",
  darkTrim: "paint|#2f3431|0.5",
  bronze: "paint|#3b342c|0.38|0.55",
  gutter: "paint|#e3e2da|0.4|0.2",
  galv: "paint|#a7aaa6|0.35|0.8",
  interior: "paint|#d9d2c3|0.92",
  // Ceilings glow a little: the light bouncing around a lit room.
  ceiling: "glow|#ecebe6|0.35",
  membrane: "paint|#3a3c3b|0.95",
  houseGlass: "glass|house",
  shopGlass: "glass|shop",
  concrete: "concrete|#c9c5bb",
  darkConcrete: "concrete|#8e8b84",
  brick: "brick|#ffffff",
  chimney: "brick|#c9b3a6",
  shingles: "shingles|#ffffff",
  brownShingles: "shingles|#a8907c",
  steelRoof: "steel|#ffffff",
  lumber: "lumber|#e6d2b6",
  deck: "lumber|#b89878",
  door: "lumber|#7a5a3e",
  // Real-world finishes added for the "make it look real" pass.
  asphalt: "asphaltShingles|#c9c9c6",
  darkAsphalt: "asphaltShingles|#8f8c88",
  galvalume: "ribSteel|#c3c7c6",
  stone: "fieldstone|#ffffff",
  paintedBlock: "cmu|#dcd8cd",
  windowGlass: "glass|window",
  room: "paint|#2e2924|0.9",
  curtain: "paint|#e6dcc6|0.95",
  lamp: "lamp|on",
  porchCeiling: "boardSiding|#cfe3e4",
  porchFloor: "boardSiding|#8f9592",
} as const;

/**
 * A double-hung window on a wall whose outer face is the local z=0 plane,
 * facing +z, built the way a real one stands in a wall: a dim room and
 * half-drawn curtains behind the glass, sashes with a meeting rail and a
 * muntin each (two-over-two), then casing, a crowned head and a sloped sill
 * that stand proud of the siding so the opening reads as deep. Optional
 * louvered shutters.
 */
export function houseWindow(
  k: Kit,
  cx: number,
  cy: number,
  opts: {
    w?: number;
    h?: number;
    shutter?: string;
    glass?: string;
    trim?: string;
    /** false: the mirror-glass look with nothing behind it (sheds, shops). */
    room?: boolean;
    /** Brick lintel instead of a wood crown (masonry walls). */
    lintel?: string;
  } = {},
) {
  const w = opts.w ?? 0.95,
    h = opts.h ?? 1.45,
    trim = opts.trim ?? M.trim,
    room = opts.room !== false && !opts.glass,
    glass = opts.glass ?? (room ? M.windowGlass : M.houseGlass);
  if (room) {
    // Dim room behind the glass and curtains gathered at both sides.
    k.box(M.room, [w, h, 0.01], [cx, cy, 0.012]);
    for (const s of [-1, 1])
      k.box(M.curtain, [w * 0.24, h - 0.06, 0.012], [cx + s * w * 0.36, cy - 0.02, 0.022]);
    k.box(M.curtain, [w, h * 0.12, 0.012], [cx, cy + h * 0.43, 0.024]);
  }
  k.box(glass, [w, h, 0.01], [cx, cy, 0.034]);
  // Casing: jambs and a head with a drip cap and crown, or a masonry lintel.
  if (opts.lintel) {
    k.box(opts.lintel, [w + 0.36, 0.24, 0.08], [cx, cy + h / 2 + 0.12, 0.04]);
  } else {
    k.box(trim, [w + 0.3, 0.17, 0.07], [cx, cy + h / 2 + 0.085, 0.045]);
    k.box(trim, [w + 0.4, 0.045, 0.11], [cx, cy + h / 2 + 0.19, 0.06]);
    k.box(trim, [w + 0.34, 0.03, 0.09], [cx, cy + h / 2 + 0.225, 0.05]);
  }
  for (const s of [-1, 1])
    k.box(trim, [0.11, h, 0.07], [cx + s * (w / 2 + 0.055), cy, 0.045]);
  // Sloped-looking sill and an apron below it.
  k.box(trim, [w + 0.36, 0.05, 0.16], [cx, cy - h / 2 - 0.025, 0.08]);
  k.box(trim, [w + 0.1, 0.12, 0.05], [cx, cy - h / 2 - 0.11, 0.03]);
  // Sashes: stiles, rails, the meeting rail (upper sash proud of the lower).
  for (const [y, t, z] of [
    [cy + h / 2 - 0.035, 0.07, 0.045],
    [cy - h / 2 + 0.045, 0.09, 0.055],
    [cy + 0.02, 0.05, 0.045],
    [cy - 0.03, 0.05, 0.055],
  ])
    k.box(trim, [w, t, 0.035], [cx, y, z]);
  for (const s of [-1, 1])
    k.box(trim, [0.055, h, 0.04], [cx + s * (w / 2 - 0.0275), cy, 0.05]);
  k.box(trim, [0.025, h / 2 - 0.08, 0.03], [cx, cy + h / 4, 0.045]);
  k.box(trim, [0.025, h / 2 - 0.08, 0.03], [cx, cy - h / 4, 0.055]);
  if (opts.shutter)
    for (const s of [-1, 1]) {
      const sx = cx + s * (w / 2 + 0.13 + 0.22),
        sh = h + 0.06;
      // Stiles and rails frame two louvered panels.
      for (const e of [-1, 1]) k.box(opts.shutter, [0.06, sh, 0.035], [sx + e * 0.18, cy, 0.03]);
      for (const y of [cy - sh / 2 + 0.04, cy, cy + sh / 2 - 0.04])
        k.box(opts.shutter, [0.42, 0.07, 0.035], [sx, y, 0.03]);
      k.box(opts.shutter, [0.3, sh - 0.1, 0.012], [sx, cy, 0.016]);
      const slats = Math.round(sh / 0.13);
      for (let i = 0; i < slats; i++) {
        const y = cy - sh / 2 + 0.1 + (i * (sh - 0.2)) / (slats - 1);
        if (Math.abs(y - cy) < 0.05) continue;
        k.box(opts.shutter, [0.3, 0.05, 0.02], [sx, y, 0.03], { rot: [-0.5, 0, 0] });
      }
    }
}

/** A cased doorway with an open six-panel door swung back inside. */
export function doorway(
  k: Kit,
  width: number,
  height: number,
  wallThickness: number,
  opts: { leaf?: boolean; casing?: string } = {},
) {
  const casing = opts.casing ?? M.trim;
  k.box(casing, [width + 0.36, 0.18, 0.07], [0, height + 0.09, 0.035]);
  for (const s of [-1, 1])
    k.box(casing, [0.14, height, 0.06], [s * (width / 2 + 0.07), height / 2, 0.03]);
  // Jamb liners make the opening read as a real thick wall.
  for (const s of [-1, 1])
    k.box(casing, [0.03, height, wallThickness], [
      s * (width / 2 - 0.015),
      height / 2,
      -wallThickness / 2,
    ]);
  k.box(casing, [width, 0.03, wallThickness], [0, height - 0.015, -wallThickness / 2]);
  if (opts.leaf === false) return;
  // The door stands open against the inside of the wall, hinged on the left.
  const leafW = Math.min(1, width * 0.45),
    hingeX = -width / 2 + 0.05;
  k.at([hingeX, 0, -wallThickness - 0.05], -Math.PI / 2 + 0.25, () => {
    k.box(M.door, [leafW, Math.min(2.1, height - 0.05), 0.045], [leafW / 2, 1.05, 0]);
    for (const y of [0.5, 1.15, 1.75])
      for (const x of [0.25, 0.65].map((f) => f * leafW + 0.02))
        k.box(M.door, [leafW * 0.32, y === 1.75 ? 0.4 : 0.5, 0.06], [x, y, 0]);
    k.box(M.galv, [0.05, 0.05, 0.12], [leafW - 0.1, 1.0, 0]);
  });
}

/**
 * A gable roof whose ridge runs along z. Shingle courses run along the ridge.
 * Includes overhangs, fascia, rake boards, soffits, gutters and downspouts.
 */
export function gableRoof(
  k: Kit,
  o: {
    w: number;
    d: number;
    eave: number;
    rise: number;
    roof: string;
    side?: number;
    end?: number;
    gutters?: boolean;
    fascia?: string;
  },
) {
  const side = o.side ?? 0.5,
    end = o.end ?? 0.35,
    t = 0.12,
    fascia = o.fascia ?? M.trim;
  const halfRun = o.w / 2,
    slope = o.rise / halfRun,
    angle = Math.atan(slope),
    reach = halfRun + side,
    ridgeY = o.eave + o.rise,
    edgeY = ridgeY - reach * slope,
    L = Math.hypot(reach, reach * slope),
    long = o.d + end * 2;
  for (const s of [-1, 1]) {
    const nx = s * Math.sin(angle) * (t / 2),
      ny = Math.cos(angle) * (t / 2);
    k.box(
      o.roof,
      [L + 0.02, t, long],
      [(s * reach) / 2 + nx, (ridgeY + edgeY) / 2 + ny, 0],
      { rot: [0, 0, -s * angle], localUV: true, swap: true },
    );
    // Fascia board on the eave, soffit underneath back to the wall.
    k.box(fascia, [0.04, 0.2, long + 0.04], [s * (reach + 0.02), edgeY - 0.04, 0]);
    k.box(fascia, [side, 0.025, long], [s * (halfRun + side / 2), edgeY - 0.12, 0]);
    // Rake boards trace both gable edges.
    for (const z of [-long / 2 - 0.02, long / 2 + 0.02])
      k.box(
        fascia,
        [L + 0.04, 0.2, 0.04],
        [(s * reach) / 2, (ridgeY + edgeY) / 2 - 0.02, z],
        { rot: [0, 0, -s * angle] },
      );
    if (o.gutters !== false) {
      k.box(M.gutter, [0.13, 0.12, long], [s * (reach + 0.1), edgeY - 0.04, 0]);
      for (const z of [-o.d / 2 + 0.25, o.d / 2 - 0.25]) {
        k.pipe(M.gutter, [s * (reach + 0.1), edgeY - 0.08, z], [s * (halfRun + 0.2), edgeY - 0.4, z], 0.045, 6);
        k.box(M.gutter, [0.08, edgeY - 0.35, 0.08], [s * (halfRun + 0.2), (edgeY - 0.35) / 2 + 0.05, z]);
      }
    }
  }
  // Ridge cap.
  k.box(o.roof, [0.32, 0.08, long], [0, ridgeY + t * 0.9, 0], { localUV: true, swap: true });
  return { ridgeY, edgeY };
}

/** Triangular gable end walls at both ends of a ridge along z. */
export function gableEnds(
  k: Kit,
  key: string,
  w: number,
  d: number,
  eave: number,
  rise: number,
  thickness = 0.25,
) {
  for (const z of [-d / 2 - thickness / 2, d / 2 - thickness / 2])
    k.prism(
      key,
      [
        [-w / 2 - thickness / 2, eave],
        [w / 2 + thickness / 2, eave],
        [0, eave + rise + thickness / 2],
      ],
      thickness,
      z,
    );
}

/** Corner boards and a frieze board under the eave: classic farmhouse trim. */
export function cornerBoards(k: Kit, w: number, d: number, h: number, key: string = M.trim) {
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      k.box(key, [0.16, h, 0.04], [sx * (w / 2 + 0.06), h / 2, sz * (d / 2 + 0.145)]);
      k.box(key, [0.04, h, 0.16], [sx * (w / 2 + 0.145), h / 2, sz * (d / 2 + 0.06)]);
    }
}

/** A cast concrete foundation showing below the siding on every side. */
export function foundation(k: Kit, w: number, d: number, height = 0.4) {
  k.box(M.concrete, [w + 0.34, height, d + 0.34], [0, height / 2 - 0.05, 0]);
}

/** Merge helper for a wall split into an exterior skin and interior core. */
export function skinnedWall(
  k: Kit,
  exterior: string,
  size: V3,
  pos: V3,
  outward: "x" | "-x" | "z" | "-z",
) {
  const [sx, sy, sz] = size;
  k.box(M.interior, size, pos);
  const skin = 0.03;
  if (outward === "x" || outward === "-x") {
    const s = outward === "x" ? 1 : -1;
    k.box(exterior, [skin, sy, sz + 0.03], [pos[0] + s * (sx / 2 + skin / 2), pos[1], pos[2]]);
  } else {
    const s = outward === "z" ? 1 : -1;
    k.box(exterior, [sx + 0.03, sy, skin], [pos[0], pos[1], pos[2] + s * (sz / 2 + skin / 2)]);
  }
}
