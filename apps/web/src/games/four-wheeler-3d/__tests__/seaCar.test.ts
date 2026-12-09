/**
 * King of the Sea and the sea Roadsters (lib/seaCar.ts): prices for every
 * version and battery, upgrades, floating, the car → boat → submarine →
 * boat → car changes, how deep the submarine may go, the save still
 * passing its schema, and old Roadster saves staying exactly the same.
 */
import { describe, expect, it } from "vitest";
import { defaultProgress } from "../lib/store";
import { STORE_CATALOGS } from "../lib/catalog";
import { adventureSchema } from "../lib/adventureSchema";
import { PROGRESS_SCHEMAS } from "@/lib/progress-schemas";
import { tuningFor, VEHICLE_IDS } from "../lib/vehicles";
import { heightAt, SEA_FLOOR } from "../lib/terrain";
import { LAKE } from "../lib/landmarks";
import { fuelKindFor } from "../lib/fuel";
import { hasAutopilot } from "../lib/autopilot";
import { hasLongBattery, isRoadster, jumpCost, LONG_BATTERY, LONG_BATTERY_UPGRADE } from "../lib/teslaRoadster";
import { upgradeableRoadsters, upgradeRoadsterBattery } from "../lib/roadsterBattery";
import { isWatercraft, transportTuning } from "../lib/transport";
import {
  AMPHIBIOUS,
  BEACH_DEPTH,
  BOAT_DEPTH,
  buyKingOfSea,
  buyRoadsterVersion,
  canFloat,
  CAR_DEPTH,
  KING,
  KING_LONG_PRICE,
  KING_PRICE,
  morphAmount,
  roadsterPrice,
  seaAbility,
  seaAuto,
  seaButtons,
  seaTap,
  seaVersionLabel,
  stepSubDepth,
  SUB_DEPTH,
  SUB_KEEL,
  SUB_TOP,
  SUBMARINE,
  subDepthRange,
  upgradeCost,
  upgradeSeaVersion,
  versionOf,
  type SeaMode,
} from "../lib/seaCar";

const AT = { x: -400, y: 3, z: 12 };
const rich = (money = 2_000_000) => ({ ...structuredClone(defaultProgress), money });
const fresh = (before: ReturnType<typeof rich>, after: { adventure: { fleet: Record<string, { type: string; parts: string[] }> } }) =>
  Object.entries(after.adventure.fleet).find(([id]) => !Object.hasOwn(before.adventure.fleet, id))![1];

