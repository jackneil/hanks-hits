import { describe, expect, it } from "vitest";
import {
  CARRY_ITEMS,
  CARRY_LIMIT,
  DELIVERY_SPOT,
  MAX_SHOWN,
  PALLET,
  palletCenter,
  palletSpot,
  palletsFor,
  purchaseHint,
  sackLook,
  boughtItemFor,
  consumeOne,
  setDownAfterDrop,
  trimSetDown,
  worldItems,
  LUMBER_LOG_KG,
  STRAIN_SECONDS,
  carriedKg,
  carrySpeedFactor,
  contextAction,
  liftHeightFor,
  routeB,
  strainCurve,
  targetKey,
  weightClass,
  type AimTarget,
} from "../lib/carry";
import { tuningFor } from "../lib/vehicles";
import { MAX_SET_DOWN } from "../lib/adventureSchema";
import { createAdventureProgress } from "../lib/adventureTypes";
import { migrateAdventure } from "../lib/migration";
import { defaultProgress } from "../lib/store";
import { PROGRESS_SCHEMAS } from "@/lib/progress-schemas";
import {
  canPullGrass,
  carrySpeedNow,
  pullGrass,
  registerGrassPuller,
  strainLive,
  useAimStore,
} from "../lib/aimTarget";

const bag: AimTarget = { kind: "item", id: "b", item: "seedBag" };
const grass: AimTarget = { kind: "grass", x: 1, z: 2 };
const atv: AimTarget = { kind: "heavy", name: "atv", kg: 320, body: 7, vehicleId: "atv-1" };

describe("weight table", () => {
  it("uses real-life weights", () => {
    expect(CARRY_ITEMS.seedBag.kg).toBe(23);
    expect(CARRY_ITEMS.cornBag.kg).toBe(18);
    expect(CARRY_ITEMS.smallBox.kg).toBeGreaterThanOrEqual(5);
    expect(CARRY_ITEMS.bigBox.kg).toBeLessThanOrEqual(15);
    expect(CARRY_ITEMS.log.kg).toBeGreaterThanOrEqual(40);
    expect(CARRY_ITEMS.log.kg).toBeLessThanOrEqual(80);
    expect(CARRY_ITEMS.dogBall.kg).toBeLessThan(1);
  });
  it("puts every loose thing in a class you can carry", () => {
    for (const spec of Object.values(CARRY_ITEMS))
      expect(spec.kg).toBeLessThanOrEqual(CARRY_LIMIT);
  });
  it("sorts weights into light, medium, heavy and too heavy", () => {
    expect(weightClass(0.06)).toBe("light");
    expect(weightClass(4.9)).toBe("light");
    expect(weightClass(23)).toBe("medium");
    expect(weightClass(55)).toBe("heavy");
    expect(weightClass(150)).toBe("heavy");
    expect(weightClass(300)).toBe("tooHeavy");
    expect(weightClass(tuningFor("truck").mass)).toBe("tooHeavy");
    expect(weightClass(tuningFor("atv").mass)).toBe("tooHeavy");
  });
});

describe("walking speed by weight", () => {
  it("keeps normal pace for light things", () => {
    expect(carrySpeedFactor(0)).toBe(1);
    expect(carrySpeedFactor(1.2)).toBe(1);
  });
  it("slows a bit for medium and a lot for heavy", () => {
    const seed = carrySpeedFactor(23);
    const log = carrySpeedFactor(55);
    expect(seed).toBeLessThan(0.85);
    expect(seed).toBeGreaterThan(0.6);
    expect(log).toBeLessThanOrEqual(0.5);
    expect(log).toBeGreaterThan(0.25);
  });
  it("never speeds up as the load gets heavier, and never stops you dead", () => {
    let last = 1;
    for (let kg = 0; kg <= 400; kg += 1) {
      const f = carrySpeedFactor(kg);
      expect(f).toBeLessThanOrEqual(last + 1e-9);
      expect(f).toBeGreaterThanOrEqual(0.25);
      last = f;
    }
  });
  it("counts lumber logs in your arms", () => {
    expect(carriedKg({ kind: "logs", count: 2 })).toBe(2 * LUMBER_LOG_KG);
    expect(carriedKg({ kind: "item", id: "x", item: "cornBag" })).toBe(18);
    expect(carriedKg(null)).toBe(0);
  });
  it("stands still while straining, and walks at the carried pace otherwise", () => {
    useAimStore.setState({ carrying: { kind: "item", id: "b", item: "seedBag" } });
    expect(carrySpeedNow()).toBeCloseTo(carrySpeedFactor(23));
    strainLive.since = 1;
    expect(carrySpeedNow()).toBe(0);
    strainLive.since = -1;
    useAimStore.setState({ carrying: null });
    expect(carrySpeedNow()).toBe(1);
  });
});

