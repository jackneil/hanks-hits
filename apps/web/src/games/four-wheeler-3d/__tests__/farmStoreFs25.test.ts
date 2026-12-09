import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createAdventureProgress, type AdventureProgress } from "../lib/adventureTypes";
import { adventureSchema } from "../lib/adventureSchema";
import { buyOffer, moveGrain, sellGrain, type EconomyProgress, type TransactionResult } from "../lib/economy";
import { isTrailer, OFFERS, STORE_CATALOGS, type StoreOffer } from "../lib/catalog";
import {
  FARM_CATEGORIES,
  FARM_GROUPS,
  FARM_MACHINES,
  FARM_TOOLS,
  FAMILY_WORK,
  farmMachine,
} from "../lib/farmModels";
import {
  acceptsCrop,
  implementSpec,
  isCropTrailer,
  isImplement,
  IMPLEMENT_IDS,
} from "../lib/implements";
import { grainCapacity } from "../lib/fields";
import { CROPS, LIME_KEY } from "../lib/crops";
import { trailerLength } from "../lib/activities";
import { boxesOverlap, rideBox } from "../lib/deliveryLot";
import { displayPickupSpot } from "../lib/storeDisplays";
import { resaleValue } from "../lib/condition";
import { brandName } from "../lib/brands";
import { rideNames } from "../lib/rideNames";
import { implementParts } from "../components/models/ImplementModel";
import {
  BIG_BAG_CELLS,
  FERT_BIG_BAG,
  fillHopper,
  hasUniversalSeed,
  HOPPER_LOAD,
  hopperCapacity,
  hopperInteraction,
  hopperKind,
  hopperLevel,
  LIME_BIG_BAG,
  SEED_BIG_BAG,
  takeFromHopper,
} from "../lib/farmHopper";
import { migrateAdventure } from "../lib/migration";
import { farmOfferFacts, farmTabOffers, farmTabs } from "../lib/farmShop";
import { isFieldImplement } from "../lib/condition";

const FARM = STORE_CATALOGS.farmDealer;
const fresh = (money = 1e9): EconomyProgress => ({
  money,
  totalEarned: 0,
  ownedVehicles: ["atv"],
  adventure: createAdventureProgress(),
});
function apply(p: EconomyProgress, r: TransactionResult): EconomyProgress {
  expect(r.ok, r.ok ? "" : r.message).toBe(true);
  if (!r.ok) throw new Error(r.message);
  return { ...p, ...r.patch };
}
const at = displayPickupSpot("farmDealer")!;
function buy(p: EconomyProgress, key: string) {
  const before = new Set(Object.keys(p.adventure.fleet));
  const next = apply(p, buyOffer(p, `farmDealer:${key}`, at));
  const id = Object.keys(next.adventure.fleet).find((k) => !before.has(k));
  return { p: next, id };
}
function bounds(parts: Record<string, THREE.BufferGeometry>) {
  const box = new THREE.Box3();
  for (const g of Object.values(parts)) {
    g.computeBoundingBox();
    box.union(g.boundingBox!);
  }
  return box.getSize(new THREE.Vector3());
}

describe("the FS25 farm store catalog", () => {
  it("has unique ids and every FS25 category it lists is stocked", () => {
    const ids = FARM.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(OFFERS.map((o) => o.id)).size).toBe(OFFERS.length);
    for (const c of FARM_CATEGORIES) {
      const n = FARM.filter((o) => o.category === c.id).length;
      // The grass seed spreader is one of a kind; every other tab has a choice.
      expect(n, c.id).toBeGreaterThanOrEqual(c.id === "grassseeder" ? 1 : 2);
    }
    // Every card sits in a tab, so nothing hides from the kid.
    for (const o of FARM) expect(o.category, o.id).toBeDefined();
    expect(FARM.length).toBeGreaterThan(100);
  });

  it("prices sit in the game's economy and the cards read well", () => {
    for (const o of FARM) {
      expect(o.price, o.id).toBeGreaterThan(0);
      expect(o.price, o.id).toBeLessThanOrEqual(400_000);
      expect(o.label.length, o.id).toBeGreaterThan(2);
      expect(`${o.label} ${o.blurb ?? ""}`, o.id).not.toMatch(/—/);
    }
    // Small tractors cost less than medium, medium less than large.
    const tier = (c: string) => FARM_MACHINES.filter((m) => m.category === c).map((m) => m.price);
    expect(Math.max(...tier("tractorS"))).toBeLessThan(Math.min(...tier("tractorM")));
    expect(Math.max(...tier("tractorM"))).toBeLessThan(Math.min(...tier("tractorL")));
  });

  it("never sells a truck or a car: only farm machines, farm tools and farm supplies", () => {
    const allowed = new Set(["tractor", "midtractor", "bigtractor", "combine", "bigcombine"]);
    for (const o of FARM.filter((o) => o.kind === "vehicle"))
      expect(allowed.has(o.rideType ?? o.key), o.id).toBe(true);
  });
});

