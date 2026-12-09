import { describe, expect, it } from "vitest";
import { createAdventureProgress, type AdventureProgress } from "../lib/adventureTypes";
import { buyOffer, type EconomyProgress, type TransactionResult } from "../lib/economy";
import { displayPickupSpot, parkingSolids } from "../lib/storeDisplays";
import { HUB_BUILDINGS } from "../components/Buildings";
import { LOT_GAP, boxesOverlap, lotSpot, rideBox, rideFootprint } from "../lib/deliveryLot";
import { PLAY_LOCATIONS } from "../lib/activities";

// QA: a Model Y, a Cybertruck and a Roadster bought in one visit landed 2 m
// apart with their bodies inside each other (Autopilot and summon froze).
// Farm machines bought together did the same.
const fresh = (): EconomyProgress => ({
  money: 1e9,
  totalEarned: 0,
  ownedVehicles: ["atv"],
  adventure: createAdventureProgress(),
});
function apply(p: EconomyProgress, r: TransactionResult): EconomyProgress {
  expect(r.ok, r.message).toBe(true);
  if (!r.ok) throw new Error(r.message);
  return { ...p, ...r.patch };
}
function buyAll(storeId: string, offers: string[]): { p: EconomyProgress; bought: string[] } {
  let p = fresh();
  const before = new Set(Object.keys(p.adventure.fleet));
  const at = displayPickupSpot(storeId)!;
  for (const id of offers) p = apply(p, buyOffer(p, `${storeId}:${id}`, at));
  return { p, bought: Object.keys(p.adventure.fleet).filter((id) => !before.has(id)) };
}
function expectNoOverlaps(a: AdventureProgress, ids: string[]) {
  const all = Object.values(a.fleet);
  for (const id of ids) {
    const box = rideBox(a.fleet[id]);
    for (const other of all) {
      if (other.id === id) continue;
      expect(boxesOverlap(box, rideBox(other)), `${a.fleet[id].type} vs ${other.type}`).toBe(false);
    }
    // Not in the yard toys either (the RV landed in the bounce house).
    for (const t of PLAY_LOCATIONS)
      expect(boxesOverlap(box, { x: t.x, z: t.z, halfX: 3, halfZ: 3 }), `${a.fleet[id].type} in ${t.id}`).toBe(false);
    for (const b of HUB_BUILDINGS)
      expect(
        boxesOverlap(box, { x: b.x, z: b.z, halfX: b.width / 2, halfZ: b.depth / 2 }),
        `${a.fleet[id].type} in ${b.id}`,
      ).toBe(false);
  }
}

describe("delivered rides park on a clear lot", () => {
  it("six mixed rides from the dealership never overlap or sit in a building", () => {
    const { p, bought } = buyAll("dealership", ["teslay", "cybertruck", "tesla", "semi", "monster", "rv"]);
    expect(bought).toHaveLength(6);
    expectNoOverlaps(p.adventure, bought);
  });

  it("five machines from the farm dealer never overlap or sit in a building", () => {
    const { p, bought } = buyAll("farmDealer", ["midtractor", "cultivator", "seeder", "combine", "spreader"]);
    expect(bought).toHaveLength(5);
    expectNoOverlaps(p.adventure, bought);
  });

  it("keeps a real gap between neighbors and stays close to the store", () => {
    const { p, bought } = buyAll("dealership", ["teslay", "cybertruck", "tesla"]);
    const [a, b] = bought.map((id) => p.adventure.fleet[id]);
    expect(boxesOverlap(rideBox(a), rideBox(b), LOT_GAP - 0.01)).toBe(false);
    const at = displayPickupSpot("dealership")!;
    for (const id of bought) {
      const v = p.adventure.fleet[id].position;
      expect(Math.hypot(v.x - at.x, v.z - at.z)).toBeLessThan(40);
    }
  });

  it("sizes each ride from its real body, trailers and implements included", () => {
    expect(rideFootprint("semi").halfZ).toBeGreaterThan(rideFootprint("atv").halfZ);
    expect(rideFootprint("spreader").halfX).toBeGreaterThanOrEqual(6);
    expect(rideFootprint("megatrailer").halfZ).toBeGreaterThan(10);
  });

  it("walks the lot past solids and parked rides", () => {
    const solid = { x: 0, z: 0, halfX: 3, halfZ: 3 };
    const spot = lotSpot([], "truck", 0, { x: 0, z: 0 }, [solid]);
    expect(boxesOverlap({ ...spot, ...rideFootprint("truck") }, solid, LOT_GAP - 0.01)).toBe(false);
    expect(parkingSolids().length).toBeGreaterThan(HUB_BUILDINGS.length);
  });
});
