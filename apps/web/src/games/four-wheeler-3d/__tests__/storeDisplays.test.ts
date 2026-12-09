import { describe, expect, it } from "vitest";

import { HUB_BUILDINGS } from "../components/Buildings";
import { hubBounds } from "../lib/landmarks";
import { TRANSPORT_TUNING } from "../lib/transport";
import { VEHICLE_TUNING, type VehicleId } from "../lib/vehicles";
import {
  DOOR_CLEARANCE,
  STORE_DISPLAYS,
  doorPosition,
  resolveDisplays,
  validateDisplays,
} from "../lib/storeDisplays";

describe("store displays", () => {
  it("passes its own layout guard", () => {
    expect(validateDisplays()).toEqual([]);
  });

  it("gives every hub store at least one showpiece", () => {
    const stores = [
      "dealership",
      "boatDealer",
      "anyStore",
      "huntStore",
      "flyStore",
      "standStore",
      "saddleShop",
      "bucketShop",
      "bikeStore",
      "customGarage",
      "farmBarn",
    ];
    for (const id of stores)
      expect(
        STORE_DISPLAYS.some((s) => s.storeId === id),
        `${id} has no display`,
      ).toBe(true);
  });

  it("keeps every spot inside the hub", () => {
    for (const r of resolveDisplays()) {
      expect(r.x).toBeGreaterThanOrEqual(hubBounds.minX);
      expect(r.x).toBeLessThanOrEqual(hubBounds.maxX);
      expect(r.z).toBeGreaterThanOrEqual(hubBounds.minZ);
      expect(r.z).toBeLessThanOrEqual(hubBounds.maxZ);
    }
  });

  it("keeps every doorway clear", () => {
    for (const r of resolveDisplays())
      for (const b of HUB_BUILDINGS) {
        const door = doorPosition(b);
        expect(
          Math.hypot(r.x - door.x, r.z - door.z),
          `${r.spot.id} vs ${b.id} door`,
        ).toBeGreaterThanOrEqual(DOOR_CLEARANCE);
      }
  });

  it("never puts a spot inside another building's footprint", () => {
    for (const r of resolveDisplays())
      for (const b of HUB_BUILDINGS) {
        if (b.id === r.spot.storeId) continue;
        const hit =
          Math.abs(r.x - b.x) < r.halfX + b.width / 2 &&
          Math.abs(r.z - b.z) < r.halfZ + b.depth / 2;
        expect(hit, `${r.spot.id} overlaps ${b.id}`).toBe(false);
      }
  });

  it("only references vehicles and transports that exist", () => {
    for (const spot of STORE_DISPLAYS) {
      if (spot.item.kind === "vehicle")
        expect(
          VEHICLE_TUNING[spot.item.type as VehicleId],
          spot.item.type,
        ).toBeTruthy();
      if (spot.item.kind === "transport")
        expect(TRANSPORT_TUNING[spot.item.type], spot.item.type).toBeTruthy();
    }
  });

  it("uses a unique id per spot", () => {
    const ids = STORE_DISPLAYS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