describe("machines you drive", () => {
  it("drive as their base machine and keep their own model, name, paint and price", () => {
    for (const m of FARM_MACHINES) {
      let p = fresh();
      const r = buy(p, m.id);
      p = r.p;
      const v = p.adventure.fleet[r.id!];
      expect(v.type).toBe(m.base);
      expect(v.model).toBe(m.id);
      expect(v.purchasePrice).toBe(m.price);
      expect(brandName(m.id)).toBe(`${m.make} ${m.model}`);
      expect(rideNames(p.adventure.fleet)[v.id]).toBe(`${m.make} ${m.model}`);
      // Selling a cheap model never pays its base ride's price, and the other way round.
      expect(resaleValue(v)).toBe(m.price);
      expect(adventureSchema.safeParse(p.adventure).success).toBe(true);
    }
  });

  it("combines carry a tank and a header for the harvester", () => {
    for (const m of FARM_MACHINES.filter((x) => x.category === "harvester")) {
      expect(m.tank).toBeGreaterThan(0);
      expect(m.header).toBeGreaterThan(0);
    }
    expect(farmMachine("fs-jdx9")?.base).toBe("bigcombine");
  });
});

describe("tools you hitch", () => {
  it.each(FARM_TOOLS.map((t) => t.id))("%s is a hitchable farm tool with a real spec", (id) => {
    const t = FARM_TOOLS.find((x) => x.id === id)!;
    const spec = implementSpec(id)!;
    expect(isImplement(id)).toBe(true);
    expect(isTrailer(id)).toBe(true);
    expect(spec.work).toBe(FAMILY_WORK[t.family]);
    expect(spec.workWidth).toBeGreaterThan(0);
    expect(trailerLength({ type: id } as never)).toBe(t.length);
    if (spec.work === "haul") {
      expect(isCropTrailer(id)).toBe(true);
      expect(grainCapacity(id)).toBe(t.capacity);
      for (const c of CROPS) expect(acceptsCrop(id, c.id)).toBe(true);
    } else {
      expect(isCropTrailer(id)).toBe(false);
      expect(grainCapacity(id)).toBe(0);
      expect(isFieldImplement(id)).toBe(true);
    }
    if (spec.work === "sow" || spec.work === "fertilize") {
      expect(hopperCapacity(id) % BIG_BAG_CELLS).toBe(0);
      expect(hopperCapacity(id)).toBeGreaterThanOrEqual(BIG_BAG_CELLS);
    }
  });

  it("keeps the seven original tools exactly as they were", () => {
    expect(IMPLEMENT_IDS).toHaveLength(7);
    expect(implementSpec("graintrailer")?.capacity).toBe(12000);
    expect(trailerLength({ type: "graintrailer", capacity: 0 } as never)).toBe(5.3);
  });

  it.each(FARM_TOOLS.map((t) => t.id))("draws %s as wide as it works", (id) => {
    const spec = implementSpec(id)!;
    const size = bounds(implementParts(id, spec.length!));
    for (const n of [size.x, size.y, size.z]) expect(Number.isFinite(n)).toBe(true);
    // Spreaders throw wider than they are, like the grass seed spreader.
    if (spec.family === "discspreader" || spec.family === "manure") expect(size.x).toBeLessThan(3.5);
    else if (spec.work === "haul") expect(size.x).toBeGreaterThan(2);
    else {
      expect(size.x).toBeGreaterThan(spec.workWidth - 0.5);
      expect(size.x).toBeLessThan(spec.workWidth + 1.2);
    }
    // Front to back it reaches the hitch eye.
    expect(size.z).toBeGreaterThan(spec.length! * 0.5);
  });
});

