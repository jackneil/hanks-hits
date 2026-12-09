/**
 * Hank's road plan: "a road that leads to every single thing".
 *
 * Plain data and pure geometry only (no terrain import, so lib/terrain.ts can
 * read it without a cycle):
 *
 *   - ROAD KINDS: asphalt in town and on the main roads, concrete at the
 *     bottom of the mountain road, dirt out in the country, and mud inside
 *     Mudfest (and on the muddy stretches up the mountain).
 *   - TOWN STREETS: a little grid of paved streets through the hub, laid in
 *     the gaps between the buildings.
 *   - CONNECTORS: every place on the GPS that does not already sit on a road
 *     gets a short driveway or spur to the nearest road (built in terrain.ts,
 *     which knows where the roads are; the targets and obstacles live here).
 *   - THE MOUNTAIN: a real mountain out in the empty north-east, with a road
 *     out to it and a steep switchback road to a lookout on top.
 */

import { COW_PEN, HORSE_PEN, LANDMARKS, WONDERLAND, hubBounds, type Rect, type Vec2 } from "./landmarks";
import {
  HILL_HOOK_POST,
  MUDFEST_BLEACHERS,
  MUDFEST_CENTER,
  MUDFEST_HALF,
  MUDFEST_HILL,
  MUDFEST_PADS,
  MUDFEST_SIGN,
  MUDFEST_TRAIL,
  TRAIL_STEP,
} from "./mudfest";
import { ARMY_BUILDINGS, ARMY_DESTINATIONS, ARMY_ROADS } from "./armyBase";

export type RoadKind = "asphalt" | "concrete" | "dirt" | "mud";

/** One road to build: a centreline, a half width and a surface per point. */
export type RoadPlan = {
  id: string;
  points: Vec2[];
  half: number;
  /** One kind for the whole road, or one per point. */
  kind: RoadKind | RoadKind[];
};

// ---------------------------------------------------------------------------
// WHERE THINGS ARE IN THE WAY
// ---------------------------------------------------------------------------

/** Hub buildings as rectangles (centre + size, the same numbers Buildings.tsx draws). */
const HUB_SIZES: Record<string, [number, number]> = {
  dealership: [15, 10],
  boatDealer: [14, 9],
  anyStore: [12, 8],
  huntStore: [12, 8],
  flyStore: [10, 7],
  standStore: [10, 8],
  saddleShop: [10, 8],
  bucketShop: [10, 8],
  bikeStore: [10, 7],
  farmDealer: [16, 10],
  garage: [16, 12],
  customGarage: [13, 10],
  trophyRoom: [12, 9],
  house: [14, 10],
};

const rectAround = (x: number, z: number, w: number, d: number): Rect => ({
  minX: x - w / 2,
  maxX: x + w / 2,
  minZ: z - d / 2,
  maxZ: z + d / 2,
});

/** Every building footprint a road must keep off, with its id. */
export const BUILDING_RECTS: { id: string; rect: Rect }[] = [
  ...Object.entries(HUB_SIZES).map(([id, [w, d]]) => {
    const at = LANDMARKS[id as keyof typeof LANDMARKS];
    return { id, rect: rectAround(at.x, at.z, w, d) };
  }),
  { id: "farmBarn", rect: rectAround(COW_PEN.x, COW_PEN.z - 14, 12, 8) },
  {
    id: "cowPen",
    rect: rectAround(COW_PEN.x, COW_PEN.z, COW_PEN.halfX * 2, COW_PEN.halfZ * 2),
  },
  { id: "horsePen", rect: rectAround(HORSE_PEN.x, HORSE_PEN.z, HORSE_PEN.w, HORSE_PEN.h) },
  {
    id: "wonderland",
    rect: rectAround(WONDERLAND.x, WONDERLAND.z, WONDERLAND.r * 2, WONDERLAND.r * 2),
  },
  // The army base's solid buildings (lib/armyBase.ts).
  ...ARMY_BUILDINGS.filter((b) => b.solid).map((b) => ({
    id: b.id,
    rect: rectAround(b.x, b.z, b.w, b.d),
  })),
];

/** The army base's GPS spots, each tied to the building it stands in (if any). */
export function armyTargets(): ConnectTarget[] {
  return ARMY_DESTINATIONS.map((d) => {
    const own = BUILDING_RECTS.find((b) => b.id === d.id);
    return {
      id: d.id,
      x: d.x,
      z: d.z,
      ...(own && inRect(d, own.rect) ? { rect: own.rect } : {}),
    };
  });
}

