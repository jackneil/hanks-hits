import { describe, expect, it } from "vitest";
import {
  MILITARY,
  MILITARY_TYPES,
  armyCatalog,
  camoTypes,
  findArmyItem,
  isMilitaryType,
  searchArmy,
} from "../lib/armyCatalog";
import {
  AIR_VEHICLES,
  OFFERS,
  STORE_CATALOGS,
  TRAILER_TYPES,
  WATER_VEHICLES,
} from "../lib/catalog";
import { VEHICLE_IDS } from "../lib/vehicles";
import { createAdventureProgress } from "../lib/adventureTypes";
import { adventureSchema } from "../lib/adventureSchema";
import {
  WAR_PRIZE,
  armyGarageList,
  buyArmyItem,
  callOutArmyRide,
  inArmyVault,
  payWarPrize,
  storeArmyRide,
} from "../lib/armyEconomy";
import { ARMY_GARAGE_SPOT, ARMY_VAULT } from "../lib/armyBase";
import { CAMO_PAINT, isCamoPaint } from "../lib/armyCamo";
import { wornPaint } from "../lib/condition";
import { PAINT_PALETTE, DEFAULT_PAINT } from "../lib/paint";
import { PAINT_COLORS } from "../lib/catalog";
import {
  GRAVITY,
  WEAPONS,
  addScorch,
  aimVelocity,
  clearWarScorches,
  impactRule,
  stepShot,
  type Shot,
} from "../lib/armyWeapons";
import {
  HITS,
  SPECIAL_HEX,
  SQUAD_NAMES,
  squadRoster,
  validSquadName,
} from "../lib/armySquad";
import {
  ROBOT_STATS,
  TOTAL_ROBOTS,
  WAVES,
  claimPrize,
  createWar,
  damageRobotsAt,
  everyoneKnockedOut,
  robotsLeft,
  stepWar,
  teamUnhurt,
  type WarState,
} from "../lib/armyWar";
import { armyRuntime, endWar, startWar } from "../lib/armySession";