describe("buying the whole farm store", () => {
  it("parks every machine and tool on a clear lot, none overlapping", () => {
    // One visit per tab, the way a kid shops, so the lot is realistic.
    for (const g of FARM_GROUPS) {
      let p = fresh();
      const bought: string[] = [];
      for (const o of FARM.filter((x) => x.kind !== "gear" && farmGroup(x) === g.id)) {
        const r = buy(p, o.key);
        p = r.p;
        bought.push(r.id!);
      }
      const a = p.adventure;
      for (const id of bought) {
        const box = rideBox(a.fleet[id]);
        for (const other of Object.values(a.fleet))
          if (other.id !== id)
            expect(boxesOverlap(box, rideBox(other)), `${a.fleet[id].type} vs ${other.type}`).toBe(false);
      }
      expect(adventureSchema.safeParse(a).success).toBe(true);
    }
    // Over a hundred purchases with lot searches: give it room on a busy machine.
  }, 60000);
});
const farmGroup = (o: StoreOffer) => FARM_CATEGORIES.find((c) => c.id === o.category)?.group;

describe("crop trailers work in the farm loop", () => {
  it("a combine pours into an FS25 tipper, and the tipper sells at the elevator", () => {
    let p = fresh();
    let r = buy(p, "combine");
    p = r.p;
    const combine = r.id!;
    r = buy(p, "tipper-29");
    p = r.p;
    const tipper = r.id!;
    p.adventure.fleet[combine] = { ...p.adventure.fleet[combine], grainLoad: 7000, grainType: "wheat" };
    p = apply(p, moveGrain(p, combine, tipper));
    expect(p.adventure.fleet[tipper].grainLoad).toBe(7000);
    expect(p.adventure.fleet[tipper].grainType).toBe("wheat");
    const money = p.money;
    p = apply(p, sellGrain(p, tipper, 3));
    expect(p.money).toBeGreaterThan(money);
    expect(p.adventure.fleet[tipper].grainLoad).toBe(0);
  });
});