/** True if a point is inside a rectangle grown by `pad` meters. */
export function inRect(p: Vec2, r: Rect, pad = 0): boolean {
  return (
    p.x > r.minX - pad && p.x < r.maxX + pad && p.z > r.minZ - pad && p.z < r.maxZ + pad
  );
}

/** True when a straight road between two points keeps `pad` meters off every rectangle. */
export function lineClear(a: Vec2, b: Vec2, rects: readonly Rect[], pad: number): boolean {
  const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1.5));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    for (const r of rects) if (inRect(p, r, pad)) return false;
  }
  return true;
}

/** Inside the Mudfest park, where every road is mud. */
export function inMudfest(x: number, z: number): boolean {
  return (
    Math.abs(x - MUDFEST_CENTER.x) <= MUDFEST_HALF &&
    Math.abs(z - MUDFEST_CENTER.z) <= MUDFEST_HALF
  );
}

/** Inside the town (the hub compound), where every road is paved. */
export function inTown(x: number, z: number, margin = 0): boolean {
  return (
    x > hubBounds.minX - margin &&
    x < hubBounds.maxX + margin &&
    z > hubBounds.minZ - margin &&
    z < hubBounds.maxZ + margin
  );
}

// ---------------------------------------------------------------------------
// TOWN STREETS
// ---------------------------------------------------------------------------

/** Half width of a town street and a driveway. */
export const STREET_HALF = 3.2;
export const DRIVEWAY_HALF = 2.6;

/**
 * The town's streets, laid by hand in the gaps between buildings:
 * Main Street runs north and south between the dealership row and the
 * garage row, with cross streets between each row of shops.
 */
export const TOWN_STREETS: RoadPlan[] = [
  {
    id: "main-street",
    half: STREET_HALF,
    kind: "asphalt",
    // The ring road itself runs down Main Street (terrain.ts bends it there);
    // this is the short south end down to the airstrip lane.
    points: [
      { x: -417, z: -56 },
      { x: -419, z: -74 },
    ],
  },
  {
    id: "north-street",
    half: STREET_HALF,
    kind: "asphalt",
    points: [
      { x: -500, z: 10 },
      { x: -372, z: 10 },
    ],
  },
  {
    id: "first-street",
    half: STREET_HALF,
    kind: "asphalt",
    points: [
      { x: -465, z: -35 },
      { x: -380, z: -35 },
    ],
  },
  {
    id: "second-street",
    half: STREET_HALF,
    kind: "asphalt",
    points: [
      { x: -457, z: -54 },
      { x: -417, z: -54 },
    ],
  },
  {
    id: "barn-street",
    half: STREET_HALF,
    kind: "asphalt",
    points: [
      { x: -500, z: -79 },
      { x: -419, z: -79 },
      { x: -385, z: -79 },
    ],
  },
];

// ---------------------------------------------------------------------------
// THE MOUNTAIN
// ---------------------------------------------------------------------------

/** A real mountain, far bigger than the Mudfest hill, in the empty north-east. */
export const MOUNTAIN = { x: 1250, z: -1250, radius: 330, height: 135 } as const;
/** The flat lookout on top. */
export const MOUNTAIN_SUMMIT_HALF = 11;

/**
 * Extra height the mountain adds, in meters. A steep cone with ridged sides
 * and a little flat top for the lookout. Pure, so physics and the mesh agree.
 */
export function mountainHeight(x: number, z: number): number {
  const dx = x - MOUNTAIN.x,
    dz = z - MOUNTAIN.z;
  const d = Math.hypot(dx, dz);
  if (d >= MOUNTAIN.radius) return 0;
  const t = 1 - d / MOUNTAIN.radius;
  // A cone that curves out at the foot and rounds at the top.
  const foot = t * t * (3 - 2 * t);
  const cone = 0.55 * t + 0.45 * foot;
  // Ridges and gullies running down the faces.
  const angle = Math.atan2(dz, dx);
  const ridges =
    (Math.sin(angle * 7 + d * 0.02) * 0.6 + Math.sin(angle * 13 - d * 0.035) * 0.4) *
    6 *
    Math.sin(Math.PI * Math.min(1, t * 1.25));
  return Math.max(0, MOUNTAIN.height * cone + ridges);
}

/** True within the mountain's footprint (for keeping other things off it). */
export function onMountain(x: number, z: number, margin = 0): boolean {
  return Math.hypot(x - MOUNTAIN.x, z - MOUNTAIN.z) < MOUNTAIN.radius + margin;
}