describe("lifting something too heavy", () => {
  it("raises a four-wheeler about 3 to 5 cm and a truck 1 to 2 cm", () => {
    const quad = liftHeightFor(tuningFor("atv").mass);
    const truck = liftHeightFor(tuningFor("truck").mass);
    expect(quad).toBeGreaterThanOrEqual(0.03);
    expect(quad).toBeLessThanOrEqual(0.05);
    expect(truck).toBeGreaterThanOrEqual(0.01);
    expect(truck).toBeLessThanOrEqual(0.02);
    expect(truck).toBeLessThan(quad);
  });
  it("never lifts more than 5 cm, however light the heavy thing", () => {
    expect(liftHeightFor(151)).toBeLessThanOrEqual(0.05);
    expect(liftHeightFor(100000)).toBeGreaterThanOrEqual(0.01);
  });
  it("goes up, holds, and comes back down to the ground", () => {
    expect(strainCurve(0)).toBe(0);
    expect(strainCurve(0.35)).toBeGreaterThan(0.9);
    expect(strainCurve(1)).toBeGreaterThan(0.85);
    expect(strainCurve(STRAIN_SECONDS)).toBe(0);
    for (let t = 0; t < 3; t += 0.01) {
      expect(strainCurve(t)).toBeGreaterThanOrEqual(0);
      expect(strainCurve(t)).toBeLessThanOrEqual(1);
    }
  });
});

describe("the bottom-middle button", () => {
  it("offers Rip grass out ground on the grass", () => {
    const a = contextAction(grass, null);
    expect(a?.label).toBe("Rip grass out ground");
    expect(a?.action).toBe("pullGrass");
  });
  it("offers B Pick up on a bag, a log and a ride", () => {
    expect(contextAction(bag, null)).toMatchObject({ key: "B", action: "pickup" });
    expect(contextAction(bag, null)?.label).toMatch(/^Pick up/);
    expect(contextAction({ kind: "log", logId: "l" }, null)?.action).toBe("pickup");
    expect(contextAction(atv, null)).toMatchObject({ key: "B", action: "lift" });
  });
  it("offers B Drop whenever your arms are full", () => {
    const full = { kind: "item" as const, id: "b", item: "seedBag" as const };
    expect(contextAction(grass, full)).toMatchObject({ key: "B", action: "drop" });
    expect(contextAction({ kind: "none" }, full)?.label).toBe("Drop seed bag");
    expect(contextAction({ kind: "none" }, { kind: "logs", count: 2 })?.label).toBe("Drop logs");
  });
  it("shows nothing when the crosshair is on nothing", () => {
    expect(contextAction({ kind: "none" }, null)).toBeNull();
  });
  it("uses no em dashes in anything the kid reads", () => {
    for (const t of [grass, bag, atv, { kind: "log", logId: "l" } as AimTarget])
      expect(contextAction(t, null)?.label).not.toMatch(/—/);
    for (const spec of Object.values(CARRY_ITEMS)) expect(spec.name).not.toMatch(/—/);
  });
  it("gives each target a stable key", () => {
    expect(targetKey(grass)).toBe(targetKey({ kind: "grass", x: 9, z: 9 }));
    expect(targetKey(bag)).not.toBe(targetKey(atv));
  });
});

describe("B key routing", () => {
  const base = { mode: "foot", carrying: null, target: bag, blocked: false };
  it("picks up, drops and lifts on foot", () => {
    expect(routeB(base)).toBe("pickup");
    expect(routeB({ ...base, target: atv })).toBe("lift");
    expect(
      routeB({ ...base, carrying: { kind: "item", id: "b", item: "seedBag" } }),
    ).toBe("drop");
  });
  it("leaves B to the deer corn when there is nothing to pick up", () => {
    expect(routeB({ ...base, target: { kind: "none" } })).toBe("pass");
    // Grass uses its own key, so B on grass still drops corn.
    expect(routeB({ ...base, target: grass })).toBe("pass");
  });
  it("never takes B in an aircraft, a ride or a menu", () => {
    expect(routeB({ ...base, mode: "aircraft" })).toBe("pass");
    expect(routeB({ ...base, mode: "vehicle" })).toBe("pass");
    expect(routeB({ ...base, blocked: true })).toBe("pass");
  });
});

