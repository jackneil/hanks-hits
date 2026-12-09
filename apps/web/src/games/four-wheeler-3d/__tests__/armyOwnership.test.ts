import { describe, expect, it } from "vitest";
import { createAdventureProgress } from "../lib/adventureTypes";
import { adventureSchema } from "../lib/adventureSchema";
import { migrateAdventure } from "../lib/migration";
import { defaultProgress } from "../lib/store";
import { PROGRESS_SCHEMAS } from "@/lib/progress-schemas";
import { MILITARY, isMilitaryType } from "../lib/armyCatalog";
import {
  ARMY_BASE_TRAILERS,
  armyBaseParkedRides,
  armyGarageList,
  buyArmyBase,
  buyArmyItem,
  inArmyVault,
  ownsArmyBase,
} from "../lib/armyEconomy";
import {
  ARMY_BASE_PRICE,
  ARMY_BUILDINGS,
  ARMY_GATE,
  GARAGE_ROOMS,
  HANGAR_SPOTS,
  STORE_LOT,
  atArmyGate,
  buildingAt,
  insideArmyBase,
} from "../lib/armyBase";
import { armyColliders, gateCollider } from "../components/army/armyArchitecture";
import {
  BASE_SOLDIER_NAMES,
  GARRISON_SIZE,
  WAR_TEAM_SIZE,
  createGarrison,
  garrisonNamesValid,
  stepGarrison,
  visibleGarrison,
} from "../lib/armyGarrison";
import { SQUAD_NAMES } from "../lib/armySquad";
import { createWar } from "../lib/armyWar";
import { isAirVehicle } from "../lib/catalog";
import { aircraftUnlockKey } from "../lib/economy";
import {
  ARMY_HINT_AFTER,
  armyHintText,
  createArmyHintTracker,
  stepArmyHints,
  type ArmyHintId,
  type ArmyHintSample,
} from "../lib/armyHints";
import { ARMY_HELP_TOPICS } from "../lib/armyHelp";

const econ = (money: number) => ({
  money,
  totalEarned: 0,
  ownedVehicles: [] as string[],
  adventure: createAdventureProgress(),
});

