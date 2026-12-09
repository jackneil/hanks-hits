import { describe, expect, it } from "vitest";
import {
  isBald,
  MAX_PATCHES,
  nearestPatches,
  PATCH_MAX,
  PATCH_START,
  parsePatches,
  spinningAgainstTree,
  treeInTheWay,
  wearPatch,
} from "../lib/treeSpin";

const ride = { x: 0, z: 0, heading: 0 }; // facing +Z
const size = { length: 2, width: 1.2 };
const tree = (x: number, z: number) => ({ x, z, scale: 1 });

describe("tree in the way", () => {
  it("finds the trunk right at the bumper", () => {
    expect(treeInTheWay(ride, size, 1, [tree(0, 1.3)])).not.toBeNull();
    expect(treeInTheWay(ride, size, 1, [tree(0.5, 1.3)])).not.toBeNull();
  });
  it("ignores trees off to the side, far ahead, or behind", () => {
    expect(treeInTheWay(ride, size, 1, [tree(2, 1.3)])).toBeNull();
    expect(treeInTheWay(ride, size, 1, [tree(0, 5)])).toBeNull();
    expect(treeInTheWay(ride, size, 1, [tree(0, -1.3)])).toBeNull();
    expect(treeInTheWay(ride, size, 0, [tree(0, 1.3)])).toBeNull();
  });
  it("backing up looks behind", () => {
    expect(treeInTheWay(ride, size, -1, [tree(0, -1.3)])).not.toBeNull();
  });
});

describe("spinning against a tree", () => {
  it("spins only with gas on, a tree ahead, and barely moving", () => {
    expect(spinningAgainstTree({ speed: 0.2, engine: 500, treeAhead: true })).toBe(true);
    expect(spinningAgainstTree({ speed: 0.2, engine: -500, treeAhead: true })).toBe(true);
    expect(spinningAgainstTree({ speed: 0.2, engine: 0, treeAhead: true })).toBe(false);
    expect(spinningAgainstTree({ speed: 0.2, engine: 500, treeAhead: false })).toBe(false);
    expect(spinningAgainstTree({ speed: 5, engine: 500, treeAhead: true })).toBe(false);
  });
});

describe("bald patches", () => {
  it("starts a patch, then grows it the longer you spin, up to a cap", () => {
    let p = wearPatch([], { x: 1, z: 1 }, 0.1);
    expect(p).toHaveLength(1);
    expect(p[0].r).toBeGreaterThan(PATCH_START);
    const first = p[0].r;
    p = wearPatch(p, { x: 1.05, z: 1 }, 1);
    expect(p).toHaveLength(1);
    expect(p[0].r).toBeGreaterThan(first);
    for (let i = 0; i < 100; i++) p = wearPatch(p, { x: 1, z: 1 }, 1);
    expect(p[0].r).toBe(PATCH_MAX);
  });
  it("each tire gets its own patch", () => {
    let p = wearPatch([], { x: 0, z: 0 }, 0.1);
    p = wearPatch(p, { x: 1.4, z: 0 }, 0.1);
    expect(p).toHaveLength(2);
  });
  it("forgets the oldest past the cap", () => {
    let p: ReturnType<typeof wearPatch> = [];
    for (let i = 0; i < MAX_PATCHES + 10; i++) p = wearPatch(p, { x: i * 3, z: 0 }, 0.1);
    expect(p).toHaveLength(MAX_PATCHES);
    expect(p[0].x).toBe(30);
  });
  it("knows where the grass is gone and which patches are near", () => {
    const p = [{ x: 0, z: 0, r: 0.5 }, { x: 10, z: 0, r: 0.5 }, { x: 100, z: 0, r: 0.5 }];
    expect(isBald(p, 0.2, 0)).toBe(true);
    expect(isBald(p, 1, 0)).toBe(false);
    expect(nearestPatches(p, { x: 9, z: 0 }, 2).map((q) => q.x)).toEqual([10, 0]);
  });
  it("loads only well-formed patches", () => {
    expect(parsePatches("nope")).toEqual([]);
    expect(parsePatches([{ x: 1, z: 2, r: 9 }, { x: "a" }, null])).toEqual([
      { x: 1, z: 2, r: PATCH_MAX },
    ]);
  });
});
