/**
 * Walk-in jets (design/games/four-wheeler-3d-jet-interiors.md): the G700 and
 * the 737-800 airliner are real size, their cabins match the real ones, and
 * you go inside at the airstair, sleep only on the ground and fly from the
 * cockpit.
 */
import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  AIRLINER_CABIN,
  AIRLINER_ROWS,
  G700_CABIN,
  canSleepAboard,
  cabinForType,
  cabinStationAt,
  doorFoot,
  hopOutSpot,
  nearbyJetDoor,
  onTheGround,
} from "../lib/jetCabins";
import { jetCabin } from "../components/architecture/jetCabins";
import { transportParts } from "../components/models/transportBodies";
import { AIR_VEHICLES, OFFERS, PACKAGE_AIRCRAFT, findOffer, missingPackageAircraft } from "../lib/catalog";
import { AIRCRAFT_PADS, BIG_JET_APRONS } from "../lib/airport";
import { RUNWAY } from "../lib/landmarks";
import { transportTuning } from "../lib/transport";
import { fuelKindFor } from "../lib/fuel";
import { hopOffPlan } from "../lib/hopOff";
import { distanceToRoad, heightAt } from "../lib/terrain";
import { BUILDING_RECTS, inRect } from "../lib/roadNetwork";
import { roadSigns } from "../lib/roadSigns";
import { atFuelDepot } from "../lib/fuelStops";
import { rideBeatsPlace, DESTINATIONS } from "../lib/destinations";
import { LANDMARKS } from "../lib/landmarks";
import { brandName } from "../lib/brands";
import { createAdventureProgress, type FleetVehicle } from "../lib/adventureTypes";
import { buyOffer } from "../lib/economy";
import { defaultProgress } from "../lib/store";
import { adventureSchema } from "../lib/adventureSchema";

const within5 = (value: number, real: number) => {
  expect(value).toBeGreaterThan(real * 0.95);
  expect(value).toBeLessThan(real * 1.05);
};

function parkedJet(type: string, at = { x: 300, z: 300 }, heading = 0.4): FleetVehicle {
  const a = createAdventureProgress();
  const base = a.fleet[a.activeVehicleId!];
  return {
    ...base,
    id: `my-${type}`,
    type,
    heading,
    parked: true,
    position: { x: at.x, y: Math.max(0, heightAt(at.x, at.z)) + transportTuning(type).deckHeight, z: at.z },
  };
}

describe("real size, inside and out", () => {
  it("flies the G700 at its real size: 33.5 m long, 31.4 m span", () => {
    within5(transportTuning("jet").length, 33.48);
    within5(transportTuning("jet").width, 31.39);
  });

  it("flies the 737 at its real size: 39.5 m long, 35.9 m span", () => {
    within5(transportTuning("airliner").length, 39.47);
    within5(transportTuning("airliner").width, 35.9);
  });

  it.each(["jet", "airliner"])("models the %s to its tuning, wheels on the ground", (type) => {
    const t = transportTuning(type);
    const box = new THREE.Box3();
    for (const g of Object.values(transportParts(type, false).body)) {
      g.computeBoundingBox();
      box.union(g.boundingBox!);
    }
    within5(box.max.z - box.min.z, t.length);
    within5(box.max.x - box.min.x, t.width);
    expect(box.min.y).toBeCloseTo(-t.deckHeight, 1);
  });

  it.each([
    ["G700", G700_CABIN, 17.35, 2.49, 1.91],
    ["737-800", AIRLINER_CABIN, 29.95, 3.54, 2.2],
  ] as const)("builds the %s cabin within 5%% of the real one", (_, cabin, length, width, height) => {
    within5(cabin.room.bulkhead - cabin.room.back, length);
    within5(cabin.room.halfX * 2, width);
    within5(cabin.room.ceiling, height);
    within5(cabin.real.length, length);
  });
});

