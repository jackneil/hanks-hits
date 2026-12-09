/**
 * Hank: "How come it still doesn't ask which model you want to buy, and do
 * you want a regular battery or a long-lasting battery?"
 *
 * Every way to get a Tesla Roadster or King of the Sea for money opens the
 * questions card (version + battery for the Roadster, battery for King) and
 * grants nothing by itself:
 *   1. the store list, at the counter          (ShopPanel → routeTeslaPurchase "store")
 *   2. the store list on the phone (delivery)  (ShopPanel → routeTeslaPurchase "delivery")
 *   3. a showroom pad "Look at" → Buy          (buyDisplay)
 *   4. "View details & model" → Buy             (buyItem)
 *   5. the Army store's camo version           (ArmyPanel → routeTeslaPurchase "camo")
 * and the low-level tills refuse them without an answer. A phone-ordered
 * Boat/Sub Roadster with the long battery arrives with exactly those parts.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { routeTeslaPurchase, useBatteryChoice } from "../components/ui/RoadsterBatteryCard";
import { buyDisplay, buyItem } from "../components/AdventureRuntime";
import { useFourWheeler3dStore, defaultProgress } from "../lib/store";
import { createAdventureProgress } from "../lib/adventureTypes";
import { adventureSchema } from "../lib/adventureSchema";
import { advanceDelivery, orderDelivery } from "../lib/economy";
import { buyArmyItem } from "../lib/armyEconomy";
import { buyChoice, choicePrice, familyOf } from "../lib/teslaOrder";
import { ROADSTER_OFFER } from "../lib/roadsterBattery";
import { AMPHIBIOUS, KING, KING_OFFER, SUBMARINE } from "../lib/seaCar";
import { LONG_BATTERY } from "../lib/teslaRoadster";
import { CAMO_PAINT } from "../lib/armyCamo";

const AT = { x: -420, y: 0, z: 20 };
const wallet = (money = 5_000_000) => ({ money, totalEarned: 0, ownedVehicles: ["atv"], adventure: createAdventureProgress() });

function fresh(money = 5_000_000) {
  useFourWheeler3dStore.setState({ progress: { ...structuredClone(defaultProgress), money, adventure: createAdventureProgress() } });
  return Object.keys(useFourWheeler3dStore.getState().progress.adventure.fleet).length;
}
const fleetSize = () => Object.keys(useFourWheeler3dStore.getState().progress.adventure.fleet).length;

afterEach(() => useBatteryChoice.setState({ at: null, onDone: null, channel: "store" }));

describe("every way to buy a Tesla Roadster or King of the Sea asks first", () => {
  for (const [offerId, family] of [
    [ROADSTER_OFFER, "tesla"],
    [KING_OFFER, KING],
  ] as const) {
    for (const channel of ["store", "delivery"] as const)
      it(`the store list (${channel}) opens the card for ${family}`, () => {
        const before = fresh();
        expect(routeTeslaPurchase(offerId, channel, AT)).toBe(true);
        const s = useBatteryChoice.getState();
        expect(s.at).not.toBeNull();
        expect(s.family).toBe(family);
        expect(s.channel).toBe(channel);
        expect(fleetSize()).toBe(before);
      });

    it(`the "View details & model" Buy opens the card for ${family}`, () => {
      const before = fresh();
      buyItem(offerId);
      expect(useBatteryChoice.getState().at).not.toBeNull();
      expect(useBatteryChoice.getState().family).toBe(family);
      expect(fleetSize()).toBe(before);
    });

    it(`the showroom pad Buy opens the card for ${family}`, () => {
      const before = fresh();
      buyDisplay(family === KING ? "dealership-kingofsea" : "dealership-tesla");
      expect(useBatteryChoice.getState().at).not.toBeNull();
      expect(useBatteryChoice.getState().family).toBe(family);
      expect(fleetSize()).toBe(before);
    });

    it(`the Army store's camo ${family} opens the card`, () => {
      const before = fresh();
      expect(routeTeslaPurchase(`camo:${family}`, "camo", AT)).toBe(true);
      expect(useBatteryChoice.getState().channel).toBe("camo");
      expect(useBatteryChoice.getState().family).toBe(family);
      expect(fleetSize()).toBe(before);
    });

    it(`the tills refuse a bare ${family} (no questions answered)`, () => {
      expect(orderDelivery(wallet(), offerId).ok).toBe(false);
      expect(buyArmyItem(wallet(), `camo:${family}`).ok).toBe(false);
    });
  }

  it("leaves every other ride alone", () => {
    expect(routeTeslaPurchase("dealership:lambo", "store", AT)).toBe(false);
    expect(familyOf("camo:truck")).toBeNull();
    expect(useBatteryChoice.getState().at).toBeNull();
  });

  it("is wired into every purchase entry point", () => {
    const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");
    // Store list + phone, the Army store, and the showroom pad / item viewer.
    for (const f of ["components/ui/ShopPanel.tsx", "components/army/ArmyPanel.tsx", "components/AdventureRuntime.tsx"])
      expect(read(f), f).toMatch(/routeTeslaPurchase\(/);
    // The phone order path no longer skips it.
    expect(read("components/ui/ShopPanel.tsx")).not.toMatch(/!delivery && offerId === ROADSTER_OFFER/);
  });
});

describe("a phone-ordered Roadster arrives just as picked", () => {
  it("Boat/Submarine with the long-lasting battery: charged in full, delivered with those parts", () => {
    const p = wallet();
    const price = choicePrice("tesla", "delivery", "sub", true);
    expect(price).toBe(500_000);
    const r = buyChoice(p, "tesla", "delivery", AT, "sub", true);
    if (!r.ok) throw new Error(r.message);
    expect(r.patch.money).toBe(p.money - price);
    expect(r.patch.adventure.delivery?.parts).toEqual([AMPHIBIOUS, SUBMARINE, LONG_BATTERY]);
    expect(adventureSchema.safeParse(r.patch.adventure).success).toBe(true);
    const ordered = { ...p, ...r.patch };
    const landed = advanceDelivery(ordered, 60, AT);
    if (!landed.ok) throw new Error(landed.message);
    const car = Object.values(landed.patch.adventure.fleet).find((v) => !Object.hasOwn(p.adventure.fleet, v.id) && v.type === "tesla")!;
    expect(car).toBeDefined();
    expect(car.parts).toEqual(expect.arrayContaining([AMPHIBIOUS, SUBMARINE, LONG_BATTERY]));
    expect(landed.patch.money).toBe(ordered.money);
    expect(landed.patch.adventure.delivery).toBeNull();
  });

  it("King of the Sea by phone with the long battery, and an old saved order without parts still loads", () => {
    const r = buyChoice(wallet(), KING, "delivery", AT, "normal", true);
    if (!r.ok) throw new Error(r.message);
    expect(r.patch.money).toBe(5_000_000 - 480_000);
    expect(r.patch.adventure.delivery?.parts).toEqual([LONG_BATTERY]);
    const old = createAdventureProgress();
    old.delivery = { id: "order-1", offerId: "dealership:lambo", remainingSeconds: 10 };
    expect(adventureSchema.safeParse(old).success).toBe(true);
  });

  it("a camo King with the long battery costs the camo markup and waits in the Army Garage", () => {
    const r = buyChoice(wallet(), KING, "camo", AT, "normal", true);
    if (!r.ok) throw new Error(r.message);
    expect(r.patch.money).toBe(5_000_000 - 576_000);
    const car = Object.values(r.patch.adventure.fleet).find((v) => v.type === KING)!;
    expect(car.paint).toBe(CAMO_PAINT);
    expect(car.parts).toContain(LONG_BATTERY);
  });
});
