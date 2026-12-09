import { describe, it, expect } from "vitest";

import {
  fenceLayout,
  gateOpening,
  type FenceGate,
  type FenceRect,
} from "../lib/fence";
import { COW_PEN, HORSE_PEN, LANDMARKS, hubBounds } from "../lib/landmarks";
import { cowBounds, horseBounds } from "../lib/farmRuntime";

const rect: FenceRect = { minX: -10, maxX: 10, minZ: -7, maxZ: 7 };
const gate: FenceGate = { side: "south", center: 0, width: 4 };

/** Does a rail overlap the gate opening on the same side line? */
function crossesGate(
  rail: { x1: number; z1: number; x2: number; z2: number },
  r: FenceRect,
  g: FenceGate,
) {
  const open = gateOpening(r, g);
  if (g.side === "north" || g.side === "south") {
    if (rail.z1 !== open.z1 || rail.z2 !== open.z1) return false;
    return (
      Math.min(rail.x1, rail.x2) < open.x2 &&
      Math.max(rail.x1, rail.x2) > open.x1
    );
  }
  if (rail.x1 !== open.x1 || rail.x2 !== open.x1) return false;
  return (
    Math.min(rail.z1, rail.z2) < open.z2 && Math.max(rail.z1, rail.z2) > open.z1
  );
}

describe("fenceLayout", () => {
  it("puts every post on the rectangle edge", () => {
    const { posts } = fenceLayout(rect, gate);
    for (const p of posts) {
      const onX = p.x === rect.minX || p.x === rect.maxX;
      const onZ = p.z === rect.minZ || p.z === rect.maxZ;
      expect(onX || onZ).toBe(true);
      expect(p.x).toBeGreaterThanOrEqual(rect.minX);
      expect(p.x).toBeLessThanOrEqual(rect.maxX);
      expect(p.z).toBeGreaterThanOrEqual(rect.minZ);
      expect(p.z).toBeLessThanOrEqual(rect.maxZ);
    }
  });

  it("uses a sane number of posts for the perimeter", () => {
    const { posts } = fenceLayout(rect, gate, 2.2);
    const perimeter = 2 * (rect.maxX - rect.minX) + 2 * (rect.maxZ - rect.minZ);
    // Roughly one post per span, minus the gate, and never a runaway count.
    expect(posts.length).toBeGreaterThan(perimeter / 2.2 / 2);
    expect(posts.length).toBeLessThan(perimeter / 2.2 + 12);
  });

  it("leaves no rail across the gate opening", () => {
    const { rails } = fenceLayout(rect, gate);
    expect(rails.some((r) => crossesGate(r, rect, gate))).toBe(false);
  });

  it("closes the ring everywhere except the gate", () => {
    const { rails } = fenceLayout(rect, gate);
    const covered = (side: "north" | "south" | "east" | "west") =>
      rails
        .filter((r) =>
          side === "north"
            ? r.z1 === rect.minZ && r.z2 === rect.minZ
            : side === "south"
              ? r.z1 === rect.maxZ && r.z2 === rect.maxZ
              : side === "west"
                ? r.x1 === rect.minX && r.x2 === rect.minX
                : r.x1 === rect.maxX && r.x2 === rect.maxX,
        )
        .reduce((sum, r) => sum + Math.hypot(r.x2 - r.x1, r.z2 - r.z1), 0);
    const width = rect.maxX - rect.minX;
    const depth = rect.maxZ - rect.minZ;
    expect(covered("north")).toBeCloseTo(width, 6);
    expect(covered("east")).toBeCloseTo(depth, 6);
    expect(covered("west")).toBeCloseTo(depth, 6);
    // The gated side is short by exactly the opening.
    expect(covered("south")).toBeCloseTo(width - gate.width, 6);
  });

  it("puts the gate on whichever side was asked for", () => {
    for (const side of ["north", "south", "east", "west"] as const) {
      const g: FenceGate = { side, center: 0, width: 4 };
      const { rails } = fenceLayout(rect, g);
      expect(rails.some((r) => crossesGate(r, rect, g))).toBe(false);
      // Only the requested side loses length.
      const open = gateOpening(rect, g);
      const onOpenLine = rails.filter((r) =>
        side === "north" || side === "south"
          ? r.z1 === open.z1 && r.z2 === open.z1
          : r.x1 === open.x1 && r.x2 === open.x1,
      );
      const length = onOpenLine.reduce(
        (sum, r) => sum + Math.hypot(r.x2 - r.x1, r.z2 - r.z1),
        0,
      );
      const full =
        side === "north" || side === "south"
          ? rect.maxX - rect.minX
          : rect.maxZ - rect.minZ;
      expect(length).toBeCloseTo(full - g.width, 6);
    }
  });

  it("keeps posts on both corners of every side", () => {
    const { posts } = fenceLayout(rect, gate);
    const has = (x: number, z: number) =>
      posts.some((p) => p.x === x && p.z === z);
    expect(has(rect.minX, rect.minZ)).toBe(true);
    expect(has(rect.maxX, rect.minZ)).toBe(true);
    expect(has(rect.minX, rect.maxZ)).toBe(true);
    expect(has(rect.maxX, rect.maxZ)).toBe(true);
  });
});

describe("farm pen fences", () => {
  const cow: FenceRect = {
    minX: COW_PEN.x - COW_PEN.halfX,
    maxX: COW_PEN.x + COW_PEN.halfX,
    minZ: COW_PEN.z - COW_PEN.halfZ,
    maxZ: COW_PEN.z + COW_PEN.halfZ,
  };
  const horse: FenceRect = {
    minX: HORSE_PEN.x - HORSE_PEN.w / 2,
    maxX: HORSE_PEN.x + HORSE_PEN.w / 2,
    minZ: HORSE_PEN.z - HORSE_PEN.h / 2,
    maxZ: HORSE_PEN.z + HORSE_PEN.h / 2,
  };

  it("sits outside where the animals wander", () => {
    expect(cow.minX).toBeLessThan(cowBounds.minX);
    expect(cow.maxX).toBeGreaterThan(cowBounds.maxX);
    expect(cow.minZ).toBeLessThan(cowBounds.minZ);
    expect(cow.maxZ).toBeGreaterThan(cowBounds.maxZ);
    expect(horse.minX).toBeLessThan(horseBounds.minX);
    expect(horse.maxX).toBeGreaterThan(horseBounds.maxX);
    expect(horse.minZ).toBeLessThan(horseBounds.minZ);
    expect(horse.maxZ).toBeGreaterThan(horseBounds.maxZ);
  });

  it("gives both pens a usable south gate", () => {
    for (const r of [cow, horse]) {
      const g: FenceGate = {
        side: "south",
        center: (r.minX + r.maxX) / 2,
        width: 4,
      };
      const { rails, posts } = fenceLayout(r, g);
      expect(posts.length).toBeGreaterThan(8);
      expect(rails.some((rail) => crossesGate(rail, r, g))).toBe(false);
    }
  });

  it("keeps the car wash clear of the horse pen and inside the hub", () => {
    const wash = LANDMARKS.carWash;
    // Roof half width is 4.2 m, so this is the real western edge of the wash.
    expect(wash.x + 4.2).toBeLessThan(horse.minX - 5);
    expect(wash.x - 4.2).toBeGreaterThan(hubBounds.minX);
    expect(
      Math.hypot(
        wash.x - LANDMARKS.customGarage.x,
        wash.z - LANDMARKS.customGarage.z,
      ),
    ).toBeGreaterThan(20);
  });
});