describe("buying the army base at the gate", () => {
  it("costs $50,000 and says how much more you need", () => {
    expect(ARMY_BASE_PRICE).toBe(50_000);
    const r = buyArmyBase(econ(20_000));
    expect(r.ok).toBe(false);
    expect(r.message).toContain("$30,000 more");
  });

  it("opens the base and gives one of everything in the army", () => {
    const r = buyArmyBase(econ(60_000));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.patch.money).toBe(10_000);
    const a = r.patch.adventure!;
    expect(ownsArmyBase(a)).toBe(true);
    expect(adventureSchema.safeParse(a).success).toBe(true);
    const vault = Object.values(a.fleet).filter((v) => inArmyVault(v));
    for (const spec of MILITARY) expect(vault.filter((v) => v.type === spec.type)).toHaveLength(1);
    for (const t of ARMY_BASE_TRAILERS) expect(vault.some((v) => v.type === t)).toBe(true);
    // Aircraft come unlocked to fly.
    for (const v of vault.filter((x) => isAirVehicle(x.type)))
      expect(a.inventory[aircraftUnlockKey(v.id)]).toBe(1);
    // The kiosk lists all of it.
    expect(armyGarageList(a).filter((e) => e.where === "vault")).toHaveLength(vault.length);
    // Buying again does nothing.
    expect(buyArmyBase({ ...econ(1e9), adventure: a }).ok).toBe(false);
  });

  it("makes every ride parked around the base yours to hop in", () => {
    const r = buyArmyBase(econ(50_000));
    if (!r.ok) throw new Error(r.message);
    const fleet = Object.values(r.patch.adventure!.fleet);
    for (const spot of armyBaseParkedRides()) {
      const v = fleet.find((x) => Math.hypot(x.position.x - spot.x, x.position.z - spot.z) < 0.01);
      expect(v, spot.type).toBeDefined();
      expect(v!.type).toBe(spot.type);
      expect(isMilitaryType(v!.type)).toBe(true);
      expect(inArmyVault(v!)).toBe(false);
      expect(insideArmyBase(v!.position.x, v!.position.z)).toBe(true);
      // Not inside a closed building (hangars and sheds have open doors).
      const b = buildingAt(v!.position.x, v!.position.z);
      expect(!b || b.kind === "hangar" || b.kind === "shed" || b.door !== null, `${spot.type} in ${b?.id}`).toBe(true);
    }
  });

  it("keeps the Army Sportsmanship lot as for-sale display", () => {
    const r = buyArmyBase(econ(50_000));
    if (!r.ok) throw new Error(r.message);
    const fleet = Object.values(r.patch.adventure!.fleet);
    for (const spot of STORE_LOT)
      expect(fleet.some((v) => Math.hypot(v.position.x - spot.x, v.position.z - spot.z) < 0.5)).toBe(false);
  });

  it("is an optional, additive save flag: old saves start with the gate closed", () => {
    const old = createAdventureProgress() as Record<string, unknown>;
    delete old.armyBaseOwned;
    expect(ownsArmyBase(migrateAdventure(old))).toBe(false);
    expect(ownsArmyBase(migrateAdventure({ ...old, armyBaseOwned: "yes" }))).toBe(false);
    expect(ownsArmyBase(migrateAdventure({ ...old, armyBaseOwned: true }))).toBe(true);
    const schema = PROGRESS_SCHEMAS["four-wheeler-3d"]!;
    const save = (adventure: unknown) => JSON.parse(JSON.stringify({ ...defaultProgress, adventure }));
    expect(schema.safeParse(save(old)).success).toBe(true);
    expect(schema.safeParse(save({ ...createAdventureProgress(), armyBaseOwned: true })).success).toBe(true);
    expect(schema.safeParse(save({ ...createAdventureProgress(), armyBaseOwned: 5 })).success).toBe(false);
  });

  it("Army Sportsmanship still sells extra copies after", () => {
    const r = buyArmyBase(econ(5_000_000));
    if (!r.ok) throw new Error(r.message);
    const more = buyArmyItem({ ...econ(r.patch.money!), adventure: r.patch.adventure! }, "mil:army-tank");
    expect(more.ok).toBe(true);
  });
});

describe("the gate and everything solid", () => {
  it("blocks the whole gate gap until the base is yours, then opens", () => {
    const closed = gateCollider(false)!;
    expect(closed).not.toBeNull();
    expect(closed.half[2] * 2).toBeGreaterThan(ARMY_GATE.halfWidth * 2);
    expect(gateCollider(true)).toBeNull();
  });

  it("asks you to pay only when you are at the gate, outside", () => {
    expect(atArmyGate(ARMY_GATE.x - 12, ARMY_GATE.z)).toBe(true);
    expect(atArmyGate(ARMY_GATE.x + 20, ARMY_GATE.z)).toBe(false);
    expect(atArmyGate(ARMY_GATE.x - 12, ARMY_GATE.z + 60)).toBe(false);
  });

  it("gives every building a collider", () => {
    const boxes = armyColliders().map((c) => ({
      x: c.at[0] + 1650,
      z: c.at[2],
      hx: c.half[0],
      hz: c.half[2],
    }));
    for (const b of ARMY_BUILDINGS) {
      if (b.kind === "firing") continue;
      const hit = boxes.some(
        (c) => Math.abs(c.x - b.x) <= c.hx + b.w / 2 && Math.abs(c.z - b.z) <= c.hz + b.d / 2,
      );
      expect(hit, b.id).toBe(true);
    }
  });

  it("has a room or hangar spot for each ride the base comes with", () => {
    const ground = MILITARY.filter((m) => !isAirVehicle(m.type) && !/heli|jet|drone/.test(m.type)).length;
    expect(GARAGE_ROOMS.length).toBeGreaterThanOrEqual(ground + ARMY_BASE_TRAILERS.length - 2);
    for (const s of [...GARAGE_ROOMS]) expect(buildingAt(s.x, s.z)?.id).toBe("armyGarageHall");
    for (const s of HANGAR_SPOTS) expect(buildingAt(s.x, s.z)?.kind).toBe("hangar");
  });
});

