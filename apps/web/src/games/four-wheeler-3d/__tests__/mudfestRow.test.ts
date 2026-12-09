import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  BUCKYS_SITES,
  MUDDYS_SITE,
  atGasPump,
  buckysSiteAt,
  lotToWorld,
  onBuckysLot,
} from "../lib/buckys";
import { atFuelDepot, fuelStopAt } from "../lib/fuelStops";
import { STORE_CATALOGS, STORE_LABELS } from "../lib/catalog";
import { BUCKYS_GOODS, PUMP_ONLY } from "../lib/buckysGoods";
import { MUDDYS_GOODS, MUD_SHOP_LIFT_TRUCK, MUD_TREADS, MUD_TRUCKS } from "../lib/mudfestGoods";
import { treadFor } from "../components/models/WheelModel";
import { DESTINATIONS } from "../lib/destinations";
import {
  MUD_DEALER,
  MUD_DEALER_PICKUP,
  MUD_SHOP,
  MUDFEST_ROW_PADS,
  inMudfest,
  mudfestHillHeight,
  MUDFEST_HILL,
} from "../lib/mudfest";
import {
  PARTS,
  customShopParts,
  liftProfile,
  mudShopParts,
  partFits,
  topSpeedFactor,
  wheelScaleFor,
} from "../lib/parts";
import {
  HILL_STEEPEST,
  MUD_RATING_CAP,
  canClimbHill,
  climbsHill,
  climbSpeedFor,
  hasMudTires,
  mudRating,
} from "../lib/mudRig";
import { CLIMB_SPEED, CREST_LIFT, climbAssist, crestLimit } from "../lib/hillWinch";
import { heightAt } from "../lib/terrain";
import { displayPickupSpot } from "../lib/storeDisplays";
import { createStuck, mudPitAt, stepStuck } from "../lib/stuck";
import { MUD_PATCHES } from "../lib/activities";
import { buyOffer } from "../lib/economy";
import { createAdventureProgress } from "../lib/adventureTypes";
import { HELP_TOPICS } from "../lib/helpTopics";

const FULL_BUILD = [
  "size-66",
  "lift-monster",
  "tires-paddle",
  "lockers",
  "portal-axles",
  "low-gears",
  "snorkel",
  "skid-plate",
];

describe("gas only at the stations", () => {
  it("has exactly these stations: Bucky's, the three Minis, Hunty's and Muddy's", () => {
    expect(BUCKYS_SITES.map((s) => s.id).sort()).toEqual([
      "buckys",
      "buckys:mini-army",
      "buckys:mini-mountain",
      "buckys:mini-mudfest",
      "buckysArmy",
      "muddys",
    ]);
  });

  it("never offers a pump or a charger anywhere off a station lot", () => {
    for (let x = -1900; x <= 1900; x += 23)
      for (let z = -1900; z <= 1900; z += 23) {
        const stop = fuelStopAt(x, z);
        // Aircraft and army rides also fill up at the airport, the army base
        // and the Marina (lib/fuelStops.ts FUEL_DEPOTS); cars never do.
        if (stop === "depot") expect(atFuelDepot(x, z)).toBe(true);
        else if (stop) expect(buckysSiteAt(x, z, 1)).not.toBeNull();
      }
  });

  it("has working pumps and chargers at Muddy's", () => {
    const L = MUDDYS_SITE.layout;
    const pump = lotToWorld(L.pumpIslandX[0] + 1.6, L.pumpZ[0], MUDDYS_SITE);
    expect(atGasPump(pump.x, pump.z)).toBe(true);
    expect(fuelStopAt(pump.x, pump.z)).toBe("pump");
    const ev = lotToWorld((L.ev.minX + L.ev.maxX) / 2, (L.ev.minZ + L.ev.maxZ) / 2, MUDDYS_SITE);
    expect(fuelStopAt(ev.x, ev.z)).toBe("charger");
  });

  it("only the pumps and the fuel save ever set a ride's fuel", () => {
    const root = join(__dirname, "..");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (name === "__tests__" || name === "node_modules") continue;
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name)) files.push(p);
      }
    };
    walk(root);
    const writers = files.filter((f) => /[{,]\s*fuel:\s*(?!z\.|number|FuelKind)[^,}\n]/.test(readFileSync(f, "utf8")));
    const names = writers.map((f) => f.slice(root.length + 1)).sort();
    // The live gauge save, the pump fill, and the save-file clamp. Nothing else
    // GRANTS fuel. lib/armyEconomy.ts only copies a ride's own fuel across when
    // buying the army base turns the borrowed ride you're in into your owned
    // one (the same tank, never a fill-up); the check below keeps it that way.
    expect(names).toEqual(["components/Buckys.tsx", "lib/armyEconomy.ts", "lib/fuelSession.ts", "lib/migration.ts"]);
    const army = readFileSync(join(root, "lib/armyEconomy.ts"), "utf8").match(/\bfuel:\s*[^,}\n]+/g);
    expect(army).toEqual(["fuel: borrowed.fuel"]);
  });
});

