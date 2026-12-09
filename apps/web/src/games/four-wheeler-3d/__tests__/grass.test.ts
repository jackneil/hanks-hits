import { describe, it, expect } from "vitest";

import { hubBounds, LAKE } from "../lib/landmarks";
import { chunkCoordsFor, isRoad, surfaceAt } from "../lib/terrain";
import {
  BLADES_PER_TUFT,
  FAR_RING,
  GRASS_GROWTH_PER_DAY,
  GRASS_MAX_HEIGHT,
  GRASS_MIN_HEIGHT,
  MAX_BLADES_PER_CHUNK,
  MAX_CUT_CHUNKS,
  blocksTallGrass,
  cutGrassChunk,
  grassBladesForChunk,
  grassChunkKeyFor,
  grassHeightFor,
} from "../lib/grass";
import { inMud, MUD_PATCHES } from "../lib/activities";

/** Open farmland well north west of the lake, off every road and pad. */
const FIELD = chunkCoordsFor(-900, -900);

describe("grass growth", () => {
  it("starts short on day one", () => {
    expect(grassHeightFor(1, undefined)).toBeCloseTo(GRASS_MIN_HEIGHT);
  });

  it("grows the same small amount every game day", () => {
    expect(grassHeightFor(2, undefined)).toBeCloseTo(
      GRASS_MIN_HEIGHT + GRASS_GROWTH_PER_DAY,
    );
    expect(grassHeightFor(5, undefined)).toBeCloseTo(
      GRASS_MIN_HEIGHT + 4 * GRASS_GROWTH_PER_DAY,
    );
  });

  it("never grows past knee high", () => {
    expect(grassHeightFor(200, undefined)).toBe(GRASS_MAX_HEIGHT);
    expect(grassHeightFor(1000, 1)).toBe(GRASS_MAX_HEIGHT);
    // The cap is reached in under a fortnight, so it is a visible change.
    expect(grassHeightFor(12, 1)).toBe(GRASS_MAX_HEIGHT);
  });

  it("never goes backwards or below the cut height", () => {
    let previous = 0;
    for (let day = 1; day <= 40; day++) {
      const height = grassHeightFor(day, 1);
      expect(height).toBeGreaterThanOrEqual(previous);
      expect(height).toBeGreaterThanOrEqual(GRASS_MIN_HEIGHT);
      previous = height;
    }
    // A day before the cut (a clock that rolled back) still clamps to stubble.
    expect(grassHeightFor(3, 9)).toBe(GRASS_MIN_HEIGHT);
  });

  it("resets to stubble on the day it is cut, then grows again", () => {
    expect(grassHeightFor(20, undefined)).toBe(GRASS_MAX_HEIGHT);
    expect(grassHeightFor(20, 20)).toBe(GRASS_MIN_HEIGHT);
    expect(grassHeightFor(23, 20)).toBeCloseTo(
      GRASS_MIN_HEIGHT + 3 * GRASS_GROWTH_PER_DAY,
    );
  });
});

describe("mowing", () => {
  it("cuts the chunk under the mower", () => {
    const cuts = cutGrassChunk({}, -900, -900, 7);
    expect(cuts[grassChunkKeyFor(-900, -900)]).toBe(7);
    // A spot in the next chunk over is untouched.
    expect(cuts[grassChunkKeyFor(-900 + 128, -900)]).toBeUndefined();
  });

  it("returns the same record when that chunk was already cut today", () => {
    const cuts = cutGrassChunk({}, -900, -900, 7);
    expect(cutGrassChunk(cuts, -902, -902, 7)).toBe(cuts);
    expect(cutGrassChunk(cuts, -902, -902, 8)).not.toBe(cuts);
  });

  it("stays bounded by forgetting the oldest cuts", () => {
    let cuts: Record<string, number> = {};
    for (let i = 0; i < MAX_CUT_CHUNKS + 50; i++)
      cuts = cutGrassChunk(cuts, i * 128 + 64, -900, i + 1);
    expect(Object.keys(cuts).length).toBe(MAX_CUT_CHUNKS);
    // The first chunks mowed are the ones dropped; the newest all survive.
    expect(cuts[grassChunkKeyFor(64, -900)]).toBeUndefined();
    expect(cuts[grassChunkKeyFor((MAX_CUT_CHUNKS + 49) * 128 + 64, -900)]).toBe(
      MAX_CUT_CHUNKS + 50,
    );
  });
});

