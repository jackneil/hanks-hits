/**
 * HANK'S STUNT PARK (design/games/four-wheeler-3d-stunt-park.md).
 *
 * Hank: "make there be more area by all of it... that area should just be the
 * stunt area, and add tons of cool ramps and all kinds of stunts, for all the
 * cars and bikes and stuff", "a little bit smaller than the city", "put stunts
 * all around the area".
 *
 * A fenced, level park grown out of the Tesla stunt half circle (which stays
 * on the north edge with its row of parked Teslas). Every feature is placed
 * here in plain world meters, so the terrain, the 3D park, the colliders, the
 * GPS, the autopilot and the tests all read one layout.
 *
 * World axes: +x east, +z south is NEGATIVE z here (the park runs from
 * z = -435 on the north edge to z = -615 on the south edge).
 */
import { STUNT_GROUND } from "./stuntRamp";

/** The town (hub + its street grid apron), as lib/noSignAreas.ts draws it. */
export const CITY_BOUNDS = { minX: -550, maxX: -325, minZ: -140, maxZ: 44 } as const;
/**
 * The park. Hank asked for "a little bit smaller than the city"; laid out at
 * that size the run-ups and landings were too cramped to be safe, so (with
 * the coordinator's OK) it is about 1.3x the city's area: 260 x 205 m.
 */
export const PARK = { minX: -600, maxX: -340, minZ: -640, maxZ: -435 } as const;
/** One level for the whole park (the Tesla stunt field's own height). */
export const PARK_GROUND = STUNT_GROUND;
/** How far the level ground blends back into the hills past the fence. */
export const PARK_SKIRT = 16;
export const PARK_CENTER = { x: (PARK.minX + PARK.maxX) / 2, z: (PARK.minZ + PARK.maxZ) / 2 } as const;
/** Hank: "Clear away all the trees" (the park + a wide open band round it). */
export const CLEAR_BAND = 135;
/** Each long corridor is cleared this far either side. */
export const CORRIDOR_CLEAR = 40;

