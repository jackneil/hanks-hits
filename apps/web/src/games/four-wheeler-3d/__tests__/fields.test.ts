import { describe, expect, it } from "vitest";
import {
  bestPriceHint,
  CROPS,
  findCrop,
  grainValue,
  priceFor,
  priceTrend,
  PRICE_SWING,
  seedBagPrice,
  seedKey,
} from "../lib/crops";
import {
  advanceGrowth,
  applyLime,
  applyWork,
  BONUS,
  CELL,
  CELL_AREA,
  CULTIVATED,
  decodeField,
  encodeField,
  fieldAt,
  fieldProgress,
  FIELDS,
  fieldScenery,
  forEachCellUnder,
  GROWING_1,
  GROWING_4,
  harvestAt,
  HARVESTED,
  newSavedField,
  PLOWED,
  RIPE,
  SOWN,
  stageFor,
  STUBBLE,
  yieldMultiplier,
  type LiveField,
} from "../lib/fields";
import { isRoad, surfaceAt } from "../lib/terrain";
import { MUD_PATCHES, YARD_PROPS } from "../lib/activities";
import {
  animalFieldBounds,
  CABINS,
  HALF_WORLD,
  hubBounds,
  LAKE,
  LANDMARKS,
  LAND_PLOTS,
  TREESTANDS,
  type Rect,
} from "../lib/landmarks";
import { RAIL_TRACKS } from "../lib/rail";
import { createAdventureProgress } from "../lib/adventureTypes";
import { adventureSchema } from "../lib/adventureSchema";
import { migrateAdventure } from "../lib/migration";
import {
  buyField,
  moveGrain,
  sellGrain,
  storeGrain,
  takeGrain,
  type EconomyProgress,
} from "../lib/economy";
import { findOffer, STORE_CATALOGS } from "../lib/catalog";
import {
  elevatorInteraction,
  fieldSignInteraction,
  grainUnloadInteraction,
  siloInteraction,
} from "../lib/interactions";
import type { FleetVehicle } from "../lib/adventureTypes";

const field = (n = 1): LiveField => decodeField(FIELDS[n - 1]);
const fresh = (money = 100000): EconomyProgress => ({
  money,
  totalEarned: 0,
  ownedVehicles: ["atv"],
  adventure: createAdventureProgress(),
});
const machine = (
  p: EconomyProgress,
  id: string,
  type: string,
  extra: Partial<FleetVehicle> = {},
) => {
  p.adventure.fleet[id] = {
    ...p.adventure.fleet["starter-atv"],
    id,
    type,
    parked: true,
    ...extra,
  };
  return p.adventure.fleet[id];
};
const at = (x: number, z: number) => () => ({ x, z });

