import { describe, expect, it } from "vitest";

import { createAdventureProgress } from "../lib/adventureTypes";
import { buyOffer, type EconomyProgress } from "../lib/economy";
import { BAITS } from "../lib/fishing";
import { SHELF_RANGE, shelfInteraction } from "../lib/interactions";
import {
  allShelfGoods,
  buyConfirmTarget,
  DISPLAY_CONFIRM_PREFIX,
  itemDetails,
} from "../lib/storeShelves";
import { displayPrice, STORE_DISPLAYS } from "../lib/storeDisplays";

const fresh = (money = 20000): EconomyProgress => ({
  money,
  totalEarned: 0,
  ownedVehicles: ["atv"],
  adventure: createAdventureProgress(),
});

describe("what the look-at window says", () => {
  it("shows a bait's catch odds for every size of fish", () => {
    const details = itemDetails("anyStore:cheap")!;
    expect(details.label).toBe("Cheap bait");
    expect(details.does).toBe(BAITS.cheap.blurb);
    expect(details.bars).toHaveLength(5);
    expect(details.bars[0]).toMatchObject({
      label: "Little fish",
      value: "90 out of 100",
      percent: 90,
    });
    // Rainbow fish are the rarest, so that bar is the shortest.
    expect(details.bars[4].percent).toBeLessThan(details.bars[0].percent);
  });

  it("shows what a bolt-on part changes", () => {
    const mud = itemDetails("tires-mud")!;
    expect(mud.label).toBe("Mud Tires");
    const mudSpeed = mud.bars.find((b) => b.label === "Speed in the mud")!;
    expect(mudSpeed.value).toBe("90%");
    const stock = itemDetails("tires-stock")!;
    expect(
      stock.bars.find((b) => b.label === "Speed in the mud")!.percent,
    ).toBeLessThan(mudSpeed.percent);
    const lifted = itemDetails("susp-lifted")!;
    expect(lifted.bars.map((b) => b.label)).toContain(
      "Deep water it can cross",
    );
  });

  it("shows how far a weapon reaches and what is in a pack", () => {
    const rifle = itemDetails("huntStore:rifle")!;
    expect(rifle.bars[0]).toMatchObject({
      label: "How far it reaches",
      value: "250 m",
    });
    expect(rifle.bars[1].value).toBe("One shot tags it");
    const ammo = itemDetails("huntStore:ammo")!;
    expect(ammo.bars[0].value).toBe("10");
    const bino = itemDetails("huntStore:bino")!;
    expect(bino.bars[0].value).toBe("400 m");
  });

  it("shows a ride's top speed and price, and knows it is a ride", () => {
    const truck = itemDetails("anyStore:truck")!;
    expect(truck.ride).toBe(true);
    expect(truck.bars[0].label).toBe("Top speed");
    expect(truck.bars[0].value).toMatch(/ mph$/);
    expect(truck.bars[1].value).toBe("$20,000");
    // Gear is not a ride: it goes straight into the bag.
    expect(itemDetails("anyStore:cheap")!.ride).toBe(false);
  });

  it("says nothing about something that is not for sale", () => {
    expect(itemDetails("anyStore:not-a-thing")).toBeNull();
  });
});

describe("walking up to a shelf", () => {
  const good = allShelfGoods()[0];
  const at = (dx: number) => ({ x: good.x + dx, z: good.z });

  it("offers a look at the package you are standing beside", () => {
    const prompt = shelfInteraction(at(0.4), "foot")!;
    expect(prompt).not.toBeNull();
    expect(prompt.kind).toBe("shelf");
    expect(prompt.label.startsWith("Look at ")).toBe(true);
    expect(prompt.id.startsWith("shelf:")).toBe(true);
    expect(prompt.ready).toBe(true);
  });

  it("stays quiet from across the shop, or from a ride", () => {
    expect(shelfInteraction(at(SHELF_RANGE + 2), "foot")).toBeNull();
    expect(shelfInteraction(at(0.4), "vehicle")).toBeNull();
  });
});

describe("buying the thing you are looking at", () => {
  const here = { x: -448, y: 2, z: -36 };

  it("puts gear in your bag and takes the money", () => {
    const before = fresh(5000);
    const result = buyOffer(before, "anyStore:cheap", here);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.patch.money).toBe(4900);
    expect(result.patch.adventure.inventory.cheap).toBe(1);
    // The shelf keeps its own package: nothing about the shop changes.
    expect(allShelfGoods().some((g) => g.offerId === "anyStore:cheap")).toBe(
      true,
    );
  });

  it("parks a ride and leaves the fleet one bigger", () => {
    const before = fresh(60000);
    const result = buyOffer(before, "anyStore:truck", here);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const fleet = Object.values(result.patch.adventure.fleet);
    expect(fleet.some((v) => v.type === "truck")).toBe(true);
    expect(result.patch.money).toBe(40000);
  });

  it("says how short you are and spends nothing", () => {
    const before = fresh(10);
    const result = buyOffer(before, "anyStore:cheap", here);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("$100");
    expect(before.money).toBe(10);
    expect(before.adventure.inventory.cheap ?? 0).toBe(0);
  });
});

describe("the one are-you-sure card", () => {
  it("asks about a package off a shelf", () => {
    const target = buyConfirmTarget("anyStore:cheap")!;
    expect(target).toMatchObject({
      kind: "offer",
      label: "Cheap bait",
      price: 100,
    });
  });

  it("asks about a built ride off a store pad, at the tag price", () => {
    const spot = STORE_DISPLAYS.find((s) => s.item.kind === "vehicle")!;
    const target = buyConfirmTarget(`${DISPLAY_CONFIRM_PREFIX}${spot.id}`)!;
    expect(target.kind).toBe("display");
    expect(target.price).toBe(displayPrice(spot.item));
    expect(target.label.length).toBeGreaterThan(0);
  });

  it("never asks about something that cannot be bought", () => {
    expect(buyConfirmTarget(`${DISPLAY_CONFIRM_PREFIX}not-a-pad`)).toBeNull();
    expect(buyConfirmTarget("anyStore:not-a-thing")).toBeNull();
    // A prop on a pad is scenery, not a ride: no card, no sale.
    const prop = STORE_DISPLAYS.find((s) => s.item.kind === "prop")!;
    expect(buyConfirmTarget(`${DISPLAY_CONFIRM_PREFIX}${prop.id}`)).toBeNull();
  });
});
