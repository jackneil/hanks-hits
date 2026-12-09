import { outsideAnimalKeepOut } from "./armyBase";
import {
  createAdventureProgress,
  type AdventurePosition,
  type AdventureProgress,
  type PracticeTarget,
} from "./adventureTypes";
import type { Retrievable, TravelMode } from "./adventureSession";
import {
  animalFieldBounds,
  HALF_WORLD,
  LAKE,
  LANDMARKS,
  TREESTANDS,
} from "./landmarks";
import type { FourWheeler3dProgress } from "./store";
import { isAirVehicle, isLandVehicle, isTrailer } from "./catalog";
import { nightFactor } from "./dayNight";

export const ANIMAL_TYPES = [
  "buck",
  "deer",
  "rabbit",
  "lion",
  "tiger",
  "zebra",
  "bat",
  "wolf",
] as const;
export type AnimalType = (typeof ANIMAL_TYPES)[number];
export type WildlifeAnimal = {
  id: string;
  type: AnimalType;
  position: AdventurePosition;
  heading: number;
  speed: number;
  targetSpeed: number;
  turnIn: number;
  calledFor: number;
  alive: boolean;
  /** Game hours left before an arrow-hit animal lies down on its own. 0 = healthy. */
  woundedHoursLeft: number;
  /** Real seconds of the first panicked sprint after an arrow hit. */
  fleeFor: number;
  /** Small red dots on the ground behind a wounded animal, oldest first. */
  trail: { x: number; z: number }[];
};
export const WILDLIFE_COUNT = 1876;
export const CORN_MAX = 18;
export const CORN_BAG = 6;
const meters = (original: number) => original / 18;
const distance = (a: AdventurePosition, b: AdventurePosition) =>
  Math.hypot(a.x - b.x, a.z - b.z);
export const canAim = (mode: TravelMode) => mode === "foot" || mode === "stand";
/**
 * G (the scope) always gets through, so pressing it on a ride can hop you off
 * and aim, or at least say why it cannot. The other hunting keys only work on
 * foot, because some of them (B) mean something else in a plane.
 */
export const huntKeyWorks = (action: string, mode: TravelMode) =>
  action === "scope" || canAim(mode);
/** On a land ride, G hops you off first and then raises the scope. */
export const hopsOffToAim = (mode: TravelMode) => mode === "vehicle";
/** How long the scope waits for the hop-off to finish, in seconds. */
export const HOP_TO_AIM_SECONDS = 3;
/**
 * Rapier query flags for the "is something in the way of the shot" ray:
 * EXCLUDE_KINEMATIC (2) | EXCLUDE_DYNAMIC (4) | EXCLUDE_SENSORS (8). Only fixed
 * solid scenery can stop a shot. The scope sits inside the hunter's own
 * kinematic capsule, so counting kinematic bodies blocked every shot.
 */
export const SHOT_BLOCKER_FILTER = 2 | 4 | 8;
export const killValue = (type: string) =>
  type === "wolf" ? 30000 : type === "bat" ? 8000 : 4000;
export const isAnimalType = (type: string): type is AnimalType =>
  (ANIMAL_TYPES as readonly string[]).includes(type);

// ===========================================================================
// WEAPONS, AMMO AND THE ARROW TRACKING TRAIL
// ===========================================================================

export type Weapon = "rifle" | "bow";
/** Which bag item each weapon eats when you take a shot. */
export const AMMO_KEYS: Record<Weapon, string> = {
  rifle: "ammo",
  bow: "arrows",
};
/** "1 bullet", "2 bullets": the ammo word to say after a count. */
export function ammoWord(weapon: Weapon, count: number): string {
  const plural = AMMO_WORDS[weapon];
  return count === 1 ? plural.replace(/s$/, "") : plural;
}
/** Kid words for the ammo, used in the out-of-ammo hint. */
export const AMMO_WORDS: Record<Weapon, string> = {
  rifle: "bullets",
  bow: "arrows",
};
/** How many come in one purchase at the Hunting Store. */
export const GEAR_PACK_SIZES: Record<string, number> = {
  ammo: 10,
  arrows: 6,
  target: 3,
};
/** An arrow-hit animal lies down on its own after this many game hours. */
export const WOUND_HOURS = 4;
/** Real seconds of the first panicked sprint after an arrow hit. */
export const WOUND_FLEE_SECONDS = 20;
/** How much faster a hurt animal runs while it is bolting. */
export const WOUND_FLEE_BOOST = 1.6;
/** Tracking dots: one every few meters, and never a long ribbon of them. */
export const TRAIL_SPACING = 2;
export const TRAIL_DOTS = 60;
/** Bounded so a long hunt cannot grow the save forever. */
export const MAX_WOUNDED = 12;
/** How far a shot carries. Binoculars let you reach out farther. */
export const SHOT_RANGE = 250;
export const BINO_SHOT_RANGE = 400;

export const ownsWeapon = (a: AdventureProgress, weapon: Weapon) =>
  (a.inventory[weapon] ?? 0) > 0;
/** The weapon in your hands: what you picked, or the only one you own. */
export function currentWeapon(a: AdventureProgress): Weapon | null {
  const picked: Weapon = a.hunting.useBow ? "bow" : "rifle";
  if (ownsWeapon(a, picked)) return picked;
  const other: Weapon = picked === "bow" ? "rifle" : "bow";
  return ownsWeapon(a, other) ? other : null;
}
export const ammoCount = (a: AdventureProgress, weapon: Weapon) =>
  a.inventory[AMMO_KEYS[weapon]] ?? 0;
export const shotRange = (a: AdventureProgress) =>
  (a.inventory.bino ?? 0) > 0 ? BINO_SHOT_RANGE : SHOT_RANGE;

