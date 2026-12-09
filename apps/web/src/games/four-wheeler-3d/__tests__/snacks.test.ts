/**
 * Hank: "At Bucky's, you should be able to buy the same food and the same
 * candy and that kind of stuff, and then be able to eat it."
 */
import { describe, expect, it } from "vitest";
import { createAdventureProgress } from "../lib/adventureTypes";
import { adventureSchema } from "../lib/adventureSchema";
import { buyOffer, type EconomyProgress } from "../lib/economy";
import { STORE_CATALOGS } from "../lib/catalog";
import { migrateAdventure } from "../lib/migration";
import {
  DOG_CANDY_TIP,
  DOG_JERKY_FILLS,
  eatSnack,
  findSnack,
  shareWithDog,
  SNACKS,
  SNACK_BAG_MAX,
  SNACK_MAX_EACH,
  snackBag,
  snackCount,
} from "../lib/snacks";
import { HUNGER_HOURS } from "../lib/life";

const here = { x: -430, y: 2, z: -30 };
const fresh = (money: number): EconomyProgress & { hunger: number } => ({
  money,
  totalEarned: 0,
  ownedVehicles: ["atv"],
  adventure: createAdventureProgress(),
  hunger: 0,
});
const buy = <P extends EconomyProgress>(p: P, key: string): P => {
  const result = buyOffer(p, `buckys:${key}`, here);
  expect(result.ok, result.message).toBe(true);
  if (!result.ok) throw new Error(result.message);
  return { ...p, ...result.patch };
};

describe("Bucky's food and candy", () => {
  it("sells hot food, snacks, candy and drinks, each with a picture and a fair price", () => {
    const kinds = new Set(SNACKS.map((s) => s.kind));
    expect([...kinds].sort()).toEqual(["candy", "drink", "meal", "snack"]);
    for (const s of SNACKS) {
      expect(s.price).toBeGreaterThanOrEqual(3);
      expect(s.price).toBeLessThanOrEqual(15);
      expect(s.emoji.length).toBeGreaterThan(0);
      // Our own Bucky's names only.
      expect(s.label).not.toMatch(/beaver nuggets|buc-ee/i);
    }
    for (const store of ["buckys", "buckysArmy", "muddys"] as const)
      for (const s of SNACKS) expect(STORE_CATALOGS[store].some((o) => o.key === s.key), `${store} ${s.key}`).toBe(true);
  });

  it("puts what you buy in the snack bag, stacks it, and stops at the cap", () => {
    let p = fresh(100_000);
    p = buy(p, "buckys-brisket");
    p = buy(p, "buckys-brisket");
    expect(snackBag(p.adventure)["buckys-brisket"]).toBe(2);
    expect(p.adventure.inventory["buckys-brisket"]).toBeUndefined();
    for (let i = 2; i < SNACK_MAX_EACH; i++) p = buy(p, "buckys-brisket");
    const money = p.money;
    const over = buyOffer(p, "buckys:buckys-brisket", here);
    expect(over.ok).toBe(false);
    expect(over.message).toMatch(/snack bag/i);
    expect(p.money).toBe(money);
    // And the whole bag is capped too.
    for (const s of SNACKS.filter((x) => x.key !== "buckys-brisket"))
      for (let i = 0; i < SNACK_MAX_EACH && snackCount(p.adventure) < SNACK_BAG_MAX; i++) p = buy(p, s.key);
    expect(snackCount(p.adventure)).toBe(SNACK_BAG_MAX);
    expect(buyOffer(p, "buckys:snack-water", here).ok).toBe(false);
  });

  it("eating fills you up by size: a meal a lot, candy a little", () => {
    let p = fresh(1000);
    p = buy(p, "buckys-brisket");
    p = buy(p, "snack-taffy");
    p.hunger = 20;
    const meal = eatSnack(p, "buckys-brisket");
    if (!meal.ok) throw new Error(meal.message);
    expect(meal.message).toMatch(/brisket/i);
    expect(meal.progress.hunger).toBe(20 - findSnack("buckys-brisket")!.fills);
    expect(snackBag(meal.progress.adventure)["buckys-brisket"]).toBeUndefined();
    const candy = eatSnack(meal.progress, "snack-taffy");
    if (!candy.ok) throw new Error(candy.message);
    expect(meal.progress.hunger - candy.progress.hunger).toBeLessThan(20 - meal.progress.hunger);
    // Never past full, and nothing to eat that isn't in the bag.
    expect(eatSnack({ ...candy.progress, hunger: 1 }, "snack-taffy").ok).toBe(false);
    const full = eatSnack({ ...buy(fresh(100), "snack-water"), hunger: 0.5 }, "snack-water");
    expect(full.ok && full.progress.hunger).toBe(0);
    expect(HUNGER_HOURS).toBe(24);
  });

  it("works from the driver's seat too (eating never needs you on foot)", () => {
    let p = fresh(1000);
    p = buy(p, "snack-hot-dog");
    p.adventure.activeVehicleId = Object.keys(p.adventure.fleet)[0] ?? null;
    p.hunger = 12;
    const r = eatSnack(p, "snack-hot-dog");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.progress.hunger).toBeLessThan(12);
  });

  it("jerky can be shared with your dog, candy can't", () => {
    let p = fresh(1000);
    p = buy(p, "buckys-jerky");
    p = buy(p, "buckys-fudge");
    p.adventure.dog = { hungerHours: 20, alive: true };
    const candy = shareWithDog(p, "buckys-fudge");
    expect(candy.ok).toBe(false);
    expect(candy.message).toBe(DOG_CANDY_TIP);
    const jerky = shareWithDog(p, "buckys-jerky");
    if (!jerky.ok) throw new Error(jerky.message);
    expect(jerky.progress.adventure.dog.hungerHours).toBe(20 - DOG_JERKY_FILLS);
    expect(snackBag(jerky.progress.adventure)["buckys-jerky"]).toBeUndefined();
  });

  it("saves in an optional bag that old saves load without, and old food moves into it", () => {
    const a = createAdventureProgress();
    expect(adventureSchema.safeParse(a).success).toBe(true);
    expect(adventureSchema.safeParse({ ...a, snackBag: { "buckys-brisket": 3 } }).success).toBe(true);
    expect(adventureSchema.safeParse({ ...a, snackBag: { "buckys-brisket": 999 } }).success).toBe(false);
    // An old save that bought fudge back when it did nothing.
    const old = migrateAdventure({ ...a, inventory: { ...a.inventory, "buckys-fudge": 2 } });
    expect(old.snackBag?.["buckys-fudge"]).toBe(2);
    expect(old.inventory["buckys-fudge"]).toBeUndefined();
    expect(migrateAdventure(a).snackBag).toBeUndefined();
  });
});