describe("Muddy's", () => {
  it("is the mud theme with its own store, sign and GPS pin", () => {
    expect(MUDDYS_SITE.theme).toBe("mud");
    expect(MUDDYS_SITE.label).toBe("Muddy's");
    expect(STORE_LABELS.muddys).toBe("Muddy's");
    expect(DESTINATIONS.find((d) => d.id === "muddys")?.label).toBe("Muddy's");
  });

  it("sells the Bucky's travel goods plus mud souvenirs, and never gas", () => {
    const keys = STORE_CATALOGS.muddys.map((o) => o.key);
    for (const [k] of BUCKYS_GOODS) expect(keys).toContain(k);
    for (const [k] of MUDDYS_GOODS) expect(keys).toContain(k);
    for (const k of PUMP_ONLY) expect(keys).not.toContain(k);
    expect(STORE_CATALOGS.muddys.some((o) => o.kind === "vehicle")).toBe(false);
  });

  it("sits outside the park, on its own pad, clear of the shop and the dealer", () => {
    for (const c of [
      lotToWorld(-30, -24, MUDDYS_SITE),
      lotToWorld(30, 24, MUDDYS_SITE),
      lotToWorld(-30, 24, MUDDYS_SITE),
      lotToWorld(30, -24, MUDDYS_SITE),
    ])
      expect(inMudfest(c.x, c.z)).toBe(false);
    for (const p of [MUD_SHOP, MUD_DEALER]) expect(onBuckysLot(p.x, p.z, 2, MUDDYS_SITE)).toBe(false);
    for (const pad of MUDFEST_ROW_PADS) for (const m of MUD_PATCHES)
      expect(Math.hypot(m.x - pad.x, m.z - pad.z)).toBeGreaterThan(pad.half + m.radius);
  });
});

describe("Mudfest Mud Shop parts", () => {
  it("sells big tires from 33 to 66 inches, lifts to 12 inches and monster shocks", () => {
    const ids = mudShopParts("truck").map((p) => p.id);
    for (const id of ["size-33", "size-44", "size-66", "lift-2", "lift-12", "lift-monster", "snorkel", "tires-mud", "tires-paddle", "lockers", "portal-axles", "low-gears", "skid-plate", "rock-sliders", "mud-flaps", "winch-heavy", "light-bar"])
      expect(ids).toContain(id);
  });

  it("keeps the mud exclusives out of the shop in town", () => {
    expect(customShopParts("truck").some((p) => p.mud)).toBe(false);
    expect(PARTS.filter((p) => p.mud).length).toBeGreaterThan(15);
  });

  it("makes tires really bigger and rides really taller, a bit slower on the road", () => {
    let last = 1,
      lastSpeed = 1;
    for (const inches of [33, 35, 37, 40, 44, 54, 66]) {
      const ride = { parts: [`size-${inches}`] };
      expect(wheelScaleFor(ride)).toBeGreaterThan(last);
      expect(topSpeedFactor(ride)).toBeLessThan(lastSpeed);
      last = wheelScaleFor(ride);
      lastSpeed = topSpeedFactor(ride);
    }
    expect(liftProfile({ parts: ["lift-12"] }).restLength).toBeGreaterThan(liftProfile({ parts: ["lift-2"] }).restLength);
    expect(liftProfile({ parts: ["lift-monster"] }).restLength).toBeGreaterThan(liftProfile({ parts: ["lift-12"] }).restLength);
    // A truck on 66s rolls on wheels as big as the monster truck's.
    expect(0.45 * wheelScaleFor({ parts: ["size-66"] })).toBeCloseTo(0.9, 1);
  });

  it("does not sell monster truck tires to the monster truck (it has them)", () => {
    expect(partFits("monster", "size-66")).toBe(false);
  });
});