/** Leaves one small dot every couple of meters, oldest dots fall off the end. */
export function dropTrailDot(animal: WildlifeAnimal): void {
  const last = animal.trail[animal.trail.length - 1];
  if (
    last &&
    Math.hypot(last.x - animal.position.x, last.z - animal.position.z) <
      TRAIL_SPACING
  )
    return;
  animal.trail.push({ x: animal.position.x, z: animal.position.z });
  if (animal.trail.length > TRAIL_DOTS) animal.trail.shift();
}

// ===========================================================================
// PRACTICE TARGETS AND COLD HANDS
// ===========================================================================

/** A bullseye on a stand. Shoot it for pocket money, pick it up to move it. */
export const MAX_TARGETS = 20;
/** How close you stand to pick a target back up. */
export const TARGET_PICKUP_RANGE = 3;
/** The bullseye face: this wide, and this high off the ground. */
export const TARGET_RADIUS = 0.6;
export const TARGET_HEIGHT = 1.3;
/** Inside this ring it counts as a bullseye. */
export const BULLSEYE_RADIUS = 0.2;
export const BULLSEYE_PAY = 25;
export const TARGET_PAY = 10;

/** Deep snow or full dark makes bare hands shiver. */
export const COLD_SNOW = 0.25;
export const COLD_NIGHT = 0.5;
/** How far a shivering shot drifts, in screen units. */
export const SHIVER_WOBBLE = 0.03;

/**
 * How badly your hands are shaking, 0 when they are steady.
 *
 * Hand warmers from the Hunting Store take the shiver away completely.
 */
export function coldShiver(
  a: AdventureProgress,
  snowLevel: number,
  timeOfDay: number,
): number {
  if ((a.inventory.warm ?? 0) > 0) return 0;
  const cold = snowLevel > COLD_SNOW || nightFactor(timeOfDay) > COLD_NIGHT;
  return cold ? SHIVER_WOBBLE : 0;
}

/** Which practice target a shot goes through, and how far from the middle. */
export function targetHit(
  targets: readonly PracticeTarget[],
  origin: AdventurePosition,
  direction: AdventurePosition,
  ground: (x: number, z: number) => number = () => 0,
  maxDistance = SHOT_RANGE,
): { target: PracticeTarget; offset: number; distance: number } | null {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (!Number.isFinite(length) || length === 0) return null;
  const dx = direction.x / length,
    dy = direction.y / length,
    dz = direction.z / length;
  let best: {
    target: PracticeTarget;
    offset: number;
    distance: number;
  } | null = null;
  for (const target of targets) {
    const x = target.position.x - origin.x,
      z = target.position.z - origin.z,
      y =
        ground(target.position.x, target.position.z) + TARGET_HEIGHT - origin.y;
    const along = x * dx + y * dy + z * dz;
    if (along < 0 || along > maxDistance) continue;
    const offSquared = Math.max(0, x * x + y * y + z * z - along * along);
    if (offSquared > TARGET_RADIUS * TARGET_RADIUS) continue;
    if (!best || along < best.distance)
      best = { target, offset: Math.sqrt(offSquared), distance: along };
  }
  return best;
}

function seeded(seed: number) {
  let value = seed | 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) | 0;
    return (value >>> 0) / 4294967296;
  };
}
/** The invisible force field around the base: wild animals never get inside. */
const insideField = (x: number, z: number) =>
  x > animalFieldBounds.minX &&
  x < animalFieldBounds.maxX &&
  z > animalFieldBounds.minZ &&
  z < animalFieldBounds.maxZ;
function dryPosition(x: number, z: number): AdventurePosition {
  const radius = Math.hypot(x, z);
  if (radius < LAKE.r + meters(40)) {
    x = (radius ? x / radius : 1) * (LAKE.r + meters(42));
    z = (radius ? z / radius : 0) * (LAKE.r + meters(42));
  }
  // Spawns land west of the field: deterministic, dry, and clear of the lake.
  if (insideField(x, z)) x = animalFieldBounds.minX - 2;
  // Never inside the army bases' fences (lib/armyBase.ts).
  ({ x, z } = outsideAnimalKeepOut(x, z));
  return { x, y: 0, z };
}

/** Every original animal exists; rendering distance never changes the population. */
export function buildWildlife(
  seed = 1987,
  removedIds: readonly string[] = [],
): WildlifeAnimal[] {
  const random = seeded(seed),
    removed = new Set(removedIds),
    result: WildlifeAnimal[] = [];
  const add = (type: AnimalType, p?: AdventurePosition) => {
    const id = `animal-${result.length}`;
    const position =
      p ??
      dryPosition(
        (random() - 0.5) * (HALF_WORLD * 2 - 8),
        (random() - 0.5) * (HALF_WORLD * 2 - 8),
      );
    result.push({
      id,
      type,
      position,
      heading: random() * Math.PI * 2,
      speed: 0,
      targetSpeed: 0,
      turnIn: random() * 2,
      calledFor: 0,
      alive: !removed.has(id),
      woundedHoursLeft: 0,
      fleeFor: 0,
      trail: [],
    });
  };
  const deer = (chance: number) =>
    random() < chance ? "buck" : random() < 0.7 ? "deer" : "rabbit";
  for (let i = 0; i < 1240; i++) add(deer(0.58));
  for (const stand of TREESTANDS)
    for (let i = 0; i < 24; i++) {
      const angle = random() * Math.PI * 2,
        radius = meters(130 + random() * 490);
      add(
        deer(0.8),
        dryPosition(
          stand.x + Math.cos(angle) * radius,
          stand.z + Math.sin(angle) * radius,
        ),
      );
    }
  for (const [type, count] of [
    ["lion", 108],
    ["tiger", 108],
    ["zebra", 120],
    ["bat", 120],
    ["wolf", 84],
  ] as const)
    for (let i = 0; i < count; i++) add(type);
  return result;
}

