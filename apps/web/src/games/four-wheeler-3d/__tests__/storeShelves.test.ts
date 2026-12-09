import { describe, expect, it } from "vitest";

import { HUB_BUILDINGS } from "../components/Buildings";
import { OFFERS } from "../lib/catalog";
import { resolveDisplay, STORE_DISPLAYS } from "../lib/storeDisplays";
import {
  DOOR_LANE_HALF_WIDTH,
  SHELF_DOOR_CLEARANCE,
  SHELF_STORES,
  SHELF_UNIT,
  SHELF_UNITS,
  layoutStore,
  resolveUnits,
  shelfGoodsFor,
  validateShelves,
} from "../lib/storeShelves";

const building = (id: string) => HUB_BUILDINGS.find((b) => b.id === id)!;

describe("store shelves", () => {
  it("passes its own layout guard", () => {
    expect(validateShelves()).toEqual([]);
  });

  it("gives every shelf store some units", () => {
    for (const id of SHELF_STORES)
      expect(
        SHELF_UNITS.some((u) => u.storeId === id),
        `${id} has no shelves`,
      ).toBe(true);
  });

  it("keeps every unit inside its own building", () => {
    for (const unit of resolveUnits()) {
      const b = building(unit.storeId);
      expect(Math.abs(unit.x - b.x) + unit.halfX).toBeLessThanOrEqual(
        b.width / 2 - 0.125,
      );
      expect(Math.abs(unit.z - b.z) + unit.halfZ).toBeLessThanOrEqual(
        b.depth / 2 - 0.125,
      );
    }
  });

  it("keeps the walk-in lane and the doorway clear", () => {
    for (const unit of resolveUnits()) {
      const b = building(unit.storeId);
      expect(
        Math.abs(unit.x - b.x) - unit.halfX,
        `${unit.id} lane`,
      ).toBeGreaterThanOrEqual(DOOR_LANE_HALF_WIDTH);
      const nearX = Math.max(0, Math.abs(unit.x - b.x) - unit.halfX);
      const nearZ = Math.max(
        0,
        b.depth / 2 - (unit.z - b.z + unit.halfZ),
      );
      expect(Math.hypot(nearX, nearZ), `${unit.id} door`).toBeGreaterThanOrEqual(
        SHELF_DOOR_CLEARANCE,
      );
    }
  });

  it("never lands on an existing indoor display", () => {
    for (const unit of resolveUnits())
      for (const spot of STORE_DISPLAYS) {
        if (spot.storeId !== unit.storeId || !spot.inside) continue;
        const d = resolveDisplay(spot)!;
        const hit =
          Math.abs(unit.x - d.x) < unit.halfX + d.halfX &&
          Math.abs(unit.z - d.z) < unit.halfZ + d.halfZ;
        expect(hit, `${unit.id} overlaps ${spot.id}`).toBe(false);
      }
  });

  it("never puts two units in the same place", () => {
    const units = resolveUnits();
    for (let i = 0; i < units.length; i++)
      for (let j = i + 1; j < units.length; j++) {
        const a = units[i];
        const b = units[j];
        const hit =
          Math.abs(a.x - b.x) < a.halfX + b.halfX &&
          Math.abs(a.z - b.z) < a.halfZ + b.halfZ;
        expect(hit, `${a.id} overlaps ${b.id}`).toBe(false);
      }
  });

  it("only stocks things the store really sells", () => {
    const ids = new Set(OFFERS.map((o) => o.id));
    for (const storeId of SHELF_STORES)
      for (const good of layoutStore(storeId)) {
        expect(ids.has(good.offerId), good.offerId).toBe(true);
        expect(good.offerId.startsWith(`${storeId}:`)).toBe(true);
      }
  });

  it("puts every shelf-sized item in the shop out on a shelf", () => {
    for (const storeId of SHELF_STORES) {
      const placed = new Set(layoutStore(storeId).map((g) => g.offerId));
      for (const good of shelfGoodsFor(storeId))
        expect(placed.has(good.offerId), `${good.offerId} missing`).toBe(true);
    }
  });

  it("holds at least fifty things in the Anything Store", () => {
    const placed = layoutStore("anyStore");
    expect(new Set(placed.map((g) => g.offerId)).size).toBeGreaterThanOrEqual(
      50,
    );
    expect(placed.length).toBeGreaterThanOrEqual(50);
  });

  it("stocks the hunting store too", () => {
    expect(layoutStore("huntStore").length).toBeGreaterThanOrEqual(40);
  });

  it("never stacks two packages in the same slot", () => {
    for (const storeId of SHELF_STORES) {
      const seen = new Set<string>();
      for (const good of layoutStore(storeId)) {
        const key = `${good.unitId}|${good.level}|${good.x.toFixed(3)}|${good.z.toFixed(3)}`;
        expect(seen.has(key), `${good.offerId} doubled up`).toBe(false);
        seen.add(key);
      }
    }
  });

  it("keeps every package on a shelf inside its unit", () => {
    const half = SHELF_UNIT.width / 2;
    for (const storeId of SHELF_STORES) {
      const units = new Map(resolveUnits(storeId).map((u) => [u.id, u]));
      for (const good of layoutStore(storeId)) {
        const unit = units.get(good.unitId)!;
        const along = Math.hypot(good.x - unit.x, good.z - unit.z);
        expect(along, good.offerId).toBeLessThanOrEqual(half);
      }
    }
  });
});
