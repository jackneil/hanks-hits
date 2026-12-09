import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { HUB_BUILDINGS } from "../components/Buildings";
import { hubSolids } from "../components/architecture/hub";
import { hubInteriorSolids } from "../components/architecture/interiors";
import { elevatorSolids, farmSiloSolids } from "../components/architecture/grain";
import { YARD_SOLIDS } from "../components/YardProp";
import { stationSolidBoxes } from "../components/Train";
import { YARD_NAMES } from "../lib/activities";
import type { Solid } from "../components/architecture/kit";

/**
 * Hank's rule: "you should not be able to walk through anything or drive
 * through anything." Every mounted building and prop type must carry a
 * collider; doorways and the walk-in interiors stay open.
 */
const box = (s: Solid) => {
  // World-axis bounds of a box turned by its yaw.
  const c = Math.abs(Math.cos(s.yaw)),
    n = Math.abs(Math.sin(s.yaw));
  const hx = s.half[0] * c + s.half[2] * n,
    hz = s.half[0] * n + s.half[2] * c;
  return new THREE.Box3(
    new THREE.Vector3(s.center[0] - hx, s.center[1] - s.half[1], s.center[2] - hz),
    new THREE.Vector3(s.center[0] + hx, s.center[1] + s.half[1], s.center[2] + hz),
  );
};

describe("a solid world", () => {
  const hub = hubSolids(HUB_BUILDINGS);

  it("gives every hub building a solid roof mass above its wall colliders", () => {
    for (const b of HUB_BUILDINGS) {
      const roof = hub.find(
        (s) =>
          Math.abs(s.center[0] - b.x) < 0.01 &&
          Math.abs(s.center[2] - b.z) < 0.01 &&
          s.center[1] - s.half[1] >= 2 + b.height - 0.01,
      );
      expect(roof, b.id).toBeDefined();
    }
  });

  it("makes the farmhouse porch posts, railings, tank and chairs solid", () => {
    const house = HUB_BUILDINGS.find((b) => b.id === "house")!;
    const near = hub.filter(
      (s) => Math.abs(s.center[0] - house.x) < 14 && Math.abs(s.center[2] - house.z) < 12 && s.center[1] < 4,
    );
    // 7 posts + 5 railing runs + 2 rockers + swing + A/C + propane tank.
    expect(near.length).toBeGreaterThanOrEqual(17);
  });

  it("keeps every doorway open: no solid sits in the walk-in opening", () => {
    for (const b of HUB_BUILDINGS) {
      const door = b.garage ? 5 : 2.5;
      const probe = new THREE.Box3(
        new THREE.Vector3(b.x - door / 2 + 0.2, 2.1, b.z + b.depth / 2 - 0.3),
        new THREE.Vector3(b.x + door / 2 - 0.2, 2 + 2.6, b.z + b.depth / 2 + 0.6),
      );
      for (const s of hub) expect(box(s).intersectsBox(probe), b.id).toBe(false);
      // Furniture inside stays clear of the way in, too.
      for (const s of hubInteriorSolids(b.id, b.width, b.depth, b.height)) {
        const w = { ...s, center: [s.center[0] + b.x, s.center[1] + 2, s.center[2] + b.z] as Solid["center"] };
        expect(box(w).intersectsBox(probe), `${b.id} furniture`).toBe(false);
      }
    }
  });

  it("furnishes every hub interior with solid furniture", () => {
    for (const b of HUB_BUILDINGS)
      expect(hubInteriorSolids(b.id, b.width, b.depth, b.height).length, b.id).toBeGreaterThan(0);
  });

  it("gives every yard toy and prop a collider, except step-over ground pieces", () => {
    const stepOver = ["sandbox", "garden", "campfire"];
    for (const kind of YARD_NAMES) {
      if (stepOver.includes(kind)) continue;
      expect(YARD_SOLIDS[kind]?.length ?? 0, kind).toBeGreaterThan(0);
    }
  });

  it("makes the grain elevator tower, bin roofs, silo auger and fans solid", () => {
    expect(elevatorSolids().length).toBeGreaterThanOrEqual(5);
    expect(farmSiloSolids().length).toBeGreaterThanOrEqual(5);
  });

  it("makes the train stations solid: platform, canopy, posts, benches, sign", () => {
    expect(stationSolidBoxes().length).toBeGreaterThanOrEqual(10);
  });

  // Every component that mounts a building or a prop in the world must
  // mount colliders next to it. A new prop file without one fails here.
  const MOUNTED: Record<string, string> = {
    "Buildings.tsx": "hub buildings, dog house, interiors",
    "CarWash.tsx": "car wash",
    "Fence.tsx": "pasture fences",
    "Fields.tsx": "grain bins, elevator, silo",
    "Properties.tsx": "plot houses, garages, porches",
    "YardProp.tsx": "playground and yard props",
    "Train.tsx": "train stations",
    "Airport.tsx": "windsock pole",
    "Mudfest.tsx": "hill tower, bleachers, trail markers",
    "MudfestRow.tsx": "Mud Shop and Mud Trucks office",
    "MudfestCampground.tsx": "campground restroom, campers, tents",
    "MudfestSign.tsx": "Mudfest entrance sign",
    "Lumber.tsx": "log stacks",
    "Props.tsx": "trees and rocks",
    "StoreShelves.tsx": "store shelving",
    "StoreDisplays.tsx": "store displays",
    "army/ArmyBase.tsx": "army base",
    "HomeLife.tsx": "home interior furniture",
  };
  for (const [file, what] of Object.entries(MOUNTED))
    it(`${file} mounts colliders for ${what}`, () => {
      const src = readFileSync(join(__dirname, "../components", file), "utf8");
      expect(src).toMatch(/Collider|SolidBoxes/);
    });
});