describe("crops", () => {
  it("has the FS25 crop list with kid-sized growing times", () => {
    expect(CROPS.map((c) => c.id)).toEqual([
      "wheat",
      "barley",
      "oat",
      "canola",
      "sunflower",
      "soybeans",
      "corn",
      "sorghum",
      "rice",
      "peas",
      "greenbeans",
      "spinach",
      "potatoes",
      "sugarbeet",
    ]);
    for (const crop of CROPS) {
      expect(crop.growthDays).toBeGreaterThanOrEqual(2);
      expect(crop.growthDays).toBeLessThanOrEqual(6);
      expect(crop.yieldPerM2).toBeGreaterThan(0);
      expect(crop.basePrice).toBeGreaterThan(0);
      expect(seedBagPrice(crop)).toBeGreaterThan(0);
      expect(crop.colors).toHaveLength(6);
      for (const color of crop.colors) expect(color).toMatch(/^#[0-9a-f]{6}$/);
      expect(`${crop.label} ${crop.harvestHint ?? ""}`).not.toMatch(/—/);
    }
    // Root crops still work with a combine for now, and say so.
    expect(findCrop("potatoes")?.harvestHint).toMatch(/later/);
    expect(findCrop("sugarbeet")?.harvestHint).toMatch(/later/);
  });

  it("pays a little more per square meter for crops that take longer", () => {
    const perM2 = (id: string) => {
      const c = findCrop(id)!;
      return (c.yieldPerM2 * c.basePrice) / 1000;
    };
    expect(perM2("potatoes")).toBeGreaterThan(perM2("wheat"));
    expect(perM2("wheat")).toBeGreaterThan(perM2("oat"));
  });

  it("moves prices every day, the same way every time, inside +/-25%", () => {
    const wheat = findCrop("wheat")!;
    expect(priceFor(wheat, 12)).toBe(priceFor(wheat, 12));
    const seen = new Set<number>();
    for (const crop of CROPS)
      for (let day = 1; day <= 400; day++) {
        const price = priceFor(crop, day);
        expect(Number.isInteger(price)).toBe(true);
        expect(price).toBeGreaterThanOrEqual(
          Math.floor(crop.basePrice * (1 - PRICE_SWING)),
        );
        expect(price).toBeLessThanOrEqual(
          Math.ceil(crop.basePrice * (1 + PRICE_SWING)),
        );
        if (crop === wheat) seen.add(price);
      }
    expect(seen.size).toBeGreaterThan(50);
    const trend = priceTrend(wheat, 9);
    expect(trend).toBe(
      priceFor(wheat, 9) > priceFor(wheat, 8)
        ? "up"
        : priceFor(wheat, 9) < priceFor(wheat, 8)
          ? "down"
          : "same",
    );
  });

  it("names a good crop to sell, with no em-dashes", () => {
    for (let day = 1; day < 30; day++) {
      const hint = bestPriceHint(day);
      expect(hint.length).toBeGreaterThan(10);
      expect(hint).not.toMatch(/—/);
    }
  });

  it("sells seed, fertilizer and lime bags at both farm shops", () => {
    for (const store of ["anyStore", "farmDealer"] as const) {
      for (const crop of CROPS)
        expect(findOffer(`${store}:${seedKey(crop.id)}`)?.price).toBe(
          seedBagPrice(crop),
        );
      const keys = STORE_CATALOGS[store].map((o) => o.key);
      expect(keys).toContain("fertilizer-bag");
      expect(keys).toContain("lime");
    }
  });
});

/** How far a point sits outside a rectangle. 0 means it is inside. */
function gap(r: Rect, p: { x: number; z: number }) {
  const dx = Math.max(r.minX - p.x, 0, p.x - r.maxX);
  const dz = Math.max(r.minZ - p.z, 0, p.z - r.maxZ);
  return Math.hypot(dx, dz);
}
/** The jump ramps in Activities.tsx use this same golden-angle layout. */
const RAMPS = Array.from({ length: 84 }, (_, i) => {
  const angle = i * 2.3999632297,
    radius = 490 + (i % 13) * 110;
  return { x: Math.sin(angle) * radius, z: Math.cos(angle) * radius };
});

describe("field placement", () => {
  it("has eight fields that grow in size and price", () => {
    expect(FIELDS).toHaveLength(8);
    for (let i = 1; i < FIELDS.length; i++) {
      expect(FIELDS[i].cols * FIELDS[i].rows).toBeGreaterThan(
        FIELDS[i - 1].cols * FIELDS[i - 1].rows,
      );
      expect(FIELDS[i].price).toBeGreaterThan(FIELDS[i - 1].price);
    }
    for (const f of FIELDS) {
      expect(Number.isInteger(f.cols) && Number.isInteger(f.rows)).toBe(true);
      // Two short base64 strings: the save stays tiny.
      expect(encodeField(field(f.number)).cells.length).toBeLessThan(2000);
    }
  });

  it.each(FIELDS.map((f) => [f.number, f] as const))(
    "field %i stays on open ground, clear of everything else",
    (_n, f) => {
      const r = f.rect;
      // Never inside the hub or the animal force field.
      expect(gap(animalFieldBounds, { x: r.minX, z: r.minZ })).toBeGreaterThan(
        0,
      );
      expect(
        r.maxX < animalFieldBounds.minX ||
          r.minX > animalFieldBounds.maxX ||
          r.maxZ < animalFieldBounds.minZ ||
          r.minZ > animalFieldBounds.maxZ,
      ).toBe(true);
      for (let x = r.minX - 4; x <= r.maxX + 4; x += 2)
        for (let z = r.minZ - 4; z <= r.maxZ + 4; z += 2) {
          expect(isRoad(x, z), `road at ${x},${z}`).toBe(false);
          expect(surfaceAt(x, z)).not.toBe("water");
          expect(Math.hypot(x - LAKE.x, z - LAKE.z)).toBeGreaterThan(LAKE.r);
          expect(Math.abs(x)).toBeLessThan(HALF_WORLD);
          expect(Math.abs(z)).toBeLessThan(HALF_WORLD);
        }
      for (const pit of MUD_PATCHES)
        expect(gap(r, pit)).toBeGreaterThan(pit.radius + 4);
      for (const toy of YARD_PROPS) expect(gap(r, toy)).toBeGreaterThan(15);
      for (const ramp of RAMPS) expect(gap(r, ramp)).toBeGreaterThan(10);
      for (const plot of LAND_PLOTS) expect(gap(r, plot)).toBeGreaterThan(130);
      for (const spot of [...TREESTANDS, ...CABINS])
        expect(gap(r, spot)).toBeGreaterThan(25);
      for (const point of [
        ...RAIL_TRACKS.loop.points,
        ...RAIL_TRACKS.spur.points,
      ])
        expect(gap(r, point)).toBeGreaterThan(10);
      // The sign stands just outside the field, never on a road.
      expect(gap(r, f.sign)).toBeGreaterThan(0);
      expect(isRoad(f.sign.x, f.sign.z)).toBe(false);
    },
  );

  it("never lets two fields touch", () => {
    for (let i = 0; i < FIELDS.length; i++)
      for (let j = i + 1; j < FIELDS.length; j++) {
        const a = FIELDS[i].rect,
          b = FIELDS[j].rect;
        const apart =
          a.maxX + 10 < b.minX ||
          b.maxX + 10 < a.minX ||
          a.maxZ + 10 < b.minZ ||
          b.maxZ + 10 < a.minZ;
        expect(apart).toBe(true);
      }
  });

  it("puts the elevator and silo off the roads and out of every field", () => {
    for (const spot of [LANDMARKS.grainElevator, LANDMARKS.farmSilo]) {
      expect(fieldAt(spot.x, spot.z)).toBeNull();
      for (const f of FIELDS) expect(gap(f.rect, spot)).toBeGreaterThan(15);
      for (let dx = -5; dx <= 5; dx += 1)
        for (let dz = -5; dz <= 5; dz += 1)
          expect(isRoad(spot.x + dx, spot.z + dz)).toBe(false);
      // Inside the hub's cleared ground, so no tree grows through it.
      expect(gap(hubBounds, spot)).toBeLessThan(8);
    }
  });

  it("finds the field under a point", () => {
    const f = FIELDS[2];
    expect(fieldAt(f.rect.minX + 1, f.rect.minZ + 1)?.id).toBe(f.id);
    expect(fieldAt(f.rect.minX - 1, f.rect.minZ + 1)).toBeNull();
  });
});

describe("field work", () => {
  const f = FIELDS[0];
  const center = (col: number, row: number) => ({
    x: f.rect.minX + (col + 0.5) * CELL,
    z: f.rect.minZ + (row + 0.5) * CELL,
  });
  const cellsUnder = (x: number, z: number, width: number, heading: number) => {
    const out: number[] = [];
    forEachCellUnder(f, x, z, width, heading, (i) => {
      out.push(i);
    });
    return out.sort((a, b) => a - b);
  };
  const idx = (col: number, row: number) => row * f.cols + col;

  it("marks every cell under the tool, across the way it faces", () => {
    const c = center(3, 4);
    // Facing +z, a narrow tool works one cell.
    expect(cellsUnder(c.x, c.z, 4, 0)).toEqual([idx(3, 4)]);
    // An 8 m tool reaches the cells either side, in the same row.
    expect(cellsUnder(c.x, c.z, 8, 0)).toEqual([
      idx(2, 4),
      idx(3, 4),
      idx(4, 4),
    ]);
    // Turned to face +x, the same tool covers the column instead.
    expect(cellsUnder(c.x, c.z, 8, Math.PI / 2)).toEqual([
      idx(3, 3),
      idx(3, 4),
      idx(3, 5),
    ]);
  });

  it("never skips a row when a narrow tool runs between two", () => {
    const left = center(3, 4);
    expect(cellsUnder(left.x + CELL / 2, left.z, 3, 0)).toEqual([
      idx(3, 4),
      idx(4, 4),
    ]);
  });

  it("follows the right order and never hurts a growing crop", () => {
    const live = field();
    const c = center(2, 2);
    // Sowing straight into stubble does nothing: cultivate first.
    expect(applyWork(live, "sow", c.x, c.z, 4, 0, { cropId: "wheat" })).toBe(0);
    expect(applyWork(live, "cultivate", c.x, c.z, 4, 0)).toBe(1);
    expect(live.cells[idx(2, 2)]).toBe(CULTIVATED);
    expect(
      applyWork(live, "sow", c.x, c.z, 4, 0, { cropId: "wheat", day: 5 }),
    ).toBe(1);
    expect(live.cells[idx(2, 2)]).toBe(SOWN);
    expect(live.cropId).toBe("wheat");
    expect(live.sownDay).toBe(5);
    // Cultivating or plowing over the crop leaves it alone.
    expect(applyWork(live, "cultivate", c.x, c.z, 4, 0)).toBe(0);
    expect(applyWork(live, "plow", c.x, c.z, 4, 0)).toBe(0);
    expect(live.cells[idx(2, 2)]).toBe(SOWN);
    // Fertilizer and the roller still help it.
    expect(applyWork(live, "fertilize", c.x, c.z, 4, 0)).toBe(1);
    expect(applyWork(live, "roll", c.x, c.z, 4, 0)).toBe(1);
    expect(applyWork(live, "fertilize", c.x, c.z, 4, 0)).toBe(0);
  });

  it("stops at the seed on hand", () => {
    const live = field();
    for (let row = 0; row < f.rows; row++)
      applyWork(
        live,
        "cultivate",
        center(0, row).x + 12,
        center(0, row).z,
        40,
        0,
      );
    expect(live.cells.every((c) => c === CULTIVATED)).toBe(true);
    const c = center(4, 4);
    expect(
      applyWork(live, "sow", c.x, c.z, 40, 0, { cropId: "corn", limit: 3 }),
    ).toBe(3);
  });

  it("plows ground and remembers it for three harvests", () => {
    const live = field();
    const c = center(1, 1);
    expect(applyWork(live, "plow", c.x, c.z, 3, 0)).toBe(1);
    expect(live.cells[idx(1, 1)]).toBe(PLOWED);
    expect(yieldMultiplier(live.bonus[idx(1, 1)])).toBeCloseTo(
      1 + BONUS.plowed,
    );
  });
});

/** A whole field of ripe wheat, with the bonuses some test wants. */
function ripeField(work: Array<"plow" | "fertilize" | "roll" | "lime"> = []) {
  const live = field();
  const f = live.def;
  const sweep = (fn: (x: number, z: number) => void) => {
    for (let row = 0; row < f.rows; row++)
      fn((f.rect.minX + f.rect.maxX) / 2, f.rect.minZ + (row + 0.5) * CELL);
  };
  const width = f.rect.maxX - f.rect.minX + 8;
  sweep((x, z) =>
    applyWork(
      live,
      work.includes("plow") ? "plow" : "cultivate",
      x,
      z,
      width,
      0,
    ),
  );
  sweep((x, z) =>
    applyWork(live, "sow", x, z, width, 0, { cropId: "wheat", day: 1 }),
  );
  if (work.includes("fertilize"))
    sweep((x, z) => applyWork(live, "fertilize", x, z, width, 0));
  if (work.includes("roll"))
    sweep((x, z) => applyWork(live, "roll", x, z, width, 0));
  if (work.includes("lime")) sweep((x, z) => applyLime(live, x, z, width, 0));
  advanceGrowth(live, 1 + findCrop("wheat")!.growthDays);
  return live;
}
function harvestAll(live: LiveField) {
  const f = live.def;
  let liters = 0,
    cells = 0;
  for (let row = 0; row < f.rows; row++) {
    const r = harvestAt(
      live,
      (f.rect.minX + f.rect.maxX) / 2,
      f.rect.minZ + (row + 0.5) * CELL,
      f.rect.maxX - f.rect.minX + 8,
      0,
    );
    liters += r.liters;
    cells += r.cells;
  }
  return { liters, cells };
}

describe("growing and harvesting", () => {
  it("grows through every stage on the game-day clock, never backward", () => {
    const wheat = findCrop("wheat")!;
    expect(stageFor(wheat, 10, 10)).toBe(SOWN);
    const stages = [10, 11, 12, 13, 14].map((d) => stageFor(wheat, 10, d));
    for (let i = 1; i < stages.length; i++)
      expect(stages[i]).toBeGreaterThanOrEqual(stages[i - 1]);
    expect(stages[1]).toBeGreaterThanOrEqual(GROWING_1);
    expect(stages[2]).toBeLessThanOrEqual(GROWING_4);
    expect(stageFor(wheat, 10, 13)).toBe(RIPE);

    const live = field();
    const c = { x: live.def.rect.minX + 2, z: live.def.rect.minZ + 2 };
    applyWork(live, "cultivate", c.x, c.z, 4, 0);
    applyWork(live, "sow", c.x, c.z, 4, 0, { cropId: "wheat", day: 10 });
    expect(advanceGrowth(live, 11)).toBe(1);
    expect(fieldProgress(live).growing).toBe(1);
    advanceGrowth(live, 13);
    expect(fieldProgress(live).ripe).toBe(1);
    // A day that comes "earlier" (an old save) never shrinks the crop.
    expect(advanceGrowth(live, 11)).toBe(0);
    expect(fieldProgress(live).ripe).toBe(1);
  });

  it("harvests every ripe cell, exactly crop yield times area", () => {
    const live = ripeField();
    const total = live.cells.length;
    const { liters, cells } = harvestAll(live);
    expect(cells).toBe(total);
    expect(
      Math.abs(liters - total * CELL_AREA * findCrop("wheat")!.yieldPerM2),
    ).toBeLessThanOrEqual(cells);
    expect(live.cells.every((c) => c === HARVESTED)).toBe(true);
    expect(fieldProgress(live).harvested).toBe(total);
    // Nothing left to cut.
    expect(harvestAll(live).liters).toBe(0);
  });

  it("pays more for doing it right: plow +15%, fertilizer +20%, roller +5%", () => {
    const plain = harvestAll(ripeField()).liters;
    const plowed = harvestAll(ripeField(["plow"])).liters;
    const fed = harvestAll(ripeField(["fertilize"])).liters;
    const rolled = harvestAll(ripeField(["roll"])).liters;
    const everything = harvestAll(
      ripeField(["plow", "fertilize", "roll"]),
    ).liters;
    const near = (a: number, b: number) =>
      expect(Math.abs(a - b) / b).toBeLessThan(0.01);
    near(plowed, plain * 1.15);
    near(fed, plain * 1.2);
    near(rolled, plain * 1.05);
    near(everything, plain * 1.4);
    near(harvestAll(ripeField(["lime"])).liters, plain * (1 + BONUS.limed));
  });

  it("keeps the plow bonus for three harvests but uses fertilizer up", () => {
    const live = ripeField(["plow", "fertilize"]);
    harvestAll(live);
    const b = live.bonus[0];
    expect(yieldMultiplier(b)).toBeCloseTo(1 + BONUS.plowed);
  });

  it("stops at a full tank and leaves the rest standing", () => {
    const live = ripeField();
    const f = live.def;
    const r = harvestAt(
      live,
      (f.rect.minX + f.rect.maxX) / 2,
      f.rect.minZ + 2,
      100,
      0,
      40,
    );
    expect(r.liters).toBeLessThanOrEqual(40);
    expect(r.cells).toBe(Math.floor(40 / (CELL_AREA * 1)));
    expect(fieldProgress(live).ripe).toBe(live.cells.length - r.cells);
  });

  it("round-trips through the save format", () => {
    const live = ripeField(["fertilize"]);
    const back = decodeField(live.def, encodeField(live));
    expect([...back.cells]).toEqual([...live.cells]);
    expect([...back.bonus]).toEqual([...live.bonus]);
    expect(back.cropId).toBe("wheat");
    // A bad string decodes to plain stubble instead of crashing.
    const broken = decodeField(live.def, {
      ...newSavedField(live.def),
      cells: "!!!",
    });
    expect(broken.cells.every((c) => c === STUBBLE)).toBe(true);
  });
});

describe("farm money", () => {
  it("buys a field with the money you have, and clears the trees off it", () => {
    const def = FIELDS[0];
    const p = fresh(def.price + 1);
    const result = buyField(p, def.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.patch.money).toBe(1);
    expect(result.patch.adventure.fields[def.id].owned).toBe(true);
    for (const id of fieldScenery(def))
      expect(result.patch.adventure.activities.brokenProps).toContain(id);
    // The original is untouched until the patch is applied.
    expect(p.adventure.fields[def.id]).toBeUndefined();
    expect(buyField({ ...p, ...result.patch }, def.id).ok).toBe(false);
  });

  it("says kindly how much more you need, and spends nothing", () => {
    const def = FIELDS[7];
    const result = buyField(fresh(1000), def.id);
    expect(result.ok).toBe(false);
    expect(result.message).toContain(
      `$${(def.price - 1000).toLocaleString("en-US")} more`,
    );
    expect(result.message).not.toMatch(/—/);
    expect(buyField(fresh(), "field-99").ok).toBe(false);
  });

  it("sells grain for exactly liters times today's price", () => {
    const p = fresh(0);
    machine(p, "combine-1", "combine", { grainLoad: 6200, grainType: "wheat" });
    const wheat = findCrop("wheat")!;
    const day = 7;
    const result = sellGrain(p, "combine-1", day);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const expected = Math.round((6200 * priceFor(wheat, day)) / 1000);
    expect(grainValue(wheat, 6200, day)).toBe(expected);
    expect(result.patch.money).toBe(expected);
    expect(result.patch.adventure.fleet["combine-1"].grainLoad).toBe(0);
    expect(result.patch.adventure.fleet["combine-1"].grainType).toBeNull();
    expect(result.message).toContain("6,200 L");
    expect(sellGrain(fresh(), "starter-atv", day).ok).toBe(false);
  });

  it("unloads a combine into a trailer, and stores and takes silo grain", () => {
    let p = fresh(0);
    machine(p, "c", "combine", { grainLoad: 5000, grainType: "corn" });
    machine(p, "t", "graintrailer");
    const moved = moveGrain(p, "c", "t");
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    p = { ...p, ...moved.patch };
    expect(p.adventure.fleet.t.grainLoad).toBe(5000);
    expect(p.adventure.fleet.t.grainType).toBe("corn");
    expect(p.adventure.fleet.c.grainLoad).toBe(0);
    // A trailer full of corn will not take wheat on top.
    machine(p, "c2", "combine", { grainLoad: 100, grainType: "wheat" });
    expect(moveGrain(p, "c2", "t").ok).toBe(false);

    const stored = storeGrain(p, "t");
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    p = { ...p, ...stored.patch };
    expect(p.adventure.silo.corn).toBe(5000);
    expect(p.adventure.fleet.t.grainLoad).toBe(0);
    expect(p.money).toBe(0);

    const taken = takeGrain(p, "t");
    expect(taken.ok).toBe(true);
    if (!taken.ok) return;
    expect(taken.patch.adventure.fleet.t.grainLoad).toBe(5000);
    expect(taken.patch.adventure.silo.corn).toBeUndefined();
  });
});

describe("farm saves", () => {
  it("accepts the new farm state in the save contract", () => {
    const a = createAdventureProgress();
    expect(a.fields).toEqual({});
    expect(a.silo).toEqual({});
    expect(Object.values(a.fleet).every((v) => v.grainLoad === 0)).toBe(true);
    a.fields[FIELDS[0].id] = encodeField(ripeField(["plow"]));
    a.fields[FIELDS[0].id].owned = true;
    a.silo.wheat = 1200;
    a.fleet["starter-atv"].grainLoad = 0;
    expect(adventureSchema.safeParse(a).success).toBe(true);
  });

  it("gives old saves empty fields, an empty silo and empty grain tanks", () => {
    const old = structuredClone(createAdventureProgress()) as Record<
      string,
      unknown
    >;
    delete old.fields;
    delete old.silo;
    for (const v of Object.values(
      old.fleet as Record<string, Record<string, unknown>>,
    )) {
      delete v.grainLoad;
      delete v.grainType;
    }
    const migrated = migrateAdventure(old);
    expect(migrated.fields).toEqual({});
    expect(migrated.silo).toEqual({});
    for (const v of Object.values(migrated.fleet)) {
      expect(v.grainLoad).toBe(0);
      expect(v.grainType).toBeNull();
    }
  });

  it("keeps good fields when one saved field is broken", () => {
    const a = createAdventureProgress() as unknown as Record<string, unknown>;
    const good = { ...newSavedField(FIELDS[0]), owned: true };
    a.fields = {
      [FIELDS[0].id]: good,
      [FIELDS[1].id]: { owned: "yes" },
      "field-99": good,
    };
    a.silo = { wheat: 500, "made-up": 9 };
    const migrated = migrateAdventure(a);
    expect(Object.keys(migrated.fields)).toEqual([FIELDS[0].id]);
    expect(migrated.fields[FIELDS[0].id].owned).toBe(true);
    expect(migrated.silo).toEqual({ wheat: 500 });
  });

  it("lets go of grain whose crop is unknown", () => {
    const a = createAdventureProgress();
    a.fleet["starter-atv"].grainLoad = 900;
    a.fleet["starter-atv"].grainType = "moon-beans";
    const migrated = migrateAdventure(a);
    expect(migrated.fleet["starter-atv"].grainLoad).toBe(0);
    expect(migrated.fleet["starter-atv"].grainType).toBeNull();
  });
});

describe("farm prompts (all reachable with the E button)", () => {
  it("offers to buy a field at its sign, on foot or driving", () => {
    const a = createAdventureProgress();
    const def = FIELDS[0];
    for (const mode of ["foot", "vehicle"] as const) {
      const prompt = fieldSignInteraction(def.sign, mode, a);
      expect(prompt?.kind).toBe("field-buy");
      expect(prompt?.label).toBe(
        `Buy Field 1 · $${def.price.toLocaleString("en-US")}`,
      );
    }
    expect(fieldSignInteraction({ x: 0, z: 0 }, "foot", a)).toBeNull();
    a.fields[def.id] = { ...newSavedField(def), owned: true };
    a.inventory[seedKey("canola")] = 2;
    expect(fieldSignInteraction(def.sign, "foot", a)?.label).toContain(
      "Plant Canola",
    );
  });

  it("sells at the elevator with today's price and an arrow", () => {
    const p = fresh(0);
    const combine = machine(p, "c", "combine", {
      grainLoad: 6200,
      grainType: "wheat",
    });
    p.adventure.activeVehicleId = combine.id;
    const spot = LANDMARKS.grainElevator;
    const prompt = elevatorInteraction(
      p.adventure,
      "vehicle",
      spot,
      7,
      at(spot.x, spot.z),
    );
    expect(prompt?.kind).toBe("grain-sell");
    expect(prompt?.label).toMatch(
      new RegExp(
        `^Sell 6,200 L Wheat · \\$${grainValue(findCrop("wheat")!, 6200, 7).toLocaleString("en-US")} [▲▼▶]$`,
      ),
    );
    // Nothing loaded: the price board instead.
    const empty = fresh();
    expect(
      elevatorInteraction(empty.adventure, "foot", spot, 7, at(0, 0))?.kind,
    ).toBe("grain-prices");
  });

  it("unloads a combine into a trailer beside it", () => {
    const p = fresh(0);
    const combine = machine(p, "c", "combine", {
      grainLoad: 3000,
      grainType: "oat",
    });
    machine(p, "t", "graintrailer", {
      position: { x: 4, y: 0, z: 0 },
    });
    p.adventure.activeVehicleId = combine.id;
    const prompt = grainUnloadInteraction(
      p.adventure,
      "vehicle",
      { x: 0, z: 0 },
      (v) => v.position,
    );
    expect(prompt?.id).toBe("grain-unload:c:t");
    expect(prompt?.label).toBe("Unload into trailer");
    // Too far away: nothing to offer.
    expect(
      grainUnloadInteraction(
        p.adventure,
        "vehicle",
        { x: -20, z: 0 },
        (v) => v.position,
      ),
    ).toBeNull();
  });

  it("stores grain at the silo", () => {
    const p = fresh(0);
    const combine = machine(p, "c", "combine", {
      grainLoad: 1000,
      grainType: "barley",
    });
    p.adventure.activeVehicleId = combine.id;
    const spot = LANDMARKS.farmSilo;
    expect(
      siloInteraction(p.adventure, "vehicle", spot, (v) => v.position)?.kind,
    ).toBe("silo-store");
    expect(
      siloInteraction(fresh().adventure, "foot", spot, (v) => v.position)?.kind,
    ).toBe("silo-info");
  });
});
