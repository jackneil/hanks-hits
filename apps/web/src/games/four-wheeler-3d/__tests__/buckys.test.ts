import { describe, expect, it } from "vitest";
import { clearBottom } from "../components/ui/Crosshair";
import { contextAction } from "../lib/carry";
import {
  brandFor,
  brandName,
  isElectric,
  isPedal,
  LAND_BRANDS,
  TRANSPORT_BRANDS,
} from "../lib/brands";
import { VEHICLE_IDS, VEHICLE_TUNING } from "../lib/vehicles";
import {
  AIR_VEHICLES,
  AMAZON_STORES,
  BIKES,
  OFFERS,
  STORE_CATALOGS,
  STORE_LABELS,
  WATER_VEHICLES,
} from "../lib/catalog";
import { STORE_DISPLAYS } from "../lib/storeDisplays";
import { rideLabel } from "../lib/rideNames";
import { DEFAULT_PAINT } from "../lib/paint";
import { ARMY_BUCKYS, buildingAt, insideArmyBase } from "../lib/armyBase";
import { BUCKYS_GOODS, PUMP_ONLY, PX_GOODS } from "../lib/buckysGoods";
import {
  ARMY_BUCKYS_SITE,
  atCharger,
  atGasPump,
  BUCKYS_SITE,
  BUCKYS_SITES,
  buckysSiteAt,
  storeWorld,
  BUCKYS_GROUND,
  BUCKYS_HALF,
  BUCKYS_STORE,
  BUCKYS_YAW,
  buckysCorners,
  CHARGERS,
  chargerBayAt,
  GAS_CANOPY,
  lotToWorld,
  onBuckysLot,
  PUMP_ISLAND_X,
  worldToLot,
} from "../lib/buckys";
import { heightAt, isRoad } from "../lib/terrain";
import { MUD_PATCHES, YARD_PROPS } from "../lib/activities";
import { FIELDS } from "../lib/fields";
import {
  CABINS,
  hubBounds,
  LAKE,
  LANDMARKS,
  LAND_PLOTS,
  RUNWAY,
  TREESTANDS,
} from "../lib/landmarks";
import {
  drainFuel,
  drainRate,
  ELECTRIC_DRAIN,
  EMPTY_CRAWL_MS,
  fillPrice,
  fillStep,
  FILL_SECONDS,
  fuelBlocker,
  fuelKindFor,
  fuelLevel,
  fuelSpeedFactor,
  LOW_FUEL_WARNING,
} from "../lib/fuel";
import { lowFuelAlarm } from "../lib/fuelSession";
import { fuelInteraction } from "../lib/fuelStops";
import { fleetVehicleSchema, adventureSchema } from "../lib/adventureSchema";
import { migrateAdventure } from "../lib/migration";
import { createAdventureProgress } from "../lib/adventureTypes";
import { CONCEPT_SCALE, CONCEPT_WHEELS } from "../components/models/conceptCar";
import { DESTINATIONS } from "../lib/destinations";
import { HUB_BUILDINGS } from "../components/Buildings";
import { electricTargets, engineTargets } from "../lib/engineAudio";
import { askHelp } from "../lib/helpTopics";

const LAND_RIDES = VEHICLE_IDS.filter((id) => id !== "foot");