/** Reconcile persistence into the live simulation without replacing animal identities. */
export function syncWildlifeRemoval(
  animals: WildlifeAnimal[],
  removedIds: readonly string[],
): void {
  const removed = new Set(removedIds);
  for (const animal of animals) animal.alive = !removed.has(animal.id);
}

/** Move a ridden animal with its rider; ground height remains owned by rendering. */
export function moveMountedWildlife(
  animal: WildlifeAnimal,
  rider: AdventurePosition,
  heading: number,
): void {
  animal.position.x = rider.x;
  animal.position.z = rider.z;
  animal.heading = heading;
}

/** Update transient simulation immediately after a persisted removal event. */
export function removeLiveWildlife(animal: WildlifeAnimal): void {
  animal.alive = false;
}

export type WildlifeContext = {
  player: AdventurePosition;
  mode: TravelMode;
  camo: boolean;
  feeders: AdventureProgress["feeders"];
  protected: boolean;
  mountId?: string | null;
};
/** Advances live simulation only. Calls into persistence happen only at discrete events. */
export function stepWildlife(
  animals: WildlifeAnimal[],
  context: WildlifeContext,
  seconds: number,
  random = Math.random,
): string | null {
  const dt = Math.min(0.25, Math.max(0, seconds));
  let caught: string | null = null;
  for (const animal of animals) {
    if (!animal.alive || animal.id === context.mountId) continue;
    const fast = animal.type === "rabbit" || animal.type === "bat";
    const p = animal.position,
      reach = distance(p, context.player);
    animal.turnIn -= dt;
    animal.calledFor = Math.max(0, animal.calledFor - dt);
    if (animal.turnIn <= 0) {
      animal.heading += (random() - 0.5) * 2;
      animal.targetSpeed = random() < 0.5 ? 0 : ((fast ? 2.4 : 1.3) * 60) / 18;
      animal.turnIn = 1.2 + random() * 2.3;
    }
    const chase =
      animal.type === "wolf" &&
      context.mode === "foot" &&
      !context.camo &&
      reach < meters(720);
    const flee =
      animal.type !== "wolf" &&
      context.mode !== "stand" &&
      !context.camo &&
      reach < meters(210);
    if (animal.woundedHoursLeft > 0) {
      // A hurt animal bolts away fast, then keeps drifting far from the player.
      animal.fleeFor = Math.max(0, animal.fleeFor - dt);
      if (animal.fleeFor > 0)
        animal.heading = Math.atan2(
          p.x - context.player.x,
          p.z - context.player.z,
        );
      animal.targetSpeed =
        ((animal.fleeFor > 0 ? WOUND_FLEE_BOOST : 1) *
          (fast ? 3.4 : 2.3) *
          60) /
        18;
    } else if (chase) {
      animal.heading = Math.atan2(
        context.player.x - p.x,
        context.player.z - p.z,
      );
      animal.targetSpeed = (3.5 * 60) / 18;
      if (reach < meters(30) && !context.protected) caught = animal.id;
    } else if (flee) {
      animal.heading = Math.atan2(
        p.x - context.player.x,
        p.z - context.player.z,
      );
      animal.targetSpeed = ((fast ? 3.4 : 2.3) * 60) / 18;
    } else if (animal.calledFor > 0) {
      animal.heading = Math.atan2(
        context.player.x - p.x,
        context.player.z - p.z,
      );
      animal.targetSpeed = (2.2 * 60) / 18;
    } else {
      let feeder: AdventureProgress["feeders"][number] | undefined,
        nearest = Infinity;
      for (const f of context.feeders) {
        const d = distance(p, f.position);
        if (f.corn > 0 && d < nearest) {
          nearest = d;
          feeder = f;
        }
      }
      if (feeder && nearest < meters(feeder.scented ? 6000 : 3500)) {
        animal.heading = Math.atan2(
          feeder.position.x - p.x,
          feeder.position.z - p.z,
        );
        animal.targetSpeed =
          nearest < meters(30) ? 0 : ((fast ? 2.8 : 2.2) * 60) / 18;
      }
    }
    animal.speed +=
      (animal.targetSpeed - animal.speed) * (1 - Math.exp(-3 * dt));
    let x = p.x + Math.sin(animal.heading) * animal.speed * dt;
    let z = p.z + Math.cos(animal.heading) * animal.speed * dt;
    if (animal.type !== "bat" && Math.hypot(x, z) < LAKE.r + meters(25)) {
      x = p.x;
      z = p.z;
      animal.heading += Math.PI;
    }
    // Bounce off the force field. Also ejects anything that started inside it.
    if (insideField(x, z)) {
      const edges = [
        x - animalFieldBounds.minX,
        animalFieldBounds.maxX - x,
        z - animalFieldBounds.minZ,
        animalFieldBounds.maxZ - z,
      ];
      const edge = edges.indexOf(Math.min(...edges));
      if (edge === 0) x = animalFieldBounds.minX - 0.4;
      else if (edge === 1) x = animalFieldBounds.maxX + 0.4;
      else if (edge === 2) z = animalFieldBounds.minZ - 0.4;
      else z = animalFieldBounds.maxZ + 0.4;
      animal.heading += Math.PI;
    }
    // The army bases' fences keep every wild animal out (and push out any
    // that started inside).
    const fenced = outsideAnimalKeepOut(x, z);
    if (fenced.moved) {
      x = fenced.x;
      z = fenced.z;
      animal.heading += Math.PI;
    }
    // Preserve the compound's protected opening beside the dock.
    if (
      animal.type !== "bat" &&
      x > animalFieldBounds.maxX &&
      x < 0 &&
      Math.abs(z) < meters(140) &&
      Math.hypot(x, z) > LAKE.r + meters(20)
    ) {
      x = p.x;
      z = Math.sign(z || 1) * meters(142);
      animal.heading += Math.PI;
    }
    p.x = Math.max(-HALF_WORLD + 4, Math.min(HALF_WORLD - 4, x));
    p.z = Math.max(-HALF_WORLD + 4, Math.min(HALF_WORLD - 4, z));
    if (animal.woundedHoursLeft > 0) dropTrailDot(animal);
  }
  return caught;
}