describe("King of the Sea at the dealership", () => {
  it("is an electric Tesla for $430,000 that Autopilot and the chargers know", () => {
    expect(VEHICLE_IDS).toContain(KING);
    const offer = STORE_CATALOGS.dealership.find((o) => o.key === KING);
    expect(offer?.price).toBe(KING_PRICE);
    expect(tuningFor(KING).price).toBe(KING_PRICE);
    expect(fuelKindFor(KING)).toBe("electric");
    expect(hasAutopilot(KING)).toBe(true);
    // Super fast on land: Roadster-class.
    expect(tuningFor(KING).maxSpeed * 2.237).toBeGreaterThan(200);
    // ...and super fast on water: faster than every boat for sale.
    expect(transportTuning("seacar").maxSpeed).toBeGreaterThan(transportTuning("jetski").maxSpeed * 2);
    expect(isWatercraft("seacar")).toBe(true);
  });

  it("costs $430,000, or $480,000 with the long-lasting battery, and always has the boat and the sub", () => {
    expect(KING_PRICE).toBe(430_000);
    expect(KING_LONG_PRICE).toBe(480_000);
    expect(KING_LONG_PRICE - KING_PRICE).toBe(LONG_BATTERY_UPGRADE);
    for (const long of [false, true]) {
      const p = rich();
      const r = buyKingOfSea(p, AT, long);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.patch.money).toBe(p.money - (long ? 480_000 : 430_000));
      const v = fresh(p, r.patch);
      expect(v.type).toBe(KING);
      expect(v.parts.includes(LONG_BATTERY)).toBe(long);
      expect(seaAbility(v.type, v.parts)).toEqual({ boat: true, sub: true });
      expect(adventureSchema.safeParse(r.patch.adventure).success).toBe(true);
    }
    expect(buyKingOfSea(rich(470_000), AT, true).ok).toBe(false);
    expect(buyKingOfSea(rich(420_000), AT, false).ok).toBe(false);
  });

  it("flies like the Roadster: thrusters, flight, summon and fly-there all know it", () => {
    expect(isRoadster(KING)).toBe(true);
    expect(isRoadster("tesla")).toBe(true);
    expect(isRoadster("cybertruck")).toBe(false);
    // Flying drains like driving with the long-lasting battery, as on the Roadster.
    expect(jumpCost(hasLongBattery([LONG_BATTERY]))).toBe(0);
  });

  it("keeps an old King of the Sea (with or without the submarine part): it flies and dives, nothing charged", () => {
    for (const parts of [[], [SUBMARINE], [SUBMARINE, AMPHIBIOUS]]) {
      expect(seaAbility(KING, parts)).toEqual({ boat: true, sub: true });
      expect(isRoadster(KING)).toBe(true);
      expect(upgradeCost({ type: KING, parts }, "sub")).toBeNull();
      const p = rich(123_456);
      const a = structuredClone(p.adventure);
      const base = Object.values(a.fleet)[0];
      a.fleet.oldking = { ...base, id: "oldking", type: KING, parts: [...parts], paint: "#0f5fa8" };
      const save = { ...structuredClone(defaultProgress), money: p.money, adventure: a };
      expect(PROGRESS_SCHEMAS["four-wheeler-3d"]!.safeParse(save).success).toBe(true);
      expect(save.money).toBe(123_456);
    }
  });

  it("gets the long-lasting battery for the $50,000 difference, like the Roadster", () => {
    const p = rich();
    const r = buyKingOfSea(p, AT, false);
    if (!r.ok) throw new Error(r.message);
    const after = { ...p, ...r.patch };
    const id = Object.keys(r.patch.adventure.fleet).find((k) => !Object.hasOwn(p.adventure.fleet, k))!;
    expect(upgradeableRoadsters(after, KING)).toEqual([id]);
    const up = upgradeRoadsterBattery(after, id);
    if (!up.ok) throw new Error(up.message);
    expect(after.money - up.patch.money).toBe(LONG_BATTERY_UPGRADE);
    expect(hasLongBattery(up.patch.adventure.fleet[id].parts)).toBe(true);
    expect(seaVersionLabel(up.patch.adventure.fleet[id])).toBe("King of the Sea (long-lasting battery)");
  });
});

describe("the three Tesla Roadsters", () => {
  it("prices every version with either battery", () => {
    const table: [Parameters<typeof roadsterPrice>[0], boolean, number][] = [
      ["normal", false, 150_000],
      ["normal", true, 200_000],
      ["boat", false, 340_000],
      ["boat", true, 390_000],
      ["sub", false, 450_000],
      ["sub", true, 500_000],
    ];
    for (const [version, long, price] of table) {
      expect(roadsterPrice(version, long)).toBe(price);
      const p = rich();
      const r = buyRoadsterVersion(p, AT, version, long);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.patch.money).toBe(p.money - price);
      const v = fresh(p, r.patch);
      expect(v.type).toBe("tesla");
      expect(versionOf(v)).toBe(version);
      expect(v.parts.includes(LONG_BATTERY)).toBe(long);
      expect(adventureSchema.safeParse(r.patch.adventure).success).toBe(true);
    }
    expect(buyRoadsterVersion(rich(400_000), AT, "sub", false).ok).toBe(false);
  });

  it("upgrades for the price difference, only upward", () => {
    const p = rich();
    const r = buyRoadsterVersion(p, AT, "normal", true);
    if (!r.ok) throw new Error(r.message);
    const after = { ...p, ...r.patch };
    const id = Object.keys(r.patch.adventure.fleet).find((k) => !Object.hasOwn(p.adventure.fleet, k))!;
    expect(upgradeCost(after.adventure.fleet[id], "boat")).toBe(190_000);
    expect(upgradeCost(after.adventure.fleet[id], "sub")).toBe(300_000);
    expect(upgradeCost(after.adventure.fleet[id], "normal")).toBeNull();
    const up = upgradeSeaVersion(after, id, "boat");
    if (!up.ok) throw new Error(up.message);
    expect(up.patch.money).toBe(after.money - 190_000);
    const boat = up.patch.adventure.fleet[id];
    expect(versionOf(boat)).toBe("boat");
    expect(boat.parts).toContain(LONG_BATTERY);
    expect(upgradeCost(boat, "sub")).toBe(110_000);
    expect(seaVersionLabel(boat)).toBe("Tesla Roadster Boat");
  });

  it("has no sea version to upgrade on King of the Sea (it comes with everything)", () => {
    const p = rich();
    const r = buyKingOfSea(p, AT, false);
    if (!r.ok) throw new Error(r.message);
    const after = { ...p, ...r.patch };
    const id = Object.keys(r.patch.adventure.fleet).find((k) => !Object.hasOwn(p.adventure.fleet, k))!;
    expect(upgradeSeaVersion(after, id, "sub").ok).toBe(false);
  });

  it("leaves old Roadster saves exactly as they were: a plain Roadster can't float", () => {
    const old = { type: "tesla", parts: ["battery-long"] };
    expect(versionOf(old)).toBe("normal");
    expect(canFloat(old.type, old.parts)).toBe(false);
    expect(canFloat("tesla", [AMPHIBIOUS])).toBe(true);
    expect(seaAbility("tesla", [AMPHIBIOUS, SUBMARINE])).toEqual({ boat: true, sub: true });
    // Parts mean nothing on other rides.
    expect(canFloat("lambo", [AMPHIBIOUS, SUBMARINE])).toBe(false);
    // And the whole default save still passes the server's schema.
    expect(PROGRESS_SCHEMAS["four-wheeler-3d"]!.safeParse(defaultProgress).success).toBe(true);
  });
});

