import { describe, expect, it } from "vitest";
import {
  accrue,
  addCondition,
  conditionPercent,
  DAMAGE_PER_SECOND,
  damageEffect,
  isFieldImplement,
  MAX_HOURS,
  repairCost,
  repaintCost,
  resaleValue,
  wornPaint,
  type ConditionInputs,
} from "../lib/condition";
import { createAdventureProgress } from "../lib/adventureTypes";
import { fleetVehicleSchema } from "../lib/adventureSchema";
import { migrateAdventure } from "../lib/migration";
import { resalePrice } from "../lib/catalog";
import {
  repairVehicle,
  repaintVehicle,
  sellVehicle,
  type EconomyProgress,
} from "../lib/economy";
import { sellBoxItems } from "../lib/lumber";

const NEW = { damage: 0, wear: 0, hours: 0 };
const drive = (over: Partial<ConditionInputs> = {}): ConditionInputs => ({
  dt: 1,
  speed: 10,
  working: false,
  offroad: false,
  mud: 0,
  ...over,
});
const game = (money = 1_000_000, tweak?: (p: EconomyProgress) => void) => {
  const p: EconomyProgress = {
    money,
    totalEarned: 0,
    ownedVehicles: ["atv"],
    adventure: createAdventureProgress(),
  };
  tweak?.(p);
  return p;
};

describe("machine condition accrual", () => {
  it("wears out a road ride fully in about six real hours", () => {
    const after = accrue(NEW, drive({ dt: 6 * 3600 }));
    expect(after.damage).toBeCloseTo(1, 6);
    expect(accrue(NEW, drive({ dt: 3 * 3600 })).damage).toBeCloseTo(0.5, 6);
  });

  it("works 5x faster while working and 2x faster off road", () => {
    const base = accrue(NEW, drive()).damage;
    expect(base).toBeCloseTo(DAMAGE_PER_SECOND, 12);
    expect(accrue(NEW, drive({ working: true })).damage).toBeCloseTo(
      base * 5,
      12,
    );
    expect(accrue(NEW, drive({ offroad: true })).damage).toBeCloseTo(
      base * 2,
      12,
    );
    expect(
      accrue(NEW, drive({ working: true, offroad: true })).damage,
    ).toBeCloseTo(base * 10, 12);
  });

  it("fades paint a bit faster than damage, and faster still with mud", () => {
    const clean = accrue(NEW, drive());
    expect(clean.wear).toBeCloseTo(clean.damage * 1.5, 12);
    const muddy = accrue(NEW, drive({ mud: 1 }));
    expect(muddy.wear).toBeCloseTo(clean.wear * 2, 12);
    expect(muddy.damage).toBe(clean.damage);
  });

  it("runs the hour meter on game time while moving", () => {
    // One real minute of driving is one game hour.
    expect(accrue(NEW, drive({ dt: 60 })).hours).toBeCloseTo(1, 9);
    expect(accrue({ ...NEW, hours: MAX_HOURS }, drive({ dt: 600 })).hours).toBe(
      MAX_HOURS,
    );
  });

  it("does nothing while parked or for a bad time step", () => {
    const worn = { damage: 0.3, wear: 0.2, hours: 5 };
    expect(accrue(worn, drive({ speed: 0 }))).toBe(worn);
    expect(accrue(worn, drive({ speed: 0.2 }))).toBe(worn);
    expect(accrue(worn, drive({ dt: 0 }))).toBe(worn);
    expect(accrue(worn, drive({ dt: Number.NaN }))).toBe(worn);
    // Reversing counts as driving too.
    expect(accrue(worn, drive({ speed: -5 })).damage).toBeGreaterThan(0.3);
  });

  it("never goes above 1", () => {
    const after = accrue(
      { damage: 0.999, wear: 0.999, hours: 0 },
      drive({ dt: 3600, working: true, offroad: true, mud: 1 }),
    );
    expect(after.damage).toBe(1);
    expect(after.wear).toBe(1);
  });

  it("adds a pending gain onto the saved ride, even an old ride without condition", () => {
    const gained = { damage: 0.1, wear: 0.2, hours: 3 };
    expect(addCondition({ damage: 0.95, wear: 0.5, hours: 1 }, gained)).toEqual(
      {
        damage: 1,
        wear: 0.7,
        hours: 4,
      },
    );
    const old = {} as { damage: number; wear: number; hours: number };
    expect(addCondition(old, gained)).toEqual(gained);
  });

  it("counts hitched farm tools as field work, not plain trailers", () => {
    for (const tool of [
      "cultivator",
      "farmplow",
      "seeder",
      "fertilizer",
      "roller",
      "mower",
    ])
      expect(isFieldImplement(tool)).toBe(true);
    for (const other of ["graintrailer", "trailer", "lumbertrailer", undefined])
      expect(isFieldImplement(other)).toBe(false);
  });
});