describe("grass puller adapter", () => {
  it("does nothing until the grass code plugs in, then calls it", () => {
    expect(canPullGrass(0, 0)).toBe(false);
    expect(pullGrass(0, 0)).toBe(false);
    const pulled: Array<[number, number]> = [];
    const unplug = registerGrassPuller({
      canPull: (x) => x > 0,
      pull: (x, z) => pulled.push([x, z]),
    });
    expect(canPullGrass(1, 2)).toBe(true);
    expect(pullGrass(-1, 2)).toBe(false);
    expect(pullGrass(1, 2)).toBe(true);
    expect(pulled).toEqual([[1, 2]]);
    unplug();
    expect(canPullGrass(1, 2)).toBe(false);
  });
});

describe("only bought things lie on the farm", () => {
  it("puts nothing in the world when you have bought nothing", () => {
    expect(worldItems({ rifle: 1, logs: 3 })).toEqual([]);
  });
  it("knows which bought things are real bags", () => {
    expect(boughtItemFor("grass-seed")?.name).toBe("Bag of Grass Seed");
    expect(boughtItemFor("corn")?.item).toBe("cornBag");
    expect(boughtItemFor("seed-wheat")?.name).toBe("Bag of Wheat Seed");
    expect(boughtItemFor("rifle")).toBeNull();
    expect(boughtItemFor("seed-nonsense")).toBeNull();
  });
  it("lays every bought bag on the pallet by the farmhouse, side by side", () => {
    const items = worldItems({ "grass-seed": 3, corn: 2 });
    expect(items).toHaveLength(5);
    for (const a of items) {
      expect(Math.hypot(a.x - DELIVERY_SPOT.x, a.z - DELIVERY_SPOT.z)).toBeLessThan(5);
      for (const b of items)
        if (a !== b)
          expect(Math.hypot(a.x - b.x, a.z - b.z, (a.lift - b.lift) * 3)).toBeGreaterThan(0.45);
    }
    expect(new Set(items.map((i) => i.id)).size).toBe(5);
  });
  it("puts a bag you set down where you left it", () => {
    const inv = { "grass-seed": 2 };
    const saved = setDownAfterDrop([], inv, "grass-seed", 1, { x: 10, z: 20, heading: 1 });
    const items = worldItems(inv, saved);
    expect(items.some((i) => i.x === 10 && i.z === 20)).toBe(true);
    expect(items.filter((i) => i.x !== 10)).toHaveLength(1);
    // Moving it again replaces its spot instead of adding one.
    const again = setDownAfterDrop(saved, inv, "grass-seed", 0, { x: 11, z: 21, heading: 0 });
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ x: 11, z: 21 });
  });
  it("forgets spots beyond what you own", () => {
    const saved = [
      { key: "corn", x: 1, z: 1, heading: 0 },
      { key: "corn", x: 2, z: 2, heading: 0 },
      { key: "lime", x: 3, z: 3, heading: 0 },
    ];
    expect(trimSetDown(saved, { corn: 1 })).toEqual([saved[0]]);
    expect(worldItems({ corn: 1 }, saved)).toHaveLength(1);
  });
  it("uses up the bag in your hands first", () => {
    const saved = [
      { key: "corn", x: 1, z: 1, heading: 0 },
      { key: "corn", x: 2, z: 2, heading: 0 },
    ];
    expect(consumeOne(saved, "corn", 0)).toEqual([saved[1]]);
  });
});

