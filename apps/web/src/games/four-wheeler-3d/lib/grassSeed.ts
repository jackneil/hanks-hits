/**
 * Grass seed: buy a bag, pour it into a broadcast spreader, drive, and watch
 * a new lawn come up over two game days.
 *
 * Everything in here is pure (plus two tiny live registries at the bottom that
 * the renderers read), so the shop, the E prompt, the spreader runtime and the
 * tests all share one set of numbers.
 *
 *   - The seed lives on the spreader itself, in its `grainLoad` (counted in
 *     seed cells) with `grainType` set to GRASS_SEED_KEY. No new fleet field.
 *   - Sown ground is a compact record of 4 m cells (the terrain lattice), each
 *     holding the game hour it was sown, saved as `adventure.seededGrass`.
 *   - A cell is a real lawn after GROW_HOURS, and is forgotten a day after
 *     that: a finished lawn looks just like the meadow, so the save stays small.
 */

import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import { FIELDS } from "./fields";
import { blocksTallGrass } from "./grass";
import { padWeight } from "./terrain";
import { MUD_PATCHES } from "./activities";
import { MAX_PATCHES, patchGrowth, savePatches, treeSpinLive } from "./treeSpin";

export {
  GRASS_SEED_KEY,
  MAX_SEED_BAGS,
  SEED_BAG_PRICE,
  SPREADER_PRICE,
} from "./grassSeedLimits";
import { GRASS_SEED_KEY } from "./grassSeedLimits";
/** Fleet type of the broadcast spreader (Farm Equipment store). */
export const SPREADER_TYPE = "spreader";

/** Sown ground is tracked in cells this big (the terrain mesh lattice). */
export const SEED_CELL = 4;
/** One bag seeds this many cells: 300 x 16 m2 = 4,800 m2, a big back yard. */
export const CELLS_PER_SEED_BAG = 300;
/** The hopper holds this many bags. */
export const HOPPER_BAGS = 4;
export const HOPPER_CAPACITY = CELLS_PER_SEED_BAG * HOPPER_BAGS;
/** The spinner throws seed this wide, side to side, in meters. */
export const SPREAD_WIDTH = 12;
/** Two game days from bare dirt to a real lawn. */
export const GROW_HOURS = 48;
/** A finished lawn is remembered this much longer, then it is just meadow. */
export const LAWN_KEEP_HOURS = 24;
export { MAX_SEEDED_CELLS, sanitizeSeeded } from "./grassSeedLimits";
import { MAX_SEEDED_CELLS } from "./grassSeedLimits";

export type SeedStage = "seeded" | "sprouting" | "filling" | "lawn";

/** 0 just sown, 1 a real lawn. */
export function seedGrowth(sownHour: number, nowHour: number): number {
  return Math.min(1, Math.max(0, (nowHour - sownHour) / GROW_HOURS));
}

/** "It looks weird, then it looks better, then it looks real." */
export function seedStage(growth: number): SeedStage {
  if (growth < 0.25) return "seeded"; // bare dark soil with seed on it
  if (growth < 0.55) return "sprouting"; // thin bright little spikes
  if (growth < 1) return "filling"; // thicker, still patchy
  return "lawn";
}

/** Game hours since the very start: the clock everything here runs on. */
export function gameHour(day: number, clock: number): number {
  return (Math.max(1, day) - 1) * 24 + clock;
}

export function seedCellOf(x: number, z: number): { cx: number; cz: number } {
  return { cx: Math.floor(x / SEED_CELL), cz: Math.floor(z / SEED_CELL) };
}
export function seedCellKey(x: number, z: number): string {
  const { cx, cz } = seedCellOf(x, z);
  return `${cx},${cz}`;
}

/** True where seed can take: open ground that is not road, pad, crop field, mud or water. */
export function seedableGround(x: number, z: number): boolean {
  if (blocksTallGrass(x, z)) return false;
  if (padWeight(x, z) > 0.2) return false;
  for (const field of FIELDS) {
    const r = field.rect;
    if (x > r.minX - 3 && x < r.maxX + 3 && z > r.minZ - 3 && z < r.maxZ + 3)
      return false;
  }
  for (const pit of MUD_PATCHES)
    if (Math.hypot(x - pit.x, z - pit.z) < pit.radius * 1.25) return false;
  return true;
}

/** The growth (0..1) of the sown cell under a spot, or null if nothing was sown there. */
export function seededGrowthAt(
  cells: Record<string, number>,
  x: number,
  z: number,
  nowHour: number,
): number | null {
  const sown = cells[seedCellKey(x, z)];
  return sown === undefined ? null : seedGrowth(sown, nowHour);
}