function seeded(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rich = (money = 1e10) => ({
  money,
  totalEarned: 0,
  ownedVehicles: ["atv"],
  adventure: createAdventureProgress(),
});

describe("Army Sportsmanship", () => {
  it("sells every military thing, and NO other store sells any of them", () => {
    expect(MILITARY.length).toBeGreaterThanOrEqual(16);
    for (const type of MILITARY_TYPES) {
      expect(type.startsWith("army-")).toBe(true);
      expect(findArmyItem(`mil:${type}`)).toBeTruthy();
    }
    for (const store of Object.values(STORE_CATALOGS))
      for (const offer of store) {
        expect(isMilitaryType(offer.key), offer.id).toBe(false);
        expect(/army|tank|turret|missile/i.test(offer.key), offer.id).toBe(false);
      }
  });

  it("has a camo copy of every ride, boat, aircraft, trailer and farm tool in the game", () => {
    const camo = new Set(armyCatalog().filter((i) => i.camo).map((i) => i.type));
    const everything = new Set<string>([
      ...VEHICLE_IDS.filter((id) => id !== "foot"),
      // A farm store model rides on a base type, which is in the roster already.
      ...OFFERS.filter((o) => ["vehicle", "trailer", "plow"].includes(o.kind) && !o.model).map((o) => o.key),
      ...AIR_VEHICLES,
      ...WATER_VEHICLES,
      ...TRAILER_TYPES,
    ]);
    for (const type of everything) expect(camo.has(type), type).toBe(true);
    expect(camo.has("truck")).toBe(true); // the F250
    expect(new Set(camoTypes()).size).toBe(camoTypes().length);
    for (const item of armyCatalog()) expect(item.price).toBeGreaterThan(0);
    // Tanks cost a lot.
    expect(findArmyItem("mil:army-tank")!.price).toBeGreaterThanOrEqual(1_000_000);
  });

  it("finds things with the search box and the shelves", () => {
    const all = armyCatalog();
    expect(searchArmy(all, "tank").some((i) => i.type === "army-tank")).toBe(true);
    expect(searchArmy(all, "camo f250").map((i) => i.type)).toContain("truck");
    expect(searchArmy(all, "", "aircraft").every((i) => i.category === "aircraft")).toBe(true);
    expect(searchArmy(all, "zzzz")).toHaveLength(0);
  });

  it("puts a purchase in the Army Garage, in camo, with a valid save", () => {
    const p = rich();
    const r = buyArmyItem(p, "mil:army-tank");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.patch.money).toBe(1e10 - findArmyItem("mil:army-tank")!.price);
    const tank = Object.values(r.patch.adventure.fleet).find((v) => v.type === "army-tank")!;
    expect(tank.paint).toBe(CAMO_PAINT);
    expect(inArmyVault(tank)).toBe(true);
    expect(adventureSchema.safeParse(r.patch.adventure).success).toBe(true);
    // Not enough cash: no tank.
    expect(buyArmyItem(rich(10), "mil:army-tank").ok).toBe(false);
  });

  it("lists, calls out and puts away garage rides", () => {
    let p = rich();
    for (const id of ["mil:army-tank", "camo:truck", "mil:army-humvee"]) {
      const r = buyArmyItem(p, id);
      expect(r.ok).toBe(true);
      if (r.ok) p = { ...p, ...r.patch };
    }
    const list = armyGarageList(p.adventure);
    const labels = list.map((x) => x.label);
    expect(labels).toEqual(expect.arrayContaining(["Battle Tank", "Army Jeep (Humvee)"]));
    expect(labels.some((l) => /^Camo .*F-?250/.test(l))).toBe(true);
    expect(list.every((x) => x.where === "vault")).toBe(true);
    const tank = list.find((x) => x.type === "army-tank")!;
    const out = callOutArmyRide(p.adventure, tank.id);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.board).toBe(true);
    expect(out.adventure.fleet[tank.id].position.x).toBeCloseTo(ARMY_GARAGE_SPOT.x);
    // Calling the truck out sends the tank on the spot back inside.
    const truck = list.find((x) => x.type === "truck")!;
    const swap = callOutArmyRide(out.adventure, truck.id);
    expect(swap.ok).toBe(true);
    if (!swap.ok) return;
    expect(inArmyVault(swap.adventure.fleet[tank.id])).toBe(true);
    expect(swap.adventure.fleet[truck.id].position.z).toBeCloseTo(ARMY_GARAGE_SPOT.z);
    const back = storeArmyRide(swap.adventure, truck.id);
    expect(back.ok && inArmyVault(back.adventure.fleet[truck.id])).toBe(true);
  });

  it("calling out a ride takes it off any hitch (cross-review fix)", () => {
    let p = rich();
    for (const id of ["mil:army-tank", "camo:truck"]) {
      const r = buyArmyItem(p, id);
      if (r.ok) p = { ...p, ...r.patch };
    }
    const list = armyGarageList(p.adventure);
    const tank = list.find((x) => x.type === "army-tank")!,
      truck = list.find((x) => x.type === "truck")!;
    const a = structuredClone(p.adventure);
    a.fleet[truck.id].hitch = tank.id;
    const out = callOutArmyRide(a, tank.id);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.adventure.fleet[truck.id].hitch).toBeNull();
    expect(out.adventure.fleet[tank.id].hitch).toBeNull();
  });

  it("camo is a reserved paint that never fades and no palette can make", () => {
    expect(isCamoPaint(CAMO_PAINT)).toBe(true);
    expect(wornPaint(CAMO_PAINT, 1)).toBe(CAMO_PAINT);
    const palettes = [...PAINT_PALETTE.map((p) => p.hex), ...Object.values(DEFAULT_PAINT), ...PAINT_COLORS];
    expect(palettes.map((c) => c.toLowerCase())).not.toContain(CAMO_PAINT);
  });
});

