import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createAdventureProgress } from "../lib/adventureTypes";
import { adventureSchema } from "../lib/adventureSchema";
import { PROGRESS_SCHEMAS } from "@/lib/progress-schemas";
import { sellVehicle, type EconomyProgress } from "../lib/economy";
import { STORE_CATALOGS, STORE_LABELS, isLandVehicle, isTrailer } from "../lib/catalog";
import { DESTINATIONS } from "../lib/destinations";
import { askHelp } from "../lib/helpTopics";
import { toggleHitch, trailerLength } from "../lib/activities";
import { tuningFor, VEHICLE_IDS } from "../lib/vehicles";
import { heightAt, isRoad } from "../lib/terrain";
import { MUD_PATCHES } from "../lib/activities";
import { inMudfest, MUDFEST_BLEACHERS, MUDFEST_PADS } from "../lib/mudfest";
import { inSwamp } from "../lib/swamp";
import {
  RENT_DAYS,
  RV_CAMPSITES,
  RV_LINEUP,
  RV_OVERFLOW,
  RV_TENT_SHOW,
  RV_TOWN_AREA,
  RV_TOWN_ITEMS,
  RV_TOWN_OFFICE,
  RV_TOWN_TYPES,
  RV_TRAILER_SPECS,
  TENT_TYPES,
  hasRvRoom,
  isTent,
  rentPerDay,
  rentTotal,
  rvRoomKind,
} from "../lib/rvTownData";
import {
  buyAtRvTown,
  dueRentals,
  extendRental,
  freeCampsite,
  planRentalReturn,
  rentAtRvTown,
  rentalsEndingSoon,
  returnRental,
} from "../lib/rvTown";
import { MeterKit, wheelsOf } from "../components/models/carBodies";
import { buildClassABody, buildClassBBody, RV_TRAILER_BUILDERS } from "../components/models/rvBodies";
import type { Buckets } from "../components/models/vehicleParts";

const offer = (key: string) => STORE_CATALOGS.rvTown.find((o) => o.key === key)!;
function wallet(money = 1_000_000): EconomyProgress {
  return { money, totalEarned: 0, ownedVehicles: ["atv"], adventure: createAdventureProgress() };
}
/** Apply a successful transaction's patch, like lib/transactions.ts does. */
function apply(p: EconomyProgress, r: ReturnType<typeof buyAtRvTown>): EconomyProgress {
  if (!r.ok) throw new Error(r.message);
  return { ...p, ...r.patch };
}
const newest = (before: EconomyProgress, after: EconomyProgress) =>
  Object.values(after.adventure.fleet).find((v) => !before.adventure.fleet[v.id])!;

describe("RV Town: the store", () => {
  it("is called RV Town, is on the GPS, and Help knows it", () => {
    expect(STORE_LABELS.rvTown).toBe("RV Town");
    expect(DESTINATIONS.find((d) => d.id === "rvTown")?.label).toBe("RV Town");
    expect(askHelp("rv town").best?.id).toBe("rv-town");
    expect(askHelp("rent rv").best?.id).toBe("rv-town");
    expect(askHelp("rv").best?.id).toBe("rv-town");
  });

  it("sells a bunch of RVs, campers and tents", () => {
    const keys = STORE_CATALOGS.rvTown.map((o) => o.key);
    for (const k of ["classa", "rv", "classb", "fifthwheel", "toyhauler", "silverstream", "popup", "teardrop", "tentroof", "tentdome", "tentcabin", "tentfamily"])
      expect(keys).toContain(k);
    // Every one has its own price.
    expect(new Set(STORE_CATALOGS.rvTown.map((o) => o.price)).size).toBe(STORE_CATALOGS.rvTown.length);
  });

  it("stands on its own clear ground at Mudfest, by the campground", () => {
    const camp = MUDFEST_PADS.campground;
    for (let x = RV_TOWN_AREA.minX; x <= RV_TOWN_AREA.maxX; x += 2)
      for (let z = RV_TOWN_AREA.minZ; z <= RV_TOWN_AREA.maxZ; z += 2) {
        expect(inMudfest(x, z)).toBe(true);
        expect(isRoad(x, z), `road ${x},${z}`).toBe(false);
        expect(inSwamp(x, z)).toBe(false);
        for (const m of MUD_PATCHES) expect(Math.hypot(x - m.x, z - m.z), `mud ${m.x},${m.z}`).toBeGreaterThan(m.radius);
        expect(Math.max(Math.abs(x - camp.x), Math.abs(z - camp.z))).toBeGreaterThan(camp.half + camp.skirt);
        expect(Math.hypot(x - MUDFEST_BLEACHERS.x, z - MUDFEST_BLEACHERS.z)).toBeGreaterThan(10);
      }
    // Near the campground (Hank: "at the RV campsite").
    expect(Math.hypot(RV_TOWN_OFFICE.x - camp.x, RV_TOWN_OFFICE.z - camp.z)).toBeLessThan(100);
    // The ground is flat enough to park on.
    for (const s of [...RV_CAMPSITES, ...RV_LINEUP]) expect(Math.abs(heightAt(s.x, s.z + 5) - heightAt(s.x, s.z - 5))).toBeLessThan(0.4);
  });

  it("keeps the lineup, the tents on show and the campsites from overlapping", () => {
    const boxes = [...RV_LINEUP, ...RV_TENT_SHOW, ...RV_CAMPSITES].map((s) => ({ x: s.x, z: s.z }));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++)
        expect(Math.hypot(boxes[i].x - boxes[j].x, boxes[i].z - boxes[j].z)).toBeGreaterThan(4);
  });
});