describe("real brands on every ride", () => {
  it("names every drivable land ride with a real make and model", () => {
    for (const id of LAND_RIDES) {
      const brand = LAND_BRANDS[id];
      expect(brand, id).toBeDefined();
      expect(brand.name.startsWith(brand.make)).toBe(true);
      expect(VEHICLE_TUNING[id].label).toBe(brand.name);
    }
    expect(brandName("truck")).toBe("Ford F-250 Super Duty");
    expect(brandName("tesla")).toBe("Tesla Roadster");
  });

  it("names every boat and aircraft too", () => {
    for (const id of [...WATER_VEHICLES, ...AIR_VEHICLES])
      expect(TRANSPORT_BRANDS[id]?.name, id).toBeTruthy();
  });

  it("puts a badge on the front of every car, truck and machine", () => {
    for (const id of LAND_RIDES) {
      const brand = LAND_BRANDS[id];
      const twoWheel = id === "moto" || id === "bike" || BIKES.some((b) => b[0] === id);
      if (twoWheel) expect(brand.sides?.length, id).toBeGreaterThan(0);
      else expect(brand.front, id).toBeDefined();
    }
    // The F-250 wears its blue Ford oval and F-250 / SUPER DUTY nameplates.
    const f250 = LAND_BRANDS.truck;
    expect(f250.front?.art).toMatchObject({ shape: "oval", text: "Ford" });
    expect(f250.sides?.map((s) => ("text" in s.art ? s.art.text : ""))).toEqual(["F-250", "SUPER DUTY"]);
  });

  it("shows the full name at the dealership, in the Ride panel and on display tags", () => {
    for (const o of OFFERS.filter((o) => o.kind === "vehicle")) {
      const name = brandFor(o.key)?.name;
      if (name) expect(o.label).toBe(name);
    }
    expect(rideLabel("truck")).toBe("Ford F-250 Super Duty");
    expect(rideLabel("lambo")).toBe("Lamborghini Huracan");
    expect(STORE_DISPLAYS.find((d) => d.id === "dealership-truck")?.tag?.label).toBe("FORD F-250");
  });

  it("answers a brand question in Help", () => {
    expect(askHelp("what brand is my truck").best?.id).toBe("brands");
  });
});

describe("the Tesla", () => {
  it("is sold at the dealership and stands where the red desk car stood", () => {
    expect(STORE_CATALOGS.dealership.some((o) => o.key === "tesla" && o.price === 150000)).toBe(true);
    const spot = STORE_DISPLAYS.find((d) => d.id === "dealership-tesla");
    expect(spot?.item).toEqual({ kind: "vehicle", type: "tesla" });
    expect(spot?.inside).toBe(true);
    // Same place the showroom car used to be drawn: beside the sales desk.
    expect(spot?.offset).toEqual({ x: 3.8, z: -0.5 });
  });

  it("uses the showroom car's own wheels and paint, measured off the model", () => {
    const t = VEHICLE_TUNING.tesla;
    expect(t.wheelRadius).toBeCloseTo(CONCEPT_WHEELS.radius * CONCEPT_SCALE, 2);
    expect(t.wheelPositions[0][0]).toBeCloseTo(CONCEPT_WHEELS.halfTrack * CONCEPT_SCALE, 2);
    expect(DEFAULT_PAINT.tesla).toBe("#d40000");
  });

  it("is electric: it charges and hums (launch times: teslaRoadster.test.ts)", () => {
    expect(isElectric("tesla")).toBe(true);
    expect(fuelKindFor("tesla")).toBe("electric");
    for (const id of ["ebike", "emtb", "supere"]) expect(isElectric(id)).toBe(true);
    const slow = electricTargets(0.1, 0.2),
      fast = electricTargets(0.9, 0.2);
    expect(fast.frequency).toBeGreaterThan(slow.frequency);
    // Much quieter than the gas engine at the same speed.
    expect(fast.volume).toBeLessThan(engineTargets(0.9, 0.2).volume);
  });
});

