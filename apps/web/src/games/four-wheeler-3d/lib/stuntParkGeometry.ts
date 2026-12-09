/**
 * Every ramp in Hank's Stunt Park as plain triangles (lib/stuntPark.ts has
 * where they go). The SAME arrays feed the drawn mesh and a fixed Rapier
 * trimesh collider (components/StuntPark.tsx), so what a kid sees is exactly
 * what the wheels hit. Built once and cached.
 *
 * Four shapes cover everything:
 *   - prism:  a 2D side profile pushed sideways (kickers, landings, the
 *             roll-in, the half-pipe, the spine, walls, the launch ramp)
 *   - ribbon: a strip along a path with its own left/right heights (the dirt
 *             track with its whoops, tabletops, double, step-up and berms)
 *   - lathe:  a profile spun round (the two skate bowls)
 *   - loop:   a slab that goes round a vertical circle, drifting sideways
 *             so it never runs into itself
 */
import { ShapeUtils, Vector2 } from "three";
import {
  BOWLS,
  CLIMB_WALL,
  corridorDir,
  corridorPoint,
  DIRT_TRACK,
  HALF_PIPE,
  KICKERS,
  MOUNDS,
  KICKER_SIZES,
  LAUNCH,
  LAUNCH_RAMP,
  LAUNCH_RAMP_D,
  LONG_JUMP,
  LOOP,
  MEGA,
  PARK_GROUND,
  ROCK_CRAWL,
  ROLLERS,
  SPINE,
  WALL_RIDE,
  WALL_RIDE_DECK,
  WALL_RIDE_R,
  WALL_RIDE_RUN,
  WALL_RIDE_START_Z,
} from "./stuntPark";

export type MatKey = "wood" | "concrete" | "dirt" | "metal" | "red" | "blue" | "track" | "rock" | "rut";
export type Mesh = { pos: number[]; idx: number[] };
/**
 * `driveOver`: a ramp or track you can drive onto (the Autopilot planner does
 * not treat it as a wall); otherwise it is a solid thing in the way.
 */
export type Piece = { id: string; mat: MatKey; mesh: Mesh; collide: boolean; driveOver: boolean; wheelsOnly: boolean };

/** Pieces that are solid obstacles, not ramps you drive onto. */
const BLOCKERS = /^(loop$|wallRide|climbWall|rock)/;
/**
 * Curved ramps a ride's wheels follow but its body never scrapes on. On a
 * tight concave curve a car's bumpers dip toward the surface (on the loop
 * that is more than a sports car's ground clearance), so the body would snag
 * and stop dead. These collide with everything else, just not ride bodies
 * (components/StuntPark.tsx RIDE_BODY_GROUPS).
 */
// Only the deep curves you roll into slowly. Straight ramps (kickers, the
// Long Launch, the spine) stay solid: hit fast, a wheel ray starts below a
// steep face and, with no body to catch it, the ride would pass through.
// (Not the wall-ride: its face is too steep for a downward wheel ray to
// catch, so with the body exempt a ride drove straight through it.)
const WHEELS_ONLY = /^(loop|halfPipe$|deepBowl|shallowBowl|mega-rollin)/;
/** Where a prism sits: its origin on the ground, and the way "along" points. */
export type Place = { x: number; y: number; z: number; yaw: number };

const emptyMesh = (): Mesh => ({ pos: [], idx: [] });
const vert = (m: Mesh, x: number, y: number, z: number) => {
  m.pos.push(x, y, z);
  return m.pos.length / 3 - 1;
};
const quad = (m: Mesh, a: number, b: number, c: number, d: number) => m.idx.push(a, b, c, a, c, d);

/** A local (along, up, side) point in world meters. */
export function placePoint(p: Place, a: number, u: number, s: number): [number, number, number] {
  const fx = Math.sin(p.yaw),
    fz = Math.cos(p.yaw);
  // Right of "along" (when looking along +a with +y up).
  const rx = -fz,
    rz = fx;
  return [p.x + fx * a + rx * s, p.y + u, p.z + fz * a + rz * s];
}