export function callWildlife(
  animals: WildlifeAnimal[],
  player: AdventurePosition,
): number {
  let count = 0;
  for (const a of animals)
    if (
      a.alive &&
      (a.type === "buck" || a.type === "deer") &&
      distance(a.position, player) < meters(1100)
    ) {
      a.calledFor = 6;
      count++;
    }
  return count;
}

/** One hit ellipsoid in an animal's own space: center x,y,z then radii x,y,z. */
type HitBlob = readonly [number, number, number, number, number, number];

/**
 * The shapes a shot can hit, matching the drawn animal in Hunting.tsx (body,
 * rump, neck, head, snout, ears, antlers, legs). Local space: +z is the way
 * the animal faces, y = 0 is where it stands. Hank's rule: the shot goes
 * EXACTLY where the crosshair is, so a hit means the crosshair was on the
 * animal you could see, and a miss means it was not.
 */
export function animalHitShape(type: AnimalType): readonly HitBlob[] {
  // Mirrors components/animalGeometry.ts part for part.
  if (type === "bat")
    return [
      [0, 0, 0, 0.16, 0.25, 0.17],
      [0, 0, 0, 1.1, 0.08, 0.35],
    ];
  const small = type === "rabbit",
    deer = type === "buck" || type === "deer",
    cat = type === "lion" || type === "tiger";
  const neckY = deer || type === "zebra" ? 1.45 : small ? 0.56 : 1.06;
  const headY = neckY + (deer ? 0.3 : 0.1),
    headZ = small ? 0.42 : 0.95;
  const neck = small ? 0.11 : deer ? 0.17 : 0.23;
  const blobs: HitBlob[] = small
    ? [
        [0, 0.38, 0, 0.23, 0.27, 0.42],
        [0, 0.32, -0.5, 0.25, 0.28, 0.25],
        [0, headY, headZ, 0.15, 0.17, 0.19],
      ]
    : [
        deer ? [0, 1.1, 0, 0.3, 0.36, 0.8] : [0, 1.05, 0, 0.36, 0.42, 0.82],
        deer
          ? [0, 1.08, -0.45, 0.33, 0.38, 0.38]
          : [0, 1.02, -0.5, 0.37, 0.43, 0.39],
        deer ? [0, 1.07, 0.4, 0.3, 0.44, 0.34] : [0, 1.04, 0.48, 0.34, 0.44, 0.36],
        deer
          ? [0, headY, headZ, 0.15, 0.19, 0.25]
          : cat
            ? [0, headY, headZ, 0.22, 0.22, 0.25]
            : [0, headY, headZ, 0.19, 0.21, 0.27],
      ];
  // Neck, then the muzzle.
  blobs.push(
    [
      0,
      ((small ? 0.4 : 1) + neckY) / 2,
      (0.45 + 0.72) / 2,
      neck,
      Math.abs(neckY - (small ? 0.4 : 1)) / 2 + neck,
      0.2,
    ],
    [
      0,
      headY - 0.09,
      headZ + (deer ? 0.24 : cat ? 0.18 : 0.22),
      small ? 0.08 : deer ? 0.085 : cat ? 0.15 : 0.11,
      deer ? 0.09 : 0.1,
      deer ? 0.24 : cat ? 0.13 : 0.2,
    ],
  );
  // Legs: thick upper leg tapering to the cannon; hind legs reach back to
  // the hock, so their shape is deeper front to back.
  const legRadius = small ? 0.08 : deer ? 0.085 : cat || type === "wolf" ? 0.11 : 0.1;
  for (const side of [-1, 1]) {
    // Ears (deer ears splay out sideways).
    blobs.push([
      side * (deer ? 0.19 : 0.15),
      headY + (small ? 0.32 : 0.2),
      headZ - 0.07,
      small ? 0.07 : deer ? 0.16 : 0.08,
      small ? 0.3 : deer ? 0.15 : 0.11,
      0.05,
    ]);
    // Shoulder and haunch muscle where the legs join the body.
    if (!small) {
      const m = deer ? 0.85 : type === "zebra" ? 1.05 : 1.2;
      blobs.push(
        [side * 0.2, 0.93, 0.47, 0.1 * m, 0.24, 0.16],
        [side * 0.2, 0.96, -0.5, 0.12 * m, 0.27, 0.21],
      );
    }
    // Antlers: main beam out, back and forward, tines straight up.
    if (type === "buck")
      blobs.push([side * 0.25, headY + 0.4, headZ - 0.04, 0.17, 0.24, 0.2]);
    // Two legs a side, from the hip down to the ground.
    for (const end of [-1, 1])
      blobs.push(
        small
          ? [side * 0.16, 0.14, end * 0.2, legRadius, 0.15, legRadius]
          : [
              side * 0.25,
              0.45,
              end * 0.5 + (end < 0 ? -0.03 : 0.02),
              legRadius,
              0.47,
              end < 0 ? legRadius + 0.05 : legRadius,
            ],
      );
  }
  if (type === "lion") blobs.push([0, headY, 0.72, 0.44, 0.5, 0.32]);
  return blobs;
}

/**
 * How far down the ray the shot first touches this animal, or null for a
 * miss. `base` is where the animal is DRAWN (its feet), and `direction` must
 * be a unit vector.
 */