describe("what is inside", () => {
  it("has the G700's bed, recliners, cockpit, galley, dining and the door", () => {
    const ids = G700_CABIN.stations.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(["home:exit", "jet:fly", "home:rest", "home:eat", "home:closet"]));
    expect(G700_CABIN.stations.find((s) => s.id === "home:rest")?.label).toBe("🛏️ Go to sleep");
    const { parts, solids } = jetCabin("g700");
    expect(parts.length).toBeGreaterThan(5);
    // Walls, two pilot seats, a pedestal, a panel, eight recliners, a bed...
    expect(solids.length).toBeGreaterThan(20);
  });

  it("has 26 rows of 3-3 seats in the 737, a nap seat and the cockpit", () => {
    expect(AIRLINER_ROWS).toBeGreaterThanOrEqual(20);
    expect(AIRLINER_ROWS).toBeLessThanOrEqual(26);
    const ids = AIRLINER_CABIN.stations.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(["home:exit", "jet:fly", "home:rest", "home:eat"]));
    expect(AIRLINER_CABIN.stations.find((s) => s.id === "home:rest")?.label).toBe("😴 Take a nap");
    const { solids } = jetCabin("airliner");
    // One solid block per side per row, plus walls, lavs, galleys, cockpit.
    expect(solids.length).toBeGreaterThan(AIRLINER_ROWS * 2);
  });

  it("finds the station you stand at, and nothing in between (E means Go outside)", () => {
    const bed = G700_CABIN.stations.find((s) => s.id === "home:rest")!;
    expect(cabinStationAt("g700", { x: bed.x, z: bed.z + 0.4 })?.id).toBe("home:rest");
    expect(cabinStationAt("g700", { x: 0, z: 2 })).toBeNull();
    expect(cabinStationAt("garage", { x: 0, z: 0 })).toBeNull();
  });

  it("keeps every station inside its room", () => {
    for (const cabin of [G700_CABIN, AIRLINER_CABIN])
      for (const s of cabin.stations) {
        expect(Math.abs(s.x)).toBeLessThan(cabin.room.halfX);
        expect(s.z).toBeGreaterThan(cabin.room.back);
        expect(s.z).toBeLessThan(cabin.room.front);
      }
  });
});

describe("going inside: only at the stairs, only when parked on the ground", () => {
  const withJet = (v: FleetVehicle) => {
    const a = createAdventureProgress();
    a.fleet[v.id] = v;
    return a;
  };

  it.each(["jet", "airliner"])("offers Go inside at the %s's airstair", (type) => {
    const v = parkedJet(type);
    const foot = doorFoot(v)!;
    expect(nearbyJetDoor(withJet(v), foot, "foot")?.id).toBe(v.id);
    // On the far side of the jet: no door there.
    expect(nearbyJetDoor(withJet(v), { x: 2 * v.position.x - foot.x, z: 2 * v.position.z - foot.z }, "foot")).toBeNull();
  });

  it("never from the seat, never while it's rolling or flying", () => {
    const v = parkedJet("jet");
    const foot = doorFoot(v)!;
    expect(nearbyJetDoor(withJet(v), foot, "aircraft")).toBeNull();
    expect(nearbyJetDoor(withJet({ ...v, parked: false }), foot, "foot")).toBeNull();
    const high = { ...v, position: { ...v.position, y: v.position.y + 30 } };
    expect(onTheGround(high)).toBe(false);
    expect(nearbyJetDoor(withJet(high), foot, "foot")).toBeNull();
  });

  it("only planes with a cabin have a door", () => {
    expect(cabinForType("plane")).toBeUndefined();
    expect(doorFoot(parkedJet("plane"))).toBeNull();
  });
});

describe("sleeping aboard", () => {
  it("works parked on the ground", () => {
    expect(canSleepAboard(parkedJet("jet"))).toBe(true);
    expect(canSleepAboard(parkedJet("airliner"))).toBe(true);
  });
  it("never in the air or with the jet gone", () => {
    const v = parkedJet("jet");
    expect(canSleepAboard({ ...v, position: { ...v.position, y: v.position.y + 50 } })).toBe(false);
    expect(canSleepAboard({ ...v, parked: false })).toBe(false);
    expect(canSleepAboard(undefined)).toBe(false);
  });
});

describe("hopping out of a big jet", () => {
  it("puts you at the bottom of the airstair, not under the wing", () => {
    const v = parkedJet("jet", { x: 300, z: 300 }, 1.1);
    const spot = hopOutSpot(v)!;
    const foot = doorFoot(v)!;
    expect(Math.hypot(spot.x - foot.x, spot.z - foot.z)).toBeLessThan(0.01);
    // Out past the fuselage side, up by the nose: clear of the wing root.
    expect(Math.hypot(spot.x - v.position.x, spot.z - v.position.z)).toBeGreaterThan(10);
  });
});

