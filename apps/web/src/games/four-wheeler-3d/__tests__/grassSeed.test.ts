import { beforeEach, describe, expect, it } from "vitest";
import { createAdventureProgress } from "../lib/adventureTypes";
import { adventureSchema } from "../lib/adventureSchema";
import { migrateAdventure } from "../lib/migration";
import { buyOffer } from "../lib/economy";
import { findOffer, isTrailer } from "../lib/catalog";
import { implementSpec } from "../lib/implements";
import { spreaderInteraction } from "../lib/interactions";
import {
  bareRadius,
  parsePatches,
  patchGrowth,
  regrowPatches,
  REGROW_HOURS,
  treeSpinLive,
  wearPatch,
} from "../lib/treeSpin";
import {
  canPullGrassAt,
  CELLS_PER_SEED_BAG,
  fillSpreader,
  GRASS_SEED_KEY,
  GROW_HOURS,
  HOPPER_CAPACITY,
  hopperSeed,
  LAWN_KEEP_HOURS,
  MAX_SEED_BAGS,
  MAX_SEEDED_CELLS,
  pruneSeeded,
  pulledTufts,
  pullGrassAt,
  PULL_SPOT_RADIUS,
  seedableGround,
  seedCellKey,
  seededBladeScale,
  seededInChunk,
  seedGrowth,
  seedLive,
  seedStage,
  spreadSwath,
  SPREADER_TYPE,
} from "../lib/grassSeed";
import { defaultProgress } from "../lib/store";
import type { AdventureProgress, FleetVehicle } from "../lib/adventureTypes";

/** A stretch of open meadow, found once, so tests never hard-code the map. */
function openGround(): { x: number; z: number } {
  for (let x = 600; x < 1800; x += 16)
    for (let z = -1200; z < 1200; z += 16) {
      let ok = true;
      for (let dx = -12; dx <= 12 && ok; dx += 2)
        for (let dz = -12; dz <= 12 && ok; dz += 2)
          ok = seedableGround(x + dx, z + dz);
      if (ok) return { x, z };
    }
  throw new Error("no open meadow found");
}
const meadow = openGround();

function withSpreader(load = 0): AdventureProgress {
  const a = createAdventureProgress();
  const starter = Object.values(a.fleet)[0];
  const spreader: FleetVehicle = {
    ...starter,
    id: "vehicle-spread",
    type: SPREADER_TYPE,
    position: { x: meadow.x, y: 0, z: meadow.z },
    cargo: [],
    hitch: null,
    grainLoad: load,
    grainType: load ? GRASS_SEED_KEY : null,
  };
  a.fleet[spreader.id] = spreader;
  return a;
}

describe("grass seed growth", () => {
  it("takes two game days, through four stages that look different", () => {
    expect(seedStage(seedGrowth(100, 100))).toBe("seeded");
    expect(seedStage(seedGrowth(100, 100 + 6))).toBe("seeded");
    expect(seedStage(seedGrowth(100, 100 + 18))).toBe("sprouting");
    expect(seedStage(seedGrowth(100, 100 + 36))).toBe("filling");
    expect(seedStage(seedGrowth(100, 100 + 47.9))).toBe("filling");
    expect(seedStage(seedGrowth(100, 100 + GROW_HOURS))).toBe("lawn");
    expect(GROW_HOURS).toBe(48);
    expect(seedGrowth(100, 50)).toBe(0);
  });

  it("hides tall grass on fresh seed and grows it back with the lawn", () => {
    const key = seedCellKey(meadow.x, meadow.z);
    const cells = { [key]: 0 };
    expect(seededBladeScale(cells, meadow.x, meadow.z, 1)).toBe(0);
    expect(seededBladeScale(cells, meadow.x, meadow.z, 30)).toBeGreaterThan(0);
    expect(seededBladeScale(cells, meadow.x, meadow.z, 48)).toBe(1);
    expect(seededBladeScale(null, meadow.x, meadow.z, 1)).toBe(1);
    expect(seededInChunk(cells, Math.floor(meadow.x / 128), Math.floor(meadow.z / 128))).toEqual(cells);
  });
});

