/**
 * Push against a tree too slowly to knock it over and your tires just spin.
 *
 * Hank's rule: drive into a tree slower than 15 mph and the wheels spin in
 * place, throwing up grass and dirt, and the grass under them wears away to a
 * bald dirt patch that grows the longer you spin. Faster than 15 mph is a
 * crash instead (lib/treeCrash.ts).
 *
 * The rules are pure functions here; components/TreeSpin.tsx draws the spray
 * and the patches, and components/NearGrass.tsx hides the grass on them.
 */
import { CRASH_MIN_SPEED } from "./treeCrash";

/**
 * A worn spot of bare dirt where a tire spun (or a kid pulled grass).
 * `hour` is the game hour it was last worn bare; from then it grows back
 * over REGROW_HOURS. Missing means "just now" (set on the next regrow tick).
 */
export type BaldPatch = { x: number; z: number; r: number; hour?: number };

/** Bare spots grow back like sown grass: two game days to a real lawn. */
export const REGROW_HOURS = 48;

/** 0 bare just now, 1 grass again. */
export function patchGrowth(p: BaldPatch, nowHour: number): number {
  if (p.hour === undefined) return 0;
  return Math.min(1, Math.max(0, (nowHour - p.hour) / REGROW_HOURS));
}

/**
 * Start the clock on fresh patches and forget the ones that have grown back.
 * Same array back (by reference) when nothing changed.
 */
export function regrowPatches(
  patches: readonly BaldPatch[],
  nowHour: number,
): BaldPatch[] {
  let changed = false;
  const out: BaldPatch[] = [];
  for (const p of patches) {
    if (p.hour === undefined) {
      out.push({ ...p, hour: nowHour });
      changed = true;
    } else if (nowHour - p.hour >= REGROW_HOURS) changed = true;
    else out.push(p);
  }
  return changed ? out : (patches as BaldPatch[]);
}

/** How wide the bare dirt still is, for hiding the near grass: it closes in as it fills. */
export function bareRadius(p: BaldPatch, nowHour: number): number {
  const g = patchGrowth(p, nowHour);
  // Bare until it sprouts, then the blades creep back in from the edge.
  return g < 0.25 ? p.r : p.r * Math.max(0, 1 - (g - 0.25) / 0.6);
}

/** Faster than this the ride is rolling, not stuck spinning against a tree. */
export const SPIN_STUCK_SPEED = 1.5;
/** A new patch starts this wide and grows to this wide, in meters. */
export const PATCH_START = 0.22;
export const PATCH_MAX = 0.85;
/** Meters of radius a patch gains per second of spinning. */
export const PATCH_GROWTH = 0.12;
/** A spinning tire this close to a patch wears that same patch bigger. */
export const PATCH_MERGE = 0.4;
/** The world remembers this many patches; the oldest grow back first. */
export const MAX_PATCHES = 240;
/** Tree trunks are about this wide for every scale-1 tree (see Props colliders). */
export const TRUNK_HALF = 0.19;

/**
 * The tree the ride's nose (or tail, backing up) is pressed against, or null.
 *
 * `push` is +1 for gas, -1 for reverse. A tree counts when its trunk sits
 * just past the bumper and inside the ride's width.
 */
export function treeInTheWay<T extends { x: number; z: number; scale: number }>(
  ride: { x: number; z: number; heading: number },
  size: { length: number; width: number },
  push: number,
  trees: readonly T[],
): T | null {
  if (!push) return null;
  const fx = Math.sin(ride.heading) * Math.sign(push),
    fz = Math.cos(ride.heading) * Math.sign(push);
  let best: T | null = null,
    bestAhead = Infinity;
  for (const t of trees) {
    const dx = t.x - ride.x,
      dz = t.z - ride.z,
      trunk = TRUNK_HALF * t.scale,
      ahead = dx * fx + dz * fz,
      side = Math.abs(dx * fz - dz * fx);
    if (
      ahead > 0 &&
      ahead <= size.length / 2 + trunk + 0.6 &&
      side <= size.width / 2 + trunk + 0.15 &&
      ahead < bestAhead
    ) {
      best = t;
      bestAhead = ahead;
    }
  }
  return best;
}