describe("Mudfest Mud Trucks", () => {
  it("is on the GPS, with the Mud Shop", () => {
    expect(DESTINATIONS.find((d) => d.id === "mudDealer")?.label).toBe("Mudfest Mud Trucks");
    expect(DESTINATIONS.find((d) => d.id === "mudShop")?.kind).toBe("garage");
  });

  it("sells the monster truck and built mud rides whose parts all fit", () => {
    const keys = MUD_TRUCKS.map(([k]) => k);
    expect(keys).toContain("monster");
    expect(keys.length).toBeGreaterThanOrEqual(6);
    for (const [, type, , price, parts] of MUD_TRUCKS) {
      for (const id of parts) expect(partFits(type, id), `${type} ${id}`).toBe(true);
      expect(price).toBeGreaterThan(20000);
    }
  });

  it("delivers a built ride with its parts already on", () => {
    const p = { money: 100000, totalEarned: 0, ownedVehicles: ["atv"], adventure: createAdventureProgress() };
    const bought = buyOffer(p, "mudDealer:mud-bogger", { x: -840, y: 0, z: -778 });
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    const fresh = Object.values(bought.patch.adventure.fleet).find((v) => !p.adventure.fleet[v.id])!;
    expect(fresh.type).toBe("truck");
    expect(fresh.parts).toContain("size-44");
    expect(bought.patch.money).toBe(100000 - 29000);
  });
});

describe("the monster truck is the best mudder", () => {
  it("is the only stock ride that can climb the Mudfest hill", () => {
    for (const type of ["atv", "utv", "truck", "tractor", "semi", "lambo", "rv"])
      expect(canClimbHill(mudRating({ type, parts: [] })), type).toBe(false);
    expect(canClimbHill(mudRating({ type: "monster", parts: [] }))).toBe(true);
  });

  it("a fully built truck gets close but cannot beat it", () => {
    const stock = mudRating({ type: "truck", parts: [] });
    const built = mudRating({ type: "truck", parts: FULL_BUILD });
    const monster = mudRating({ type: "monster", parts: [] });
    expect(built).toBeGreaterThan(stock + 0.4);
    expect(built).toBe(MUD_RATING_CAP);
    expect(built).toBeLessThan(monster);
    expect(canClimbHill(built)).toBe(false);
  });

  // Hank: "The mud tires should make it better in the mud, and you should be
  // able to go up the mud hill."
  it("lets any ride on mud tires climb the hill, slower than the monster", () => {
    const stock = { type: "truck", parts: [] as string[] };
    const mudTires = { type: "truck", parts: ["tires-mud"] };
    const monster = { type: "monster", parts: [] as string[] };
    expect(climbsHill(stock)).toBe(false);
    expect(hasMudTires(mudTires)).toBe(true);
    expect(mudRating(mudTires)).toBeGreaterThan(mudRating(stock));
    expect(climbsHill(mudTires)).toBe(true);
    expect(climbsHill(monster)).toBe(true);
    const slow = climbSpeedFor(mudRating(mudTires), CLIMB_SPEED);
    const fast = climbSpeedFor(mudRating(monster), CLIMB_SPEED);
    expect(fast).toBeCloseTo(CLIMB_SPEED);
    expect(slow).toBeLessThan(fast);
    expect(slow).toBeGreaterThan(CLIMB_SPEED * 0.5);
  });

  it("the climb model uses the hill's real steepest grade", () => {
    let steepest = 0;
    for (let d = 0; d < MUDFEST_HILL.radius; d += 0.25)
      steepest = Math.max(
        steepest,
        (mudfestHillHeight(MUDFEST_HILL.x + d, MUDFEST_HILL.z) -
          mudfestHillHeight(MUDFEST_HILL.x + d + 0.25, MUDFEST_HILL.z)) /
          0.25,
      );
    expect(HILL_STEEPEST).toBeGreaterThanOrEqual(steepest - 0.005);
    expect(HILL_STEEPEST).toBeLessThan(steepest + 0.05);
  });

  it("claws up the hill with the gas on, never when pointed downhill", () => {
    const x = MUDFEST_HILL.x + 30,
      z = MUDFEST_HILL.z;
    const up = climbAssist(x, z, { x: 0, y: 0, z: 0 }, -1, 0, 1, 1 / 60);
    expect(up.x).toBeLessThan(0); // toward the middle: uphill
    expect(up.y).toBeGreaterThan(0);
    expect(climbAssist(x, z, { x: 0, y: 0, z: 0 }, 1, 0, 1, 1 / 60)).toEqual({ x: 0, y: 0, z: 0 });
    expect(climbAssist(x, z, { x: 0, y: 0, z: 0 }, -1, 0, 0, 1 / 60)).toEqual({ x: 0, y: 0, z: 0 });
  });

  it("rolls through a deep pit, but still bogs down if it stops in the middle", () => {
    const pit = MUD_PATCHES.find((p) => p.deep)!;
    const rim = mudPitAt(pit.x + pit.radius * 0.55, pit.z)!;
    const middle = mudPitAt(pit.x, pit.z)!;
    const roll = (rating: number, at: typeof rim, speed: number, seconds: number) => {
      let s = createStuck(3500);
      for (let t = 0; t < seconds; t += 1 / 60) s = stepStuck(s, { dt: 1 / 60, pit: at, speed, rating });
      return s.stuck;
    };
    const monster = mudRating({ type: "monster", parts: [] }),
      truck = mudRating({ type: "truck", parts: [] });
    // Crawling at 1.5 m/s through the deep part: the truck bogs, the monster keeps going.
    expect(roll(truck, rim, 1.5, 3)).toBe(true);
    expect(roll(monster, rim, 1.5, 3)).toBe(false);
    // Stopped dead in the middle: even the monster gets stuck.
    expect(roll(monster, middle, 0, 3)).toBe(true);
  });
});