describe("Bucky's placement", () => {
  const samples = () => {
    const out: { x: number; z: number }[] = [];
    for (let x = -BUCKYS_HALF.x; x <= BUCKYS_HALF.x; x += 2)
      // The last 2 m of the front apron meets the road edge on purpose.
      for (let z = -BUCKYS_HALF.z; z <= BUCKYS_HALF.z - 2; z += 2) out.push(lotToWorld(x, z));
    return out;
  };

  it("turns lot meters into world meters and back", () => {
    const p = lotToWorld(12, -7);
    const back = worldToLot(p.x, p.z);
    expect(back.x).toBeCloseTo(12, 6);
    expect(back.z).toBeCloseTo(-7, 6);
    // The front of the lot faces the road it sits beside.
    const front = lotToWorld(0, BUCKYS_HALF.z + 6);
    expect(isRoad(front.x, front.z)).toBe(true);
    expect(Number.isFinite(BUCKYS_YAW)).toBe(true);
  });

  it("sits on flat ground at the lot height", () => {
    for (const p of samples()) expect(heightAt(p.x, p.z)).toBeCloseTo(BUCKYS_GROUND, 3);
  });

  it("is off every road, field, mud pit, the hub, the lake and the runway", () => {
    for (const p of samples()) {
      expect(isRoad(p.x, p.z)).toBe(false);
      for (const f of FIELDS)
        expect(p.x > f.rect.minX - 4 && p.x < f.rect.maxX + 4 && p.z > f.rect.minZ - 4 && p.z < f.rect.maxZ + 4).toBe(false);
      for (const m of MUD_PATCHES) expect(Math.hypot(p.x - m.x, p.z - m.z)).toBeGreaterThan(m.radius + 10);
      expect(p.x >= hubBounds.minX && p.x <= hubBounds.maxX && p.z >= hubBounds.minZ && p.z <= hubBounds.maxZ).toBe(false);
      expect(Math.hypot(p.x - LAKE.x, p.z - LAKE.z)).toBeGreaterThan(LAKE.r + 40);
      expect(Math.abs(p.z - RUNWAY.z) < RUNWAY.width + 6 && Math.abs(p.x - RUNWAY.x) < RUNWAY.length / 2 + 6).toBe(false);
    }
  }, 30_000);

  it("leaves every landmark, plot, cabin, treestand and yard toy alone", () => {
    const spots = [
      ...Object.values(LANDMARKS).filter((l) => l !== LANDMARKS.buckys),
      ...LAND_PLOTS,
      ...CABINS,
      ...TREESTANDS,
      ...YARD_PROPS.map((y) => ({ x: y.x, z: y.z })),
    ];
    for (const s of spots) expect(onBuckysLot(s.x, s.z, 15), JSON.stringify(s)).toBe(false);
    for (const c of buckysCorners()) expect(Number.isFinite(c.x + c.z)).toBe(true);
  });

  it("is its own huge store, not a hub shop, with a checkout in the middle", () => {
    expect(STORE_LABELS.buckys).toBe("Bucky's");
    expect(HUB_BUILDINGS.some((b) => b.id === "buckys")).toBe(false);
    const dest = DESTINATIONS.find((d) => d.id === "buckys");
    expect(dest?.kind).toBe("shop");
    expect(worldToLot(dest!.x, dest!.z).z).toBeCloseTo(BUCKYS_STORE.z, 6);
    expect(BUCKYS_STORE.width * BUCKYS_STORE.depth).toBeGreaterThan(4 * 15 * 10);
  });

  it("has gas on one side and EV chargers on the other", () => {
    const pump = lotToWorld(PUMP_ISLAND_X[1] + 1.9, 0);
    expect(atGasPump(pump.x, pump.z)).toBe(true);
    expect(atCharger(pump.x, pump.z)).toBe(false);
    expect(PUMP_ISLAND_X.every((x) => x < 0)).toBe(true);
    expect(CHARGERS.length).toBeGreaterThanOrEqual(12);
    for (const c of CHARGERS) {
      expect(c.x).toBeGreaterThan(0);
      const bay = lotToWorld(c.x, c.z + c.facing * 3);
      expect(chargerBayAt(bay.x, bay.z)).toBeGreaterThanOrEqual(0);
      expect(atCharger(bay.x, bay.z)).toBe(true);
    }
    expect(GAS_CANOPY.maxX).toBeLessThan(-BUCKYS_STORE.width / 2 + 0.01);
  });
});

