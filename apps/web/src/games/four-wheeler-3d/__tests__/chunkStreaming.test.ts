import { describe, expect, it } from "vitest";

import {
  stepChunkWindow,
  windowChunks,
  type ChunkRef,
} from "../components/ChunkStreamer";
import { CHUNK_VIEW_RADIUS } from "../lib/constants";
import { chunkKey, propsForChunk, buildChunkHeights } from "../lib/terrain";

const at = (cx: number, cz: number): ChunkRef => ({
  cx,
  cz,
  key: chunkKey(cx, cz),
});
const middle = { x: 64, z: 64 };

describe("windowChunks", () => {
  it("covers the whole view radius around the middle chunk", () => {
    const window = windowChunks({ cx: 0, cz: 0 });
    const side = CHUNK_VIEW_RADIUS * 2 + 1;
    expect(window).toHaveLength(side * side);
    expect(window.map((c) => c.key)).toContain(chunkKey(0, 0));
  });

  it("stops at the edge of the world", () => {
    const inside = windowChunks({ cx: 0, cz: 0 }).length;
    expect(windowChunks({ cx: -1000, cz: -1000 }).length).toBeLessThan(inside);
  });
});

describe("stepChunkWindow", () => {
  it("adds at most one chunk per step", () => {
    const desired = windowChunks({ cx: 0, cz: 0 });
    let active: ChunkRef[] = [];
    active = stepChunkWindow(active, desired, middle);
    expect(active).toHaveLength(1);
    active = stepChunkWindow(active, desired, middle);
    expect(active).toHaveLength(2);
  });

  it("adds the chunk nearest the player first", () => {
    const desired = windowChunks({ cx: 0, cz: 0 });
    const active = stepChunkWindow([], desired, middle);
    expect(active[0].key).toBe(chunkKey(0, 0));
  });

  it("drops everything that left the window straight away", () => {
    const desired = [at(0, 0), at(0, 1)];
    const active = [at(0, 0), at(9, 9), at(8, 8)];
    const next = stepChunkWindow(active, desired, middle);
    expect(next.map((c) => c.key)).toEqual([chunkKey(0, 0), chunkKey(0, 1)]);
  });

  it("returns the same array when the window is already full", () => {
    const desired = windowChunks({ cx: 0, cz: 0 });
    const active = [...desired];
    expect(stepChunkWindow(active, desired, middle)).toBe(active);
  });

  it("fills a whole fresh window in one step per chunk", () => {
    const desired = windowChunks({ cx: 0, cz: 0 });
    let active: ChunkRef[] = [];
    for (let i = 0; i < desired.length; i++)
      active = stepChunkWindow(active, desired, middle);
    expect(active).toHaveLength(desired.length);
    expect(stepChunkWindow(active, desired, middle)).toBe(active);
  });
});

describe("chunk build caches", () => {
  it("hands back the same arrays for a chunk already built", () => {
    expect(propsForChunk(3, 4)).toBe(propsForChunk(3, 4));
    expect(buildChunkHeights(3, 4, 16).heights).toBe(
      buildChunkHeights(3, 4, 16).heights,
    );
  });

  it("keeps different chunks apart", () => {
    expect(propsForChunk(3, 4)).not.toBe(propsForChunk(4, 3));
  });
});