/** Spinning in place against a tree: gas on, barely moving, tree in the way. */
export function spinningAgainstTree(c: {
  /** Ride speed, meters per second. */
  speed: number;
  /** Engine push: positive for gas, negative for reverse, 0 for none. */
  engine: number;
  treeAhead: boolean;
}): boolean {
  return (
    c.treeAhead &&
    Math.abs(c.engine) > 0 &&
    Math.abs(c.speed) < SPIN_STUCK_SPEED &&
    Math.abs(c.speed) <= CRASH_MIN_SPEED
  );
}

/**
 * Wear the ground under one spinning tire for `dt` seconds: grow the patch it
 * is on, or start a new one. Keeps only the newest MAX_PATCHES.
 */
export function wearPatch(
  patches: readonly BaldPatch[],
  at: { x: number; z: number },
  dt: number,
): BaldPatch[] {
  const grow = Math.max(0, dt) * PATCH_GROWTH;
  let index = -1,
    nearest = PATCH_MERGE;
  patches.forEach((p, i) => {
    const d = Math.hypot(p.x - at.x, p.z - at.z);
    if (d <= Math.max(nearest, p.r * 0.6)) {
      nearest = d;
      index = i;
    }
  });
  if (index >= 0)
    return patches.map((p, i) =>
      // Wearing it again makes it bare again: the regrow clock restarts.
      i === index ? { x: p.x, z: p.z, r: Math.min(PATCH_MAX, p.r + grow) } : p,
    );
  return [...patches, { x: at.x, z: at.z, r: PATCH_START + grow }].slice(
    -MAX_PATCHES,
  );
}

/** True where a worn patch has scrubbed the grass away. */
export function isBald(
  patches: readonly BaldPatch[],
  x: number,
  z: number,
): boolean {
  return patches.some((p) => Math.hypot(p.x - x, p.z - z) < p.r);
}

/** The patches closest to a spot, nearest first: what the grass shader hides. */
export function nearestPatches(
  patches: readonly BaldPatch[],
  at: { x: number; z: number },
  count: number,
  range = 30,
): BaldPatch[] {
  return patches
    .map((p) => ({ p, d: Math.hypot(p.x - at.x, p.z - at.z) }))
    .filter((e) => e.d < range)
    .sort((a, b) => a.d - b.d)
    .slice(0, count)
    .map((e) => e.p);
}

/** Only well-formed patches survive a load from storage. */
export function parsePatches(raw: unknown): BaldPatch[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (p): p is BaldPatch =>
        !!p &&
        typeof p === "object" &&
        [p.x, p.z, p.r].every((n) => typeof n === "number" && Number.isFinite(n)),
    )
    .map((p) => ({
      x: p.x,
      z: p.z,
      r: Math.min(PATCH_MAX, Math.max(0, p.r)),
      ...(typeof p.hour === "number" && Number.isFinite(p.hour)
        ? { hour: p.hour }
        : {}),
    }))
    .slice(-MAX_PATCHES);
}

/**
 * Live, unsaved state shared by the ride, the spray and the grass.
 * `engine` is written by components/Vehicle.tsx each frame; `spin` (0..1) is
 * how hard the tires are spinning against a tree, read back by the wheels.
 */
export const treeSpinLive = {
  engine: 0,
  spin: 0,
  patches: [] as BaldPatch[],
  /** Bumped whenever the patches change, so the grass knows to refresh. */
  version: 0,
};

/** Kept outside the save (no save-schema change): just a list of dirt spots. */
export const PATCH_STORAGE_KEY = "four-wheeler-3d-bald-patches";

export function loadPatches(): void {
  if (typeof window === "undefined") return;
  try {
    treeSpinLive.patches = parsePatches(
      JSON.parse(window.localStorage.getItem(PATCH_STORAGE_KEY) ?? "[]"),
    );
    treeSpinLive.version++;
  } catch {
    treeSpinLive.patches = [];
  }
}

export function savePatches(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      PATCH_STORAGE_KEY,
      JSON.stringify(
        treeSpinLive.patches.map((p) => ({
          x: +p.x.toFixed(2),
          z: +p.z.toFixed(2),
          r: +p.r.toFixed(3),
          ...(p.hour === undefined ? {} : { hour: +p.hour.toFixed(2) }),
        })),
      ),
    );
  } catch {
    // Storage full or blocked: the patches still last this visit.
  }
}