export function rayHitsAnimal(
  type: AnimalType,
  heading: number,
  base: AdventurePosition,
  origin: AdventurePosition,
  direction: AdventurePosition,
): number | null {
  // Into the animal's own space: undo its position, then its turn.
  const c = Math.cos(heading),
    s = Math.sin(heading);
  const wx = origin.x - base.x,
    wy = origin.y - base.y,
    wz = origin.z - base.z;
  const ox = wx * c - wz * s,
    oz = wx * s + wz * c;
  const dx = direction.x * c - direction.z * s,
    dz = direction.x * s + direction.z * c;
  let best: number | null = null;
  for (const [cx, cy, cz, rx, ry, rz] of animalHitShape(type)) {
    // Squash the ellipsoid into a unit ball; the ray's t stays the same.
    const px = (ox - cx) / rx,
      py = (wy - cy) / ry,
      pz = (oz - cz) / rz;
    const qx = dx / rx,
      qy = direction.y / ry,
      qz = dz / rz;
    const a = qx * qx + qy * qy + qz * qz;
    const b = 2 * (px * qx + py * qy + pz * qz);
    const k = px * px + py * py + pz * pz - 1;
    const disc = b * b - 4 * a * k;
    if (a === 0 || disc < 0) continue;
    const root = Math.sqrt(disc);
    // Only shapes the shot enters in front of the scope count; an animal
    // pressed right up against the hunter's face is never "in front".
    const t = (-b - root) / (2 * a);
    if (t >= 0 && (best === null || t < best)) best = t;
  }
  return best;
}

/** The animal a shot goes into and how far away, or null for a clean miss. */
export function aimedShot(
  animals: WildlifeAnimal[],
  origin: AdventurePosition,
  direction: AdventurePosition,
  ground: (x: number, z: number) => number = () => 0,
  maxDistance = 250,
  drawnAt?: (animal: WildlifeAnimal) => AdventurePosition | null,
): { animal: WildlifeAnimal; distance: number } | null {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (!Number.isFinite(length) || length === 0) return null;
  const unit = {
    x: direction.x / length,
    y: direction.y / length,
    z: direction.z / length,
  };
  let best: { animal: WildlifeAnimal; distance: number } | null = null;
  for (const a of animals) {
    if (!a.alive) continue;
    const base = drawnAt
      ? drawnAt(a)
      : {
          x: a.position.x,
          y: ground(a.position.x, a.position.z) + (a.type === "bat" ? 3 : 0),
          z: a.position.z,
        };
    if (!base) continue;
    // Skip anything clearly out of reach before the exact shape test.
    if (Math.hypot(base.x - origin.x, base.z - origin.z) > maxDistance + 3)
      continue;
    const t = rayHitsAnimal(a.type, a.heading, base, origin, unit);
    if (t !== null && t <= maxDistance && (!best || t < best.distance))
      best = { animal: a, distance: t };
  }
  return best;
}

/** The frontmost living animal exactly under the aim, never one behind the camera. */
export function nearestShot(
  animals: WildlifeAnimal[],
  origin: AdventurePosition,
  direction: AdventurePosition,
  ground: (x: number, z: number) => number = () => 0,
  maxDistance = 250,
): WildlifeAnimal | null {
  return (
    aimedShot(animals, origin, direction, ground, maxDistance)?.animal ?? null
  );
}

export function tagWildlife(
  a: AdventureProgress,
  animal: WildlifeAnimal,
): AdventureProgress {
  if (!animal.alive || a.hunting.removedAnimalIds.includes(animal.id)) return a;
  return {
    ...a,
    hunting: {
      ...a.hunting,
      removedAnimalIds: [...a.hunting.removedAnimalIds, animal.id],
      // A tagged animal is done running, so its tracking job ends here.
      wounded: a.hunting.wounded.filter((w) => w.id !== animal.id),
      carcasses: [
        ...a.hunting.carcasses,
        {
          id: animal.id,
          type: animal.type,
          position: { ...animal.position },
          heading: animal.heading,
        },
      ].slice(-50),
    },
  };
}
/** One arrow only hurts: the animal runs off and leaves a trail to follow. */
export function woundWildlife(
  a: AdventureProgress,
  animal: WildlifeAnimal,
): AdventureProgress {
  if (!animal.alive || a.hunting.wounded.some((w) => w.id === animal.id))
    return a;
  return {
    ...a,
    hunting: {
      ...a.hunting,
      wounded: [
        ...a.hunting.wounded,
        { id: animal.id, type: animal.type, hoursLeft: WOUND_HOURS },
      ].slice(-MAX_WOUNDED),
    },
  };
}

/**
 * Move the wounded clock on by game hours.
 *
 * An animal that runs out of time lies down right where it is standing, so
 * the carcass appears at its current spot and the dog can fetch it as usual.
 */
export function tickWounded(
  a: AdventureProgress,
  gameHours: number,
  lookup: (id: string) => WildlifeAnimal | undefined,
): { adventure: AdventureProgress; dropped: WildlifeAnimal[] } {
  if (
    !Number.isFinite(gameHours) ||
    gameHours <= 0 ||
    !a.hunting.wounded.length
  )
    return { adventure: a, dropped: [] };
  let adventure = a;
  const dropped: WildlifeAnimal[] = [],
    kept: AdventureProgress["hunting"]["wounded"] = [];
  for (const entry of a.hunting.wounded) {
    const hoursLeft = entry.hoursLeft - gameHours;
    if (hoursLeft > 0) {
      kept.push({ ...entry, hoursLeft });
      continue;
    }
    const animal = lookup(entry.id);
    if (animal?.alive) {
      adventure = tagWildlife(adventure, animal);
      dropped.push(animal);
    }
  }
  return {
    adventure: {
      ...adventure,
      hunting: { ...adventure.hunting, wounded: kept },
    },
    dropped,
  };
}

export type ShotOutcome =
  "no-weapon" | "no-ammo" | "miss" | "practice" | "wound" | "kill";
export type ShotResult = {
  progress: FourWheeler3dProgress;
  outcome: ShotOutcome;
  message: string;
  weapon: Weapon | null;
};

/**
 * One shot: spend the ammo, then decide what it did.
 *
 * The rifle drops an animal where it stands. The bow needs two arrows, or one
 * arrow and a four hour wait while you track it.
 */