describe("RV Town: buying", () => {
  it("charges the price and parks it in the first free campsite, then the next", () => {
    let p = wallet();
    const a = apply(p, buyAtRvTown(p, offer("classa").id));
    const first = newest(p, a);
    expect(a.money).toBe(p.money - offer("classa").price);
    expect(first.type).toBe("classa");
    expect([first.position.x, first.position.z]).toEqual([RV_CAMPSITES[0].x, RV_CAMPSITES[0].z]);
    expect(first.heading).toBe(RV_CAMPSITES[0].heading);
    expect(first.rentalUntilDay).toBeUndefined();
    p = a;
    const b = apply(p, buyAtRvTown(p, offer("tentdome").id));
    const second = newest(p, b);
    expect([second.position.x, second.position.z]).toEqual([RV_CAMPSITES[1].x, RV_CAMPSITES[1].z]);
  });

  it("uses the spots by the lot once every campsite is full", () => {
    let p = wallet(10_000_000);
    for (let i = 0; i < RV_CAMPSITES.length; i++) p = apply(p, buyAtRvTown(p, offer("teardrop").id));
    const before = p;
    p = apply(p, buyAtRvTown(p, offer("popup").id));
    const v = newest(before, p);
    expect([v.position.x, v.position.z]).toEqual([RV_OVERFLOW[0].x, RV_OVERFLOW[0].z]);
    expect(freeCampsite(p.adventure.fleet)).toEqual(RV_OVERFLOW[1]);
  });

  it("can't buy without the money", () => {
    const r = buyAtRvTown(wallet(100), offer("classb").id);
    expect(r.ok).toBe(false);
  });
});