describe("the seeding swath", () => {
  it("sows a strip about 12 m wide across the way you drive, one seed per cell", () => {
    const { cells, used } = spreadSwath({}, meadow.x, meadow.z, 0, 10, 1000);
    expect(used).toBe(Object.keys(cells).length);
    // Heading 0 drives along +z, so the swath runs along x.
    const xs = Object.keys(cells).map((k) => Number(k.split(",")[0]));
    const width = (Math.max(...xs) - Math.min(...xs) + 1) * 4;
    expect(width).toBeGreaterThanOrEqual(12);
    expect(width).toBeLessThanOrEqual(16);
    expect(Object.values(cells).every((h) => h === 10)).toBe(true);
  });

  it("never wastes seed on ground it just sowed, and stops when the hopper is empty", () => {
    const first = spreadSwath({}, meadow.x, meadow.z, 0, 10, 1000);
    const again = spreadSwath(first.cells, meadow.x, meadow.z, 0, 11, 1000);
    expect(again.used).toBe(0);
    expect(again.cells).toBe(first.cells);
    const short = spreadSwath({}, meadow.x, meadow.z, 0, 10, 2);
    expect(short.used).toBe(2);
  });

  it("will not sow roads, water or the hub", () => {
    // The hub is the middle of the map.
    const hub = spreadSwath({}, 0, 0, 0, 10, 1000);
    expect(hub.used).toBe(0);
  });

  it("forgets finished lawns a day later and stays under the save budget", () => {
    const old = { "1,1": 0, "2,2": 100 };
    const pruned = pruneSeeded(old, GROW_HOURS + LAWN_KEEP_HOURS + 1);
    expect(pruned).toEqual({ "2,2": 100 });
    const many: Record<string, number> = {};
    for (let i = 0; i < MAX_SEEDED_CELLS + 50; i++) many[`${i},0`] = 1000 + i;
    const trimmed = pruneSeeded(many, 1001);
    expect(Object.keys(trimmed)).toHaveLength(MAX_SEEDED_CELLS);
    expect(trimmed["0,0"]).toBeUndefined();
  });
});

describe("filling the spreader", () => {
  it("pours one bag per press and stops at the hopper's size", () => {
    let a = withSpreader();
    a.inventory[GRASS_SEED_KEY] = 6;
    for (let i = 0; i < 4; i++) {
      const r = fillSpreader(a, "vehicle-spread")!;
      a = r.adventure;
    }
    expect(hopperSeed(a.fleet["vehicle-spread"])).toBe(HOPPER_CAPACITY);
    expect(a.inventory[GRASS_SEED_KEY]).toBe(2);
    const full = fillSpreader(a, "vehicle-spread")!;
    expect(full.adventure).toBe(a);
    expect(full.message).toMatch(/full/);
  });

  it("asks for a bag when you have none", () => {
    const a = withSpreader();
    expect(fillSpreader(a, "vehicle-spread")!.message).toMatch(/Anything Store/);
    expect(fillSpreader(a, "nope")).toBeNull();
  });

  it("offers E Fill spreader with grass seed on foot beside it, and from the seat when hitched", () => {
    const a = withSpreader();
    a.inventory[GRASS_SEED_KEY] = 1;
    const live = (v: FleetVehicle) => v.position;
    const onFoot = spreaderInteraction(a, "foot", { x: meadow.x + 2, z: meadow.z }, live);
    expect(onFoot?.label).toBe("Fill spreader with grass seed");
    expect(onFoot?.kind).toBe("spreader-fill");
    expect(spreaderInteraction(a, "foot", { x: meadow.x + 20, z: meadow.z }, live)).toBeNull();
    const car = Object.values(a.fleet).find((v) => v.id !== "vehicle-spread")!;
    car.hitch = "vehicle-spread";
    a.activeVehicleId = car.id;
    expect(spreaderInteraction(a, "vehicle", car.position, live)?.id).toBe(
      "spreader-fill:vehicle-spread",
    );
    a.inventory[GRASS_SEED_KEY] = 0;
    expect(spreaderInteraction(a, "vehicle", car.position, live)).toBeNull();
  });
});