export function fireShot(
  p: FourWheeler3dProgress,
  animal: WildlifeAnimal | null,
  /** How far from the middle the shot went through a practice target, if it did. */
  practiceOffset: number | null = null,
): ShotResult {
  const weapon = currentWeapon(p.adventure);
  if (!weapon)
    return {
      progress: p,
      outcome: "no-weapon",
      message: "Buy a rifle or a bow at the Hunting Store first.",
      weapon: null,
    };
  const word = AMMO_WORDS[weapon];
  if (ammoCount(p.adventure, weapon) <= 0)
    return {
      progress: p,
      outcome: "no-ammo",
      message: `Out of ${word}! Buy more at the hunting store.`,
      weapon,
    };
  const key = AMMO_KEYS[weapon];
  let a: AdventureProgress = {
    ...p.adventure,
    inventory: {
      ...p.adventure.inventory,
      [key]: Math.max(0, (p.adventure.inventory[key] ?? 0) - 1),
    },
  };
  const left = a.inventory[key];
  const done = (outcome: ShotOutcome, message: string): ShotResult => ({
    progress: { ...p, adventure: a },
    outcome,
    message,
    weapon,
  });
  if (practiceOffset !== null) {
    const bullseye = practiceOffset <= BULLSEYE_RADIUS;
    const pay = bullseye ? BULLSEYE_PAY : TARGET_PAY;
    a = {
      ...a,
      hunting: {
        ...a.hunting,
        targetHits: a.hunting.targetHits + 1,
        targetBullseyes: a.hunting.targetBullseyes + (bullseye ? 1 : 0),
      },
    };
    return {
      progress: {
        ...p,
        adventure: a,
        money: p.money + pay,
        totalEarned: p.totalEarned + pay,
      },
      outcome: "practice",
      message: bullseye ? `Bullseye! +$${pay}` : `Hit! +$${pay}`,
      weapon,
    };
  }
  if (!animal || !animal.alive)
    return done(
      "miss",
      `Missed! Try aiming at the animal's body. ${left} ${ammoWord(weapon, left)} left.`,
    );
  // Hank's rule: one hit is all it takes, with the rifle or the bow.
  a = tagWildlife(a, animal);
  return done(
    "kill",
    `Got a ${animal.type}! Tap Fetch it and your dog brings it back. ${left} ${ammoWord(weapon, left)} left.`,
  );
}

/** What everything your dog brought back sells for, at the usual prices. */
export function heldKillsValue(heldKills: Record<string, number>): number {
  let total = 0;
  for (const [type, n] of Object.entries(heldKills))
    if (isAnimalType(type) && n > 0) total += killValue(type) * n;
  return total;
}

/** Keep the live animal in step with what the shot decided. */
export function applyShotToAnimal(
  animal: WildlifeAnimal,
  outcome: ShotOutcome,
): void {
  if (outcome === "kill") {
    animal.alive = false;
    animal.woundedHoursLeft = 0;
    animal.fleeFor = 0;
    animal.trail = [];
  } else if (outcome === "wound") {
    animal.woundedHoursLeft = WOUND_HOURS;
    animal.fleeFor = WOUND_FLEE_SECONDS;
    dropTrailDot(animal);
  }
}

/** The weapon switch button. It only ever picks a weapon you actually own. */
export function swapWeapon(p: FourWheeler3dProgress): HuntingResult {
  const picked = currentWeapon(p.adventure);
  if (!picked)
    return {
      ok: false,
      progress: p,
      message: "Buy a rifle or a bow at the Hunting Store first.",
    };
  const other: Weapon = picked === "bow" ? "rifle" : "bow";
  if (!ownsWeapon(p.adventure, other))
    return {
      ok: false,
      progress: p,
      message: `You only have the ${picked}. Buy a ${other} at the Hunting Store!`,
    };
  const a = {
    ...p.adventure,
    hunting: { ...p.adventure.hunting, useBow: other === "bow" },
  };
  return {
    ok: true,
    progress: { ...p, adventure: a },
    message: `Switched to your ${other}. ${ammoCount(a, other)} ${AMMO_WORDS[other]} ready.`,
  };
}

export function retrieveCarcass(
  a: AdventureProgress,
  id: string,
): AdventureProgress {
  const carcass = a.hunting.carcasses.find((c) => c.id === id);
  if (!carcass || !a.dog.alive) return a;
  return {
    ...a,
    heldKills: {
      ...a.heldKills,
      [carcass.type]: (a.heldKills[carcass.type] ?? 0) + 1,
    },
    hunting: {
      ...a.hunting,
      carcasses: a.hunting.carcasses.filter((c) => c.id !== id),
    },
  };
}
export function consumeCorn(
  a: AdventureProgress,
  gameHours: number,
): AdventureProgress {
  if (!Number.isFinite(gameHours) || gameHours <= 0) return a;
  const elapsed = a.hunting.cornHours + gameHours,
    drops = Math.floor(elapsed / 4);
  return {
    ...a,
    hunting: { ...a.hunting, cornHours: elapsed % 4 },
    feeders: drops
      ? a.feeders.map((f) => ({ ...f, corn: Math.max(0, f.corn - drops) }))
      : a.feeders,
  };
}
export type HuntingResult = {
  ok: boolean;
  progress: FourWheeler3dProgress;
  message: string;
};