describe("gas and charge (Hank's rules)", () => {
  it("knows what every ride runs on", () => {
    expect(fuelKindFor("truck")).toBe("gas");
    expect(fuelKindFor("combine")).toBe("gas");
    expect(fuelKindFor("mtb")).toBe("none");
    expect(isPedal("bmx")).toBe(true);
    expect(fuelKindFor("boat")).toBe("none");
  });

  it("drains faster the faster you go", () => {
    const top = VEHICLE_TUNING.truck.maxSpeed;
    const after = (fraction: number) => {
      let level = 100;
      for (let t = 0; t < 120; t++) level = drainFuel(level, 1, top * fraction, top, "gas");
      return 100 - level;
    };
    expect(after(1)).toBeGreaterThan(after(0.5) * 2);
    expect(after(0.5)).toBeGreaterThan(after(0.15) * 2);
    // Idling only sips.
    expect(after(0)).toBeGreaterThan(0);
    expect(after(0)).toBeLessThan(after(0.15));
    // Pedal bikes use nothing.
    expect(drainFuel(50, 60, 10, 20, "none")).toBe(50);
  });

  it("lasts about 25-30 minutes of normal driving, and much less flat out", () => {
    const minutes = (fraction: number, kind: "gas" | "electric") =>
      100 / drainRate(fraction * 20, 20, kind) / 60;
    expect(minutes(0.5, "gas")).toBeGreaterThanOrEqual(25);
    expect(minutes(0.5, "gas")).toBeLessThanOrEqual(30);
    expect(minutes(1, "gas")).toBeLessThan(minutes(0.5, "gas") / 2);
  });

  it("runs out of battery slower than gas", () => {
    expect(drainRate(10, 20, "electric")).toBeCloseTo(drainRate(10, 20, "gas") * ELECTRIC_DRAIN, 9);
    expect(ELECTRIC_DRAIN).toBeLessThan(1);
  });

  it("warns 'Quick, go to Bucky's!' once each time it drops to 10%", () => {
    expect(LOW_FUEL_WARNING).toBe("Quick, go to Bucky's!");
    let armed = true,
      fired = 0;
    for (const level of [30, 12, 10.5, 10, 9, 8, 5, 2, 0, 0]) {
      const a = lowFuelAlarm(level, armed);
      armed = a.armed;
      if (a.fire) fired++;
    }
    expect(fired).toBe(1);
    // A fill-up re-arms it.
    for (const level of [100, 50, 9.9]) {
      const a = lowFuelAlarm(level, armed);
      armed = a.armed;
      if (a.fire) fired++;
    }
    expect(fired).toBe(2);
  });

  it("never strands a kid: empty still crawls at 8 mph", () => {
    expect(fuelSpeedFactor(0, 40) * 40).toBeCloseTo(EMPTY_CRAWL_MS, 6);
    expect(EMPTY_CRAWL_MS * 2.237).toBeCloseTo(8, 6);
    expect(fuelSpeedFactor(1, 40)).toBe(1);
  });

  it("costs $200 for gas and $300 to charge, and fills to full in a few seconds", () => {
    expect(fillPrice("truck")).toBe(200);
    expect(fillPrice("semi")).toBe(200);
    expect(fillPrice("tesla")).toBe(300);
    let level = 0;
    for (let t = 0; t < FILL_SECONDS; t += 0.5) level = fillStep(level, 0.5);
    expect(level).toBe(100);
  });

  it("only fuels when you are out of the car, at the right kind of stop, with the money", () => {
    expect(fuelBlocker("vehicle", "truck", "pump", 20, 1000)).toMatch(/hop out/i);
    expect(fuelBlocker("foot", "truck", "pump", 20, 1000)).toBeNull();
    expect(fuelBlocker("foot", "tesla", "charger", 20, 1000)).toBeNull();
    expect(fuelBlocker("foot", "tesla", "pump", 20, 1000)).toMatch(/electric/i);
    expect(fuelBlocker("foot", "truck", "charger", 20, 1000)).toMatch(/gas/i);
    expect(fuelBlocker("foot", "truck", "pump", 20, 150)).toMatch(/\$200/);
    expect(fuelBlocker("foot", "tesla", "charger", 20, 250)).toMatch(/\$300/);
    expect(fuelBlocker("foot", "truck", "pump", 100, 1000)).toMatch(/full/i);
  });

  it("shows the Fuel button on foot beside a ride parked at a pump, never from the driver's seat", () => {
    const a = createAdventureProgress();
    const [id] = Object.keys(a.fleet).filter((k) => a.fleet[k].type === "truck");
    const spot = lotToWorld(PUMP_ISLAND_X[1] + 1.9, 0);
    a.fleet[id] = { ...a.fleet[id], position: { x: spot.x, y: 1.3, z: spot.z }, fuel: 8 };
    const me = lotToWorld(PUMP_ISLAND_X[1] + 0.9, 3);
    const onFoot = fuelInteraction(a, "foot", me);
    expect(onFoot?.label).toMatch(/Fuel/);
    expect(onFoot?.id).toBe(`pump:${id}`);
    a.activeVehicleId = id;
    expect(fuelInteraction(a, "vehicle", spot)).toBeNull();
    // Far from Bucky's: nothing.
    expect(fuelInteraction(a, "foot", { x: 0, z: 600 })).toBeNull();
  });
});