describe("the save remembers where bags were set down", () => {
  const schema = PROGRESS_SCHEMAS["four-wheeler-3d"]!;
  const save = (adventure: unknown) =>
    JSON.parse(JSON.stringify({ ...defaultProgress, adventure }));
  it("loads and validates an old save with no setDown", () => {
    const old = createAdventureProgress() as Record<string, unknown>;
    delete old.setDown;
    expect(schema.safeParse(save(old)).success).toBe(true);
    expect(migrateAdventure(old).setDown).toEqual([]);
  });
  it("round-trips saved entries", () => {
    const a = {
      ...createAdventureProgress(),
      inventory: { rifle: 1, corn: 2 },
      setDown: [{ key: "corn", x: -470.5, z: 12.25, heading: 0.5 }],
    };
    const parsed = schema.safeParse(save(a));
    expect(parsed.success).toBe(true);
    expect(migrateAdventure(JSON.parse(JSON.stringify(a))).setDown).toEqual(a.setDown);
  });
  it("rejects more than 200 entries, and a load keeps the newest 200", () => {
    const many = Array.from({ length: MAX_SET_DOWN + 1 }, (_, i) => ({
      key: "corn",
      x: i,
      z: 0,
      heading: 0,
    }));
    const a = { ...createAdventureProgress(), setDown: many };
    expect(schema.safeParse(save(a)).success).toBe(false);
    const loaded = migrateAdventure(JSON.parse(JSON.stringify(a))).setDown!;
    expect(loaded).toHaveLength(MAX_SET_DOWN);
    expect(loaded[loaded.length - 1].x).toBe(MAX_SET_DOWN);
  });
  it("rejects extra fields on an entry", () => {
    const a = {
      ...createAdventureProgress(),
      setDown: [{ key: "corn", x: 0, z: 0, heading: 0, cash: 9 }],
    };
    expect(schema.safeParse(save(a)).success).toBe(false);
  });
});

describe("the delivery pallets", () => {
  it("stand on open lawn in front of the porch, clear of the porch and the path", () => {
    // House at (-485, -1), 14 m wide, porch front edge at z = 5.3, steps to 5.9,
    // stone path 1.1 m wide down x = -485.
    for (let p = 0; p < Math.ceil(MAX_SHOWN / 2); p++) {
      const c = palletCenter(p);
      expect(c.z - PALLET.depth / 2).toBeGreaterThan(6.2);
      expect(c.x - PALLET.width / 2).toBeGreaterThan(-485 + 0.55 + 0.3);
      for (let q = 0; q < p; q++) {
        const o = palletCenter(q);
        expect(
          Math.abs(c.x - o.x) >= PALLET.width || Math.abs(c.z - o.z) >= PALLET.depth,
        ).toBe(true);
      }
    }
  });
  it("puts two sacks side by side on top of the deck, never stacked out of sight", () => {
    for (let n = 0; n < MAX_SHOWN; n++) expect(palletSpot(n).lift).toBeCloseTo(PALLET.height);
    expect(Math.abs(palletSpot(0).z - palletSpot(1).z)).toBeGreaterThan(0.4);
    expect(palletSpot(2).x).not.toBe(palletSpot(0).x);
  });
  it("brings out only as many pallets as the waiting sacks need", () => {
    expect(palletsFor(worldItems({}))).toBe(0);
    expect(palletsFor(worldItems({ corn: 2 }))).toBe(1);
    expect(palletsFor(worldItems({ corn: 3, lime: 2 }))).toBe(3);
    const moved = setDownAfterDrop([], { corn: 1 }, "corn", 0, { x: 0, z: 0, heading: 0 });
    expect(palletsFor(worldItems({ corn: 1 }, moved))).toBe(0);
  });
  it("prints a label per kind", () => {
    expect(sackLook("grass-seed")).toMatchObject({ picture: "grass", title: "GRASS SEED" });
    expect(sackLook("corn")).toMatchObject({ picture: "corn", title: "DEER CORN" });
    expect(sackLook("seed-wheat").title).toBe("WHEAT SEED");
    expect(sackLook("seed-wheat").label).not.toBe(sackLook("seed-canola").label);
    expect(sackLook("fertilizer-bag").picture).toBe("fertilizer");
    expect(sackLook("lime").picture).toBe("lime");
  });
});

describe("the purchase hint", () => {
  it("names one kind, and says press B or tap Pick up", () => {
    expect(purchaseHint(["grass-seed"], false)).toBe(
      "Your Bag of Grass Seed is waiting at the farm. Walk up to it and press B to pick it up.",
    );
    expect(purchaseHint(["grass-seed", "grass-seed"], true)).toBe(
      "Your Bag of Grass Seed is waiting at the farm. Walk up to it and tap Pick up.",
    );
  });
  it("combines several kinds into your new stuff", () => {
    expect(purchaseHint(["corn", "lime"], true)).toMatch(/^Your new stuff is waiting at the farm\./);
    expect(purchaseHint(["corn", "lime"], false)).not.toMatch(/\u2014/);
  });
});