/** Discrete inventory actions always recheck mode, distance and owned gear at execution. */
export function applyHuntingItem(
  p: FourWheeler3dProgress,
  action: string,
  player: AdventurePosition,
  mode: TravelMode,
  /** Which way the player is facing, so a placed target looks back at them. */
  heading = 0,
): HuntingResult {
  const fail = (message: string): HuntingResult => ({
    ok: false,
    progress: p,
    message,
  });
  const a = structuredClone(p.adventure),
    inv = a.inventory;
  const success = (message: string): HuntingResult => ({
    ok: true,
    progress: { ...p, adventure: a },
    message,
  });
  if (
    ![
      "foot",
      "stand",
      "vehicle",
      "boat",
      "aircraft",
      "mount",
      "parachute",
    ].includes(mode)
  )
    return fail("Go outside to use your hunting gear.");
  const nearFeeder = [...a.feeders].sort(
    (f, g) => distance(player, f.position) - distance(player, g.position),
  )[0];
  const spend = (key: string) => {
    inv[key] = Math.max(0, (inv[key] ?? 0) - 1);
  };
  if (action === "camo" || action === "bow") {
    if (!(inv[action] > 0))
      return fail(
        `Buy ${action === "camo" ? "a camo suit" : "a bow"} at the Hunting Store first.`,
      );
    if (action === "camo") a.hunting.camoOn = !a.hunting.camoOn;
    else a.hunting.useBow = !a.hunting.useBow;
    return success(
      action === "camo"
        ? `Camo ${a.hunting.camoOn ? "on. Animals cannot see you!" : "off."}`
        : `Now using the ${a.hunting.useBow ? "bow" : "toy rifle"}.`,
    );
  }
  if (action === "grunt") {
    if (a.hunting.gruntUses <= 0) return fail("Buy a Grunt Call for 10 calls.");
    a.hunting.gruntUses--;
    if (!a.hunting.gruntUses) inv.call = 0;
    return success(`GRUNT! ${a.hunting.gruntUses} calls left.`);
  }
  if (action === "scent") {
    if (!(inv.scent > 0))
      return fail("Buy Deer Scent at the Hunting Store first.");
    if (!nearFeeder || distance(player, nearFeeder.position) > meters(280))
      return fail("Walk closer to a feeder to spray scent.");
    nearFeeder.scented = true;
    spend("scent");
    return success(
      "Scent sprayed. Animals can find this feeder from farther away!",
    );
  }
  if (mode !== "foot")
    return fail("Hop off and walk to place or carry your gear.");
  if (action === "corn") {
    if (!a.hunting.carryingCorn) {
      if (!(inv.corn > 0)) return fail("Buy a bag of corn first.");
      a.hunting.carryingCorn = true;
      return success(
        "Carrying corn. Walk to a feeder or trailer, then tap Corn again.",
      );
    }
    if (!(inv.corn > 0)) {
      a.hunting.carryingCorn = false;
      return success("Your corn bag is empty.");
    }
    if (nearFeeder && distance(player, nearFeeder.position) < meters(140)) {
      nearFeeder.corn = Math.min(CORN_MAX, nearFeeder.corn + CORN_BAG);
      spend("corn");
      a.hunting.carryingCorn = false;
      return success(
        `${nearFeeder.label} is ${Math.round((nearFeeder.corn / CORN_MAX) * 100)}% full.`,
      );
    }
    const trailer = Object.values(a.fleet)
      .filter((v) => isTrailer(v.type))
      .sort(
        (x, y) => distance(player, x.position) - distance(player, y.position),
      )[0];
    if (trailer && distance(player, trailer.position) < meters(150)) {
      trailer.cornLoad += CORN_BAG;
      spend("corn");
      a.hunting.carryingCorn = false;
      return success("Corn loaded. Tow this trailer near a feeder to fill it.");
    }
    a.hunting.carryingCorn = false;
    return success("Set the bag down. Move closer to a feeder or trailer.");
  }
  if (action === "target") {
    const near = [...a.hunting.targets].sort(
      (x, y) => distance(player, x.position) - distance(player, y.position),
    )[0];
    if (near && distance(player, near.position) < TARGET_PICKUP_RANGE) {
      a.hunting.targets = a.hunting.targets.filter((t) => t.id !== near.id);
      inv.target = (inv.target ?? 0) + 1;
      return success("Picked up the target.");
    }
    if (!(inv.target > 0))
      return fail("Buy Targets at the Hunting Store first.");
    if (a.hunting.targets.length >= MAX_TARGETS)
      return fail(
        "That is all the targets the range can hold. Pick one up first.",
      );
    if (Math.hypot(player.x, player.z) < LAKE.r)
      return fail("Set your target up on dry land.");
    let id: string;
    do {
      id = `target-${a.nextId++}`;
    } while (a.hunting.targets.some((t) => t.id === id));
    spend("target");
    a.hunting.targets.push({
      id,
      position: { x: player.x, y: 0, z: player.z },
      // The face looks back the way you came, so you can walk off and shoot it.
      heading: heading + Math.PI,
    });
    return success("Target set up! Walk back and take a shot.");
  }
  if (action === "feeder") {
    if (nearFeeder && distance(player, nearFeeder.position) < meters(55)) {
      a.feeders = a.feeders.filter((f) => f.id !== nearFeeder.id);
      inv.feeder = (inv.feeder ?? 0) + 1;
      return success("Picked up the feeder.");
    }
    if (!(inv.feeder > 0)) return fail("Buy a feeder or decoy first.");
    if (Math.hypot(player.x, player.z) < LAKE.r)
      return fail("Place the feeder on dry land.");
    let id: string;
    do {
      id = `feeder-${a.nextId++}`;
    } while (a.feeders.some((f) => f.id === id));
    spend("feeder");
    a.feeders.push({
      id,
      position: { x: player.x, y: 0, z: player.z },
      label: `Feeder ${a.feeders.length + 1}`,
      corn: CORN_MAX,
      scented: false,
    });
    return success("Feeder placed!");
  }
  if (action === "stand-tree" || action === "stand-ground") {
    if (!(inv[action] > 0))
      return fail("Buy this stand at Stands & Blinds first.");
    if (Math.hypot(player.x, player.z) < LAKE.r)
      return fail("Place your stand on dry land.");
    let id: string;
    do {
      id = `stand-${a.nextId++}`;
    } while (a.stands.some((s) => s.id === id));
    spend(action);
    a.stands.push({
      id,
      position: { x: player.x, y: 0, z: player.z },
      type: action === "stand-tree" ? "tree" : "ground",
    });
    return success("Stand placed. Walk close and tap Climb.");
  }
  return fail("That hunting action is not available.");
}