/**
 * A closed solid: `profile` is the side outline in (along, up) meters, any
 * winding, pushed from side -width/2 to +width/2.
 */
export function prism(profile: [number, number][], width: number, place: Place): Mesh {
  const m = emptyMesh();
  const pts = profile.map(([a, u]) => new Vector2(a, u));
  if (ShapeUtils.isClockWise(pts)) pts.reverse();
  const n = pts.length;
  const left: number[] = [],
    right: number[] = [];
  for (const p of pts) {
    left.push(vert(m, ...placePoint(place, p.x, p.y, -width / 2)));
    right.push(vert(m, ...placePoint(place, p.x, p.y, width / 2)));
  }
  for (const [a, b, c] of ShapeUtils.triangulateShape(pts, [])) {
    m.idx.push(left[a], left[b], left[c]);
    m.idx.push(right[c], right[b], right[a]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    quad(m, left[i], right[i], right[j], left[j]);
  }
  return m;
}

/** Points along a smooth curve from (a0,u0) to (a1,u1), as a circle arc bowed `bow` (+ concave-up). */
function curve(a0: number, u0: number, a1: number, u1: number, steps: number, ease: (t: number) => number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push([a0 + (a1 - a0) * t, u0 + (u1 - u0) * ease(t)]);
  }
  return out;
}
/** A kicker curve: starts flat, ends at `angle`. Height rises as a circle arc. */
export function kickerCurve(length: number, angle: number, steps = 14): [number, number][] {
  // Circle with radius r: length = r sin(angle), height = r (1 - cos(angle)).
  const r = length / Math.sin(angle);
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const th = (angle * i) / steps;
    out.push([r * Math.sin(th), r * (1 - Math.cos(th))]);
  }
  return out;
}
/** Kicker height for a kicker `length` long reaching `height` (its lip angle). */
export const kickerAngle = (length: number, height: number) => 2 * Math.atan2(height, length);

/** The side profile of a kicker: curve up, then straight down behind the lip. */
export function kickerProfile(length: number, height: number): [number, number][] {
  const c = kickerCurve(length, kickerAngle(length, height));
  return [...c, [length, 0]];
}

/** A ribbon along `path` (world x,z), with a top height per point on each side. */
export function ribbon(
  path: { x: number; z: number }[],
  half: number,
  base: number,
  heightL: (i: number) => number,
  heightR: (i: number) => number,
  closed = false,
): Mesh {
  const m = emptyMesh();
  const n = path.length;
  const cols: number[][] = [];
  for (let i = 0; i < n; i++) {
    const prev = path[closed ? (i - 1 + n) % n : Math.max(0, i - 1)],
      next = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const dx = next.x - prev.x,
      dz = next.z - prev.z,
      len = Math.hypot(dx, dz) || 1;
    // Right of travel.
    const rx = -dz / len,
      rz = dx / len;
    const p = path[i];
    cols.push([
      vert(m, p.x - rx * half, base, p.z - rz * half),
      vert(m, p.x - rx * half, base + heightL(i), p.z - rz * half),
      vert(m, p.x + rx * half, base + heightR(i), p.z + rz * half),
      vert(m, p.x + rx * half, base, p.z + rz * half),
    ]);
  }
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const a = cols[i],
      b = cols[(i + 1) % n];
    quad(m, a[1], b[1], b[2], a[2]); // top
    quad(m, a[0], b[0], b[1], a[1]); // left wall
    quad(m, a[2], b[2], b[3], a[3]); // right wall
  }
  if (!closed) {
    const a = cols[0],
      b = cols[n - 1];
    quad(m, a[0], a[1], a[2], a[3]);
    quad(m, b[3], b[2], b[1], b[0]);
  }
  return m;
}

