import { describe, expect, it } from "vitest";
import {
  HELMET_FREE_MPH,
  helmetFor,
  rideTopSpeedMph,
} from "../components/models/helmets";
import { BIKES } from "../lib/catalog";
import { AIRCRAFT_TYPES, BOAT_TYPES } from "../lib/transport";
import { VEHICLE_IDS } from "../lib/vehicles";

const BICYCLES = ["bike", ...BIKES.map((b) => b[0])];
const MOTOCROSS = ["atv", "moto"];

describe("helmetFor", () => {
  it("covers every land ride in lib/vehicles.ts", () => {
    for (const id of VEHICLE_IDS) {
      const expected =
        id === "foot"
          ? "none"
          : BICYCLES.includes(id)
            ? "bicycle"
            : MOTOCROSS.includes(id)
              ? "motocross"
              : "none";
      expect(helmetFor(id), id).toBe(expected);
    }
  });

  it("puts a bicycle helmet on every bike, BMX and e-bike", () => {
    for (const id of ["bike", "kids", "bmx", "cruiser", "mtb", "road", "ebike", "emtb", "supere"])
      expect(helmetFor(id), id).toBe("bicycle");
  });

  it("puts a motocross helmet on the four-wheeler and the dirt bike", () => {
    expect(helmetFor("atv")).toBe("motocross");
    expect(helmetFor("moto")).toBe("motocross");
  });

  it("leaves the side-by-side, cars, trucks and cabbed machines bare", () => {
    for (const id of ["utv", "truck", "lambo", "muscle", "racecar", "monster", "semi", "firetruck", "rv", "tractor", "midtractor", "bigtractor", "combine", "bigcombine"])
      expect(helmetFor(id), id).toBe("none");
  });

  it("never puts a helmet on boats, aircraft or someone on foot", () => {
    for (const id of [...BOAT_TYPES, ...AIRCRAFT_TYPES, "foot"])
      expect(helmetFor(id), id).toBe("none");
  });

  it("reads each ride's real top speed in its highest gear", () => {
    for (const id of VEHICLE_IDS) {
      if (id === "foot") continue;
      expect(rideTopSpeedMph(id), id).toBeGreaterThan(HELMET_FREE_MPH);
    }
    // The canoe is the slowest boat and still beats 5 mph.
    expect(rideTopSpeedMph("canoe")).toBeGreaterThan(HELMET_FREE_MPH);
    expect(rideTopSpeedMph("foot")).toBe(0);
    expect(rideTopSpeedMph("not-a-ride")).toBe(0);
  });

  it("drops the helmet on any ride that can't beat 5 mph", () => {
    for (const id of [...BICYCLES, ...MOTOCROSS]) {
      expect(helmetFor(id, HELMET_FREE_MPH), id).toBe("none");
      expect(helmetFor(id, 3), id).toBe("none");
      expect(helmetFor(id, HELMET_FREE_MPH + 0.1), id).not.toBe("none");
    }
  });
});