/** Where the mountain road leaves the foot of the mountain (toward the lake). */
export const MOUNTAIN_FOOT: Vec2 = (() => {
  const a = Math.atan2(-MOUNTAIN.z, -MOUNTAIN.x); // facing the middle of the map
  return {
    x: MOUNTAIN.x + Math.cos(a) * (MOUNTAIN.radius + 10),
    z: MOUNTAIN.z + Math.sin(a) * (MOUNTAIN.radius + 10),
  };
})();

/** The access road starts at plot 6's pad, out on its spoke road. */
const ACCESS_START: Vec2 = (() => {
  const a = ((15 + 5 * 60) * Math.PI) / 180;
  return { x: Math.cos(a) * (889 + 60), z: Math.sin(a) * (889 + 60) };
})();

/** Points every `step` meters along a straight line. */
function straight(a: Vec2, b: Vec2, step = 8): Vec2[] {
  const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / step));
  return Array.from({ length: n + 1 }, (_, i) => ({
    x: a.x + ((b.x - a.x) * i) / n,
    z: a.z + ((b.z - a.z) * i) / n,
  }));
}

/** How steep the climb is, as a grade (0.16 = 16%: hard, on purpose). */
export const MOUNTAIN_GRADE = 0.16;
/** The first share of the climb is concrete; the rest is dirt and mud. */
export const MOUNTAIN_CONCRETE_SHARE = 0.2;

/**
 * The switchback road from the foot to the summit: it climbs across the face
 * at a steady steep grade, turning back at each hairpin, until it reaches the
 * lookout. Built by walking 6 m steps that each rise MOUNTAIN_GRADE, which
 * fixes how far in toward the top every step moves.
 */
export function mountainRoadPoints(): Vec2[] {
  const step = 6;
  const centerA = Math.atan2(MOUNTAIN_FOOT.z - MOUNTAIN.z, MOUNTAIN_FOOT.x - MOUNTAIN.x);
  const swing = (55 * Math.PI) / 180;
  // Average radial slope of the cone (meters up per meter in).
  const slope = MOUNTAIN.height / MOUNTAIN.radius;
  const inward = Math.min(step * 0.9, (MOUNTAIN_GRADE * step) / slope);
  const points: Vec2[] = [];
  let r = MOUNTAIN.radius + 10,
    a = centerA,
    dir = 1;
  const end = MOUNTAIN_SUMMIT_HALF + 4;
  while (r > end && points.length < 400) {
    points.push({ x: MOUNTAIN.x + Math.cos(a) * r, z: MOUNTAIN.z + Math.sin(a) * r });
    r = Math.max(end, r - inward);
    const across = Math.sqrt(Math.max(0, step * step - inward * inward));
    a += (dir * across) / Math.max(r, 20);
    if (Math.abs(a - centerA) > swing) dir = -dir;
  }
  points.push({ x: MOUNTAIN.x, z: MOUNTAIN.z });
  return points;
}

/** Surface along the mountain road: concrete, then dirt with muddy stretches. */
export function mountainRoadKinds(points: readonly Vec2[]): RoadKind[] {
  return points.map((p, i) => {
    const t = i / Math.max(1, points.length - 1);
    if (t < MOUNTAIN_CONCRETE_SHARE) return "concrete";
    // A muddy stretch on every other hairpin leg, where water runs off.
    const wave = Math.sin(i * 0.21) + Math.sin(i * 0.077 + 1.3);
    return wave > 0.9 ? "mud" : "dirt";
  });
}

/** Every road this module adds on its own (not the connectors). */
export function plannedRoads(): RoadPlan[] {
  const climb = mountainRoadPoints();
  return [
    ...TOWN_STREETS,
    {
      id: "mountain-access",
      half: 4,
      kind: "asphalt",
      points: straight(ACCESS_START, MOUNTAIN_FOOT),
    },
    { id: "mountain-road", half: 3.6, kind: mountainRoadKinds(climb), points: climb },
    // The army base's paved streets, joined to the road from the lake at the
    // gate (lib/armyBase.ts ARMY_ROADS).
    ...ARMY_ROADS.map((r) => ({
      id: r.id,
      half: r.half,
      kind: r.dirt ? ("dirt" as const) : ("asphalt" as const),
      points: r.points.slice(1).flatMap((p, i) => straight(r.points[i], p).slice(i ? 1 : 0)),
    })),
  ];
}