/** A profile (radius, up) spun round a vertical axis. */
export function lathe(profile: [number, number][], cx: number, cz: number, y0: number, segments = 48): Mesh {
  const m = emptyMesh();
  const rings: number[][] = [];
  for (let s = 0; s < segments; s++) {
    const t = (s / segments) * Math.PI * 2;
    rings.push(profile.map(([r, y]) => vert(m, cx + Math.cos(t) * r, y0 + y, cz + Math.sin(t) * r)));
  }
  for (let s = 0; s < segments; s++) {
    const a = rings[s],
      b = rings[(s + 1) % segments];
    for (let i = 0; i < profile.length - 1; i++) quad(m, a[i], a[i + 1], b[i + 1], b[i]);
  }
  return m;
}

/* ----------------------------- THE LOOP -------------------------------- */

/** Thickness of the loop's slab, and how high its bottom sits above the ground. */
export const LOOP_THICK = 0.4;
export const LOOP_LIFT = 0.06;
/**
 * How far the dirt track's surface sits above the graded ground: 2 cm, so
 * rolling onto it from the dirt is never a lip (and the park's ramp material's
 * polygon offset keeps it from flickering against the ground).
 */
export const TRACK_LIFT = 0.02;
/** The loop's centre line at angle `th` (0 at the bottom, going up the far side). */
export function loopCenter(th: number): { x: number; y: number; z: number } {
  return {
    x: LOOP.x + LOOP.radius * Math.sin(th),
    y: PARK_GROUND + LOOP_LIFT + LOOP.radius * (1 - Math.cos(th)),
    z: LOOP.z - LOOP.shift / 2 + (LOOP.shift * th) / (Math.PI * 2),
  };
}
/** The loop's middle (its axle) at angle `th`. */
export const loopHub = (th: number) => ({ x: LOOP.x, y: PARK_GROUND + LOOP_LIFT + LOOP.radius, z: loopCenter(th).z });

export function loopMesh(segments = 96): Mesh {
  const m = emptyMesh();
  const W = LOOP.width / 2;
  const rows: number[][] = [];
  for (let i = 0; i <= segments; i++) {
    const th = (i / segments) * Math.PI * 2;
    const c = loopCenter(th);
    // Outward from the hub (the way the wheels press).
    const ox = Math.sin(th),
      oy = -Math.cos(th);
    const at = (r: number, s: number) => vert(m, c.x + ox * r, c.y + oy * r, c.z + s);
    rows.push([at(0, -W), at(0, W), at(LOOP_THICK, W), at(LOOP_THICK, -W)]);
  }
  for (let i = 0; i < segments; i++) {
    const a = rows[i],
      b = rows[i + 1];
    quad(m, a[0], a[1], b[1], b[0]); // driving face (inside)
    quad(m, a[3], b[3], b[2], a[2]); // outside
    quad(m, a[1], a[2], b[2], b[1]); // side
    quad(m, a[0], b[0], b[3], a[3]); // side
  }
  return m;
}

/* --------------------------- THE WALL-RIDE ------------------------------ */

/** The wall-ride's side profile (along = toward -z from its start, up): the arc, then a deck. */
export function wallRideProfile(): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 20; i++) {
    const th = (i / 20) * WALL_RIDE.angle;
    pts.push([WALL_RIDE_R * Math.sin(th), WALL_RIDE_R * (1 - Math.cos(th))]);
  }
  pts.push([WALL_RIDE_RUN + WALL_RIDE_DECK, WALL_RIDE.height], [WALL_RIDE_RUN + WALL_RIDE_DECK, 0]);
  return pts;
}

/* --------------------------- THE PIECES -------------------------------- */

const G = PARK_GROUND;
const E = Math.PI / 2; // facing east (+x)

/** The Mega Ramp's access ramp up to the tower platform (runs south from the north edge). */
export const MEGA_ACCESS = { x: -593, zFrom: -440, zTop: -486, zEnd: -504, width: 10 } as const;
export const MEGA_TOWER_TOP = 10;
export const MEGA_ROLL_IN_START = -588;