describe("grass placement", () => {
  const blades = grassBladesForChunk(FIELD.cx, FIELD.cz, 0);

  it("fills an open field with thick grass", () => {
    expect(blades.length).toBeGreaterThan(500);
  });

  it("stays inside the per chunk draw budget", () => {
    expect(blades.length).toBeLessThanOrEqual(MAX_BLADES_PER_CHUNK);
    // No tuft can produce more than its blade count, however the seed falls.
    expect(blades.length).toBeLessThanOrEqual(400 * BLADES_PER_TUFT);
  });

  it("never grows on roads, in the hub, in the lake or in a mud pit", () => {
    for (const blade of blades) {
      expect(isRoad(blade.x, blade.z)).toBe(false);
      expect(surfaceAt(blade.x, blade.z)).toBe("grass");
      expect(inMud(blade.x, blade.z)).toBe(false);
      const inHub =
        blade.x > hubBounds.minX &&
        blade.x < hubBounds.maxX &&
        blade.z > hubBounds.minZ &&
        blade.z < hubBounds.maxZ;
      expect(inHub).toBe(false);
    }
  });

  it("keeps the whole hub compound and every mud pit clear", () => {
    const hubChunk = chunkCoordsFor(
      (hubBounds.minX + hubBounds.maxX) / 2,
      (hubBounds.minZ + hubBounds.maxZ) / 2,
    );
    for (const blade of grassBladesForChunk(hubChunk.cx, hubChunk.cz, 0))
      expect(blocksTallGrass(blade.x, blade.z)).toBe(false);
    for (const pit of MUD_PATCHES) {
      const chunk = chunkCoordsFor(pit.x, pit.z);
      for (const blade of grassBladesForChunk(chunk.cx, chunk.cz, 0))
        expect(
          Math.hypot(blade.x - pit.x, blade.z - pit.z),
        ).toBeGreaterThanOrEqual(pit.radius);
    }
    // Mudfest adds dozens of trail patches: give the full scan room to run.
  }, 30000);

  it("puts nothing in the middle of the lake", () => {
    const lakeChunk = chunkCoordsFor(LAKE.x, LAKE.z);
    expect(grassBladesForChunk(lakeChunk.cx, lakeChunk.cz, 0)).toHaveLength(0);
  });

  it("thins out with distance and stops past the far ring", () => {
    const near = grassBladesForChunk(FIELD.cx, FIELD.cz, 0).length;
    const far = grassBladesForChunk(FIELD.cx, FIELD.cz, FAR_RING).length;
    expect(far).toBeLessThan(near);
    expect(grassBladesForChunk(FIELD.cx, FIELD.cz, FAR_RING + 1)).toHaveLength(
      0,
    );
  });

  it("holds the whole streaming window under 40k blades", () => {
    // The 7 x 7 window is one ring 0 chunk, 8 at ring 1, 16 at ring 2 and 24
    // at ring 3. Worst case is every chunk being open field.
    const perRing = [0, 1, 2].map(
      (ring) => grassBladesForChunk(FIELD.cx, FIELD.cz, ring).length,
    );
    const worst = perRing[0] + 8 * perRing[1] + 16 * perRing[2];
    expect(worst).toBeLessThan(40000);
  });

  it("is deterministic, so a chunk looks the same when you ride back", () => {
    const again = grassBladesForChunk(FIELD.cx, FIELD.cz, 0);
    expect(again).toEqual(blades);
  });
});
