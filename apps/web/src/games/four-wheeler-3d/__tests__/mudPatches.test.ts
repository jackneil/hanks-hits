import { describe, expect, it } from "vitest";
import { MUD_PATCHES } from "../lib/activities";
import { isRoad, surfaceAt } from "../lib/terrain";
import { HALF_WORLD, hubBounds, LAKE } from "../lib/landmarks";

/** How far a point sits outside the hub compound. 0 means it is inside. */
function hubGap(x: number, z: number): number {
  const dx = Math.max(hubBounds.minX - x, 0, x - hubBounds.maxX);
  const dz = Math.max(hubBounds.minZ - z, 0, z - hubBounds.maxZ);
  return Math.hypot(dx, dz);
}

/** The centre plus four points on the rim, north, east, south and west. */
function samples(patch: (typeof MUD_PATCHES)[number]) {
  const points = [{ x: patch.x, z: patch.z }];
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    points.push({
      x: patch.x + Math.cos(angle) * patch.radius,
      z: patch.z + Math.sin(angle) * patch.radius,
    });
  }
  return points;
}

describe("mud pits", () => {
  it("has pits to find", () => {
    expect(MUD_PATCHES.length).toBeGreaterThanOrEqual(26);
  });

  it.each(MUD_PATCHES.map((p, i) => [i, p] as const))(
    "pit %i (%o) stays clear of the hub, the roads, the lake and the world edge",
    (_index, patch) => {
      // 70 m keeps a pit outside the animal force field and the car wash.
      expect(hubGap(patch.x, patch.z)).toBeGreaterThanOrEqual(70);

      for (const point of samples(patch)) {
        expect(isRoad(point.x, point.z)).toBe(false);
        expect(surfaceAt(point.x, point.z)).not.toBe("water");
        expect(Math.hypot(point.x, point.z)).toBeGreaterThan(LAKE.r);
        expect(Math.abs(point.x)).toBeLessThan(HALF_WORLD);
        expect(Math.abs(point.z)).toBeLessThan(HALF_WORLD);
      }
    },
  );

  it("never lets two pits overlap", () => {
    for (let i = 0; i < MUD_PATCHES.length; i++) {
      for (let j = i + 1; j < MUD_PATCHES.length; j++) {
        const a = MUD_PATCHES[i];
        const b = MUD_PATCHES[j];
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(
          a.radius + b.radius,
        );
      }
    }
  });

  it("puts a few pits within a short ride of home", () => {
    const nearHome = MUD_PATCHES.filter((p) => {
      const gap = hubGap(p.x, p.z);
      return gap >= 70 && gap <= 200;
    });
    expect(nearHome.length).toBeGreaterThanOrEqual(3);
  });
});