export function refillFromCornTrailer(a: AdventureProgress): AdventureProgress {
  const vehicle = a.activeVehicleId ? a.fleet[a.activeVehicleId] : null;
  const trailer = vehicle?.hitch ? a.fleet[vehicle.hitch] : null;
  if (!trailer || trailer.cornLoad <= 0) return a;
  let remaining = trailer.cornLoad;
  const feeders = a.feeders.map((f) => {
    if (
      remaining <= 0 ||
      f.corn >= CORN_MAX ||
      distance(f.position, trailer.position) >= meters(150)
    )
      return f;
    const fill = Math.min(remaining, CORN_MAX - f.corn);
    remaining -= fill;
    return { ...f, corn: f.corn + fill };
  });
  if (remaining === trailer.cornLoad) return a;
  return {
    ...a,
    feeders,
    fleet: { ...a.fleet, [trailer.id]: { ...trailer, cornLoad: remaining } },
  };
}

export function sellHuntingKills(
  p: FourWheeler3dProgress,
  player: AdventurePosition,
): HuntingResult {
  const entries = Object.entries(p.adventure.heldKills).filter(
    ([type, count]) => isAnimalType(type) && count > 0,
  );
  if (!entries.length)
    return {
      ok: false,
      progress: p,
      message: "Your dog has no tags to sell yet. Tap Retrieve after a tag.",
    };
  const a = structuredClone(p.adventure);
  let total = 0,
    count = 0;
  for (const [type, n] of entries) {
    total += killValue(type) * n;
    count += n;
    a.trophyCounts[type] = (a.trophyCounts[type] ?? 0) + n;
    if (type === "buck")
      for (let i = 0; i < n; i++)
        a.hunting.looseSkulls.push({
          id: `skull-${a.nextId++}`,
          position: { x: player.x, y: player.y, z: player.z },
        });
  }
  a.heldKills = {};
  return {
    ok: true,
    progress: {
      ...p,
      money: p.money + total,
      totalEarned: p.totalEarned + total,
      adventure: a,
    },
    message: `Sold ${count} tags for $${total.toLocaleString("en-US")}. Trophies added!`,
  };
}

/** Original wolf reset keeps cash and land, but resets fleet, wildlife and trophies. */
export function wolfReset(p: FourWheeler3dProgress): FourWheeler3dProgress {
  const fresh = createAdventureProgress();
  const adventure = {
    ...p.adventure,
    fleet: fresh.fleet,
    activeVehicleId: null,
    feeders: fresh.feeders,
    stands: fresh.stands,
    trophyCounts: {},
    heldKills: {},
    collectedSkulls: 0,
    dog: { hungerHours: 0, alive: true },
    hunting: {
      ...p.adventure.hunting,
      removedAnimalIds: [],
      carcasses: [],
      looseSkulls: [],
      cornHours: 0,
      wounded: [],
      targets: [],
    },
    inventory: {
      ...p.adventure.inventory,
      feeder: 0,
      "stand-tree": 0,
      "stand-ground": 0,
    },
  };
  adventure.fleet["starter-atv"].parked = true;
  adventure.fleet["starter-atv"].position = {
    x: LANDMARKS.garage.x - 19,
    y: 0,
    z: LANDMARKS.garage.z - 1,
  };
  return {
    ...p,
    trophies: 0,
    hunger: 0,
    currentVehicle: "atv",
    ownedVehicles: [...new Set(Object.values(fresh.fleet).map((v) => v.type))],
    adventure,
  };
}

/** Kept small so a long hunting day cannot grow the fetch list forever. */
export const RETRIEVE_LIMIT = 12;
/** Newest fetch last, one entry per animal or fish. */
export function addRetrievable(
  list: Retrievable[],
  item: Retrievable,
): Retrievable[] {
  return [...list.filter((r) => r.id !== item.id), item].slice(-RETRIEVE_LIMIT);
}
export function nearestRetrievable(
  list: Retrievable[],
  from: { x: number; z: number },
): Retrievable | null {
  return (
    [...list].sort(
      (l, r) =>
        Math.hypot(l.position.x - from.x, l.position.z - from.z) -
        Math.hypot(r.position.x - from.x, r.position.z - from.z),
    )[0] ?? null
  );
}
export function clearRetrievable(
  list: Retrievable[],
  id: string,
): Retrievable[] {
  return list.filter((r) => r.id !== id);
}
/** A carcass the player already collected leaves no marker for the dog to chase. */
export function pruneRetrievables(
  list: Retrievable[],
  carcasses: Array<{ id: string }>,
): Retrievable[] {
  const live = new Set(carcasses.map((c) => c.id));
  const kept = list.filter((r) => live.has(r.id));
  return kept.length === list.length ? list : kept;
}

/**
 * Whether the player can run an animal over right now: driving a land ride
 * faster than a walk, or flying an aircraft low over the ground. On foot (even
 * with a parked ride still marked active) it never counts.
 */
export function canRoadkill(
  mode: string,
  rideType: string | null,
  speed: number,
  heightAboveGround: number,
): boolean {
  if (!rideType) return false;
  if (mode === "vehicle" && isLandVehicle(rideType))
    return Math.abs(speed) > 1.5 * 0.38;
  if (mode === "aircraft" && isAirVehicle(rideType))
    return heightAboveGround < 55 / 18;
  return false;
}

/** The miss line when a tree, hill or wall caught the shot meant for an animal. */
export function blockedMissMessage(message: string, blocked: boolean): string {
  if (!blocked) return message;
  return message.replace(
    "Missed! Try aiming at the animal's body.",
    "🌳 Something got in the way! Find a clear shot.",
  );
}