// ---------------------------------------------------------------------------
// CONNECTORS: "a road that leads to every single thing"
// ---------------------------------------------------------------------------

/** A place that needs a road to it, with the building it stands for (if any). */
export type ConnectTarget = { id: string; x: number; z: number; rect?: Rect };

/** Built from landmark data; terrain.ts adds the GPS-only places it knows. */
export function connectTargets(extra: readonly ConnectTarget[]): ConnectTarget[] {
  const out: ConnectTarget[] = [];
  for (const [id, at] of Object.entries(LANDMARKS)) {
    if (id === "lake" || id === "dockWater") continue;
    // Bucky's lot opens straight onto the road out front (lib/buckys.ts); a
    // spur to the middle of the store would run in through the back wall.
    // The Army Bucky's lot sits on the army base's own flat pad and roads.
    if (id === "buckys" || id === "buckysArmy") continue;
    // Mudfest Row lots get driveways to their front edge (lib/terrain.ts).
    if (id === "muddys" || id === "mudDealer" || id === "rvTown") continue;
    // The grain elevator and silo want trucks beside them, never a road
    // under them, so their driveways stop 11 m out.
    const size =
      id === "grainElevator" || id === "farmSilo" ? ([19, 19] as const) : HUB_SIZES[id];
    out.push({
      id,
      x: at.x,
      z: at.z,
      ...(size ? { rect: rectAround(at.x, at.z, size[0], size[1]) } : {}),
    });
  }
  return [...out, ...extra];
}

/** Places a connector never goes: the Mudfest hill is the winch's job. */
export function connectorBlocked(p: Vec2): boolean {
  return Math.hypot(p.x - MUDFEST_HILL.x, p.z - MUDFEST_HILL.z) < MUDFEST_HILL.radius + 1;
}

/** Straight points between two spots, for a connector. */
export const connectorPoints = (a: Vec2, b: Vec2) => straight(a, b, 5);

/** The surface a connector gets where it runs. */
export function connectorKind(p: Vec2): RoadKind {
  if (inMudfest(p.x, p.z)) return "mud";
  if (inTown(p.x, p.z, 2)) return "asphalt";
  return "dirt";
}

// ---------------------------------------------------------------------------
// THE MUDFEST TRAIL: joined up, and hooked to the park's roads
// ---------------------------------------------------------------------------

/** How close a mud link's end comes to a trail point (a trail mud patch never sits on a road). */
export const TRAIL_LINK_GAP = 11;
const LINK_HALF = DRIVEWAY_HALF;
/** A road ribbon counts as road this far out from its centre line, plus a margin. */
const LINK_REACH = LINK_HALF + 3.5;

type Patch = { x: number; z: number; radius: number };

/** The trail loop in its pieces (features cut it in a few places), in loop order. */
export function mudfestTrailPieces(): Vec2[][] {
  const pts = MUDFEST_TRAIL;
  const pieces: Vec2[][] = [];
  let cur: Vec2[] = [];
  pts.forEach((p, i) => {
    if (i > 0 && Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > TRAIL_STEP * 2.2) {
      pieces.push(cur);
      cur = [];
    }
    cur.push({ x: p.x, z: p.z });
  });
  if (cur.length) pieces.push(cur);
  // The loop closes: the last piece runs on into the first one.
  const first = pieces[0],
    last = pieces[pieces.length - 1];
  if (
    pieces.length > 1 &&
    Math.hypot(first[0].x - last[last.length - 1].x, first[0].z - last[last.length - 1].z) <=
      TRAIL_STEP * 2.2
  ) {
    pieces[0] = [...last, ...first];
    pieces.pop();
  }
  return pieces.filter((p) => p.length >= 2);
}

/**
 * Short mud roads that join the trail's pieces across the gaps (around the
 * bogs, the hill and the pads) and hook each piece to the nearest park road,
 * so the trail is part of the road map and its forks get signs. Every link
 * stops TRAIL_LINK_GAP short of the trail so no trail mud patch sits on a road.
 */
