import { describe, expect, it } from "vitest";
import {
  removeSunkVehicle,
  sinksInDeepWater,
  surfaceGrip,
  wadeLimits,
  waterDepthAt,
} from "../lib/water";
import { LAKE } from "../lib/landmarks";
import { heightAt } from "../lib/terrain";
import { tuningFor } from "../lib/vehicles";
import { defaultProgress } from "../lib/store";
import type { AdventureProgress, FleetVehicle } from "../lib/adventureTypes";

describe("waterDepthAt", () => {
  it("is deepest in the middle of the lake", () => {
    const middle = waterDepthAt(LAKE.x, LAKE.z);
    expect(middle).toBeGreaterThan(4);
    expect(middle).toBeCloseTo(-heightAt(LAKE.x, LAKE.z), 5);
  });

  it("gets shallower toward the shore", () => {
    expect(waterDepthAt(LAKE.x + 320, LAKE.z)).toBeLessThan(
      waterDepthAt(LAKE.x + 100, LAKE.z),
    );
  });

  it("is dry outside the lake circle, however low the ground", () => {
    expect(waterDepthAt(LAKE.x + LAKE.r + 1, LAKE.z)).toBe(0);
    expect(waterDepthAt(1500, -1200)).toBe(0);
    expect(waterDepthAt(-400, 0)).toBe(0);
  });
});

describe("wadeLimits", () => {
  it("warns at engine height and stalls when the quad is under", () => {
    const quad = tuningFor("atv");
    const { warn, stall } = wadeLimits(quad);
    expect(warn).toBeCloseTo(0.62, 5);
    expect(stall).toBeCloseTo(1.45, 5);
    expect(stall).toBeGreaterThan(warn);
  });

  it("lifts both marks by 1.2 m with a snorkel", () => {
    const quad = tuningFor("atv");
    const plain = wadeLimits(quad, []);
    const snorkel = wadeLimits(quad, ["mudtires", "snorkel"]);
    expect(snorkel.warn - plain.warn).toBeCloseTo(1.2, 5);
    expect(snorkel.stall - plain.stall).toBeCloseTo(1.2, 5);
  });

  it("lets a taller truck wade deeper than a quad", () => {
    expect(wadeLimits(tuningFor("monster")).stall).toBeGreaterThan(
      wadeLimits(tuningFor("atv")).stall,
    );
  });
});

describe("surfaceGrip", () => {
  it.each([
    [{}, 1, 1],
    [{ snowLevel: 1 }, 0.65, 0.5],
    [{ snowLevel: 0.5 }, 0.825, 0.75],
    [{ weather: "rainy" }, 1, 0.8],
    [{ waterDepth: 0.3 }, 0.7, 0.7],
    [{ snowLevel: 1, weather: "rainy" }, 0.65, 0.4],
  ])("%o gives %s speed and %s grip", (conditions, speed, grip) => {
    const result = surfaceGrip(conditions);
    expect(result.speedFactor).toBeCloseTo(speed, 5);
    expect(result.gripFactor).toBeCloseTo(grip, 5);
  });

  it("never turns the ride around or removes all grip", () => {
    for (const snowLevel of [0, 0.25, 0.6, 1, 5, -3]) {
      const { speedFactor, gripFactor } = surfaceGrip({
        snowLevel,
        weather: "rainy",
        waterDepth: 0.5,
      });
      expect(speedFactor).toBeGreaterThan(0.3);
      expect(gripFactor).toBeGreaterThan(0.2);
      expect(speedFactor).toBeLessThanOrEqual(1);
      expect(gripFactor).toBeLessThanOrEqual(1);
    }
  });
});

function fleetVehicle(id: string, type: string): FleetVehicle {
  return {
    id,
    type,
    position: { x: 0, y: 0, z: 0 },
    heading: 0,
    paint: "#ff0000",
    speedUpgrade: 0,
    mud: 0,
    cargo: [],
    hitch: null,
    parked: true,
    purchasePrice: 100,
    capacity: 0,
    cornLoad: 0,
    parts: [],
    logLoad: 0,
    rackChainsaw: false,
    damage: 0,
    wear: 0,
    hours: 0,
    grainLoad: 0,
    grainType: null,
  };
}

describe("sinking in deep water", () => {
  it("keeps four-wheelers and sinks everything else", () => {
    expect(sinksInDeepWater("atv")).toBe(false);
    expect(sinksInDeepWater("utv")).toBe(false);
    for (const type of ["truck", "moto", "semi", "monster", "tractor", "bmx"])
      expect(sinksInDeepWater(type)).toBe(true);
  });

  it("removes the sunk ride from the fleet, the active slot and the garage", () => {
    const base = defaultProgress.adventure;
    const adventure: AdventureProgress = {
      ...base,
      activeVehicleId: "truck-1",
      fleet: {
        ...base.fleet,
        "truck-1": fleetVehicle("truck-1", "truck"),
        "quad-1": { ...fleetVehicle("quad-1", "atv"), hitch: "truck-1" },
      },
      plots: {
        ...base.plots,
        home: {
          id: "home",
          owned: true,
          sizeLevel: 0,
          buildings: [
            {
              slot: 0,
              type: "garage",
              doorOpen: false,
              parkedVehicleIds: ["truck-1", "quad-1"],
            },
          ],
        },
      },
    };

    const after = removeSunkVehicle(adventure, "truck-1");
    expect(after.fleet["truck-1"]).toBeUndefined();
    expect(after.fleet["quad-1"]).toBeDefined();
    expect(after.fleet["quad-1"].hitch).toBeNull();
    expect(after.activeVehicleId).toBeNull();
    expect(after.plots.home.buildings[0].parkedVehicleIds).toEqual(["quad-1"]);
    // The original is untouched, the way every other progress update works.
    expect(adventure.fleet["truck-1"]).toBeDefined();
  });

  it("leaves the world alone when the ride is already gone", () => {
    const adventure = defaultProgress.adventure;
    expect(removeSunkVehicle(adventure, "nope")).toBe(adventure);
  });
});