describe("damage effect", () => {
  it("goes from full power to 0.75 speed and 0.7 push, never stopping", () => {
    expect(damageEffect(0)).toEqual({ speedFactor: 1, forceFactor: 1 });
    expect(damageEffect(1)).toEqual({ speedFactor: 0.75, forceFactor: 0.7 });
    const half = damageEffect(0.5);
    expect(half.speedFactor).toBeCloseTo(0.875);
    expect(half.forceFactor).toBeCloseTo(0.85);
    // Out-of-range values are clamped instead of breaking the ride.
    expect(damageEffect(5)).toEqual(damageEffect(1));
    expect(damageEffect(-1)).toEqual(damageEffect(0));
    expect(damageEffect(Number.NaN)).toEqual(damageEffect(0));
  });
});

describe("workshop prices and resale", () => {
  it("prices a repair by damage x purchase price x 0.25, at least $50", () => {
    expect(repairCost({ damage: 0.5, purchasePrice: 20000 })).toBe(2500);
    expect(repairCost({ damage: 1, purchasePrice: 20000 })).toBe(5000);
    expect(repairCost({ damage: 0.03, purchasePrice: 1000 })).toBe(50);
    // Like new needs no repair at all.
    expect(repairCost({ damage: 0.02, purchasePrice: 20000 })).toBe(0);
    expect(repairCost({ damage: 0, purchasePrice: 20000 })).toBe(0);
  });

  it("prices a repaint by wear x purchase price x 0.05, at least $25", () => {
    expect(repaintCost({ wear: 1, purchasePrice: 20000 })).toBe(1000);
    expect(repaintCost({ wear: 0.5, purchasePrice: 20000 })).toBe(500);
    expect(repaintCost({ wear: 0.1, purchasePrice: 1000 })).toBe(25);
    expect(repaintCost({ wear: 0.01, purchasePrice: 20000 })).toBe(0);
  });

  it("lowers resale up to 40% for damage and 10% for wear", () => {
    const base = resalePrice("truck");
    expect(base).toBeGreaterThan(0);
    expect(resaleValue({ type: "truck", damage: 0, wear: 0 })).toBe(base);
    expect(resaleValue({ type: "truck", damage: 1, wear: 0 })).toBe(
      Math.round(base * 0.6),
    );
    expect(resaleValue({ type: "truck", damage: 0, wear: 1 })).toBe(
      Math.round(base * 0.9),
    );
    expect(resaleValue({ type: "truck", damage: 1, wear: 1 })).toBe(
      Math.round(base * 0.5),
    );
    expect(resaleValue({ type: "plow", damage: 0.5, wear: 0 })).toBe(0);
  });

  it("shows condition as a whole percent", () => {
    expect(conditionPercent(0)).toBe(100);
    expect(conditionPercent(0.284)).toBe(72);
    expect(conditionPercent(1)).toBe(0);
  });
});

describe("worn paint", () => {
  it("keeps new paint exactly the same", () => {
    expect(wornPaint("#e63946", 0)).toBe("#e63946");
    expect(wornPaint("#e63946", 0.01)).toBe("#e63946");
  });

  it("fades toward dusty grey-brown, 45% of the way at full wear", () => {
    // #ffffff -> #7a6e5d by 45%: red 255 + (122 - 255) * 0.45 = 195 = c3.
    expect(wornPaint("#ffffff", 1)).toBe("#c3beb6");
    expect(wornPaint("#000000", 1)).toBe("#37322a");
    // It only changes in 5% steps, so a save every 2 s does not rebuild it.
    expect(wornPaint("#ffffff", 0.51)).toBe(wornPaint("#ffffff", 0.5));
    expect(wornPaint("#ffffff", 0.5)).not.toBe(wornPaint("#ffffff", 0.55));
  });

  it("passes through a color it cannot read", () => {
    expect(wornPaint("red", 1)).toBe("red");
  });
});

