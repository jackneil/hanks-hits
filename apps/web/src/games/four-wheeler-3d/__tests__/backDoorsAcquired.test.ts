import { beforeEach, describe, expect, it } from "vitest";
import { createAdventureProgress, type FleetVehicle } from "../lib/adventureTypes";
import { OFFERS } from "../lib/catalog";
import { buyOffer, type EconomyProgress } from "../lib/economy";
import { buyArmyItem } from "../lib/armyEconomy";
import { migrateAdventure } from "../lib/migration";
import { BACK_TYPES, backInteraction, backSpec, clearBackPresses, nearestBack, resetBackDoors } from "../lib/backDoors";
import { toWorld } from "../lib/rvExtras";

/**
 * Every truck and trailer with a vault, bought the way a kid buys it (the
 * store's own purchase, not a hand-made fleet entry), saved and loaded
 * again: standing behind it on foot shows "Open Vault".
 */
const here = { x: -430, y: 2, z: -30 };
const rich = (): EconomyProgress => ({ money: 50_000_000, totalEarned: 0, ownedVehicles: ["atv"], adventure: createAdventureProgress() });
const still = (v: FleetVehicle) => v;

/** Buy one ride of this type at a store that sells it; return the new fleet entry after a save and load. */
function acquire(type: string, camo = false): FleetVehicle | null {
  const p = rich();
  const before = new Set(Object.keys(p.adventure.fleet));
  let r;
  if (type.startsWith("army-") || camo) r = buyArmyItem(p, `${camo ? "camo" : "mil"}:${type}`);
  else {
    const offer = OFFERS.find((o) => (o.kind === "vehicle" || o.kind === "trailer") && (o.rideType ?? o.key) === type && !o.model);
    if (!offer) return null;
    r = buyOffer(p, offer.id, here);
  }
  expect(r.ok, `${type}: ${r.message}`).toBe(true);
  if (!r.ok) return null;
  // Through the save and back, like a reload.
  const loaded = migrateAdventure(JSON.parse(JSON.stringify(r.patch.adventure)));
  const id = Object.keys(loaded.fleet).find((k) => !before.has(k) && loaded.fleet[k].type === type);
  return id ? loaded.fleet[id] : null;
}

beforeEach(() => {
  resetBackDoors();
  clearBackPresses();
});

describe("a bought truck or trailer shows Open Vault behind it", () => {
  for (const type of BACK_TYPES) {
    if (type === "toyhauler") continue; // its vault has its own prompt (ToyHaulerRuntime)
    it(type, () => {
      const v = acquire(type);
      if (!v) return; // only sold through a model (a farm-store tipper is checked below)
      const spec = backSpec(v.type, v.capacity)!;
      const fleet = { [v.id]: v };
      const p = toWorld(v, 0.3, spec.zRear - 1);
      expect(nearestBack({ fleet }, p, still)?.v.id, type).toBe(v.id);
      expect(backInteraction({ fleet }, p, "foot", still)?.label).toBe("\u{1F513} Open Vault");
    });
  }
  it("the starter garage F-250s and a camo F-250 from the army store", () => {
    const a = migrateAdventure(JSON.parse(JSON.stringify(createAdventureProgress())));
    const trucks = Object.values(a.fleet).filter((v) => v.type === "truck");
    expect(trucks.length).toBeGreaterThan(0);
    const camo = acquire("truck", true)!;
    for (const v of [...trucks, camo]) {
      const spec = backSpec(v.type, v.capacity)!;
      const p = toWorld(v, 0, spec.zRear - 1);
      expect(backInteraction({ fleet: { [v.id]: v } }, p, "foot", still)?.label, v.id).toBe("\u{1F513} Open Vault");
    }
  });
});

/**
 * Hank: "the button doesn't even appear when I stand behind my pickup".
 * Hopping off a pickup puts you 2.3 m out from its middle, beside the cab,
 * and walking straight back keeps you there: behind the tailgate, one step
 * to the side. That has to count as the back.
 */
describe("where a kid really stands behind a pickup", () => {
  const truck = (x = 0, z = 0, heading = 0) => ({ ...createAdventureProgress().fleet["starter-truck-1"], position: { x, y: 0, z }, heading });
  it("shows Open Vault after hopping off and walking straight back along the side", () => {
    const v = truck(-470, 45, 0.9);
    const spec = backSpec("truck")!;
    for (const behind of [0.3, 1, 2, 3.5]) {
      const p = toWorld(v, 2.3, spec.zRear - behind);
      expect(backInteraction({ fleet: { [v.id]: v } }, p, "foot", still)?.label, `${behind} m behind`).toBe("\u{1F513} Open Vault");
    }
  });
  it("counts a step to either side of every back, and a few steps back", () => {
    for (const type of BACK_TYPES) {
      const spec = backSpec(type)!;
      if (spec.kind === "vault") continue;
      const v = { ...truck(), type, id: `w-${type}` } as FleetVehicle;
      for (const [x, behind] of [[spec.halfWidth + 1.2, 1], [-(spec.halfWidth + 1.2), 1], [0, 3.5], [spec.halfWidth + 0.8, 0.2]])
        expect(backInteraction({ fleet: { [v.id]: v } }, toWorld(v, x, spec.zRear - behind), "foot", still)?.kind, `${type} ${x},${behind}`).toBe("back");
    }
  });
  it("still stays quiet beside the cab and in front", () => {
    const v = truck();
    const spec = backSpec("truck")!;
    // Where you land when you hop off: beside the driver's door.
    expect(backInteraction({ fleet: { [v.id]: v } }, toWorld(v, 2.3, -1.2), "foot", still)).toBeNull();
    expect(backInteraction({ fleet: { [v.id]: v } }, toWorld(v, 0, -spec.zRear + 1), "foot", still)).toBeNull();
    expect(backInteraction({ fleet: { [v.id]: v } }, toWorld(v, 4.5, spec.zRear - 1), "foot", still)).toBeNull();
  });
});