describe("shops", () => {
  it("sells grass seed at the Anything Store and the spreader at the farm dealer", () => {
    const bag = findOffer(`anyStore:${GRASS_SEED_KEY}`)!;
    expect(bag.price).toBe(150);
    const spreader = findOffer(`farmDealer:${SPREADER_TYPE}`)!;
    expect(spreader.price).toBe(2500);
    expect(isTrailer(SPREADER_TYPE)).toBe(true);
    expect(implementSpec(SPREADER_TYPE)?.work).toBe("spread");
  });

  it("stacks bags up to a cap", () => {
    let p = {
      ...defaultProgress,
      adventure: createAdventureProgress(),
      money: 1_000_000,
    };
    const at = { x: -400, y: 2, z: 14 };
    for (let i = 0; i < MAX_SEED_BAGS; i++) {
      const r = buyOffer(p, `anyStore:${GRASS_SEED_KEY}`, at);
      expect(r.ok).toBe(true);
      if (r.ok) p = { ...p, ...r.patch };
    }
    expect(p.adventure.inventory[GRASS_SEED_KEY]).toBe(MAX_SEED_BAGS);
    expect(buyOffer(p, `anyStore:${GRASS_SEED_KEY}`, at).ok).toBe(false);
  });
});

describe("saving the lawn", () => {
  it("round-trips sown cells and the seed in the hopper", () => {
    const a = withSpreader(CELLS_PER_SEED_BAG);
    a.seededGrass = { "200,-10": 33.5 };
    expect(adventureSchema.safeParse(a).success).toBe(true);
    const back = migrateAdventure(JSON.parse(JSON.stringify(a)));
    expect(back.seededGrass).toEqual({ "200,-10": 33.5 });
    expect(hopperSeed(back.fleet["vehicle-spread"])).toBe(CELLS_PER_SEED_BAG);
  });

  it("gives old saves an empty lawn and trims a damaged one instead of losing it", () => {
    const old = createAdventureProgress() as Partial<AdventureProgress>;
    delete old.seededGrass;
    expect(migrateAdventure(old).seededGrass).toEqual({});
    const bad = createAdventureProgress() as unknown as Record<string, unknown>;
    const huge: Record<string, unknown> = { junk: 5, "1,2": -4, "3,4": 7 };
    for (let i = 0; i < MAX_SEEDED_CELLS + 10; i++) huge[`${i},9`] = 100 + i;
    bad.seededGrass = huge;
    const fixed = migrateAdventure(bad).seededGrass;
    expect(Object.keys(fixed)).toHaveLength(MAX_SEEDED_CELLS);
    expect(fixed.junk).toBeUndefined();
    expect(fixed["1,2"]).toBeUndefined();
  });

  it("rejects a lawn record that is too big", () => {
    const a = createAdventureProgress();
    for (let i = 0; i <= MAX_SEEDED_CELLS; i++) a.seededGrass[`${i},1`] = 1;
    expect(adventureSchema.safeParse(a).success).toBe(false);
  });
});