describe("RV Town: renting", () => {
  it("costs about 5% a day, never under $100", () => {
    expect(rentPerDay(180000)).toBe(9000);
    expect(rentPerDay(300)).toBe(100);
    expect(rentTotal(45000, 3)).toBe(rentPerDay(45000) * 3);
    expect(RENT_DAYS).toEqual([1, 2, 3, 5, 7]);
  });

  it("charges only the rent, parks it in a free campsite, and marks when it goes back", () => {
    const p = wallet(20000);
    const r = rentAtRvTown(p, offer("classa").id, 2, 5);
    expect(r.ok).toBe(true);
    const after = apply(p, r);
    const v = newest(p, after);
    expect(after.money).toBe(20000 - 2 * 9000);
    expect(v.rentalUntilDay).toBe(7);
    expect([v.position.x, v.position.z]).toEqual([RV_CAMPSITES[0].x, RV_CAMPSITES[0].z]);
    // The save still validates, in the game and on the server.
    expect(adventureSchema.safeParse(after.adventure).success).toBe(true);
  });

  it("can't rent without the rent money", () => {
    expect(rentAtRvTown(wallet(50), offer("tentdome").id, 1, 1).ok).toBe(false);
  });

  it("can't be sold, and isn't worth anything at the sell box", () => {
    const p = wallet();
    const after = apply(p, rentAtRvTown(p, offer("rv").id, 3, 1));
    const v = newest(p, after);
    const sold = sellVehicle(after, v.id);
    expect(sold.ok).toBe(false);
    expect(sold.message).toMatch(/rented/);
    expect(v.purchasePrice).toBe(0);
  });

  it("extends for another day at the daily price", () => {
    const p = wallet(100000);
    const after = apply(p, rentAtRvTown(p, offer("classb").id, 1, 3));
    const v = newest(p, after);
    const longer = apply(after, extendRental(after, v.id, 1));
    expect(longer.adventure.fleet[v.id].rentalUntilDay).toBe(5);
    expect(longer.money).toBe(after.money - rentPerDay(85000));
    // Land and everything else stays as it was.
    expect(longer.adventure.fleet[v.id].position).toEqual(v.position);
  });

  it("warns the evening before, then goes back in the morning: only that ride", () => {
    let p = wallet();
    p = apply(p, buyAtRvTown(p, offer("silverstream").id));
    const owned = Object.values(p.adventure.fleet).find((v) => v.type === "silverstream")!;
    const before = p;
    p = apply(p, rentAtRvTown(p, offer("classa").id, 1, 4));
    const rented = newest(before, p);
    expect(dueRentals(p.adventure, 4, 22)).toEqual([]);
    expect(rentalsEndingSoon(p.adventure, 4, 19).map((v) => v.id)).toEqual([rented.id]);
    expect(dueRentals(p.adventure, 5, 6.9)).toEqual([]);
    expect(dueRentals(p.adventure, 5, 7).map((v) => v.id)).toEqual([rented.id]);
    // You were driving it, towing your own trailer: both handled kindly.
    const a = structuredClone(p.adventure);
    a.activeVehicleId = rented.id;
    a.fleet[rented.id].hitch = owned.id;
    const gone = returnRental(a, rented.id);
    expect(gone.fleet[rented.id]).toBeUndefined();
    expect(gone.fleet[owned.id]).toBeDefined();
    expect(gone.activeVehicleId).toBeNull();
    expect(Object.values(gone.fleet).some((v) => v.hitch === rented.id)).toBe(false);
  });

  it("sets the rider down safely before it goes", () => {
    expect(planRentalReturn("r1", { drivingId: "r1", interiorId: null })).toBe("exit-first");
    expect(planRentalReturn("r1", { drivingId: null, interiorId: "r1" })).toBe("leave-room");
    expect(planRentalReturn("r1", { drivingId: "other", interiorId: null })).toBe("remove");
  });
});

describe("RV Town: the saves", () => {
  it("adds one optional, bounded field; old saves are untouched", () => {
    const a = createAdventureProgress();
    expect(adventureSchema.safeParse(a).success).toBe(true);
    const v = Object.values(a.fleet)[0];
    const rented = { ...a, fleet: { ...a.fleet, [v.id]: { ...v, rentalUntilDay: 9 } } };
    expect(adventureSchema.safeParse(rented).success).toBe(true);
    for (const bad of [0, 1.5, -2, 1e9])
      expect(adventureSchema.safeParse({ ...a, fleet: { ...a.fleet, [v.id]: { ...v, rentalUntilDay: bad } } }).success).toBe(false);
  });

  it("passes the server's progress schema with a rental and new RV types", () => {
    const p = wallet(1_000_000);
    const after = apply(p, rentAtRvTown(p, offer("classb").id, 2, 1));
    const both = apply(after, buyAtRvTown(after, offer("tentfamily").id));
    const schema = PROGRESS_SCHEMAS["four-wheeler-3d"];
    const sample = {
      adventure: both.adventure,
      money: both.money,
      totalEarned: 0,
      ownedVehicles: both.ownedVehicles,
      currentVehicle: "atv",
      paint: "#ff0000",
      trophies: 0,
      fishCaught: {},
      biggestFish: "",
      bestRaceTimeMs: 0,
      racesWon: 0,
      airPoints: 0,
      land: {},
      hunger: 100,
      day: 1,
      timeOfDay: 8,
      weather: "sunny",
      settings: { soundEnabled: true, tiltEnabled: false, helmetCam: false },
      lastModified: Date.now(),
    };
    const res = schema!.safeParse(sample);
    expect(res.success ? [] : res.error.issues.slice(0, 3)).toEqual([]);
  });
});

