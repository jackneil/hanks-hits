/**
 * Thick tall grass: where it grows, how tall it is today, and mowing it down.
 *
 * The ground mesh already paints green over most of the map, but nothing
 * actually stood up out of it. This module turns the sparse decorative grass
 * props into real tufts of blades, and lets every tuft grow a little taller
 * on each game day until it is knee high.
 *
 * Everything here is pure. Placement is a function of the chunk coordinates
 * alone, so a chunk that scrolls out of the streaming window and back grows
 * exactly the same grass when it returns.
 */

import { hubBounds } from "./landmarks";
import { inMud } from "./activities";
import { inMudfest } from "./mudfest";
import {
  chunkCoordsFor,
  chunkKey,
  propsForChunk,
  surfaceAt,
  heightAt,
  type PlacedProp,
} from "./terrain";

// ---------------------------------------------------------------------------
// GROWTH
// ---------------------------------------------------------------------------

/** How tall a freshly cut (or brand new) patch stands, in meters. */
export const GRASS_MIN_HEIGHT = 0.38;
/** How much taller it gets on each new game day. */
export const GRASS_GROWTH_PER_DAY = 0.06;
/** "Kind of tall, not that tall": about knee high on the rider, and no more. */
export const GRASS_MAX_HEIGHT = 0.9;
/** Game day one, the height everything starts from when nothing was ever cut. */
export const GRASS_FIRST_DAY = 1;

/**
 * The height of a patch of grass, in meters.
 *
 * `cutDay` is the game day the mower last went over it, or undefined for
 * ground that has never been mowed, which grows from the first day instead.
 */
export function grassHeightFor(day: number, cutDay?: number): number {
  const from = cutDay ?? GRASS_FIRST_DAY;
  const days = Math.max(0, Math.floor(day) - Math.floor(from));
  return Math.min(
    GRASS_MAX_HEIGHT,
    GRASS_MIN_HEIGHT + days * GRASS_GROWTH_PER_DAY,
  );
}

// ---------------------------------------------------------------------------
// MOWING
// ---------------------------------------------------------------------------

/** The save only ever remembers this many mowed chunks; the oldest cuts fall off. */
export const MAX_CUT_CHUNKS = 300;

/** The chunk a world position falls in, as the key used by the cut record. */
export function grassChunkKeyFor(x: number, z: number): string {
  const { cx, cz } = chunkCoordsFor(x, z);
  return chunkKey(cx, cz);
}

/**
 * Cut the chunk under a world position back down to stubble.
 *
 * Returns the record unchanged (same reference) when that chunk was already
 * cut today, so the caller can cheaply skip writing to the save.
 */
export function cutGrassChunk(
  cuts: Record<string, number>,
  x: number,
  z: number,
  day: number,
): Record<string, number> {
  const key = grassChunkKeyFor(x, z);
  if (cuts[key] === day) return cuts;
  const next = { ...cuts, [key]: day };
  const keys = Object.keys(next);
  if (keys.length <= MAX_CUT_CHUNKS) return next;
  // Over budget: forget the chunks cut longest ago. They just grow back.
  const stale = keys
    .sort((a, b) => next[a] - next[b])
    .slice(0, keys.length - MAX_CUT_CHUNKS);
  for (const old of stale) delete next[old];
  return next;
}

// ---------------------------------------------------------------------------
// PLACEMENT
// ---------------------------------------------------------------------------

/**
 * Blades per tuft, and how far a chunk can be from the player before it gets
 * the cheaper treatment. The streaming window is 7 x 7 chunks (rings 0 to 3).
 *
 * Ring 0 and 1 (9 chunks): every tuft, full blades.
 * Ring 2 (16 chunks): half the tufts, fewer blades.
 * Ring 3 (24 chunks): no tall grass at all; the far fog covers it.
 *
 * Worst case is 9 * 400 * 7 + 16 * 200 * 4 = 38,000 blades over the whole
 * window, one instanced draw call per chunk. `__tests__/grass.test.ts` holds
 * that budget, so re-run it after touching any of these numbers.
 */