describe("army weapons", () => {
  it("blows up target houses, knocks down targets, and only scorches buildings", () => {
    expect(impactRule("targetHouse")).toBe("explode");
    expect(impactRule("popupTarget")).toBe("knockdown");
    expect(impactRule("robot")).toBe("damage");
    expect(impactRule("building")).toBe("scorch");
    expect(impactRule("ground")).toBe("scorch");
    expect(impactRule("vehicle")).toBe("scorch");
  });

  it("NEVER affects people, soldiers, the dog, livestock or wildlife", () => {
    for (const who of ["person", "soldier", "dog", "livestock", "wildlife"] as const)
      expect(impactRule(who)).toBe("pass");
  });

  it("lands a tank shell where you aim", () => {
    const w = WEAPONS.cannon;
    const from = { x: 0, y: 3, z: 0 },
      target = { x: 0, y: 0, z: 400 };
    const v = aimVelocity(from, target, w);
    const s: Shot = { ...from, vx: v.x, vy: v.y, vz: v.z, life: 10, gravity: w.gravity, damage: 6, splash: 7, round: "shell", war: false };
    while (s.z < 400 && s.life > 0) stepShot(s, 1 / 240);
    expect(Math.abs(s.y)).toBeLessThan(0.5);
    expect(GRAVITY).toBeCloseTo(9.81);
  });

  it("End War wipes the war's burn marks but keeps the others", () => {
    let marks = addScorch([], { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, size: 1, war: false, age: 0 });
    marks = addScorch(marks, { x: 1, y: 0, z: 0, nx: 0, ny: 1, nz: 0, size: 1, war: true, age: 0 });
    expect(clearWarScorches(marks)).toHaveLength(1);
  });
});