describe("the fuel save field", () => {
  const ride = () => createAdventureProgress().fleet[Object.keys(createAdventureProgress().fleet)[0]];

  it("reads an old save with no fuel as a full tank", () => {
    const v = ride();
    expect(v.fuel).toBeUndefined();
    expect(fleetVehicleSchema.safeParse(v).success).toBe(true);
    expect(fuelLevel(v)).toBe(100);
  });

  it("keeps a saved level and rejects a made-up one", () => {
    expect(fleetVehicleSchema.safeParse({ ...ride(), fuel: 42.5 }).success).toBe(true);
    expect(fleetVehicleSchema.safeParse({ ...ride(), fuel: 150 }).success).toBe(false);
    expect(fleetVehicleSchema.safeParse({ ...ride(), fuel: -1 }).success).toBe(false);
  });

  it("migrates old and new saves, and repairs a broken gauge without losing the ride", () => {
    const a = createAdventureProgress();
    const [id] = Object.keys(a.fleet);
    expect(adventureSchema.safeParse(a).success).toBe(true);
    const withFuel = structuredClone(a);
    withFuel.fleet[id].fuel = 37;
    expect(migrateAdventure(withFuel).fleet[id].fuel).toBe(37);
    const broken = structuredClone(a) as unknown as { fleet: Record<string, Record<string, unknown>> };
    broken.fleet[id].fuel = 999;
    expect(migrateAdventure(broken).fleet[id].fuel).toBe(100);
    broken.fleet[id].fuel = "lots";
    const fixed = migrateAdventure(broken).fleet[id];
    expect(fixed).toBeDefined();
    expect(fuelLevel(fixed)).toBe(100);
  });
});

describe("Bucky's on Amazon", () => {
  it("is a phone department with Bucky's goods", () => {
    expect(AMAZON_STORES).toContain("buckys");
    const keys = STORE_CATALOGS.buckys.map((o) => o.key);
    for (const [key] of BUCKYS_GOODS) expect(keys).toContain(key);
    // The Anything Store kind of goods too.
    expect(keys).toEqual(expect.arrayContaining(["rod", "corn", "chainsaw", "feeder"]));
  });

  it("never sells gas or electricity, and no rides", () => {
    for (const o of STORE_CATALOGS.buckys) {
      expect(o.kind).not.toBe("vehicle");
      const words = `${o.key} ${o.label}`.toLowerCase();
      for (const banned of PUMP_ONLY) expect(words.split(/[^a-z]+/)).not.toContain(banned);
    }
    for (const [, , price] of BUCKYS_GOODS) {
      expect(price).toBeGreaterThan(0);
      expect(price).toBeLessThan(100);
    }
  });

  it("answers a gas question in Help", () => {
    expect(askHelp("where do i get gas").best?.id).toBe("buckys");
    expect(askHelp("how do i charge my tesla").best?.id).toBe("buckys");
  });
});