describe("army people on the base", () => {
  it("has 50 to 100 soldiers, but only 50 fight in the war", () => {
    const g = createGarrison();
    expect(g.length).toBe(GARRISON_SIZE);
    expect(g.length).toBeGreaterThanOrEqual(50);
    expect(g.length).toBeLessThanOrEqual(100);
    expect(WAR_TEAM_SIZE).toBe(50);
    expect(createWar(() => 0.5).members).toHaveLength(50);
    // During a war the base soldiers go inside: none are on the base.
    expect(visibleGarrison(g, true)).toHaveLength(0);
    expect(visibleGarrison(g, false)).toHaveLength(g.length);
    // Your 49 squad soldiers live on the base too.
    for (const n of SQUAD_NAMES) expect(g.some((s) => s.name === n && s.squad)).toBe(true);
  });

  it("guards the gate and keeps everyone busy with real jobs", () => {
    const g = createGarrison();
    const jobs = new Set(g.map((s) => s.job));
    for (const j of ["march", "jog", "talk", "work", "tower", "range", "guard"]) expect(jobs.has(j as never)).toBe(true);
    const guards = g.filter((s) => s.job === "guard");
    expect(guards.length).toBeGreaterThanOrEqual(2);
    expect(guards.length).toBeLessThanOrEqual(4);
    for (const s of guards) expect(Math.hypot(s.x - ARMY_GATE.x, s.z - ARMY_GATE.z)).toBeLessThan(20);
    // Marchers and joggers move; everyone stays near or inside the fence.
    const before = g.map((s) => [s.x, s.z]);
    stepGarrison(g, 10);
    expect(g.filter((s, i) => s.moving && (s.x !== before[i][0] || s.z !== before[i][1])).length).toBe(
      g.filter((s) => s.moving).length,
    );
    for (const s of g) expect(insideArmyBase(s.x, s.z, 20)).toBe(true);
  });

  it("names everyone with six letters or fewer, no two the same", () => {
    expect(garrisonNamesValid()).toBe(true);
    const all = [...SQUAD_NAMES, ...BASE_SOLDIER_NAMES, "Hank"];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("army stuck hints", () => {
  const calm: ArmyHintSample = {
    busy: false,
    atGate: false,
    owned: true,
    money: 0,
    inside: false,
    war: false,
    armedRide: false,
    moving: true,
    firedAgo: 0,
    justRespawned: false,
    unhurt: 50,
    onFoot: true,
  };
  const run = (s: Partial<ArmyHintSample>, seconds: number) => {
    const t = createArmyHintTracker();
    let got: ArmyHintId | null = null;
    for (let i = 0; i < seconds * 4 && !got; i++) got = stepArmyHints(t, { ...calm, ...s }, 0.25, i * 250);
    return got;
  };
  const cases: [ArmyHintId, Partial<ArmyHintSample>][] = [
    ["gate-no-money", { atGate: true, owned: false, money: 10 }],
    ["first-inside", { inside: true }],
    ["idle-base", { inside: true, moving: false, firedAgo: 60 }],
    ["tank-not-firing", { armedRide: true, firedAgo: 40, onFoot: false }],
    ["war-no-fire", { war: true, firedAgo: 30 }],
    ["knocked-back", { war: true, justRespawned: true }],
    ["war-going-badly", { war: true, unhurt: 10 }],
  ];
  for (const [id, s] of cases)
    it(`says "${id}" when that happens`, () => {
      expect(run({ ...s, ...(id === "first-inside" ? {} : {}) }, ARMY_HINT_AFTER[id] + 60)).not.toBeNull();
      const t = createArmyHintTracker();
      const seen: ArmyHintId[] = [];
      for (let i = 0; i < (ARMY_HINT_AFTER[id] + 2) * 4; i++) {
        const got = stepArmyHints(t, { ...calm, ...s }, 0.25, i * 250);
        if (got) seen.push(got);
      }
      expect(seen).toContain(id);
      expect(armyHintText(id, { money: 10 }).length).toBeGreaterThan(10);
    });

  it("names the missing money at the gate", () => {
    expect(armyHintText("gate-no-money", { money: 10_000 })).toContain("$40,000 more");
  });

  it("stays quiet in a window, and never repeats within a few minutes", () => {
    expect(run({ busy: true, war: true, firedAgo: 99 }, 60)).toBeNull();
    const t = createArmyHintTracker();
    const s = { ...calm, war: true, firedAgo: 99 };
    const shown: (ArmyHintId | null)[] = [];
    for (let i = 0; i < 4 * 120; i++) shown.push(stepArmyHints(t, s, 0.25, i * 250));
    expect(shown.filter((x) => x === "war-no-fire")).toHaveLength(1);
  });

  it("has help book answers for buying the base and starting the war", () => {
    const words = ARMY_HELP_TOPICS.flatMap((t) => t.keywords);
    for (const w of ["gate", "buy army base", "how do i start the war", "aim"]) expect(words).toContain(w);
  });
});

describe("the base fences keep wild animals out", () => {
  it("never spawns one inside, and none get in while they roam", async () => {
    const { buildWildlife, stepWildlife } = await import("../lib/hunting");
    const { insideAnimalKeepOut, ARMY_BASE: base, ROBOT_BASE } = await import("../lib/armyBase");
    const animals = buildWildlife();
    expect(animals.some((a) => insideAnimalKeepOut(a.position.x, a.position.z))).toBe(false);
    // Drop a few right inside each base, as if loaded from an old world.
    for (const [i, b] of [base, ROBOT_BASE].entries()) {
      animals[i].position = { x: b.x + 5, y: 0, z: b.z + 5 };
      animals[i + 2].position = { x: b.x - b.half + 3, y: 0, z: b.z };
    }
    // Walk them for a minute and a half of game time, you standing at the base.
    let r = 7;
    const rng = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    const ctx = {
      player: { x: base.x, y: 0, z: base.z },
      mode: "foot" as const,
      camo: true,
      feeders: [],
      protected: false,
    };
    for (let t = 0; t < 360; t++) {
      stepWildlife(animals, ctx as never, 0.25, rng);
      expect(animals.filter((a) => a.alive && insideAnimalKeepOut(a.position.x, a.position.z))).toHaveLength(0);
    }
  }, 60_000);
});

describe("every ride at the base: Get in and drive", () => {
  it("borrows any motor pool or showpiece ride before you buy the base, with a Get in button", async () => {
    const { registerSceneryRide, sceneryRideInteraction, borrowSceneryRide, borrowedFleetId, getInLabel } =
      await import("../lib/sceneryRides");
    const { canBoardFleetVehicle } = await import("../lib/economy");
    const { militarySpec } = await import("../lib/armyCatalog");
    const rides = armyBaseParkedRides();
    expect(rides.length).toBeGreaterThan(0);
    for (const r of rides) {
      const off = registerSceneryRide({
        id: r.id,
        type: r.type,
        position: { x: r.x, y: 0, z: r.z },
        heading: r.heading,
        half: [1.5, 1, 4],
      });
      const prompt = sceneryRideInteraction({ x: r.x + 3, z: r.z }, createAdventureProgress(), "foot");
      expect(prompt?.label, r.id).toBe(getInLabel(militarySpec(r.type)!.label));
      expect(prompt!.label.startsWith("🚗 Get in ")).toBe(true);
      const borrowed = borrowSceneryRide(createAdventureProgress(), {
        id: r.id,
        type: r.type,
        position: { x: r.x, y: 0, z: r.z },
        heading: r.heading,
      })!;
      expect(canBoardFleetVehicle(borrowed, borrowedFleetId(r.id))).toBe(true);
      off();
    }
    expect(getInLabel("Army Jeep (Humvee)")).toBe("🚗 Get in Army Jeep (Humvee)");
  });

  it("turns a borrowed ride into your own when you buy the base, with no twin", async () => {
    const { borrowSceneryRide, borrowedFleetId } = await import("../lib/sceneryRides");
    const spot = armyBaseParkedRides()[1];
    let adventure = borrowSceneryRide(createAdventureProgress(), {
      id: spot.id,
      type: spot.type,
      position: { x: spot.x, y: 0, z: spot.z },
      heading: spot.heading,
    })!;
    const bid = borrowedFleetId(spot.id);
    // You drove it out to the gate and are still sitting in it.
    adventure = {
      ...adventure,
      activeVehicleId: bid,
      fleet: { ...adventure.fleet, [bid]: { ...adventure.fleet[bid], position: { x: 1470, y: 0, z: 3 }, parked: false } },
    };
    const r = buyArmyBase({ ...econ(60_000), adventure });
    if (!r.ok) throw new Error(r.message);
    const a = r.patch.adventure!;
    expect(a.fleet[bid]).toBeUndefined();
    const same = Object.values(a.fleet).filter((v) => v.type === spot.type && !inArmyVault(v));
    const atSpot = same.filter((v) => Math.hypot(v.position.x - spot.x, v.position.z - spot.z) < 0.5);
    expect(atSpot).toHaveLength(0); // no twin left at the spot
    const mine = a.fleet[a.activeVehicleId!];
    expect(mine.type).toBe(spot.type);
    expect(mine.position).toMatchObject({ x: 1470, z: 3 });
    expect(adventureSchema.safeParse(a).success).toBe(true);
  });

  it("parks stored rides in the garage rooms and hangars, where you can get in", async () => {
    const { canBoardFleetVehicle } = await import("../lib/economy");
    const { atArmyVaultPoint } = await import("../lib/armyBase");
    const r = buyArmyBase(econ(50_000));
    if (!r.ok) throw new Error(r.message);
    const a = r.patch.adventure!;
    const stored = Object.values(a.fleet).filter((v) => inArmyVault(v));
    // Everything the base came with fits in a room or a hangar: none hidden.
    expect(stored.some((v) => atArmyVaultPoint(v.position))).toBe(false);
    for (const v of stored) {
      const b = buildingAt(v.position.x, v.position.z);
      expect(b?.id === "armyGarageHall" || b?.kind === "hangar", v.type).toBe(true);
      if (!/trailer/.test(v.type)) expect(canBoardFleetVehicle(a, v.id), v.type).toBe(true);
    }
    // Two rides never share a parking place.
    const spots = stored.map((v) => `${v.position.x.toFixed(2)},${v.position.z.toFixed(2)}`);
    expect(new Set(spots).size).toBe(spots.length);
  });

  it("moves an old save's rides out of the hidden vault point into the rooms", async () => {
    const { tidyArmyGarage } = await import("../lib/armyEconomy");
    const { ARMY_VAULT, atArmyVaultPoint } = await import("../lib/armyBase");
    const r = buyArmyItem(econ(5_000_000), "mil:army-tank");
    if (!r.ok) throw new Error(r.message);
    const old = structuredClone(r.patch.adventure!);
    for (const v of Object.values(old.fleet)) if (inArmyVault(v)) v.position = { x: ARMY_VAULT.x, y: 0, z: ARMY_VAULT.z };
    const tidy = tidyArmyGarage(old)!;
    expect(tidy).not.toBeNull();
    expect(Object.values(tidy.fleet).some((v) => atArmyVaultPoint(v.position))).toBe(false);
    expect(tidyArmyGarage(tidy)).toBeNull();
  });
});