let cache: Piece[] | null = null;
/** Every piece of the park, built once. */
export function stuntParkPieces(): Piece[] {
  if (cache) return cache;
  const out: Piece[] = [];
  const add = (id: string, mat: MatKey, mesh: Mesh, collide = true) =>
    out.push({ id, mat, mesh, collide, driveOver: !BLOCKERS.test(id), wheelsOnly: WHEELS_ONLY.test(id) });

  // MEGA RAMP: access ramp + platform (along -z), roll-in (east), kicker, landing.
  const acc = MEGA_ACCESS;
  add(
    "mega-access",
    "wood",
    prism(
      [
        [0, 0],
        [acc.zFrom - acc.zTop, MEGA_TOWER_TOP],
        [acc.zFrom - acc.zEnd, MEGA_TOWER_TOP],
        [acc.zFrom - acc.zEnd, 0],
      ],
      acc.width,
      { x: acc.x, y: G, z: acc.zFrom, yaw: Math.PI },
    ),
  );
  const rollLen = MEGA.rollInEndX - MEGA_ROLL_IN_START;
  add(
    "mega-rollin",
    "wood",
    prism(
      [
        // An S-curve: flat off the platform, steep in the middle, flat at the bottom.
        ...curve(0, MEGA_TOWER_TOP, rollLen, 0, 24, (t) => t * t * (3 - 2 * t)).map(([a, u]) => [a, u] as [number, number]),
        [rollLen + 1, 0],
        [rollLen + 1, -0.2],
        [0, -0.2],
      ],
      MEGA.halfWidth * 2,
      { x: MEGA_ROLL_IN_START, y: G, z: MEGA.z, yaw: E },
    ),
  );
  const kickLen = MEGA.kickerLipX - MEGA.kickerStartX;
  add("mega-kicker", "wood", prism(kickerProfile(kickLen, MEGA.kickerLip), MEGA.halfWidth * 2, { x: MEGA.kickerStartX, y: G, z: MEGA.z, yaw: E }));
  const landLen = MEGA.landingEndX - MEGA.landingTopX;
  add(
    "mega-landing",
    "wood",
    prism(
      [
        [-1.5, 0],
        [-1.5, MEGA.landingTop],
        [0, MEGA.landingTop],
        ...curve(0, MEGA.landingTop, landLen, 0, 16, (t) => t * t * (3 - 2 * t)).slice(1),
      ],
      MEGA.halfWidth * 2,
      { x: MEGA.landingTopX, y: G, z: MEGA.z, yaw: E },
    ),
  );

  // THE LOOP, with short lead-in and lead-out plates.
  add("loop", "red", loopMesh());
  for (const [id, th, dir] of [["loop-in", 0, -1], ["loop-out", Math.PI * 2, 1]] as const) {
    const c = loopCenter(th);
    add(
      id,
      "red",
      prism(
        [
          [0, LOOP_LIFT],
          [dir * 3, 0],
          [0, 0],
        ],
        LOOP.width,
        { x: c.x, y: G, z: c.z, yaw: E },
      ),
    );
  }

  // HALF-PIPE: a U across x, running along z.
  const hp = HALF_PIPE,
    H = hp.radius + 0.6;
  const quarter = (side: 1 | -1): [number, number][] => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 14; i++) {
      const th = (i / 14) * (Math.PI / 2);
      // From the flat bottom (th=0) up to vertical (th=90°).
      pts.push([side * (hp.flat / 2 + hp.radius * Math.sin(th)), hp.radius * (1 - Math.cos(th))]);
    }
    pts.push([side * (hp.flat / 2 + hp.radius), H]);
    return pts;
  };
  const edge = hp.flat / 2 + hp.radius + hp.deck;
  const right = quarter(1),
    leftSide = quarter(-1).reverse();
  add(
    "halfPipe",
    "concrete",
    prism(
      // Sloped outsides (not sheer walls): ride up onto either deck and drop in.
      [[-edge - hp.slope, 0], [-edge, H], ...leftSide.map(([a, u]) => [a, u] as [number, number]), ...right, [edge, H], [edge + hp.slope, 0]].filter(
        (p, i, arr) => i === 0 || p[0] !== arr[i - 1][0] || p[1] !== arr[i - 1][1],
      ) as [number, number][],
      hp.length,
      // "along" is x here (yaw east); the pipe's length runs across (z).
      { x: hp.x, y: G, z: hp.z, yaw: E },
    ),
  );
  // Ramps up onto each deck at the north end (so you can drop in from the top).
  for (const side of [-1, 1] as const)
    add(
      `halfPipe-deckRamp${side}`,
      "concrete",
      prism(
        [
          [0, 0],
          [10, H],
          [10, 0],
        ],
        hp.deck,
        { x: hp.x + side * (edge - hp.deck / 2), y: G, z: hp.z + hp.length / 2 + 10, yaw: Math.PI },
      ),
    );

  // THE BOWLS: a bowl dug into a round mound with a deck on top.
  for (const b of BOWLS) {
    const prof: [number, number][] = [];
    const flatR = b.radius * 0.35,
      wallR = b.radius - flatR;
    prof.push([0, 0.02], [flatR, 0.02]);
    for (let i = 1; i <= 12; i++) {
      const t = i / 12;
      // A smooth transition: flat, then curving up to near-vertical at the coping.
      prof.push([flatR + wallR * Math.sin((t * Math.PI) / 2), 0.02 + b.depth * (1 - Math.cos((t * Math.PI) / 2))]);
    }
    prof.push([b.radius + b.deck, b.depth]);
    const slope = b.depth / Math.tan((28 * Math.PI) / 180);
    prof.push([b.radius + b.deck + slope, 0]);
    add(b.id, "concrete", lathe(prof, b.x, b.z, G));
  }

  // THE DIRT TRACK: an oval; whoops on the north straight, a tabletop, a double
  // and a step-up on the south straight, banked berms at both ends.
  const dt = DIRT_TRACK;
  const path: { x: number; z: number; kind: string; s: number }[] = [];
  const stepLen = 1;
  const straight = dt.halfLength * 2;
  // South straight west->east, east berm, north straight east->west, west berm.
  for (let s = 0; s < straight; s += stepLen) path.push({ x: dt.x - dt.halfLength + s, z: dt.z - dt.halfWidth, kind: "south", s });
  for (let a = 0; a < Math.PI; a += stepLen / dt.halfWidth)
    path.push({ x: dt.x + dt.halfLength + Math.sin(a) * dt.halfWidth, z: dt.z - Math.cos(a) * dt.halfWidth, kind: "eastBerm", s: a });
  for (let s = 0; s < straight; s += stepLen) path.push({ x: dt.x + dt.halfLength - s, z: dt.z + dt.halfWidth, kind: "north", s });
  for (let a = 0; a < Math.PI; a += stepLen / dt.halfWidth)
    path.push({ x: dt.x - dt.halfLength - Math.sin(a) * dt.halfWidth, z: dt.z + Math.cos(a) * dt.halfWidth, kind: "westBerm", s: a });
  const trackH = (i: number, outer: boolean) => {
    const p = path[i];
    if (p.kind === "south") return dirtSouthHeight(p.s);
    if (p.kind === "north") return dirtNorthHeight(p.s);
    // Berms: the outside edge banked up.
    const bank = Math.sin(p.s) * 1.8;
    return TRACK_LIFT + (outer ? bank : 0);
  };
  // Path goes counter-clockwise seen from above; "right" of travel is the outside.
  add("dirtTrack", "dirt", ribbon(path, dt.width / 2, G, (i) => trackH(i, false), (i) => trackH(i, true), true));
  // Two worn tire ruts along the racing line (drawn only, never collide).
  for (const off of [-1.3, 1.1]) {
    const n = path.length;
    const line = path.map((p, i) => {
      const a = path[(i - 1 + n) % n],
        b = path[(i + 1) % n];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return { x: p.x - ((b.z - a.z) / len) * off, z: p.z + ((b.x - a.x) / len) * off };
    });
    // The track top across its width, at this offset (berms bank outward).
    const t = (off + dt.width / 2) / dt.width;
    const h = (i: number) => trackH(i, false) * (1 - t) + trackH(i, true) * t + 0.03;
    add(`dirtTrack-rut${off}`, "rut", ribbon(line, 0.22, G, h, h, true), false);
  }

  // KICKERS, ROLLERS, the long-jump kicker.
  for (const k of KICKERS) {
    const s = KICKER_SIZES[k.size];
    add(k.id, "wood", prism(kickerProfile(s.length, s.height), s.half * 2, { x: k.x, y: G, z: k.z, yaw: k.yaw }));
  }
  {
    const s = KICKER_SIZES[LONG_JUMP.kicker];
    add("longJump-kicker", "wood", prism(kickerProfile(s.length, s.height), s.half * 2, { x: LONG_JUMP.x, y: G, z: LONG_JUMP.z, yaw: -E }));
  }
  ROLLERS.forEach((r, i) =>
    add(
      `roller${i}`,
      "dirt",
      prism(
        curve(0, 0, r.length, 0, 12, () => 0).map(([a], j, arr) => [a, r.height * Math.sin((Math.PI * j) / (arr.length - 1))] as [number, number]),
        r.half * 2,
        { x: r.x, y: G, z: r.z, yaw: r.yaw + E },
      ),
    ),
  );

  // DIRT MOUNDS: smooth domes to pop off.
  for (const m of MOUNDS) {
    const prof: [number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      // Its 2 cm lift tapers to nothing at the rim: no lip to roll over.
      prof.push([m.r * t, m.h * Math.cos((t * Math.PI) / 2) ** 2 + 0.02 * (1 - t)]);
    }
    add(m.id, "dirt", lathe(prof, m.x, m.z, G, 32));
  }

  // WALL-RIDE: a quarter-pipe along x, curving up from the flat to 70°.
  add("wallRide", "blue", prism(wallRideProfile(), WALL_RIDE.length, { x: WALL_RIDE.x, y: G, z: WALL_RIDE_START_Z, yaw: Math.PI }));

  // SPINE: two kickers back to back, along z.
  {
    const s = SPINE;
    const up = kickerCurve(s.length / 2, kickerAngle(s.length / 2, s.height));
    const pts: [number, number][] = [...up, ...up.slice(0, -1).reverse().map(([a, u]) => [s.length - a, u] as [number, number])];
    add("spine", "wood", prism(pts, s.half * 2, { x: s.x, y: G, z: s.z + s.length / 2, yaw: Math.PI }));
  }

  // CLIMB WALL with its top platform, facing west, and a gentler way down east.
  {
    const c = CLIMB_WALL;
    const run = c.height / Math.tan(c.angle);
    add(
      "climbWall",
      "red",
      prism(
        [
          [0, 0],
          [run, c.height],
          [run + c.platform, c.height],
          [run + c.platform + c.height * 1.4, 0],
        ],
        c.width,
        { x: c.x - run - c.platform / 2, y: G, z: c.z, yaw: E },
      ),
    );
  }

  // THE LONG LAUNCH ramp.
  {
    const dir = corridorDir(LAUNCH);
    const at = corridorPoint(LAUNCH, LAUNCH_RAMP_D);
    const prof = kickerCurve(LAUNCH_RAMP.length, LAUNCH_RAMP.angle, 36);
    const lip = prof[prof.length - 1];
    add(
      "launchRamp",
      "red",
      prism([...prof, [lip[0] + 1.5, lip[1]], [lip[0] + 1.5, 0]], LAUNCH_RAMP.half * 2, { x: at.x, y: G, z: at.z, yaw: Math.atan2(dir.x, dir.z) }),
    );
  }

  // THE ROCK CRAWL: a jumble of low lumpy rocks.
  {
    let seed = 11;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 14; i++) {
      const cx = ROCK_CRAWL.x + (rand() * 2 - 1) * (ROCK_CRAWL.halfX - 1.2),
        cz = ROCK_CRAWL.z + (rand() * 2 - 1) * (ROCK_CRAWL.halfZ - 1),
        r = 0.7 + rand() * 0.8,
        h = 0.35 + rand() * 0.7;
      add(`rock${i}`, "rock", rock(cx, cz, r, h, rand));
    }
  }

  cache = out;
  return out;
}

