import { describe, expect, it } from "vitest";
import { createAdventureProgress } from "../lib/adventureTypes";
import { buyOffer, type EconomyProgress } from "../lib/economy";
import {
  BAITS,
  baitStock,
  baitStockLabel,
  bestOwnedBait,
  countRods,
  fishSaleValue,
  isEndlessBait,
  ownedBaits,
  ownsBait,
  rollCastTargets,
  spendBait,
  type BaitBag,
  type LakeFish,
} from "../lib/fishing";

const here = { x: -430, y: 2, z: -30 };
const fresh = (money: number): EconomyProgress => ({
  money,
  totalEarned: 0,
  ownedVehicles: ["atv"],
  adventure: createAdventureProgress(),
});
const buy = (p: EconomyProgress, offerId: string): EconomyProgress => {
  const result = buyOffer(p, offerId, here);
  expect(result.ok, result.message).toBe(true);
  if (!result.ok) throw new Error(result.message);
  return { ...p, ...result.patch };
};
const bagOf = (p: EconomyProgress): BaitBag => ({
  inventory: p.adventure.inventory,
  activeBait: p.adventure.hunting.activeBait,
  rainbowBaitUses: p.adventure.hunting.rainbowBaitUses,
});
const fish = (id: number, type: LakeFish["type"], x = 0): LakeFish => ({
  id,
  type,
  x,
  z: 0,
  heading: 0,
  speed: 1,
  alive: true,
  respawnIn: 0,
});

describe("the whole bait loop, start to finish", () => {
  it("walks buy rod, buy bait, select, cast, catch, use bait up, sell", () => {
    let p = fresh(5000);
    // 1. No rod, no bait: nothing to fish with yet.
    expect(countRods(p.adventure.inventory)).toBe(0);
    expect(bestOwnedBait(bagOf(p))).toBe(null);

    // 2. Buy a rod. Every rod casts one more line.
    p = buy(p, "anyStore:rod");
    expect(countRods(p.adventure.inventory)).toBe(1);
    p = buy(p, "anyStore:rod-kids");
    expect(countRods(p.adventure.inventory)).toBe(2);

    // 3. Buy bait. It lands in the bag and goes straight on the hook.
    const bought = buyOffer(p, "anyStore:nightcrawlers", here);
    expect(bought.ok).toBe(true);
    if (!bought.ok) throw new Error(bought.message);
    expect(bought.message).toContain("Selected Nightcrawlers.");
    p = { ...p, ...bought.patch };
    expect(p.adventure.inventory.nightcrawlers).toBe(1);
    expect(p.adventure.hunting.activeBait).toBe("nightcrawlers");
    expect(ownsBait("nightcrawlers", bagOf(p))).toBe(true);

    // 4. Buy a second one so there is something left after the first catch.
    p = buy(p, "anyStore:nightcrawlers");
    expect(baitStock("nightcrawlers", bagOf(p))).toBe(2);

    // 5. Cast. One target per rod, using this bait's odds.
    const population = [fish(1, "little"), fish(2, "middle", 2)];
    const hooked = rollCastTargets(
      population,
      0,
      0,
      countRods(p.adventure.inventory),
      p.adventure.hunting.activeBait,
      p.adventure.hunting.rainbowBaitUses,
      () => 0,
    );
    expect(hooked).toHaveLength(2);

    // 6. Land them. Two fish eat two nightcrawlers, so the bag is empty and
    // the hook is cleared.
    const spent = spendBait(bagOf(p), hooked.length);
    expect(spent.inventory.nightcrawlers).toBe(0);
    expect(spent.ranOut).toBe(true);
    expect(spent.activeBait).toBe(null);

    // 7. Sell the catch.
    expect(fishSaleValue({ little: 1, middle: 1 })).toBe(11000);
  });
});