describe("your squad", () => {
  it("has 49 named soldiers plus you: 50", () => {
    expect(SQUAD_NAMES).toHaveLength(49);
    expect(squadRoster()).toHaveLength(50);
  });

  it("names are unique, letters only, and never more than six letters", () => {
    expect(new Set(SQUAD_NAMES.map((n) => n.toLowerCase())).size).toBe(SQUAD_NAMES.length);
    for (const n of [...SQUAD_NAMES, "Hank"]) expect(validSquadName(n), n).toBe(true);
    expect(validSquadName("Abcdefg")).toBe(false);
  });

  it("gives five specials their glowing colors and hit counts", () => {
    const team = squadRoster();
    const specials = team.filter((m) => m.special);
    expect(specials.map((m) => m.special).sort()).toEqual(["blue", "green", "orange", "red", "yellow"]);
    expect(team[0].player && team[0].special).toBe("blue");
    expect(team[0].maxHits).toBe(3);
    for (const m of team.slice(1)) expect(m.maxHits).toBe(m.special ? 2 : 1);
    expect(HITS).toEqual({ regular: 1, special: 2, player: 3 });
    for (const c of Object.values(SPECIAL_HEX)) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe("World War III", () => {
  const ground = () => 2;

  it("starts with 50 on your team and exactly 100 robots in all", () => {
    const w = createWar(seeded(1));
    expect(w.members).toHaveLength(50);
    expect(TOTAL_ROBOTS).toBe(100);
    expect(WAVES.length).toBeGreaterThanOrEqual(4);
  });

  it("never makes more than 100 robots, and a destroyed robot never comes back", () => {
    const rng = seeded(2);
    const w = createWar(rng);
    let t = 0;
    while (w.phase === "fighting" && t < 400) {
      stepWar(w, 0.2, { x: 1528, y: 2, z: -20, armored: true }, ground, rng);
      w.events.length = 0;
      t += 0.2;
    }
    expect(w.spawned).toBeLessThanOrEqual(100);
    expect(w.robots.length).toBeLessThanOrEqual(100);
    expect(new Set(w.robots.map((r) => r.id)).size).toBe(w.robots.length);
    const dead = w.robots.filter((r) => !r.alive).length;
    expect(dead).toBe(w.destroyed);
  }, 30000);

  it("knocks a regular out with 1 hit, a special with 2, and you with 3", () => {
    const w = createWar(seeded(3));
    const hits = (id: string, n: number) => {
      for (let i = 0; i < n; i++)
        w.bolts.push({ team: "robot", fx: 0, fy: 0, fz: 0, tx: 0, ty: 0, tz: 0, t: 0.999, duration: 1, hit: true, target: id, damage: 1, heavy: true });
      stepWar(w, 0.01, { x: 0, y: 0, z: 0, armored: false }, ground, () => 0.99);
    };
    const regular = w.members.find((m) => !m.special)!;
    const special = w.members.find((m) => m.special === "red")!;
    hits(regular.id, 1);
    expect(regular.ko).toBe(true);
    hits(special.id, 1);
    expect(special.ko).toBe(false);
    hits(special.id, 1);
    expect(special.ko).toBe(true);
    hits("player", 2);
    expect(w.members[0].ko).toBe(false);
    hits("player", 1);
    expect(w.members[0].ko).toBe(true);
  });

  it("is lost only when every one of the 50 has been knocked out at least once", () => {
    const w = createWar(seeded(4));
    for (const m of w.members.slice(0, 49)) m.everKO = true;
    expect(everyoneKnockedOut(w)).toBe(false);
    expect(teamUnhurt(w)).toBe(1);
    // The last one standing gets knocked out: the robots win.
    const last = w.members[49];
    last.hitsLeft = 1;
    w.bolts.push({ team: "robot", fx: 0, fy: 0, fz: 0, tx: 0, ty: 0, tz: 0, t: 0.999, duration: 1, hit: true, target: last.id, damage: 1, heavy: true });
    stepWar(w, 0.01, { x: 0, y: 0, z: 0, armored: false }, ground, () => 0.99);
    expect(w.phase).toBe("lost");
  });

  it("is won by destroying all 100 robots, and pays $100,000,000 once", () => {
    const w: WarState = createWar(seeded(5));
    // Make every robot at once and knock them all down.
    while (w.spawned < TOTAL_ROBOTS) {
      w.waveTimer = 999;
      stepWar(w, 0.01, { x: 0, y: 0, z: 0, armored: true }, ground, seeded(9));
    }
    for (const r of w.robots) if (r.alive) damageRobotsAt(w, r.x, r.y + 1, r.z, 999, 0);
    expect(robotsLeft(w)).toBe(0);
    expect(w.phase).toBe("won");
    expect(claimPrize(w)).toBe(true);
    expect(claimPrize(w)).toBe(false);
    const paid = payWarPrize({ money: 5, totalEarned: 0, ownedVehicles: [], adventure: createAdventureProgress() });
    expect(paid.ok && paid.patch.money).toBe(5 + WAR_PRIZE);
  });

  it("robot armor: tanks take several hits", () => {
    expect(ROBOT_STATS.tank.hp / WEAPONS.cannon.damage).toBeGreaterThan(3);
    expect(ROBOT_STATS.soldier.hp).toBeGreaterThan(1);
  });

  it("End War puts everything back to normal", () => {
    startWar();
    expect(armyRuntime.war).not.toBeNull();
    armyRuntime.scorches = [
      { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, size: 1, war: true, age: 0 },
      { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, size: 1, war: false, age: 0 },
    ];
    armyRuntime.housesDown.set("target-house-1", 30);
    endWar();
    expect(armyRuntime.war).toBeNull();
    expect(armyRuntime.scorches.every((s) => !s.war)).toBe(true);
    expect(armyRuntime.housesDown.size).toBe(0);
  });

  it("a war fought with the squad alone runs to an end", () => {
    const rng = seeded(7);
    const w = createWar(rng);
    let t = 0;
    while (w.phase === "fighting" && t < 1500) {
      stepWar(w, 0.2, { x: 1528, y: 2, z: -20, armored: false }, ground, rng);
      w.events.length = 0;
      t += 0.2;
    }
    expect(w.phase).not.toBe("fighting");
  }, 20000);
});