export function mudfestTrailLinks(opts: {
  /** Points along the roads that exist already. */
  roadPoints: readonly Vec2[];
  /** Every mud patch (trail, bogs, pits, the hill). */
  patches: readonly Patch[];
  /** Crop fields and other rectangles to keep off. */
  rects: readonly Rect[];
  /** True where the ground is too low (the lake). */
  low: (p: Vec2) => boolean;
}): RoadPlan[] {
  const pads = Object.values(MUDFEST_PADS);
  const blocked = (p: Vec2): boolean => {
    for (const m of opts.patches)
      if (Math.hypot(p.x - m.x, p.z - m.z) < m.radius + LINK_REACH + 0.5) return true;
    if (Math.hypot(p.x - MUDFEST_HILL.x, p.z - MUDFEST_HILL.z) < MUDFEST_HILL.radius + 4) return true;
    for (const pad of pads)
      if (Math.max(Math.abs(p.x - pad.x), Math.abs(p.z - pad.z)) < pad.half + 2) return true;
    if (Math.hypot(p.x - MUDFEST_SIGN.x, p.z - MUDFEST_SIGN.z) < 12) return true;
    if (Math.hypot(p.x - MUDFEST_BLEACHERS.x, p.z - MUDFEST_BLEACHERS.z) < 14) return true;
    if (Math.hypot(p.x - HILL_HOOK_POST.x, p.z - HILL_HOOK_POST.z) < 9) return true;
    for (const b of BUILDING_RECTS) if (inRect(p, b.rect, LINK_HALF + 1)) return true;
    for (const r of opts.rects) if (inRect(p, r, LINK_HALF + 1)) return true;
    return opts.low(p);
  };
  const clear = (a: Vec2, b: Vec2): boolean => {
    const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1.5));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (blocked({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })) return false;
    }
    return true;
  };
  /** Straight, or bent once around whatever is in the way. */
  const route = (a: Vec2, b: Vec2): Vec2[] | null => {
    if (clear(a, b)) return straight(a, b, 5);
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const nx = -(b.z - a.z) / len,
      nz = (b.x - a.x) / len;
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    for (let k = 10; k <= 110; k += 10)
      for (const side of [1, -1]) {
        const m = { x: mid.x + nx * k * side, z: mid.z + nz * k * side };
        if (clear(a, m) && clear(m, b)) return [...straight(a, m, 5), ...straight(m, b, 5).slice(1)];
      }
    return null;
  };
  /** A spot TRAIL_LINK_GAP out from a trail point, roughly the way `dir` points. */
  const offFrom = (p: Vec2, dir: number): Vec2 | null => {
    for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4])
      for (const d of [TRAIL_LINK_GAP, TRAIL_LINK_GAP + 4, TRAIL_LINK_GAP + 8]) {
        const q = { x: p.x + Math.sin(dir + turn) * d, z: p.z + Math.cos(dir + turn) * d };
        if (!blocked(q)) return q;
      }
    return null;
  };
  const plan = (id: string, points: Vec2[]): RoadPlan => ({
    id,
    half: LINK_HALF,
    kind: "mud",
    points,
  });
  const out: RoadPlan[] = [];
  const pieces = mudfestTrailPieces();
  // 1. Join each piece's end to the next piece's start, across the gap.
  pieces.forEach((piece, i) => {
    if (pieces.length < 2) return;
    const next = pieces[(i + 1) % pieces.length];
    const e = piece[piece.length - 1],
      eIn = piece[piece.length - 2];
    const s = next[0],
      sIn = next[1];
    const a = offFrom(e, Math.atan2(e.x - eIn.x, e.z - eIn.z));
    const b = offFrom(s, Math.atan2(s.x - sIn.x, s.z - sIn.z));
    if (!a || !b) return;
    const path = route(a, b);
    if (path) out.push(plan(`mudfest-trail-join-${i}`, path));
  });
  // 2. Hook each piece to the nearest park road.
  const roads = opts.roadPoints.filter((r) => !blocked(r));
  pieces.forEach((piece, i) => {
    let best: { path: Vec2[]; len: number } | null = null;
    for (let k = 1; k < piece.length - 1; k++) {
      const p = piece[k];
      const near = roads
        .map((r) => ({ r, d: Math.hypot(r.x - p.x, r.z - p.z) }))
        .filter((x) => x.d < 130)
        .sort((a, b) => a.d - b.d)
        .slice(0, 6);
      for (const { r, d } of near) {
        if (best && d >= best.len) break;
        const q = offFrom(p, Math.atan2(r.x - p.x, r.z - p.z));
        if (!q) continue;
        const path = route(r, q);
        if (!path) continue;
        let len = 0;
        for (let j = 1; j < path.length; j++)
          len += Math.hypot(path[j].x - path[j - 1].x, path[j].z - path[j - 1].z);
        if (!best || len < best.len) best = { path, len };
      }
    }
    if (best) out.push(plan(`mudfest-trail-hook-${i}`, best.path));
  });
  return out;
}