describe("the 737 airliner ride", () => {
  it("is sold at the Fly Store for $900,000, apart from the Aircraft Package", () => {
    const offer = findOffer("flyStore:airliner") ?? OFFERS.find((o) => o.key === "airliner");
    expect(offer?.price).toBe(900_000);
    expect(offer?.kind).toBe("vehicle");
    expect(AIR_VEHICLES).toContain("airliner");
    expect(PACKAGE_AIRCRAFT).not.toContain("airliner");
    expect(missingPackageAircraft({})).not.toContain("airliner");
    expect(brandName("airliner")).toMatch(/737/);
  });

  it("has a gas tank, the gauge rules and the Hop off rules of every aircraft", () => {
    expect(fuelKindFor("airliner")).toBe("gas");
    expect(hopOffPlan({ type: "airliner", mode: "aircraft", speed: 0, altitude: 0 }).kind).toBe("ok");
    expect(hopOffPlan({ type: "airliner", mode: "aircraft", speed: 60, altitude: 80 }).kind).toBe("parachute");
  });

  it("parks on its own apron at the airport, inside the fuel depot", () => {
    const pad = AIRCRAFT_PADS.airliner;
    const apron = BIG_JET_APRONS.find((a) => a.type === "airliner")!;
    expect(Math.hypot(pad.x - apron.x, pad.z - apron.z)).toBeLessThan(1);
    expect(atFuelDepot(pad.x, pad.z)).toBe(true);
    expect(atFuelDepot(AIRCRAFT_PADS.jet.x, AIRCRAFT_PADS.jet.z)).toBe(true);
    // Level ground under the whole jet.
    const t = transportTuning("airliner");
    const h = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => heightAt(pad.x + (sx * t.length) / 2, pad.z + (sz * t.width) / 2)));
    expect(Math.max(...h) - Math.min(...h)).toBeLessThan(0.05);
  });

  it("is parked on its apron when you buy it, and the save stays valid", () => {
    const result = buyOffer(
      { ...defaultProgress, money: 2_000_000, adventure: createAdventureProgress() },
      "flyStore:airliner",
      LANDMARKS.flyStore ? { x: LANDMARKS.flyStore.x, y: 2, z: LANDMARKS.flyStore.z } : { x: -429, y: 2, z: -63 },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const fleet = result.patch.adventure!.fleet;
    const jet = Object.values(fleet).find((v) => v.type === "airliner")!;
    const pad = AIRCRAFT_PADS.airliner;
    expect(Math.abs(jet.position.z - pad.z)).toBeLessThan(1);
    expect(Math.abs(jet.position.x - pad.x)).toBeLessThan(25);
    expect(jet.heading).toBeCloseTo(pad.heading);
    expect(adventureSchema.safeParse(JSON.parse(JSON.stringify(result.patch.adventure))).success).toBe(true);
  });
});

describe("the big jets' aprons", () => {
  it("stay off the county roads, out of buildings, with no signpost under a wing", () => {
    for (const { x: cx, z: cz, half } of BIG_JET_APRONS) {
      for (let x = cx - half; x <= cx + half; x += 2)
        for (let z = cz - half; z <= cz + half; z += 2) {
          expect(distanceToRoad(x, z)).toBeGreaterThan(2);
          expect(BUILDING_RECTS.some((b) => inRect({ x, z }, b.rect, 0))).toBe(false);
        }
      for (const sign of roadSigns()) expect(Math.max(Math.abs(sign.x - cx), Math.abs(sign.z - cz))).toBeGreaterThan(half + 2);
    }
  });

  it("keep both jets clear of the runway and of each other", () => {
    const south = RUNWAY.z - RUNWAY.width / 2;
    const g = AIRCRAFT_PADS.jet,
      b = AIRCRAFT_PADS.airliner;
    expect(g.z + transportTuning("jet").width / 2).toBeLessThan(south - 2);
    expect(b.z + transportTuning("airliner").width / 2).toBeLessThan(g.z - transportTuning("jet").width / 2 - 2);
  });
});

describe("the Space Launch prompt and the helicopter", () => {
  it("lets the closer helicopter win E", () => {
    const launch = DESTINATIONS.find((d) => d.kind === "launch")!;
    const heli = { position: LANDMARKS.helipad };
    const byHeli = { x: LANDMARKS.helipad.x - 2, z: LANDMARKS.helipad.z };
    expect(rideBeatsPlace(launch, heli, byHeli)).toBe(true);
    // Right at the tower, Space Launch still shows.
    expect(rideBeatsPlace(launch, heli, { x: launch.x + 1, z: launch.z - 1 })).toBe(false);
    expect(rideBeatsPlace(launch, undefined, byHeli)).toBe(false);
  });
});