/** Is this fleet machine a spreader? */
export const isSpreader = (v: { type: string } | null | undefined) =>
  v?.type === SPREADER_TYPE;

/** Seed cells in a spreader's hopper (0 when it holds anything else). */
export function hopperSeed(v: FleetVehicle | null | undefined): number {
  return v && isSpreader(v) && v.grainType === GRASS_SEED_KEY
    ? Math.max(0, v.grainLoad)
    : 0;
}
/** Bags still in the hopper, for labels ("2.5 bags"). */
export function hopperBags(v: FleetVehicle | null | undefined): number {
  return hopperSeed(v) / CELLS_PER_SEED_BAG;
}

export type SeedResult = { adventure: AdventureProgress; message: string };

/**
 * Pour ONE bag of grass seed into a spreader: the E button. Returns null when
 * nothing can happen (no such spreader), and a friendly message otherwise.
 */
export function fillSpreader(
  a: AdventureProgress,
  spreaderId: string,
): SeedResult | null {
  const v = a.fleet[spreaderId];
  if (!v || !isSpreader(v)) return null;
  const bags = a.inventory[GRASS_SEED_KEY] ?? 0;
  if (bags <= 0)
    return {
      adventure: a,
      message: "You need a Bag of Grass Seed. They're at the Anything Store!",
    };
  const load = hopperSeed(v);
  if (load + CELLS_PER_SEED_BAG > HOPPER_CAPACITY)
    return { adventure: a, message: "The spreader is full! Go spread some seed." };
  const next = load + CELLS_PER_SEED_BAG;
  const left = bags - 1;
  return {
    adventure: {
      ...a,
      inventory: { ...a.inventory, [GRASS_SEED_KEY]: left },
      fleet: {
        ...a.fleet,
        [v.id]: { ...v, grainLoad: next, grainType: GRASS_SEED_KEY },
      },
    },
    message: `Poured in a bag of grass seed! The spreader has ${formatBags(next / CELLS_PER_SEED_BAG)} in it.`,
  };
}

export function formatBags(bags: number): string {
  const rounded = Math.round(bags * 10) / 10;
  return `${rounded} bag${rounded === 1 ? "" : "s"}`;
}

/** Points across the swath, every 2 m, perpendicular to the way you drive. */
function swathPoints(x: number, z: number, heading: number) {
  // Forward is (sin h, cos h), so the side vector is (cos h, -sin h).
  const sx = Math.cos(heading),
    sz = -Math.sin(heading);
  const out: { x: number; z: number }[] = [];
  const half = SPREAD_WIDTH / 2;
  for (let o = -half + 1; o <= half - 1 + 1e-6; o += 2)
    out.push({ x: x + sx * o, z: z + sz * o });
  return out;
}

/**
 * Throw seed across the swath centred on (x, z). Each fresh cell costs one
 * unit of seed; cells already sown less than a lawn's worth ago are skipped,
 * so driving back over new seed never wastes the bag.
 *
 * Returns the same record (by reference) and used 0 when nothing new was sown.
 */
export function spreadSwath(
  cells: Record<string, number>,
  x: number,
  z: number,
  heading: number,
  nowHour: number,
  seedLeft: number,
): { cells: Record<string, number>; used: number } {
  let next: Record<string, number> | null = null;
  let used = 0;
  for (const p of swathPoints(x, z, heading)) {
    if (used >= seedLeft) break;
    const key = seedCellKey(p.x, p.z);
    const sown = (next ?? cells)[key];
    if (sown !== undefined && nowHour - sown < GROW_HOURS) continue;
    // Test the middle of the cell, so the whole lawn agrees on its edges.
    const { cx, cz } = seedCellOf(p.x, p.z);
    if (!seedableGround((cx + 0.5) * SEED_CELL, (cz + 0.5) * SEED_CELL))
      continue;
    next ??= { ...cells };
    next[key] = Math.round(nowHour * 100) / 100;
    used++;
  }
  if (!next) return { cells, used: 0 };
  return { cells: pruneSeeded(next, nowHour), used };
}

/**
 * Forget lawns that finished growing a day ago, then the oldest sowing if the
 * record is still over budget. Same reference back when nothing changed.
 */
export function pruneSeeded(
  cells: Record<string, number>,
  nowHour: number,
): Record<string, number> {
  const keys = Object.keys(cells);
  const old = keys.filter(
    (k) => nowHour - cells[k] > GROW_HOURS + LAWN_KEEP_HOURS,
  );
  if (!old.length && keys.length <= MAX_SEEDED_CELLS) return cells;
  const next = { ...cells };
  for (const k of old) delete next[k];
  const left = Object.keys(next);
  if (left.length > MAX_SEEDED_CELLS)
    for (const k of left
      .sort((a, b) => next[a] - next[b])
      .slice(0, left.length - MAX_SEEDED_CELLS))
      delete next[k];
  return next;
}

