import { describe, expect, it } from "vitest";
import { createAdventureProgress } from "../lib/adventureTypes";
import { VEHICLE_IDS } from "../lib/vehicles";
import { buyVehiclePart, type EconomyProgress } from "../lib/economy";
import {
  buyPart,
  hasPart,
  MAX_PARTS,
  mudGrip,
  mudSpeedFactor,
  PART_PRICE,
  PARTS,
  partsFor,
} from "../lib/parts";

function world(type = "truck") {
  const adventure = createAdventureProgress();
  // Clone a real starter ride so every saved field the schema wants is present.
  adventure.fleet.rig = {
    ...structuredClone(adventure.fleet["starter-atv"]),
    id: "rig",
    type,
    parts: [],
  };
  adventure.activeVehicleId = "rig";
  return adventure;
}

describe("parts catalog", () => {
  it("gives every part kid-friendly copy", () => {
    for (const part of PARTS) {
      // Mud Shop sizes carry inches in the id (size-44, lift-12).
      expect(part.id).toMatch(/^[a-z0-9-]+$/);
      expect(part.label.length).toBeGreaterThan(2);
      expect(part.emoji.length).toBeGreaterThan(0);
      expect(part.blurb.length).toBeGreaterThan(10);
      expect(part.blurb).not.toContain("—");
    }
  });

  it("uses unique ids", () => {
    expect(new Set(PARTS.map((p) => p.id)).size).toBe(PARTS.length);
  });

  it("only fits real vehicle ids", () => {
    for (const part of PARTS) {
      if (part.fits === "all") continue;
      for (const id of part.fits) expect(VEHICLE_IDS).toContain(id);
    }
  });

  it("covers the parts the kid asked for", () => {
    const ids = PARTS.map((p) => p.id);
    expect(ids).toContain("tires-mud");
    expect(ids).toContain("snorkel");
    expect(ids).toContain("radiator");
  });

  it("stocks the second wave of custom parts", () => {
    const ids = PARTS.map((p) => p.id);
    for (const id of [
      "rims-chrome",
      "rims-black",
      "window-tint",
      "racing-stripes",
      "flame-decals",
      "spoiler",
      "roof-lights",
      "underglow",
      "horn-train",
    ])
      expect(ids).toContain(id);
  });

  it("gives every part somewhere to fit", () => {
    for (const part of PARTS)
      expect(part.fits === "all" || part.fits.length > 0).toBe(true);
  });

  it("only hangs cab parts and wings where they belong", () => {
    const has = (type: string, id: string) =>
      partsFor(type).some((p) => p.id === id);
    // A wing is a car thing; a quad has no windows or roof to bolt onto.
    expect(has("lambo", "spoiler")).toBe(true);
    expect(has("truck", "spoiler")).toBe(false);
    expect(has("atv", "window-tint")).toBe(false);
    expect(has("atv", "roof-lights")).toBe(false);
    expect(has("truck", "window-tint")).toBe(true);
    expect(has("moto", "underglow")).toBe(true);
    expect(has("moto", "roof-rack")).toBe(false);
  });

  it("offers body parts to trucks but not to bicycles", () => {
    expect(partsFor("truck").map((p) => p.id)).toContain("snorkel");
    // A bicycle only takes the parts that fit any ride: tires and rims.
    expect(partsFor("bmx").map((p) => p.id)).toEqual([
      "tires-stock",
      "tires-all-terrain",
      "tires-mud",
      "tires-street",
      "tires-paddle",
      "tires-no-tires",
      "rims-chrome",
      "rims-black",
    ]);
    expect(partsFor("boat")).toEqual([]);
  });
});

describe("mud grip", () => {
  it("is normal with no parts and halved with mud tires", () => {
    const stock = { parts: [] };
    // The old saved id still means mud tires.
    const built = { parts: ["mud-tires"] };
    expect(mudGrip(stock)).toBe(1);
    expect(mudGrip(built)).toBe(0.5);
    expect(mudGrip(null)).toBe(1);
    expect(mudSpeedFactor(stock)).toBeCloseTo(0.55);
    expect(mudSpeedFactor(built)).toBeCloseTo(0.9);
  });
});

describe("hasPart", () => {
  it("reads the installed list safely", () => {
    expect(hasPart({ parts: ["winch"] }, "winch")).toBe(true);
    expect(hasPart({ parts: ["winch"] }, "snorkel")).toBe(false);
    expect(hasPart(undefined, "winch")).toBe(false);
  });
});

describe("buyPart", () => {
  it("bolts a part on without touching the original save", () => {
    const adventure = world();
    const result = buyPart(adventure, "rig", "snorkel", 5000);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.adventure.fleet.rig.parts).toEqual(["snorkel"]);
    expect(adventure.fleet.rig.parts).toEqual([]);
  });

  it("starts every ride with nothing installed", () => {
    expect(world().fleet.rig.parts).toEqual([]);
  });

  it("refuses a part that is already installed", () => {
    const adventure = world();
    adventure.fleet.rig.parts = ["winch"];
    const result = buyPart(adventure, "rig", "winch", 5000);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/already/i);
  });

  it("refuses a part that does not fit", () => {
    const result = buyPart(world("bmx"), "rig", "snorkel", 5000);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/does not fit/i);
  });

  it("refuses when the wallet is short", () => {
    const result = buyPart(world(), "rig", "snorkel", PART_PRICE - 1);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/need/i);
  });

  it("refuses an unknown part or an unknown ride", () => {
    expect(buyPart(world(), "rig", "rocket-boots", 5000).ok).toBe(false);
    expect(buyPart(world(), "nope", "snorkel", 5000).ok).toBe(false);
  });

  it("stops at the saved part limit", () => {
    const adventure = world();
    adventure.fleet.rig.parts = Array.from(
      { length: MAX_PARTS },
      (_, i) => `filler-${i}`,
    );
    const result = buyPart(adventure, "rig", "snorkel", 5000);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/full/i);
  });
});

describe("buying a part with money", () => {
  const money = (amount: number): EconomyProgress => ({
    money: amount,
    totalEarned: 0,
    ownedVehicles: ["truck"],
    adventure: world(),
  });

  it("charges exactly the part price", () => {
    const p = money(5000);
    const result = buyVehiclePart(p, "rig", "snorkel");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.patch.money).toBe(5000 - PART_PRICE);
    expect(result.patch.adventure.fleet.rig.parts).toEqual(["snorkel"]);
    expect(result.message).toMatch(/Snorkel/);
  });

  it("spends nothing when the kid cannot afford it", () => {
    const p = money(999);
    const result = buyVehiclePart(p, "rig", "snorkel");
    expect(result.ok).toBe(false);
    expect(p.adventure.fleet.rig.parts).toEqual([]);
  });
});
