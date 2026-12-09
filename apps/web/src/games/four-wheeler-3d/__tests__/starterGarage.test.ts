import { describe, expect, it } from "vitest";
import {
  createAdventureProgress,
  starterGarageSlot,
  STARTER_GARAGE_TYPES,
} from "../lib/adventureTypes";
import { LANDMARKS } from "../lib/landmarks";
import { migrateAdventure } from "../lib/migration";
import { tuningFor } from "../lib/vehicles";

/** HANK'S GARAGE, from the building table in components/Buildings.tsx. */
const GARAGE = { width: 16, depth: 12 },
  CLEARANCE = 0.5;

const starterIds = STARTER_GARAGE_TYPES.map(
  (type, i) => [`starter-${type}-${i}`, i] as const,
);

describe("starter rides park inside the garage", () => {
  const fleet = createAdventureProgress().fleet;

  it.each(starterIds)("%s fits between the walls", (id) => {
    const v = fleet[id],
      { length, width } = tuningFor(v.type).chassis;
    // Heading 0 means the chassis length runs along z and the width along x.
    expect(
      Math.abs(v.position.x - LANDMARKS.garage.x) + width / 2,
    ).toBeLessThan(GARAGE.width / 2 - CLEARANCE);
    expect(
      Math.abs(v.position.z - LANDMARKS.garage.z) + length / 2,
    ).toBeLessThan(GARAGE.depth / 2 - CLEARANCE);
  });

  it("keeps every ride clear of its neighbours", () => {
    const boxes = starterIds.map(([id]) => {
      const v = fleet[id],
        { length, width } = tuningFor(v.type).chassis;
      return { x: v.position.x, z: v.position.z, w: width, l: length };
    });
    for (let a = 0; a < boxes.length; a++)
      for (let b = a + 1; b < boxes.length; b++) {
        const gapX =
          Math.abs(boxes[a].x - boxes[b].x) - (boxes[a].w + boxes[b].w) / 2;
        const gapZ =
          Math.abs(boxes[a].z - boxes[b].z) - (boxes[a].l + boxes[b].l) / 2;
        expect(Math.max(gapX, gapZ)).toBeGreaterThan(CLEARANCE);
      }
  });
});

const oldSpot = (i: number) => ({
  x: LANDMARKS.garage.x - 14 + i * 5.55,
  y: 0,
  z: LANDMARKS.garage.z - 1,
});

describe("migrating old saved starter rides", () => {
  it("moves a starter truck sitting at its old spot into the new slot", () => {
    const saved = createAdventureProgress();
    saved.fleet["starter-truck-1"].position = oldSpot(1);
    const slot = starterGarageSlot(1),
      moved = migrateAdventure(saved).fleet["starter-truck-1"];
    expect(moved.position.x).toBeCloseTo(LANDMARKS.garage.x + slot.x, 5);
    expect(moved.position.z).toBeCloseTo(LANDMARKS.garage.z + slot.z, 5);
  });

  it("still moves one nudged slightly off the old spot", () => {
    const saved = createAdventureProgress();
    saved.fleet["starter-truck-4"].position = {
      ...oldSpot(4),
      x: oldSpot(4).x + 0.5,
    };
    const slot = starterGarageSlot(4);
    expect(
      migrateAdventure(saved).fleet["starter-truck-4"].position.x,
    ).toBeCloseTo(LANDMARKS.garage.x + slot.x, 5);
  });

  it("leaves a truck the player parked somewhere else alone", () => {
    const saved = createAdventureProgress(),
      away = { x: 120, y: 0, z: -60 };
    saved.fleet["starter-truck-1"].position = away;
    expect(migrateAdventure(saved).fleet["starter-truck-1"].position).toEqual(
      away,
    );
  });

  it("leaves a truck the player is driving alone", () => {
    const saved = createAdventureProgress();
    saved.fleet["starter-truck-1"].position = oldSpot(1);
    saved.fleet["starter-truck-1"].parked = false;
    expect(migrateAdventure(saved).fleet["starter-truck-1"].position).toEqual(
      oldSpot(1),
    );
  });
});