describe("nobody gets stuck on bait", () => {
  it("auto-picks the best bait a kid already owns", () => {
    let p = fresh(30000);
    p = buy(p, "anyStore:cheap");
    p = buy(p, "anyStore:pro");
    // Unselect by hand, the way the bare-hook button does.
    p.adventure.hunting.activeBait = null;
    expect(bestOwnedBait(bagOf(p))).toBe("pro");
    expect(ownedBaits(bagOf(p)).map((b) => b.id)).toEqual(["pro", "cheap"]);
  });
  it("never picks a bait that is not in the bag", () => {
    const p = fresh(100);
    expect(ownsBait("swimbait", bagOf(p))).toBe(false);
    expect(bestOwnedBait(bagOf(p))).toBe(null);
    expect(baitStock("not-a-bait", bagOf(p))).toBe(0);
  });
  it("treats a bait counted down to zero as gone", () => {
    const bag: BaitBag = {
      inventory: { minnows: 0 },
      activeBait: "minnows",
      rainbowBaitUses: 0,
    };
    expect(ownsBait("minnows", bag)).toBe(false);
    expect(bestOwnedBait(bag)).toBe(null);
  });
  it("still counts a classic bait bought before bait had counts", () => {
    // Old saves only stored activeBait, so that bait must still work.
    const bag: BaitBag = {
      inventory: {},
      activeBait: "pro",
      rainbowBaitUses: 0,
    };
    expect(ownsBait("pro", bag)).toBe(true);
    expect(baitStock("pro", bag)).toBe(Infinity);
  });
});

describe("what bait gets used up", () => {
  it("keeps the six classic baits endless, exactly like the old game", () => {
    for (const id of ["cheap", "bad", "good", "mediocre", "pro", "ace"]) {
      expect(isEndlessBait(id)).toBe(true);
      const bag: BaitBag = {
        inventory: { [id]: 1 },
        activeBait: id,
        rainbowBaitUses: 0,
      };
      expect(baitStock(id, bag)).toBe(Infinity);
      const after = spendBait(bag, 5);
      expect(after.inventory).toEqual({ [id]: 1 });
      expect(after.activeBait).toBe(id);
      expect(after.ranOut).toBe(false);
    }
    expect(baitStockLabel(Infinity)).toBe("never runs out");
  });
  it("gives rainbow bait two catches per jar and stacks a second jar", () => {
    let p = fresh(300000);
    p = buy(p, "anyStore:rainbow");
    expect(p.adventure.hunting.rainbowBaitUses).toBe(2);
    expect(p.adventure.inventory.rainbow).toBeUndefined();
    p = buy(p, "anyStore:rainbow");
    expect(p.adventure.hunting.rainbowBaitUses).toBe(4);
    expect(baitStock("rainbow", bagOf(p))).toBe(4);
    const after = spendBait(bagOf(p), 4);
    expect(after.rainbowBaitUses).toBe(0);
    expect(after.activeBait).toBe(null);
    expect(after.ranOut).toBe(true);
  });
  it("uses one real bait per fish landed and never goes below zero", () => {
    const bag: BaitBag = {
      inventory: { minnows: 3 },
      activeBait: "minnows",
      rainbowBaitUses: 0,
    };
    const one = spendBait(bag, 1);
    expect(one.inventory.minnows).toBe(2);
    expect(one.ranOut).toBe(false);
    expect(one.activeBait).toBe("minnows");
    expect(baitStockLabel(baitStock("minnows", one))).toBe("2 catches left");
    const lots = spendBait(bag, 99);
    expect(lots.inventory.minnows).toBe(0);
    expect(lots.ranOut).toBe(true);
    // Nets and empty reels never eat bait.
    expect(spendBait(bag, 0).inventory.minnows).toBe(3);
    expect(spendBait({ ...bag, activeBait: null }, 3).inventory.minnows).toBe(
      3,
    );
  });
  it("keeps a bare hook fishing at the plain odds", () => {
    expect(BAITS.cheap.chances.little).toBeGreaterThan(0);
    const population = [fish(1, "little")];
    expect(rollCastTargets(population, 0, 0, 1, null, 0, () => 0)).toHaveLength(
      1,
    );
  });
});