describe("RV Town: the rides themselves", () => {
  it("registers every new type: motorhomes drive, campers tow, tents never hitch", () => {
    for (const t of ["classa", "classb"]) {
      expect((VEHICLE_IDS as readonly string[]).includes(t)).toBe(true);
      expect(isLandVehicle(t)).toBe(true);
      expect(hasRvRoom(t)).toBe(true);
      expect(rvRoomKind(t)).toBe("rv");
    }
    for (const t of RV_TOWN_TYPES.filter((t) => !["classa", "classb"].includes(t))) {
      expect(isTrailer(t)).toBe(true);
      expect(RV_TRAILER_SPECS[t]).toBeDefined();
      expect(trailerLength({ type: t } as never)).toBe(RV_TRAILER_SPECS[t].length);
    }
    for (const t of ["fifthwheel", "toyhauler", "silverstream"]) expect(rvRoomKind(t)).toBe("camper");
    for (const t of TENT_TYPES) expect(isTent(t)).toBe(true);
    // Every item on the shelf is something the game knows.
    for (const item of RV_TOWN_ITEMS) expect(item.key === "rv" || RV_TOWN_TYPES.includes(item.key)).toBe(true);
  });

  it("won't hitch a tent to your truck", () => {
    const p = wallet();
    const after = apply(p, buyAtRvTown(p, offer("tentcabin").id));
    const tent = newest(p, after);
    const a = structuredClone(after.adventure);
    const truck = Object.values(a.fleet).find((v) => v.id !== tent.id)!;
    truck.type = "truck";
    truck.position = { ...tent.position, z: tent.position.z + 6 };
    const r = toggleHitch(a, truck.id);
    expect(r.adventure.fleet[truck.id].hitch).toBeNull();
  });

  it("builds the motorhomes at real size", () => {
    const size = (build: (k: MeterKit) => void) => {
      const b: Buckets = {};
      build(new MeterKit(b));
      const box = new THREE.Box3();
      for (const list of Object.values(b)) for (const g of list) { g.computeBoundingBox(); box.union(g.boundingBox!); }
      return { ...box.getSize(new THREE.Vector3()), top: box.max.y };
    };
    const a = size((k) => buildClassABody(k, wheelsOf("classa")));
    expect(a.z).toBeGreaterThan(12);
    expect(a.z).toBeLessThan(13.2);
    expect(a.top - wheelsOf("classa").ground).toBeGreaterThan(3.4);
    expect(tuningFor("classa").chassis.length).toBeCloseTo(12.2, 1);
    const b = size((k) => buildClassBBody(k, wheelsOf("classb")));
    expect(b.z).toBeGreaterThan(6.8);
    expect(b.z).toBeLessThan(7.6);
    // A high-roof van: about 2.7 m to the top of the roof.
    expect(b.top - wheelsOf("classb").ground).toBeGreaterThan(2.6);
  });

  it("builds every camper and tent at its real size", () => {
    for (const [type, spec] of Object.entries(RV_TRAILER_SPECS)) {
      const b: Buckets = {};
      RV_TRAILER_BUILDERS[type](new MeterKit(b));
      const box = new THREE.Box3();
      for (const list of Object.values(b)) for (const g of list) { g.computeBoundingBox(); box.union(g.boundingBox!); }
      const s = box.getSize(new THREE.Vector3());
      // Height from the ground up, within a hand; length at least the box (tongues stick out).
      expect(Math.abs(box.max.y - (-0.56 + spec.height)), type).toBeLessThan(0.45);
      expect(s.z, type).toBeGreaterThan(spec.length * 0.9);
      expect(s.x, type).toBeGreaterThan(spec.width * 0.8);
    }
  });
});

describe("RV Town: a rental loaded on a trailer (cross-review fix)", () => {
  it("comes off the trailer's cargo when it goes back, so the trailer can still unload", () => {
    let p = wallet();
    const before = p;
    p = apply(p, rentAtRvTown(p, offer("classb").id, 1, 4));
    const rented = newest(before, p);
    const a = structuredClone(p.adventure);
    const trailer = Object.values(a.fleet).find((v) => v.id !== rented.id)!;
    a.fleet[trailer.id].cargo = [rented.id];
    const gone = returnRental(a, rented.id);
    expect(gone.fleet[trailer.id].cargo).toEqual([]);
    expect(Object.values(gone.fleet).some((v) => v.cargo.includes(rented.id))).toBe(false);
  });
});