describe("help", () => {
  it("explains Muddy's, the Mud Shop and Mud Trucks", () => {
    const ids = HELP_TOPICS.map((t) => t.id);
    for (const id of ["muddys", "mud-shop", "mud-trucks"]) expect(ids).toContain(id);
    for (const t of HELP_TOPICS.filter((t) => ["muddys", "mud-shop", "mud-trucks"].includes(t.id)))
      expect(JSON.stringify(t)).not.toMatch(/—/);
  });
});

describe("Mud Trucks lot is level and flush", () => {
  const pad = heightAt(MUD_DEALER.x, MUD_DEALER.z);
  it("sits at the height of the ground out front, with no drop at the west edge", () => {
    let lo = 1e9,
      hi = -1e9;
    for (let x = MUD_DEALER.x - 70; x <= MUD_DEALER.x - 20; x += 2) {
      const h = heightAt(x, MUD_DEALER.z);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    expect(hi - lo).toBeLessThan(1);
    // The whole lot is flat.
    for (let a = -24; a <= 24; a += 6)
      for (let b = -24; b <= 24; b += 6)
        expect(Math.abs(heightAt(MUD_DEALER.x + a, MUD_DEALER.z + b) - pad)).toBeLessThan(0.05);
  });

  it("hands a bought ride over on level, open ground and it stays put", () => {
    const spot = displayPickupSpot("mudDealer")!;
    expect(spot.x).toBe(MUD_DEALER_PICKUP.x);
    for (let n = 0; n < 5; n++) {
      const adventure = createAdventureProgress();
      adventure.nextId = n;
      const p = { money: 100000, totalEarned: 0, ownedVehicles: ["atv"], adventure };
      const bought = buyOffer(p, "mudDealer:mega-mud-truck", spot);
      expect(bought.ok).toBe(true);
      if (!bought.ok) continue;
      const v = Object.values(bought.patch.adventure.fleet).find((r) => !adventure.fleet[r.id])!;
      const g = heightAt(v.position.x, v.position.z);
      expect(Math.abs(g - pad)).toBeLessThan(0.05);
      expect(Math.abs(v.position.y - g)).toBeLessThan(0.05);
      // Less than 3 degrees of slope under it, any direction.
      for (const [dx, dz] of [[3, 0], [0, 3], [-3, 0], [0, -3]]) {
        const slope = Math.abs(heightAt(v.position.x + dx, v.position.z + dz) - g) / 3;
        expect((Math.atan(slope) * 180) / Math.PI).toBeLessThan(3);
      }
      // Clear of the show rides (local rows at z 6 and -7), the office and the sign.
      const lx = v.position.z - MUD_DEALER.z,
        lz = MUD_DEALER.x - v.position.x;
      expect(lz).toBeGreaterThan(9.5);
      expect(lz).toBeLessThan(23);
      expect(Math.abs(lx) > 5 || lz < 15).toBe(true);
    }
  });
});

describe("cresting the hill", () => {
  it("lets go of the climb's upward speed on the flat top", () => {
    expect(crestLimit(MUDFEST_HILL.x + 2, MUDFEST_HILL.z, { x: -4, z: 0 })).toBeCloseTo(CREST_LIFT, 3);
  });

  it("never slows the climb up the face, but caps the rise at the lip", () => {
    // Mid-face, driving up at 4 m/s: the cap is above the climb rate.
    const mid = { x: MUDFEST_HILL.x + 30, z: MUDFEST_HILL.z };
    const grade =
      (heightAt(mid.x - 1, mid.z) - heightAt(mid.x + 1, mid.z)) / 2;
    expect(crestLimit(mid.x, mid.z, { x: -4, z: 0 })).toBeGreaterThanOrEqual(grade * 4 * 0.8);
    // At the lip, still carrying the climb's upward speed (grade x speed),
    // the cap pulls it down to almost nothing: no launch off the edge.
    const lip = { x: MUDFEST_HILL.x + MUDFEST_HILL.top + 0.5, z: MUDFEST_HILL.z };
    expect(crestLimit(lip.x, lip.z, { x: -4, z: 0 })).toBeLessThan(0.6);
    expect(crestLimit(lip.x, lip.z, { x: -4, z: 0 })).toBeLessThan(grade * 4 * 0.3);
  });
});

// Hank: "for the Mudfest, make sure that every single car has mud wheels."
describe("every ride at Mudfest has mud wheels", () => {
  const placed: [string, string, readonly string[]][] = [
    ...MUD_TRUCKS.map(([key, type, , , parts]) => [key, type, parts] as [string, string, readonly string[]]),
    ["shop lift truck", MUD_SHOP_LIFT_TRUCK.type, MUD_SHOP_LIFT_TRUCK.parts],
  ];

  it.each(placed)("%s wears mud or paddle tires with a chunky tread", (_key, type, parts) => {
    expect(parts.some((p) => (MUD_TREADS as readonly string[]).includes(p))).toBe(true);
    expect(["mud", "paddle"]).toContain(treadFor(type, parts));
  });

  it("the Mud Trucks lot and the Mud Shop draw rides from those lists, never a hand-typed one", () => {
    const row = readFileSync(join(__dirname, "../components/MudfestRow.tsx"), "utf8");
    expect(row).toContain("MUD_TRUCKS.map");
    expect(row).toContain("MUD_SHOP_LIFT_TRUCK.parts");
    expect(row.match(/<ShowRide\b/g)?.length).toBe(2); // the lot and the lift
  });

  it("a ride bought at Mud Trucks comes with its mud tires fitted", () => {
    for (const [key, type] of MUD_TRUCKS) {
      const adventure = createAdventureProgress();
      const p = { money: 100000, totalEarned: 0, ownedVehicles: ["atv"], adventure };
      const bought = buyOffer(p, `mudDealer:${key}`, displayPickupSpot("mudDealer")!);
      expect(bought.ok).toBe(true);
      if (!bought.ok) continue;
      const v = Object.values(bought.patch.adventure.fleet).find((r) => !adventure.fleet[r.id])!;
      expect(v.type).toBe(type);
      expect(["mud", "paddle"]).toContain(treadFor(v.type, v.parts ?? []));
    }
  });
});