// ---------------------------------------------------------------------------
// PULLING GRASS (the crosshair "Rip grass out ground" button calls these)
// ---------------------------------------------------------------------------

/** How big a bare spot one pulled clump leaves, in meters (radius). */
export const PULL_SPOT_RADIUS = 0.32;

/** Live, unsaved: the clumps flying out of the ground right now. */
export const pulledTufts: {
  list: { x: number; z: number; born: number }[];
  version: number;
} = { list: [], version: 0 };

/**
 * The live sown record and clock, written by the seed runtime each frame, so
 * the pull check needs no arguments beyond where you are aiming.
 */
export const seedLive = {
  cells: {} as Record<string, number>,
  hour: 0,
};

/**
 * True where there is grass to pull: meadow grass, or sown grass that has at
 * least sprouted. False on roads, mud, sand, water, pads, crop fields, fresh
 * seed (bare dirt) and spots already pulled or worn bald.
 */
export function canPullGrassAt(x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (!seedableGround(x, z)) return false;
  // A bare spot has nothing to pull until its new grass has filled in.
  for (const p of treeSpinLive.patches)
    if (
      Math.hypot(p.x - x, p.z - z) < p.r &&
      seedStage(patchGrowth(p, seedLive.hour)) !== "filling" &&
      patchGrowth(p, seedLive.hour) < 1
    )
      return false;
  const growth = seededGrowthAt(seedLive.cells, x, z, seedLive.hour);
  return growth === null || seedStage(growth) !== "seeded";
}

/**
 * Rip one clump out of the ground at (x, z): it leaves a small bare dirt spot
 * (remembered with the other bald patches) and the clump, roots and dirt and
 * all, pops up and tumbles down. Does nothing where canPullGrassAt is false.
 */
export function pullGrassAt(x: number, z: number): void {
  if (!canPullGrassAt(x, z)) return;
  // A pulled spot is one more small bald patch, newest last, saved with the rest.
  treeSpinLive.patches = [
    ...treeSpinLive.patches,
    // It grows back from now, like sown seed, over two game days.
    { x, z, r: PULL_SPOT_RADIUS, hour: seedLive.hour },
  ].slice(-MAX_PATCHES);
  treeSpinLive.version++;
  savePatches();
  const now = typeof performance !== "undefined" ? performance.now() : 0;
  pulledTufts.list = [
    ...pulledTufts.list.filter((t) => now - t.born < 30000),
    { x, z, born: now },
  ].slice(-12);
  pulledTufts.version++;
}

/** Live, unsaved: which spreaders are throwing seed this moment (spins the disc). */
export const spreaderLive = { spinning: new Set<string>() };

/** 4 m seed cells along one 128 m terrain chunk. */
const CELLS_PER_CHUNK = 128 / SEED_CELL;
const chunkIndex = new WeakMap<
  Record<string, number>,
  Map<string, Record<string, number>>
>();
/**
 * Just the sown cells inside one terrain chunk, indexed once per record, so
 * every chunk can ask cheaply on every store change.
 */
export function seededInChunk(
  cells: Record<string, number>,
  cx: number,
  cz: number,
): Record<string, number> | null {
  let index = chunkIndex.get(cells);
  if (!index) {
    index = new Map();
    for (const [key, sown] of Object.entries(cells)) {
      const comma = key.indexOf(",");
      const kx = Math.floor(Number(key.slice(0, comma)) / CELLS_PER_CHUNK),
        kz = Math.floor(Number(key.slice(comma + 1)) / CELLS_PER_CHUNK);
      const ck = `${kx},${kz}`;
      let bucket = index.get(ck);
      if (!bucket) index.set(ck, (bucket = {}));
      bucket[key] = sown;
    }
    chunkIndex.set(cells, index);
  }
  return index.get(`${cx},${cz}`) ?? null;
}

/**
 * How tall a blade of tall grass stands on sown ground, as a 0..1 scale:
 * nothing on fresh seed, then it grows in with the lawn. 1 off sown ground.
 */
export function seededBladeScale(
  cells: Record<string, number> | null,
  x: number,
  z: number,
  nowHour: number,
): number {
  if (!cells) return 1;
  const growth = seededGrowthAt(cells, x, z, nowHour);
  if (growth === null) return 1;
  return growth < 0.25 ? 0 : Math.min(1, (growth - 0.25) / 0.75);
}