/** A lumpy rock: a squashed, wobbly dome (closed at the ground). */
function rock(cx: number, cz: number, r: number, h: number, rand: () => number): Mesh {
  const m = emptyMesh();
  const seg = 9;
  const wobble = Array.from({ length: seg }, () => 0.75 + rand() * 0.45);
  const top = vert(m, cx, G + h, cz);
  const ring: number[] = [],
    base: number[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2,
      w = wobble[i] * r;
    ring.push(vert(m, cx + Math.cos(a) * w * 0.8, G + h * 0.6, cz + Math.sin(a) * w * 0.8));
    base.push(vert(m, cx + Math.cos(a) * w, G - 0.05, cz + Math.sin(a) * w));
  }
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    m.idx.push(top, ring[j], ring[i]);
    quad(m, ring[i], ring[j], base[j], base[i]);
  }
  return m;
}

/* ------------------- the dirt track's straights ------------------------ */

/** Height of the south straight (west to east) at `s` meters: tabletop, double, step-up. */
export function dirtSouthHeight(s: number): number {
  const bump = (from: number, up: number, top: number, down: number, h: number) => {
    if (s < from || s > from + up + top + down) return 0;
    if (s < from + up) return h * ((s - from) / up);
    if (s < from + up + top) return h;
    return h * (1 - (s - from - up - top) / down);
  };
  // A tabletop, a double (two kickers with a gap), and a step-up. The
  // double's landing has a sloped back (no wall): too slow to clear the gap,
  // you just roll up and over it.
  return (
    TRACK_LIFT +
    Math.max(
      bump(6, 4, 5, 4, 1.6),
      bump(24, 4, 0.01, 0.4, 1.4),
      bump(33, 3, 0.5, 3.5, 1.4),
      bump(46, 3, 0.01, 0.01, 1.0),
      s >= 49 && s < 52 ? 1.0 : 0,
      bump(49.02, 0.01, 2.98, 3, 1.0),
    )
  );
}
/** Height of the north straight (east to west) at `s` meters: the whoops. */
export function dirtNorthHeight(s: number): number {
  if (s < 8 || s > 50) return TRACK_LIFT;
  return TRACK_LIFT + 0.55 * (0.5 - 0.5 * Math.cos(((s - 8) / 6) * Math.PI * 2));
}