describe("big bags refill seeders and sprayers (FS25 consumables)", () => {
  function rig(tool: string, bags: Record<string, number>) {
    let p = fresh();
    let r = buy(p, "fs-fendt724");
    p = r.p;
    const tractor = r.id!;
    r = buy(p, tool);
    p = r.p;
    const toolId = r.id!;
    const a: AdventureProgress = structuredClone(p.adventure);
    a.fleet[tractor].hitch = toolId;
    a.activeVehicleId = tractor;
    Object.assign(a.inventory, bags);
    return { a, tractor, toolId };
  }

  it("pours a Seed Big Bag into a seeder, then sows from the hopper", () => {
    const { a, toolId } = rig("seed-6", { [SEED_BIG_BAG]: 3 });
    expect(hopperKind("seed-6")).toBe("seeds");
    const prompt = hopperInteraction(a, "vehicle", { x: 0, z: 0 }, (v) => v.position);
    expect(prompt?.kind).toBe("hopper-fill");
    expect(prompt?.label).toMatch(/Seed Big Bag/);
    let r = fillHopper(a, toolId)!;
    expect(r.adventure.inventory[SEED_BIG_BAG]).toBe(2);
    expect(hopperLevel(r.adventure.fleet[toolId])).toBe(BIG_BAG_CELLS);
    r = fillHopper(r.adventure, toolId)!;
    expect(hopperLevel(r.adventure.fleet[toolId])).toBe(2000);
    // Full: the third bag stays in the bag, and the prompt goes away.
    const full = fillHopper(r.adventure, toolId)!;
    expect(full.message).toMatch(/full/);
    expect(full.adventure.inventory[SEED_BIG_BAG]).toBe(1);
    expect(hopperInteraction(full.adventure, "vehicle", { x: 0, z: 0 }, (v) => v.position)).toBeNull();
    // Sowing takes from it; the save stays valid and survives a reload.
    const taken = takeFromHopper(full.adventure, toolId, 100);
    expect(taken.taken).toBe(100);
    expect(hopperLevel(taken.adventure.fleet[toolId])).toBe(1900);
    expect(adventureSchema.safeParse(taken.adventure).success).toBe(true);
    const reloaded = migrateAdventure(structuredClone(taken.adventure));
    expect(hopperLevel(reloaded.fleet[toolId])).toBe(1900);
    // A hopper of seed is never sold as grain.
    expect(grainCapacity(reloaded.fleet[toolId].type)).toBe(0);
    expect(hasUniversalSeed({ inventory: {}, fleet: reloaded.fleet })).toBe(true);
  });

  it("pours a Fertilizer Big Bag into a sprayer, spreader, manure spreader or slurry tank", () => {
    for (const tool of ["spray-12", "fspread-12", "manure-8", "slurry-12", "fertilizer"]) {
      const { a, toolId } = rig(tool, { [FERT_BIG_BAG]: 1 });
      const r = fillHopper(a, toolId)!;
      expect(r.adventure.fleet[toolId].grainType, tool).toBe(HOPPER_LOAD.fertilizer);
      expect(r.adventure.inventory[FERT_BIG_BAG]).toBe(0);
    }
  });

  it("asks for the right big bag when you have none, and ignores tools with no hopper", () => {
    const { a, toolId } = rig("seed-3", {});
    expect(fillHopper(a, toolId)!.message).toMatch(/Seed Big Bag/);
    expect(hopperInteraction(a, "vehicle", { x: 0, z: 0 }, (v) => v.position)).toBeNull();
    const plow = rig("plow-42", { [SEED_BIG_BAG]: 1 });
    expect(fillHopper(plow.a, plow.toolId)).toBeNull();
  });

  it("a Lime Big Bag lands as ten lime bags, and the big bags are sold at the farm store", () => {
    let p = fresh();
    p = apply(p, buyOffer(p, `farmDealer:${LIME_BIG_BAG}`, at));
    expect(p.adventure.inventory[LIME_KEY]).toBe(10);
    p = apply(p, buyOffer(p, `farmDealer:${SEED_BIG_BAG}`, at));
    expect(p.adventure.inventory[SEED_BIG_BAG]).toBe(1);
  });
});

describe("old saves", () => {
  it("load without a model field, and a model is just an optional id", () => {
    const old = createAdventureProgress();
    expect(adventureSchema.safeParse(old).success).toBe(true);
    for (const v of Object.values(old.fleet)) expect(v.model).toBeUndefined();
    const migrated = migrateAdventure(structuredClone(old));
    expect(adventureSchema.safeParse(migrated).success).toBe(true);
  });
});

describe("the store tabs and search", () => {
  it("shows one tab at a time and searches every tab", () => {
    const tabs = farmTabs(FARM);
    expect(tabs.map((t) => t.id)).toEqual(FARM_GROUPS.map((g) => g.id));
    expect(tabs.reduce((n, t) => n + t.count, 0)).toBe(FARM.length);
    const tractors = farmTabOffers(FARM, "tractors", "");
    expect(tractors.every((o) => farmGroup(o) === "tractors")).toBe(true);
    // Small before medium before large.
    const order = tractors.map((o) => o.category);
    expect(order.indexOf("tractorS")).toBeLessThan(order.indexOf("tractorL"));
    // Searching from the tractor tab still finds a trailer and a big bag.
    expect(farmTabOffers(FARM, "tractors", "tipper").some((o) => o.category === "tipper")).toBe(true);
    expect(farmTabOffers(FARM, "tractors", "big bag").some((o) => o.key === SEED_BIG_BAG)).toBe(true);
    const fendt = farmTabOffers(FARM, "harvest", "fendt").map((o) => o.key);
    expect(fendt).toContain("fs-fendt724");
    expect(fendt).toContain("forage-40");
    expect(farmTabOffers(FARM, "all", "zzzz")).toHaveLength(0);
  });

  it("gives every card a short fact line", () => {
    expect(farmOfferFacts(FARM.find((o) => o.key === "tipper-46")!)).toMatch(/46,000 L/);
    expect(farmOfferFacts(FARM.find((o) => o.key === "fs-fendt724")!)).toMatch(/240 hp/);
    expect(farmOfferFacts(FARM.find((o) => o.key === "seed-6")!)).toMatch(/6 m wide/);
  });
});