export const rectArea = (r: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
  (r.maxX - r.minX) * (r.maxZ - r.minZ);

/** The gate on the east fence, where the road from the ring arrives. */
export const PARK_GATE = { x: PARK.maxX, z: -560 } as const;
/** Where the GPS drops you: just inside the gate, facing in (west). */
export const PARK_ENTRY = { x: PARK.maxX - 8, z: PARK_GATE.z, heading: -Math.PI / 2 } as const;
/** The end of the road from the ring road (just outside the gate). */
export const PARK_ROAD_END = { x: PARK.maxX + 10, z: PARK_GATE.z } as const;

/** The open lanes through the south fence: to the Speed Strip and to the Long Launch. */
export const SOUTH_LANES = [
  { id: "speedStrip", from: -518, to: -502 },
  { id: "launch", from: -458, to: -442 },
] as const;
/** Gaps in the fence (world x on north/south edges, world z on east/west edges). */
export const FENCE_GAPS = {
  east: [{ from: -572, to: -548 }],
  west: [{ from: -530, to: -510 }],
  south: [
    { from: -520, to: -500 },
    { from: -460, to: -440 },
  ],
  north: [{ from: -585, to: -560 }],
};

export const inPark = (x: number, z: number, margin = 0) =>
  x >= PARK.minX - margin && x <= PARK.maxX + margin && z >= PARK.minZ - margin && z <= PARK.maxZ + margin;
/** Distance from a point to the park rectangle (0 inside). */
export function distanceToPark(x: number, z: number): number {
  return Math.hypot(Math.max(PARK.minX - x, x - PARK.maxX, 0), Math.max(PARK.minZ - z, z - PARK.maxZ, 0));
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

/** A straight corridor that starts at the park's south edge. */
export type Corridor = { x: number; z: number; yaw: number; length: number; half: number };
export const corridorDir = (c: Pick<Corridor, "yaw">) => ({ x: Math.sin(c.yaw), z: Math.cos(c.yaw) });
/** World point `d` meters along a corridor and `o` meters to its right. */
export function corridorPoint(c: Corridor, d: number, o = 0): { x: number; z: number } {
  const f = corridorDir(c);
  return { x: c.x + f.x * d - f.z * o, z: c.z + f.z * d + f.x * o };
}
/** Along / across a corridor, for a world point. */
export function corridorLocal(c: Corridor, x: number, z: number): { d: number; o: number } {
  const f = corridorDir(c);
  const dx = x - c.x,
    dz = z - c.z;
  return { d: dx * f.x + dz * f.z, o: -dx * f.z + dz * f.x };
}

/**
 * THE LONG LAUNCH: a 350 m paved run-up with two boost pads, the launch ramp,
 * then a 400 m landing field with a marker every 25 m.
 */
export const LAUNCH: Corridor = { x: -450, z: PARK.minZ + 3, yaw: (200 * Math.PI) / 180, length: 800, half: 16 };
export const LAUNCH_RAMP_D = 350;
/** The ramp: length along the run, lip height and the angle it throws you at. */
/**
 * A long, gentle curve (40 m, 28° at the lip, about 10 m tall): at top speed
 * a short ramp is a wall. Radius = length / sin(angle).
 */
const LAUNCH_ANGLE = (28 * Math.PI) / 180;
export const LAUNCH_RAMP = {
  length: 40,
  angle: LAUNCH_ANGLE,
  height: (40 / Math.sin(LAUNCH_ANGLE)) * (1 - Math.cos(LAUNCH_ANGLE)),
  half: 6,
} as const;
export const LAUNCH_LIP_D = LAUNCH_RAMP_D + LAUNCH_RAMP.length;
/** The ramp holds a ride to this speed at the lip so nobody flies out of the field. */
export const LAUNCH_MAX_SPEED = 60;
/**
 * The last stretch of the landing field is soft gravel that slows any ride
 * rolling on toward the end (m along the run), so nobody rolls off it.
 */
export const LAUNCH_CATCH_D = 740;
export const LAUNCH_CATCH_DECEL = 30;
/** Gravel slowing (m/s²) for a ride at this point going this fast along the run. */
export function launchCatchDecel(x: number, z: number, along: number): number {
  if (along <= 4) return 0;
  const l = corridorLocal(LAUNCH, x, z);
  return Math.abs(l.o) <= LAUNCH.half + 4 && l.d >= LAUNCH_CATCH_D && l.d <= LAUNCH.length + 40 ? LAUNCH_CATCH_DECEL : 0;
}
/** Distance markers past the lip, every 25 m. */
export const LAUNCH_MARKERS = Array.from({ length: 16 }, (_, i) => (i + 1) * 25);
/** The two glowing boost pads on the run-up (meters along the run). */
export const BOOST_PADS = [
  { d: 150, half: 4.5, length: 7 },
  { d: 270, half: 4.5, length: 7 },
] as const;
/** A boost pad's push and the most it will ever add up to (m/s). */
export const BOOST_KICK = 14;
export const BOOST_CAP = LAUNCH_MAX_SPEED;

/**
 * How much the ground levels to PARK_GROUND here, 0 to 1 (lib/terrain.ts):
 * the park rectangle and the Long Launch corridor, blended out over a skirt.
 */
export function parkLevel(x: number, z: number): number {
  const out = distanceToPark(x, z);
  let t = out >= PARK_SKIRT ? 0 : 1 - smooth(out / PARK_SKIRT);
  if (t < 1) {
    const l = corridorLocal(LAUNCH, x, z);
    const off = Math.max(Math.abs(l.o) - LAUNCH.half, -l.d, l.d - LAUNCH.length, 0);
    if (off < PARK_SKIRT) t = Math.max(t, 1 - smooth(off / PARK_SKIRT));
  }
  return t;
}

/**
 * The dirt hills (Monster Truck Zone mounds and the big hill), added on top of
 * the level park by lib/terrain.ts. Smooth, wide bumps only: the terrain is a
 * 4 m grid, so anything sharp is built as a ramp mesh instead.
 */
export const DIRT_HILLS = [
  // The big dirt hill to climb.
  { x: -368, z: -622, r: 13, h: 6.5 },
  // Mounds round the junk-car rows.
  { x: -396, z: -612, r: 5, h: 1.5 },
  { x: -436, z: -626, r: 5, h: 1.4 },
] as const;

/** Extra height from the dirt hills (0 off them). */
export function parkHills(x: number, z: number): number {
  let h = 0;
  for (const hill of DIRT_HILLS) {
    const d = Math.hypot(x - hill.x, z - hill.z);
    if (d < hill.r) h = Math.max(h, hill.h * smooth(clamp01(1 - d / hill.r)));
  }
  return h;
}

/* ------------------------------------------------------------------------ */
/* The features. Each has a footprint (a box on the ground, for the overlap  */
/* tests, the autopilot and the "stunts everywhere" check).                  */
/* ------------------------------------------------------------------------ */

export type Footprint = { id: string; x: number; z: number; halfX: number; halfZ: number; solid: boolean };

/** THE MEGA RAMP: a tower (reached by a long access ramp), roll-in east, kicker, a gap of buses, a long landing. */
export const MEGA = {
  z: -497,
  halfWidth: 7,
  /** The roll-in slope starts at the tower platform and ends here. */
  rollInEndX: -572,
  kickerStartX: -571,
  kickerLipX: -559,
  kickerLip: 3.5,
  /** The row of buses and trucks across the gap (centers along x). */
  busXs: [-554, -551, -548, -545, -542, -539] as const,
  landingTopX: -535,
  landingTop: 4.2,
  landingEndX: -509,
} as const;
export const MEGA_BUS = { length: 11, width: 2.5, height: 3.2 } as const;
/**
 * The Mega Ramp's kicker holds a ride between these speeds (m/s): fast enough
 * to clear every bus, never so fast it flies past the landing.
 */
export const MEGA_LIP_SPEED = { min: 17, max: 19 } as const;

/** THE LOOP: a full vertical loop, run west to east, drifting sideways so it never crosses itself. */
export const LOOP = { x: -440, z: -528, radius: 9, width: 5, shift: 6, entryLength: 30 } as const;
/** The least speed the loop's grip assist holds a ride on with (m/s, at the entry). */
export const LOOP_MIN_SPEED = 13;
/** The loop's entry holds a ride to this speed, so the bottom never squashes it (m/s, about 42 mph). */
export const LOOP_MAX_ENTRY = 19;

/** THE HALF-PIPE: runs north-south on the east side. */
export const HALF_PIPE = { x: -362, z: -507, length: 46, flat: 8, radius: 5, deck: 2.5, slope: 10 } as const;
/** THE BOWLS: a deep one and a shallow one. */
export const BOWLS = [
  { id: "deepBowl", x: -578, z: -562, radius: 9, depth: 4, deck: 2 },
  { id: "shallowBowl", x: -541, z: -562, radius: 8, depth: 2.2, deck: 2 },
] as const;
/** How far a bowl's outside slope reaches past its deck. */
export const bowlReach = (b: { radius: number; depth: number; deck: number }) => b.radius + b.deck + b.depth / Math.tan((28 * Math.PI) / 180);

/** THE DIRT BIKE TRACK: an oval of dirt with features on both straights. */
export const DIRT_TRACK = { x: -555, z: -615, halfLength: 29, halfWidth: 11, width: 7 } as const;
const DIRT_TRACK_TIRE_R = DIRT_TRACK.halfWidth + DIRT_TRACK.width / 2 + 0.45;

/** THE MONSTER TRUCK ZONE. */
export const MONSTER_ZONE = { minX: -432, maxX: -344, minZ: -637, maxZ: -594 } as const;
/** Crushable junk cars: two rows, our own boxy cartoon cars. */
export const JUNK_CARS = [
  ...[-426, -420, -414, -408, -402].map((x, i) => ({ id: `junk-a${i}`, x, z: -602, heading: Math.PI / 2 })),
  ...[-426, -420, -414, -408, -402].map((x, i) => ({ id: `junk-b${i}`, x, z: -612, heading: Math.PI / 2 })),
] as const;
export const JUNK_CAR = { length: 4.2, width: 1.9, height: 1.4, crushedHeight: 0.35 } as const;
/** How long a squashed car stays flat before it pops back (seconds). */
export const CRUSH_RESET = 25;
export const ROCK_CRAWL = { x: -412, z: -629, halfX: 9, halfZ: 4 } as const;
export const TIRE_STACKS = [
  { x: -429, z: -634, stack: 4 },
  { x: -348, z: -598, stack: 5 },
  { x: -390, z: -634, stack: 3 },
] as const;
// Off the end of the junk-car lanes (z -602 and -612), so a crushing run rolls on.
export const LOG_PILE = { x: -386, z: -622, length: 8, rows: 3 } as const;
/** The climb wall: a steep ramp up to a platform, facing west. */
export const CLIMB_WALL = { x: -362, z: -601, width: 7, height: 6, angle: (55 * Math.PI) / 180, platform: 5 } as const;

/** Extras. A kicker's yaw is the way you drive up it (0 = +z, PI/2 = +x east). */
export const KICKERS = [
  { id: "kickS", x: -565, z: -525, size: "small" as const, yaw: Math.PI / 2 },
  { id: "kickM", x: -520, z: -522, size: "medium" as const, yaw: Math.PI / 2 },
  { id: "kickL", x: -415, z: -505, size: "large" as const, yaw: Math.PI / 2 },
  // Little kickers sprinkled round so there is always something to hit.
  { id: "kickS2", x: -575, z: -455, size: "small" as const, yaw: Math.PI },
  { id: "kickS3", x: -480, z: -600, size: "small" as const, yaw: Math.PI / 2 },
  { id: "kickM2", x: -485, z: -625, size: "medium" as const, yaw: -Math.PI / 2 },
  { id: "kickS4", x: -505, z: -560, size: "small" as const, yaw: 0 },
  { id: "kickS5", x: -395, z: -530, size: "small" as const, yaw: Math.PI },
  // Fillers for the open dirt between the big features (Hank: "stunts all around").
  { id: "kickS6", x: -582, z: -470, size: "small" as const, yaw: Math.PI / 2 },
  { id: "kickS7", x: -452, z: -568, size: "small" as const, yaw: Math.PI / 2 },
  { id: "kickS8", x: -455, z: -592, size: "small" as const, yaw: -Math.PI / 2 },
] as const;
export const KICKER_SIZES = {
  small: { length: 4, height: 1.2, half: 2.5 },
  medium: { length: 6, height: 2.2, half: 3 },
  large: { length: 9, height: 3.6, half: 3.5 },
} as const;
/** Rollers: little humps to pump over. */
export const ROLLERS = [
  { x: -560, z: -540, half: 4, height: 0.8, length: 6, yaw: Math.PI / 2 },
  { x: -470, z: -480, half: 4, height: 0.7, length: 5, yaw: Math.PI / 2 },
  { x: -360, z: -560, half: 4, height: 0.7, length: 5, yaw: -Math.PI / 2 },
  { x: -470, z: -625, half: 4, height: 0.8, length: 6, yaw: 0 },
  // A rhythm section of rollers between the Tesla field and the Mega Ramp.
  { x: -510, z: -479, half: 4, height: 0.7, length: 5, yaw: Math.PI / 2 },
  { x: -499, z: -479, half: 4, height: 0.7, length: 5, yaw: Math.PI / 2 },
  { x: -488, z: -479, half: 4, height: 0.7, length: 5, yaw: Math.PI / 2 },
] as const;
/** Round dirt mounds to pop off, in the open patches. */
export const MOUNDS = [
  { id: "mound0", x: -425, z: -560, r: 5, h: 1.2 },
  { id: "mound1", x: -372, z: -580, r: 5, h: 1.3 },
  { id: "mound2", x: -498, z: -590, r: 4.5, h: 1.1 },
  { id: "mound3", x: -425, z: -480, r: 4, h: 1 },
] as const;

/* ---------------------- atmosphere (drawn, solid) ----------------------- */

/**
 * The grandstand facing the Mega Ramp's bus jump: rows rise to the north.
 * (West of the Tesla half circle's field, which keeps the north strip.)
 */
export const BLEACHERS = { x: -548, z: -474, length: 30, depth: 8, rows: 7 } as const;
/** The announcer booth up on stilts beside the grandstand. */
export const BOOTH = { x: -522, z: -479, size: 4, stilts: 3 } as const;
/** The pit area: tents and trailers, in the north-east corner beside the half-pipe. */
export const PIT = { x: -361, z: -454.5, halfX: 19.5, halfZ: 17 } as const;
/** Light towers round the park. */
export const LIGHT_TOWERS = [
  { x: -537, z: -445 },
  { x: -460, z: -479 },
  { x: -396, z: -479 },
  { x: -596, z: -636 },
  { x: -470, z: -637 },
  { x: -343, z: -585 },
] as const;
/** Stairs down the Mega Ramp tower's south side (for walking up to watch). */
export const MEGA_STAIRS = { x: -595.5, zFrom: -505.5, zTo: -517, width: 3 } as const;
/** The tyre wall holding up the dirt track's berms: its distance from each berm's middle. */
export const BERM_TIRE_RADIUS = DIRT_TRACK_TIRE_R;
/** The wall-ride: a long wall leaning back, running along x. */
export const WALL_RIDE = { x: -480, z: -548, length: 40, height: 4.5, angle: (70 * Math.PI) / 180 } as const;
/**
 * The wall-ride is a quarter-pipe: a circle-arc curve from the flat up to
 * 70°, so a ride's wheel rays always meet the surface on the way up (a sheer
 * wall they could never climb). It starts at WALL_RIDE_START_Z and rises
 * toward -z (south), with a flat deck on top; you ride it along x.
 */
export const WALL_RIDE_R = WALL_RIDE.height / (1 - Math.cos(WALL_RIDE.angle));
export const WALL_RIDE_RUN = WALL_RIDE_R * Math.sin(WALL_RIDE.angle);
export const WALL_RIDE_START_Z = WALL_RIDE.z - 1.5;
export const WALL_RIDE_DECK = 0.8;
/** The wall-ride's grip assist holds a ride on above this speed along it (m/s). */
export const WALL_MIN_SPEED = 12;
/** The spine: two ramps back to back with a sharp ridge, along z. */
export const SPINE = { x: -395, z: -558, length: 12, height: 3, half: 5 } as const;
/** The long jump: a kicker heading east, markers every 5 m from 10 to 40 m. */
export const LONG_JUMP = { x: -472, z: -578, kicker: "medium" as const, markers: [10, 15, 20, 25, 30, 35, 40] } as const;
/** A stack of junk cars to jump over (3 high, not crushable), just past kickM. */
export const CAR_STACK = { x: -503, z: -522, count: 3 } as const;

/** Where every feature sits (for the overlap tests and the autopilot). */
export function parkFootprints(): Footprint[] {
  const k = (id: string, x: number, z: number, size: keyof typeof KICKER_SIZES, yaw: number): Footprint => {
    const s = KICKER_SIZES[size];
    const along = Math.abs(Math.sin(yaw)) > 0.5;
    const cx = x + Math.sin(yaw) * (s.length / 2),
      cz = z + Math.cos(yaw) * (s.length / 2);
    return { id, x: cx, z: cz, halfX: along ? s.length / 2 : s.half, halfZ: along ? s.half : s.length / 2, solid: false };
  };
  return [
    { id: "megaAccess", x: -593, z: -472, halfX: 5, halfZ: 33, solid: false },
    { id: "mega", x: (-588 + MEGA.landingEndX) / 2, z: MEGA.z, halfX: (MEGA.landingEndX + 588) / 2, halfZ: MEGA.halfWidth, solid: false },
    { id: "loop", x: LOOP.x, z: LOOP.z, halfX: LOOP.radius + 1, halfZ: (LOOP.shift + LOOP.width) / 2 + 0.5, solid: true },
    { id: "halfPipe", x: HALF_PIPE.x, z: HALF_PIPE.z + 5, halfX: HALF_PIPE.flat / 2 + HALF_PIPE.radius + HALF_PIPE.deck + HALF_PIPE.slope, halfZ: HALF_PIPE.length / 2 + 5, solid: false },
    ...BOWLS.map((b) => ({ id: b.id, x: b.x, z: b.z, halfX: bowlReach(b), halfZ: bowlReach(b), solid: false })),
    { id: "dirtTrack", x: DIRT_TRACK.x, z: DIRT_TRACK.z, halfX: DIRT_TRACK.halfLength + DIRT_TRACK_TIRE_R + 0.5, halfZ: DIRT_TRACK_TIRE_R + 0.5, solid: false },
    { id: "monsterZone", x: (MONSTER_ZONE.minX + MONSTER_ZONE.maxX) / 2, z: (MONSTER_ZONE.minZ + MONSTER_ZONE.maxZ) / 2, halfX: (MONSTER_ZONE.maxX - MONSTER_ZONE.minX) / 2, halfZ: (MONSTER_ZONE.maxZ - MONSTER_ZONE.minZ) / 2, solid: false },
    {
      id: "wallRide",
      x: WALL_RIDE.x,
      z: WALL_RIDE_START_Z - (WALL_RIDE_RUN + WALL_RIDE_DECK) / 2 + 0.5,
      halfX: WALL_RIDE.length / 2,
      halfZ: (WALL_RIDE_RUN + WALL_RIDE_DECK) / 2 + 1,
      solid: true,
    },
    { id: "spine", x: SPINE.x, z: SPINE.z, halfX: SPINE.half, halfZ: SPINE.length / 2 + 0.5, solid: false },
    { id: "longJump", x: LONG_JUMP.x + 22, z: LONG_JUMP.z, halfX: 22, halfZ: 3.5, solid: false },
    { id: "carStack", x: CAR_STACK.x, z: CAR_STACK.z, halfX: 2.5, halfZ: 1.5, solid: true },
    ...KICKERS.filter((x) => x.id !== "kickM").map((x) => k(x.id, x.x, x.z, x.size, x.yaw)),
    ...ROLLERS.map((r, i) => k(`roller${i}`, r.x, r.z, "small", r.yaw)),
    ...MOUNDS.map((m) => ({ id: m.id, x: m.x, z: m.z, halfX: m.r, halfZ: m.r, solid: false })),
    // The stand plus the hay-bale barrier along its front.
    { id: "bleachers", x: BLEACHERS.x, z: BLEACHERS.z - 1, halfX: BLEACHERS.length / 2 + 0.5, halfZ: BLEACHERS.depth / 2 + 1.5, solid: true },
    { id: "booth", x: BOOTH.x, z: BOOTH.z, halfX: BOOTH.size / 2 + 0.5, halfZ: BOOTH.size / 2 + 0.5, solid: true },
    { id: "pit", x: PIT.x, z: PIT.z, halfX: PIT.halfX, halfZ: PIT.halfZ, solid: true },
    ...LIGHT_TOWERS.map((t, i) => ({ id: `light${i}`, x: t.x, z: t.z, halfX: 1.2, halfZ: 1.2, solid: true })),
    { id: "megaStairs", x: MEGA_STAIRS.x, z: (MEGA_STAIRS.zFrom + MEGA_STAIRS.zTo) / 2, halfX: MEGA_STAIRS.width / 2 + 0.3, halfZ: (MEGA_STAIRS.zFrom - MEGA_STAIRS.zTo) / 2, solid: true },
  ];
}

/**
 * Hank: "Clear away all the trees". No tree or rock in the park, in a wide
 * band round it, or along the Speed Strip and the Long Launch (lib/terrain.ts
 * reads this in the same filter that keeps trees off roads).
 */
export function inStuntClearing(x: number, z: number, strip: (x: number, z: number) => { x: number; z: number }, stripLength: number): boolean {
  if (distanceToPark(x, z) <= CLEAR_BAND) return true;
  const l = corridorLocal(LAUNCH, x, z);
  if (Math.abs(l.o) <= LAUNCH.half + CORRIDOR_CLEAR && l.d >= -10 && l.d <= LAUNCH.length + 30) return true;
  const p = strip(x, z);
  return Math.abs(p.x) <= 14 + CORRIDOR_CLEAR && Math.abs(p.z) <= stripLength / 2 + 30;
}