export const BLADES_PER_TUFT = 7;
export const FAR_BLADES_PER_TUFT = 4;
export const NEAR_RING = 1;
export const FAR_RING = 2;
/** Tufts thin out to this many blades in the shade under a tree. */
export const SHADED_BLADES_PER_TUFT = 2;
/** A tuft is "under a tree" within this many meters of a trunk. */
export const TREE_SHADE_RADIUS = 4;
/** How wide one tuft spreads, in meters. */
export const TUFT_RADIUS = 0.6;
/** Hard cap per chunk, so a bad seed can never blow the draw budget. */
export const MAX_BLADES_PER_CHUNK = 3200;

/** One blade of tall grass, ready to become an instance matrix. */
export type GrassBlade = {
  /** World meters. */
  x: number;
  z: number;
  /** Ground height, so nothing floats or sinks. */
  y: number;
  rotation: number;
  /** Width multiplier; height comes from `grassHeightFor` at draw time. */
  width: number;
  /** 0..1, scales the shared height so a tuft is not a flat-topped block. */
  heightScale: number;
};

/** True where tall grass would be in the way, in the water or on bare ground. */
export function blocksTallGrass(x: number, z: number): boolean {
  // surfaceAt already reports dirt on every road and sand/water at the lake.
  if (surfaceAt(x, z) !== "grass") return true;
  // The mud pits are the whole point of the mud pits; keep them bare.
  if (inMud(x, z)) return true;
  // Mudfest's open ground is churned mud all over (lib/mudfest.ts).
  if (inMudfest(x, z)) return true;
  // The hub compound is packed yard, with a margin so blades miss the fence.
  if (
    x > hubBounds.minX - 4 &&
    x < hubBounds.maxX + 4 &&
    z > hubBounds.minZ - 4 &&
    z < hubBounds.maxZ + 4
  )
    return true;
  return false;
}

/** The same small hash the terrain props use, so tufts look hand scattered. */
function rand01(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 374761393);
  h = Math.imul(h + (b | 0), 668265263);
  h = Math.imul(h + (c | 0), 2246822519);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Every blade of tall grass in one chunk.
 *
 * Tuft centers reuse the chunk's existing decorative grass props, which are
 * already kept off the roads, the pads, the building plots, the lake and the
 * hub. Each surviving blade is checked again, because a tuft spreads.
 */
export function grassBladesForChunk(
  cx: number,
  cz: number,
  ring = 0,
): GrassBlade[] {
  if (ring > FAR_RING) return [];
  const far = ring > NEAR_RING;
  const placed = propsForChunk(cx, cz);
  const out: GrassBlade[] = [];
  placed.grass.forEach((tuft: PlacedProp, index: number) => {
    // Distance thins the field by dropping whole tufts, not by shrinking them.
    if (far && index % 2 === 1) return;
    if (blocksTallGrass(tuft.x, tuft.z)) return;
    const shaded = placed.trees.some(
      (tree) =>
        Math.hypot(tree.x - tuft.x, tree.z - tuft.z) < TREE_SHADE_RADIUS,
    );
    const blades = shaded
      ? SHADED_BLADES_PER_TUFT
      : far
        ? FAR_BLADES_PER_TUFT
        : BLADES_PER_TUFT;
    for (let i = 0; i < blades; i++) {
      if (out.length >= MAX_BLADES_PER_CHUNK) return;
      const angle = rand01(index, i, 7) * Math.PI * 2;
      const spread = Math.sqrt(rand01(index, i, 11)) * TUFT_RADIUS;
      const x = tuft.x + Math.cos(angle) * spread;
      const z = tuft.z + Math.sin(angle) * spread;
      if (blocksTallGrass(x, z)) continue;
      out.push({
        x,
        z,
        y: heightAt(x, z),
        rotation: rand01(index, i, 13) * Math.PI,
        width: 0.8 + rand01(index, i, 17) * 0.5,
        heightScale: 0.65 + rand01(index, i, 19) * 0.5,
      });
    }
  });
  return out;
}