describe("saved condition", () => {
  it("starts every new ride like new", () => {
    for (const v of Object.values(createAdventureProgress().fleet))
      expect([v.damage, v.wear, v.hours]).toEqual([0, 0, 0]);
  });

  it("gives an old save without condition fields a like-new fleet", () => {
    const old = JSON.parse(JSON.stringify(createAdventureProgress()));
    for (const v of Object.values(old.fleet) as Record<string, unknown>[]) {
      delete v.damage;
      delete v.wear;
      delete v.hours;
    }
    const saved = migrateAdventure(old);
    expect(Object.keys(saved.fleet)).toEqual(Object.keys(old.fleet));
    for (const v of Object.values(saved.fleet))
      expect([v.damage, v.wear, v.hours]).toEqual([0, 0, 0]);
  });

  it("keeps saved condition and bounds it", () => {
    const a = createAdventureProgress();
    a.fleet["starter-atv"] = {
      ...a.fleet["starter-atv"],
      damage: 0.4,
      wear: 0.6,
      hours: 12.5,
    };
    const saved = migrateAdventure(JSON.parse(JSON.stringify(a)));
    expect(saved.fleet["starter-atv"]).toMatchObject({
      damage: 0.4,
      wear: 0.6,
      hours: 12.5,
    });
    const ride = a.fleet["starter-atv"];
    expect(fleetVehicleSchema.safeParse({ ...ride, damage: 1.5 }).success).toBe(
      false,
    );
    expect(fleetVehicleSchema.safeParse({ ...ride, wear: -0.1 }).success).toBe(
      false,
    );
    expect(
      fleetVehicleSchema.safeParse({ ...ride, hours: MAX_HOURS + 1 }).success,
    ).toBe(false);
  });
});

describe("workshop", () => {
  const beatUp = (p: EconomyProgress) => {
    p.adventure.fleet["starter-atv"].damage = 0.5;
    p.adventure.fleet["starter-atv"].wear = 0.5;
  };

  it("repairs all the damage for the price and leaves the paint alone", () => {
    const p = game(10000, beatUp);
    const paint = p.adventure.fleet["starter-atv"].paint;
    const result = repairVehicle(p, "starter-atv");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const ride = result.patch.adventure.fleet["starter-atv"];
    expect(ride.damage).toBe(0);
    expect(ride.wear).toBe(0.5);
    expect(ride.paint).toBe(paint);
    expect(result.patch.money).toBe(10000 - 2500);
  });

  it("repaints the same color and leaves the damage alone", () => {
    const p = game(10000, beatUp);
    const paint = p.adventure.fleet["starter-atv"].paint;
    const result = repaintVehicle(p, "starter-atv");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const ride = result.patch.adventure.fleet["starter-atv"];
    expect(ride.wear).toBe(0);
    expect(ride.damage).toBe(0.5);
    expect(ride.paint).toBe(paint);
    expect(result.patch.money).toBe(10000 - 500);
  });

  it("says no kindly when like new, short on cash, or the ride is gone", () => {
    expect(repairVehicle(game(), "starter-atv")).toMatchObject({ ok: false });
    expect(repaintVehicle(game(), "starter-atv")).toMatchObject({ ok: false });
    expect(repairVehicle(game(10, beatUp), "starter-atv")).toMatchObject({
      ok: false,
    });
    expect(repaintVehicle(game(10, beatUp), "starter-atv")).toMatchObject({
      ok: false,
    });
    expect(repairVehicle(game(), "nope")).toMatchObject({ ok: false });
    expect(repairVehicle(game(), "__proto__")).toMatchObject({ ok: false });
  });

  it("sells a beat-up ride for less, and the sell box shows the same price", () => {
    const fresh = sellVehicle(game(0), "starter-truck-1");
    expect(fresh.ok && fresh.patch.money).toBe(resalePrice("truck"));
    const worn = game(0, (p) => {
      p.adventure.fleet["starter-truck-1"].damage = 1;
    });
    const sold = sellVehicle(worn, "starter-truck-1");
    expect(sold.ok && sold.patch.money).toBe(
      Math.round(resalePrice("truck") * 0.6),
    );
    const row = sellBoxItems(worn.adventure, ["starter-truck-1"]).find(
      (item) => item.vehicleId === "starter-truck-1",
    );
    expect(row?.price).toBe(Math.round(resalePrice("truck") * 0.6));
  });
});
