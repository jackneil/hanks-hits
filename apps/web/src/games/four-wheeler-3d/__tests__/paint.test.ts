import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAINT,
  defaultPaintFor,
  OLD_DEFAULT_PAINT,
  PAINT_PALETTE,
  starterPaint,
  STARTER_GARAGE_PAINT,
} from "../lib/paint";
import {
  createAdventureProgress,
  STARTER_GARAGE_TYPES,
} from "../lib/adventureTypes";
import { migrateAdventure } from "../lib/migration";
import { AIR_VEHICLES, TRAILER_TYPES, WATER_VEHICLES } from "../lib/catalog";
import { VEHICLE_IDS } from "../lib/vehicles";
import { buyOffer } from "../lib/economy";

const HEX = /^#[0-9a-f]{6}$/;
const ROSTER = [
  ...VEHICLE_IDS.filter((id) => id !== "foot"),
  ...WATER_VEHICLES,
  ...AIR_VEHICLES,
  ...TRAILER_TYPES,
  "yacht",
];

describe("default paint covers the whole roster", () => {
  it.each(ROSTER)("%s has a valid default color", (type) => {
    expect(defaultPaintFor(type)).toMatch(HEX);
    expect(DEFAULT_PAINT[type]).toMatch(HEX);
  });

  it("gives every palette entry a name and a valid hex", () => {
    expect(PAINT_PALETTE.length).toBeGreaterThanOrEqual(10);
    for (const { name, hex } of PAINT_PALETTE) {
      expect(name.length).toBeGreaterThan(0);
      expect(hex).toMatch(HEX);
    }
    expect(new Set(PAINT_PALETTE.map((c) => c.hex)).size).toBe(
      PAINT_PALETTE.length,
    );
  });

  it("keeps the fire truck red and the classic quad red", () => {
    expect(defaultPaintFor("firetruck")).toBe("#e02020");
    expect(defaultPaintFor("atv")).toBe(OLD_DEFAULT_PAINT);
  });

  it("does not paint the whole roster one color", () => {
    expect(new Set(ROSTER.map(defaultPaintFor)).size).toBeGreaterThan(10);
  });
});

describe("starter garage colors", () => {
  const fleet = createAdventureProgress().fleet;
  const starterIds = STARTER_GARAGE_TYPES.map(
    (type, i) => `starter-${type}-${i}`,
  );

  it("gives all seven garage rides a different color", () => {
    const colors = starterIds.map((id) => fleet[id].paint);
    expect(colors).toHaveLength(7);
    expect(new Set(colors).size).toBe(7);
    for (const c of colors) expect(c).toMatch(HEX);
  });

  it("matches the slot table and splits the repeated types", () => {
    starterIds.forEach((id, i) => {
      expect(fleet[id].paint).toBe(STARTER_GARAGE_PAINT[i]);
    });
    // Two trucks, two Super Cars and two side-by-sides, six different colors.
    expect(fleet["starter-truck-1"].paint).not.toBe(
      fleet["starter-truck-4"].paint,
    );
    expect(fleet["starter-lambo-3"].paint).not.toBe(
      fleet["starter-lambo-5"].paint,
    );
    expect(fleet["starter-utv-0"].paint).not.toBe(fleet["starter-utv-6"].paint);
  });

  it("falls back to the type default for starters outside the garage", () => {
    expect(starterPaint("boat", -1)).toBe(defaultPaintFor("boat"));
    expect(fleet["starter-boat"].paint).toBe(defaultPaintFor("boat"));
    expect(fleet["starter-plane"].paint).toBe(defaultPaintFor("plane"));
    expect(fleet["starter-heli"].paint).toBe(defaultPaintFor("heli"));
    expect(fleet["starter-trailer"].paint).toBe(defaultPaintFor("trailer"));
  });

  it("leaves only the quad wearing the old red", () => {
    const reds = Object.values(fleet).filter(
      (v) => v.paint === OLD_DEFAULT_PAINT,
    );
    expect(reds.map((v) => v.id)).toEqual(["starter-atv"]);
  });
});

describe("migrating an all-red save", () => {
  const allRed = () => {
    const saved = createAdventureProgress();
    for (const v of Object.values(saved.fleet)) v.paint = OLD_DEFAULT_PAINT;
    return saved;
  };

  it("repaints red starter rides into their new colors", () => {
    const fleet = migrateAdventure(allRed()).fleet;
    STARTER_GARAGE_TYPES.forEach((type, i) => {
      expect(fleet[`starter-${type}-${i}`].paint).toBe(STARTER_GARAGE_PAINT[i]);
    });
    expect(fleet["starter-boat"].paint).toBe(defaultPaintFor("boat"));
    expect(fleet["starter-atv"].paint).toBe(OLD_DEFAULT_PAINT);
  });

  it("leaves a ride the kid repainted alone", () => {
    const saved = allRed();
    saved.fleet["starter-truck-1"].paint = "#00ff00";
    saved.fleet["starter-lambo-3"].paint = "#123456";
    const fleet = migrateAdventure(saved).fleet;
    expect(fleet["starter-truck-1"].paint).toBe("#00ff00");
    expect(fleet["starter-lambo-3"].paint).toBe("#123456");
  });

  it("does not touch rides the kid bought", () => {
    const saved = allRed();
    saved.fleet["vehicle-9"] = {
      ...saved.fleet["starter-atv"],
      id: "vehicle-9",
      type: "monster",
      cargo: [],
      paint: OLD_DEFAULT_PAINT,
    };
    expect(migrateAdventure(saved).fleet["vehicle-9"].paint).toBe(
      OLD_DEFAULT_PAINT,
    );
  });
});

describe("bought rides", () => {
  it("arrives in its signature color, not red", () => {
    const p = {
      money: 5_000_000,
      totalEarned: 0,
      ownedVehicles: ["atv"],
      adventure: createAdventureProgress(),
    };
    const result = buyOffer(p, "dealership:monster", {
      x: -430,
      y: 2,
      z: -30,
    });
    expect(result.ok, result.message).toBe(true);
    if (!result.ok) throw new Error(result.message);
    const fleet = (result.patch.adventure ?? p.adventure).fleet;
    const bought = Object.values(fleet).find((v) => v.type === "monster")!;
    expect(bought.paint).toBe(defaultPaintFor("monster"));
    expect(bought.paint).not.toBe(OLD_DEFAULT_PAINT);
  });
});