describe("pulling grass", () => {
  beforeEach(() => {
    treeSpinLive.patches = [];
    pulledTufts.list = [];
    seedLive.cells = {};
    seedLive.hour = 100;
  });

  it("works on meadow grass and leaves a small bare spot", () => {
    const { x, z } = meadow;
    expect(canPullGrassAt(x, z)).toBe(true);
    const version = pulledTufts.version;
    pullGrassAt(x, z);
    expect(pulledTufts.version).toBe(version + 1);
    expect(pulledTufts.list).toHaveLength(1);
    expect(treeSpinLive.patches.at(-1)).toEqual({ x, z, r: PULL_SPOT_RADIUS, hour: 100 });
    // The same spot is bare now; a step away still has grass.
    expect(canPullGrassAt(x, z)).toBe(false);
    expect(canPullGrassAt(x + 1, z)).toBe(true);
  });

  it("works on sown grass once it has sprouted, never on bare fresh seed", () => {
    const { x, z } = meadow;
    seedLive.cells = { [seedCellKey(x, z)]: 99 };
    expect(canPullGrassAt(x, z)).toBe(false);
    seedLive.cells = { [seedCellKey(x, z)]: 60 };
    expect(canPullGrassAt(x, z)).toBe(true);
  });

  it("does nothing on the hub's yard or nonsense input", () => {
    expect(canPullGrassAt(0, 0)).toBe(false);
    expect(canPullGrassAt(Number.NaN, 4)).toBe(false);
    pullGrassAt(0, 0);
    expect(treeSpinLive.patches).toHaveLength(0);
  });
});

describe("bare spots grow back", () => {
  beforeEach(() => {
    treeSpinLive.patches = [];
    pulledTufts.list = [];
    seedLive.cells = {};
    seedLive.hour = 200;
  });

  it("goes seeded, sprouting, filling, lawn over two game days, then is forgotten", () => {
    const spot = { x: 1, z: 2, r: 0.3, hour: 100 };
    expect(REGROW_HOURS).toBe(48);
    expect(seedStage(patchGrowth(spot, 106))).toBe("seeded");
    expect(seedStage(patchGrowth(spot, 120))).toBe("sprouting");
    expect(seedStage(patchGrowth(spot, 136))).toBe("filling");
    expect(seedStage(patchGrowth(spot, 148))).toBe("lawn");
    const list = [spot, { x: 5, z: 5, r: 0.5, hour: 130 }];
    expect(regrowPatches(list, 140)).toBe(list);
    expect(regrowPatches(list, 148)).toEqual([list[1]]);
  });

  it("starts the clock on spots that have none, and restarts it when worn again", () => {
    const fresh = wearPatch([], { x: 0, z: 0 }, 0.1);
    expect(fresh[0].hour).toBeUndefined();
    const timed = regrowPatches(fresh, 50);
    expect(timed[0].hour).toBe(50);
    const worn = wearPatch(timed, { x: 0.05, z: 0 }, 1);
    expect(worn[0].hour).toBeUndefined();
  });

  it("lets the near grass creep back in from the edge as it fills", () => {
    const spot = { x: 0, z: 0, r: 0.6, hour: 0 };
    expect(bareRadius(spot, 6)).toBe(0.6);
    expect(bareRadius(spot, 30)).toBeLessThan(0.6);
    expect(bareRadius(spot, 41)).toBe(0);
  });

  it("remembers each spot's clock across a reload", () => {
    expect(parsePatches([{ x: 1, z: 2, r: 0.3, hour: 12.5 }])).toEqual([
      { x: 1, z: 2, r: 0.3, hour: 12.5 },
    ]);
    expect(parsePatches([{ x: 1, z: 2, r: 0.3, hour: "x" }])).toEqual([
      { x: 1, z: 2, r: 0.3 },
    ]);
  });

  it("a pulled spot regrows and can be pulled again once it has filled in", () => {
    const { x, z } = meadow;
    pullGrassAt(x, z);
    expect(treeSpinLive.patches.at(-1)?.hour).toBe(200);
    expect(canPullGrassAt(x, z)).toBe(false);
    seedLive.hour = 220; // sprouting
    expect(canPullGrassAt(x, z)).toBe(false);
    seedLive.hour = 235; // filling in
    expect(canPullGrassAt(x, z)).toBe(true);
    expect(regrowPatches(treeSpinLive.patches, 248)).toHaveLength(0);
  });
});