describe("car, boat, submarine", () => {
  const sub = { boat: true, sub: true };
  const boatOnly = { boat: true, sub: false };

  it("goes car → boat → sub → boat → car only when Hank taps", () => {
    let mode: SeaMode = "car";
    expect(seaButtons(mode, sub, 0.3)).toEqual([]);
    expect(seaButtons(mode, sub, BOAT_DEPTH)).toEqual(["boat"]);
    mode = seaTap(mode, "boat", sub, 3).mode;
    expect(mode).toBe("boat");
    expect(seaButtons(mode, sub, 12)).toEqual(["sub"]);
    mode = seaTap(mode, "sub", sub, 12).mode;
    expect(mode).toBe("sub");
    expect(seaButtons(mode, sub, 12)).toEqual(["surface"]);
    mode = seaTap(mode, "surface", sub, 12).mode;
    expect(mode).toBe("boat");
    expect(seaButtons(mode, sub, 1)).toContain("car");
    mode = seaTap(mode, "car", sub, 1).mode;
    expect(mode).toBe("car");
  });

  it("refuses what doesn't fit, with a kid hint", () => {
    expect(seaTap("car", "boat", sub, 0.2)).toEqual({ mode: "car", hint: expect.stringMatching(/deeper/) });
    expect(seaTap("boat", "sub", boatOnly, 12).mode).toBe("boat");
    expect(seaTap("boat", "sub", sub, 2).mode).toBe("boat");
    expect(seaTap("boat", "car", sub, 6).mode).toBe("boat");
    expect(seaButtons("car", { boat: false, sub: false }, 5)).toEqual([]);
  });

  it("turns back into a car up the beach and surfaces in shallow water by itself", () => {
    expect(seaAuto("boat", BEACH_DEPTH - 0.1)).toBe("car");
    expect(seaAuto("boat", CAR_DEPTH)).toBe("boat");
    expect(seaAuto("sub", SUB_DEPTH - 1.5)).toBe("boat");
    expect(seaAuto("sub", 20)).toBe("sub");
  });

  it("keeps the submarine between the surface and the bottom", () => {
    expect(subDepthRange(20)).toEqual([SUB_TOP, 20 - SUB_KEEL]);
    let d = SUB_TOP;
    for (let i = 0; i < 600; i++) d = stepSubDepth(d, 1, 20, 1 / 30);
    expect(d).toBeCloseTo(20 - SUB_KEEL, 5);
    for (let i = 0; i < 600; i++) d = stepSubDepth(d, -1, 20, 1 / 30);
    expect(d).toBe(SUB_TOP);
    // Over a rising bottom it is pushed up, never into the sand.
    expect(stepSubDepth(15, 0, 6, 1 / 30)).toBe(6 - SUB_KEEL);
  });

  it("plays the change over about a second and a half", () => {
    expect(morphAmount(0, 0)).toBe(0);
    expect(morphAmount(0, 750)).toBeCloseTo(0.5, 5);
    expect(morphAmount(0, 1500)).toBe(1);
  });

  it("has a deep sea in the middle of the lake for the submarine", () => {
    const middle = -heightAt(LAKE.x, LAKE.z);
    expect(middle).toBeGreaterThan(15);
    expect(middle).toBeLessThanOrEqual(-SEA_FLOOR);
    expect(seaButtons("boat", sub, middle)).toContain("sub");
  });
});
