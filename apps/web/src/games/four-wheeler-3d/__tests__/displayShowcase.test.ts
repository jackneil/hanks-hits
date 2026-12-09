/**
 * The built rides standing at the Customization shop.
 *
 * Hank asked to buy a truck that is already customized instead of building one
 * part at a time, and set the price himself: ten thousand dollars more than the
 * plain one on the lot.
 */
import { describe, expect, it } from "vitest";

import { HUB_BUILDINGS } from "../components/Buildings";
import { createAdventureProgress } from "../lib/adventureTypes";
import { buyDisplayVehicle, type EconomyProgress } from "../lib/economy";
import { displayInteraction, DISPLAY_RANGE } from "../lib/interactions";
import { partFits } from "../lib/parts";
import {
  CUSTOM_DISPLAY_MARKUP,
  STORE_DISPLAYS,
  displayPickupSpot,
  displayPrice,
  doorPosition,
  resolveDisplay,
  vehicleBasePrice,
  vehicleDisplays,
  validateDisplays,
  DOOR_CLEARANCE,
} from "../lib/storeDisplays";

const custom = STORE_DISPLAYS.filter((s) => s.storeId === "customGarage");
const fresh = (money: number): EconomyProgress => ({
  money,
  totalEarned: 0,
  ownedVehicles: [],
  adventure: createAdventureProgress(),
});

describe("customization showpieces", () => {
  it("keeps the whole lot legal", () => {
    expect(validateDisplays()).toEqual([]);
  });

  it("shows three built trucks, a super car and a side-by-side", () => {
    const types = custom.map((s) =>
      s.item.kind === "vehicle" ? s.item.type : s.item.kind,
    );
    expect(types.filter((t) => t === "truck")).toHaveLength(3);
    expect(types).toContain("lambo");
    expect(types).toContain("utv");
    // Every truck wears its own color and its own set of bolt-ons.
    const paints = custom.map((s) =>
      s.item.kind === "vehicle" ? s.item.paint : null,
    );
    expect(new Set(paints).size).toBe(custom.length);
    for (const spot of custom) {
      if (spot.item.kind !== "vehicle") continue;
      expect(spot.item.parts?.length).toBeGreaterThan(0);
      for (const part of spot.item.parts ?? [])
        expect(partFits(spot.item.type, part), `${part} on ${spot.id}`).toBe(
          true,
        );
    }
  });

  it("charges exactly $10,000 more for a built ride", () => {
    for (const spot of STORE_DISPLAYS) {
      if (spot.item.kind !== "vehicle") continue;
      const base = vehicleBasePrice(spot.item.type);
      const built = (spot.item.parts?.length ?? 0) > 0;
      expect(displayPrice(spot.item)).toBe(
        base + (built ? CUSTOM_DISPLAY_MARKUP : 0),
      );
      expect(CUSTOM_DISPLAY_MARKUP).toBe(10000);
      // The tag on the pad has to say the same number the till charges.
      if (spot.tag) expect(spot.tag.price).toBe(displayPrice(spot.item));
    }
  });

  it("prompts a kid standing within 5 m of a showpiece", () => {
    const spot = custom[0];
    const at = resolveDisplay(spot)!;
    expect(
      displayInteraction({ x: at.x - 3.5, z: at.z }, "foot"),
    ).toMatchObject({
      id: spot.id,
      kind: "display",
      ready: true,
    });
    expect(
      displayInteraction({ x: at.x, z: at.z + DISPLAY_RANGE + 12 }, "foot"),
    ).toBeNull();
    // Driving past does not offer it: this one is for walking up.
    expect(displayInteraction({ x: at.x, z: at.z }, "vehicle")).toBeNull();
  });

  it("parks a bought ride outside, never inside a building", () => {
    for (const display of vehicleDisplays()) {
      const at = displayPickupSpot(display.spot.storeId)!;
      expect(Number.isFinite(at.x) && Number.isFinite(at.z)).toBe(true);
      for (const b of HUB_BUILDINGS) {
        expect(
          Math.abs(at.x - b.x) < b.width / 2 + 1 &&
            Math.abs(at.z - b.z) < b.depth / 2 + 1,
          `${display.spot.storeId} pickup inside ${b.id}`,
        ).toBe(false);
        const door = doorPosition(b);
        expect(
          Math.hypot(at.x - door.x, at.z - door.z),
          `${display.spot.storeId} pickup blocks the ${b.id} door`,
        ).toBeGreaterThanOrEqual(DOOR_CLEARANCE);
      }
      // And never on a display pad, where it would sit inside a showpiece.
      for (const other of vehicleDisplays())
        expect(
          Math.hypot(at.x - other.x, at.z - other.z),
          `${display.spot.storeId} pickup lands on ${other.spot.id}`,
        ).toBeGreaterThan(other.halfX + other.halfZ);
    }
  });

  it("hands over the ride with its paint and parts already on", () => {
    const spot = custom[0];
    if (spot.item.kind !== "vehicle") throw new Error("expected a vehicle");
    const price = displayPrice(spot.item);
    const p = fresh(price + 500);
    const at = displayPickupSpot(spot.storeId)!;
    const result = buyDisplayVehicle(
      p,
      {
        type: spot.item.type,
        paint: spot.item.paint,
        parts: spot.item.parts,
        price,
      },
      at,
    );
    expect(result.ok, result.message).toBe(true);
    if (!result.ok) return;
    expect(result.patch.money).toBe(500);
    const bought = Object.values(result.patch.adventure.fleet).at(-1)!;
    expect(bought.type).toBe(spot.item.type);
    expect(bought.paint).toBe(spot.item.paint);
    expect(bought.parts).toEqual(spot.item.parts);
    expect(bought.position.x).toBeCloseTo(at.x);
    expect(bought.position.z).toBeCloseTo(at.z);
    // The store keeps its showpiece: the table never changes.
    expect(STORE_DISPLAYS.filter((s) => s.id === spot.id)).toHaveLength(1);
  });

  it("says how much more money a kid needs, and spends nothing", () => {
    const spot = custom[0];
    if (spot.item.kind !== "vehicle") throw new Error("expected a vehicle");
    const price = displayPrice(spot.item);
    const p = fresh(price - 1500);
    const before = structuredClone(p);
    const result = buyDisplayVehicle(
      p,
      {
        type: spot.item.type,
        paint: spot.item.paint,
        parts: spot.item.parts,
        price,
      },
      displayPickupSpot(spot.storeId)!,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("$1,500");
    expect(p).toEqual(before);
  });

  it("sells a plain showpiece at the lot price, with no markup", () => {
    const bmx = STORE_DISPLAYS.find((s) => s.id === "bikeStore-bmx-outside")!;
    if (bmx.item.kind !== "vehicle") throw new Error("expected a vehicle");
    const price = displayPrice(bmx.item);
    expect(price).toBe(vehicleBasePrice("bmx"));
    const result = buyDisplayVehicle(
      fresh(price),
      { type: "bmx", price },
      displayPickupSpot(bmx.storeId)!,
    );
    expect(result.ok, result.message).toBe(true);
  });

  it("refuses a made-up price or a part that does not fit", () => {
    const p = fresh(100000);
    const at = displayPickupSpot("customGarage")!;
    expect(
      buyDisplayVehicle(p, { type: "truck", price: 1, parts: [] }, at).ok,
    ).toBe(false);
    expect(
      buyDisplayVehicle(
        p,
        { type: "truck", price: 30000, parts: ["susp-lowered"] },
        at,
      ).ok,
    ).toBe(false);
  });
});