/* --------------------------- helpers ----------------------------------- */

/** Highest surface of a piece straight above (x, z), by casting down onto its triangles. */
export function meshHeightAt(mesh: Mesh, x: number, z: number): number | null {
  let best: number | null = null;
  const p = mesh.pos;
  for (let i = 0; i < mesh.idx.length; i += 3) {
    const a = mesh.idx[i] * 3,
      b = mesh.idx[i + 1] * 3,
      c = mesh.idx[i + 2] * 3;
    const x1 = p[a],
      z1 = p[a + 2],
      x2 = p[b],
      z2 = p[b + 2],
      x3 = p[c],
      z3 = p[c + 2];
    const d = (z2 - z3) * (x1 - x3) + (x3 - x2) * (z1 - z3);
    if (Math.abs(d) < 1e-9) continue;
    const l1 = ((z2 - z3) * (x - x3) + (x3 - x2) * (z - z3)) / d,
      l2 = ((z3 - z1) * (x - x3) + (x1 - x3) * (z - z3)) / d,
      l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
    const y = l1 * p[a + 1] + l2 * p[b + 1] + l3 * p[c + 1];
    if (best === null || y > best) best = y;
  }
  return best;
}

/** One piece by id. */
export const pieceById = (id: string) => stuntParkPieces().find((p) => p.id === id);