describe("Hunty's, the army base station (Hank: everything there is like camo)", () => {
  const site = ARMY_BUCKYS_SITE;
  it("is a second Bucky's with the army theme, on the lot the army base reserved", () => {
    expect(BUCKYS_SITES).toContain(site);
    expect(site.theme).toBe("army");
    expect(site.storeId).not.toBe(BUCKYS_SITE.storeId);
    expect({ x: site.x, z: site.z }).toEqual({ x: ARMY_BUCKYS.x, z: ARMY_BUCKYS.z });
    expect(site.layout.half).toEqual({ x: ARMY_BUCKYS.halfX, z: ARMY_BUCKYS.halfZ });
    // Every corner is inside the base fence.
    for (const c of buckysCorners(0, site)) expect(insideArmyBase(c.x, c.z)).toBe(true);
    expect(LANDMARKS.buckysArmy).toEqual(storeWorld(site));
  });

  it("fits its store, canopy, chargers and sign on its own small lot", () => {
    const L = site.layout,
      h = L.half;
    const inLot = (x: number, z: number) => Math.abs(x) <= h.x && Math.abs(z) <= h.z;
    expect(inLot(L.gas.minX, L.gas.minZ) && inLot(L.gas.maxX, L.gas.maxZ)).toBe(true);
    expect(inLot(L.ev.minX, L.ev.minZ) && inLot(L.ev.maxX, L.ev.maxZ)).toBe(true);
    expect(L.store.width / 2 < Math.min(-L.gas.maxX, L.ev.minX)).toBe(true);
    for (const c of L.chargers) expect(inLot(c.x, c.z)).toBe(true);
    expect(inLot(L.sign.x, L.sign.z)).toBe(true);
    // It misses every army building.
    for (let lx = -h.x; lx <= h.x; lx += 3)
      for (let lz = -h.z; lz <= h.z; lz += 3) {
        const p = lotToWorld(lx, lz, site);
        expect(buildingAt(p.x, p.z)).toBeNull();
      }
  });

  it("fuels for $200 and charges for $300, the same as the road Bucky's", () => {
    const a = createAdventureProgress();
    const [id] = Object.keys(a.fleet).filter((k) => a.fleet[k].type === "truck");
    const L = site.layout;
    const spot = lotToWorld(L.pumpIslandX[0] + 1.9, 5, site);
    a.fleet[id] = { ...a.fleet[id], position: { x: spot.x, y: 0, z: spot.z }, fuel: 8 };
    const me = lotToWorld(L.pumpIslandX[0] + 0.9, 7, site);
    expect(atGasPump(spot.x, spot.z)).toBe(true);
    expect(fuelInteraction(a, "foot", me)?.label).toBe("⛽ Fuel ($200)");
    const bay = lotToWorld(L.chargers[0].x, L.chargers[0].z + 3.2, site);
    expect(atCharger(bay.x, bay.z)).toBe(true);
    expect(chargerBayAt(bay.x, bay.z)).toBe(0);
    expect(buckysSiteAt(bay.x, bay.z)).toBe(site);
  });

  it("has its own shelves: the Bucky's goods plus PX gear, and still no gas", () => {
    const shelf = STORE_CATALOGS.buckysArmy;
    expect(STORE_LABELS.buckysArmy).toBe("Hunty's");
    for (const [key] of PX_GOODS) expect(shelf.some((o) => o.key === key)).toBe(true);
    for (const [key] of BUCKYS_GOODS) expect(shelf.some((o) => o.key === key)).toBe(true);
    expect(shelf.map((o) => o.label.toLowerCase()).join(" ")).toMatch(/mre/);
    for (const o of shelf) {
      expect(o.storeId).toBe("buckysArmy");
      expect(o.kind).not.toBe("vehicle");
      for (const word of PUMP_ONLY) expect(o.key.toLowerCase()).not.toBe(word);
    }
    // Offer ids stay unique across both Bucky's.
    expect(new Set(OFFERS.map((o) => o.id)).size).toBe(OFFERS.length);
  });
});

describe("the carry button never covers the bottom row", () => {
  const layer = { bottom: 800, height: 800 };
  const me = { left: 560, right: 720 };
  it("sits above an E row or hint that is under it, and keeps its floor otherwise", () => {
    expect(clearBottom(layer, me, [], 136)).toBe(136);
    // A hint bubble at y 680 to 710, right under the button.
    expect(clearBottom(layer, me, [{ top: 680, bottom: 710, left: 500, right: 780 }], 136)).toBe(136);
    expect(clearBottom(layer, me, [{ top: 640, bottom: 676, left: 500, right: 780 }], 136)).toBe(170);
    // Off to the side, or up top: ignored.
    expect(clearBottom(layer, me, [{ top: 600, bottom: 640, left: 900, right: 1000 }], 136)).toBe(136);
    expect(clearBottom(layer, me, [{ top: 272, bottom: 320, left: 500, right: 780 }], 136)).toBe(136);
  });
  it("names a parked ride properly and says Try to lift", () => {
    const a = contextAction({ kind: "heavy", name: "Ford F-250 Super Duty", kg: 3400, body: 1, vehicleId: "t" }, null);
    expect(a?.label).toBe("Try to lift Ford F-250 Super Duty");
    expect(a?.emoji).toBe("💪");
  });
});
