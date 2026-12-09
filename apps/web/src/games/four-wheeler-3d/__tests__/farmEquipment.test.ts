/**
 * The Farm Equipment dealer: four new machines, six pull-behind tools, a
 * shed by the farm with two showpieces out front, and the IMPLEMENT_SPECS
 * table the fields system reads.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";

import { HUB_BUILDINGS } from "../components/Buildings";
import { buildLandVehicleParts } from "../components/models/LandVehicleModel";
import { implementParts } from "../components/models/ImplementModel";
import { createAdventureProgress } from "../lib/adventureTypes";
import { toggleHitch, trailerLength } from "../lib/activities";
import {
  AMAZON_STORES,
  STORE_CATALOGS,
  STORE_LABELS,
  findOffer,
  isLandVehicle,
  isTrailer,
  resalePrice,
} from "../lib/catalog";
import { DESTINATIONS } from "../lib/destinations";
import { buyOffer, type EconomyProgress } from "../lib/economy";
import { IMPLEMENT_IDS, IMPLEMENT_SPECS, isImplement } from "../lib/implements";
import { LANDMARKS, hubBounds } from "../lib/landmarks";
import { DEFAULT_PAINT, defaultPaintFor } from "../lib/paint";
import {
  DOOR_CLEARANCE,
  STORE_DISPLAYS,
  displayPickupSpot,
  displayPrice,
  doorPosition,
  validateDisplays,
} from "../lib/storeDisplays";
import { VEHICLE_IDS, VEHICLE_TUNING, topSpeedMph } from "../lib/vehicles";

const MACHINES = ["midtractor", "bigtractor", "combine", "bigcombine"] as const;
const PRICES: Record<string, number> = {
  midtractor: 65000,
  bigtractor: 180000,
  combine: 150000,
  bigcombine: 320000,
  cultivator: 12000,
  farmplow: 15000,
  seeder: 20000,
  fertilizer: 14000,
  roller: 8000,
  graintrailer: 18000,
};
const HEX = /^#[0-9a-f]{6}$/i;
const fresh = (money: number): EconomyProgress => ({
  money,
  totalEarned: 0,
  ownedVehicles: [],
  adventure: createAdventureProgress(),
});
const dealer = () => HUB_BUILDINGS.find((b) => b.id === "farmDealer")!;

describe("farm machine tuning", () => {
  it("adds all four machines to the roster with full tuning", () => {
    for (const id of MACHINES) {
      expect(VEHICLE_IDS).toContain(id);
      const t = VEHICLE_TUNING[id];
      expect(t.id).toBe(id);
      expect(t.wheelPositions).toHaveLength(4);
      expect(t.price).toBe(PRICES[id]);
      expect(isLandVehicle(id)).toBe(true);
      // Real farm-machine weight (several tonnes), and a spring cap that
      // grows with it so each corner's share is held with room to spare.
      expect(t.mass).toBeGreaterThanOrEqual(6000);
      expect((t.mass * 9.81) / 4).toBeLessThan(t.suspension.maxForce * 0.5);
      // Wider than the little old tractor.
      expect(t.chassis.width).toBeGreaterThan(
        VEHICLE_TUNING.tractor.chassis.width,
      );
    }
  });

  it("drives at real work speeds", () => {
    for (const id of ["midtractor", "bigtractor"]) {
      expect(topSpeedMph(id)).toBeGreaterThanOrEqual(25);
      expect(topSpeedMph(id)).toBeLessThanOrEqual(40);
    }
    for (const id of ["combine", "bigcombine"]) {
      expect(topSpeedMph(id)).toBeGreaterThanOrEqual(15);
      expect(topSpeedMph(id)).toBeLessThanOrEqual(20);
    }
    expect(topSpeedMph("midtractor")).toBeGreaterThan(topSpeedMph("tractor"));
  });

  it("makes the big tractor the strongest puller", () => {
    const force = (id: string) =>
      VEHICLE_TUNING[id as keyof typeof VEHICLE_TUNING].engineForce;
    expect(force("midtractor")).toBeGreaterThan(force("tractor"));
    for (const id of [...MACHINES, "tractor"])
      if (id !== "bigtractor")
        expect(force("bigtractor")).toBeGreaterThan(force(id));
  });
});

describe("implement specs", () => {
  it("covers all six implements with a positive work width", () => {
    expect([...IMPLEMENT_IDS].sort()).toEqual(
      [
        "cultivator",
        "farmplow",
        "fertilizer",
        "graintrailer",
        "roller",
        "seeder",
        "spreader",
      ].sort(),
    );
    for (const id of IMPLEMENT_IDS) {
      const spec = IMPLEMENT_SPECS[id];
      expect(spec.label.length).toBeGreaterThan(0);
      expect(spec.workWidth).toBeGreaterThan(0);
      expect(isImplement(id)).toBe(true);
      expect(isTrailer(id)).toBe(true);
    }
    expect(IMPLEMENT_SPECS.cultivator.work).toBe("cultivate");
    expect(IMPLEMENT_SPECS.farmplow.work).toBe("plow");
    expect(IMPLEMENT_SPECS.seeder.work).toBe("sow");
    expect(IMPLEMENT_SPECS.fertilizer.work).toBe("fertilize");
    expect(IMPLEMENT_SPECS.roller.work).toBe("roll");
    expect(IMPLEMENT_SPECS.graintrailer.work).toBe("haul");
    expect(IMPLEMENT_SPECS.graintrailer.capacity).toBeGreaterThan(0);
  });

  it("keeps the snow plow and the mower out of the farm tools", () => {
    expect(isImplement("plow")).toBe(false);
    expect(isImplement("mower")).toBe(false);
    expect(isImplement("tractor")).toBe(false);
  });
});

describe("the Farm Equipment store", () => {
  it("sells all ten new items at their tier prices", () => {
    expect(STORE_LABELS.farmDealer).toBe("Farm Equipment");
    // The shelf also stocks farm supplies (seed, fertilizer) from the fields work.
    const offers = STORE_CATALOGS.farmDealer.filter((o) => o.key in PRICES);
    expect(offers.map((o) => o.key).sort()).toEqual(Object.keys(PRICES).sort());
    for (const o of offers) {
      expect(findOffer(o.id)).toBe(o);
      expect(o.price).toBe(PRICES[o.key]);
      expect(resalePrice(o.key)).toBe(PRICES[o.key]);
      expect(o.blurb?.length).toBeGreaterThan(10);
      // Kid-facing copy: no em-dashes.
      expect(`${o.label} ${o.blurb}`).not.toMatch(/—/);
      expect(o.kind).toBe(isImplement(o.key) ? "trailer" : "vehicle");
      // A farm tool carries grain or nothing, never other rides.
      expect(o.capacity).toBeUndefined();
    }
  });

  it("can deliver by phone too, so an iPad kid can order from anywhere", () => {
    expect(AMAZON_STORES).toContain("farmDealer");
  });

  it("paints every new machine in its own farm color", () => {
    for (const key of Object.keys(PRICES)) {
      expect(DEFAULT_PAINT[key]).toMatch(HEX);
      expect(defaultPaintFor(key)).toBe(DEFAULT_PAINT[key]);
    }
    expect(new Set(MACHINES.map(defaultPaintFor)).size).toBe(MACHINES.length);
  });

  it("buys a combine at the shed door and parks it outside", () => {
    const door = doorPosition(dealer());
    const result = buyOffer(fresh(200000), "farmDealer:combine", {
      ...door,
      y: 0,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bought = Object.values(result.patch.adventure.fleet).find(
      (v) => v.type === "combine",
    )!;
    expect(bought.paint).toBe(defaultPaintFor("combine"));
    expect(result.patch.money).toBe(50000);
    expect(result.patch.ownedVehicles).toContain("combine");
  });

  it("hitches a new farm tool to the new tractor with the normal hitch", () => {
    let p = fresh(1_000_000);
    const door = { ...doorPosition(dealer()), y: 0 };
    for (const id of ["farmDealer:midtractor", "farmDealer:seeder"]) {
      const r = buyOffer(p, id, door);
      expect(r.ok).toBe(true);
      if (r.ok) p = { ...p, ...r.patch };
    }
    const fleet = Object.values(p.adventure.fleet);
    const tractor = fleet.find((v) => v.type === "midtractor")!;
    const seeder = fleet.find((v) => v.type === "seeder")!;
    // Park the seeder just behind the tractor, then hitch.
    const adventure = {
      ...p.adventure,
      fleet: {
        ...p.adventure.fleet,
        [seeder.id]: {
          ...seeder,
          position: { ...tractor.position, z: tractor.position.z - 4 },
        },
      },
    };
    const hitched = toggleHitch(adventure, tractor.id);
    expect(hitched.adventure.fleet[tractor.id].hitch).toBe(seeder.id);
    expect(trailerLength(seeder)).toBeGreaterThan(0);
  });
});

describe("the Farm Equipment shed", () => {
  it("stands inside the hub with its own map pin", () => {
    const b = dealer();
    expect(b).toBeDefined();
    expect(b.x).toBe(LANDMARKS.farmDealer.x);
    expect(b.x - b.width / 2).toBeGreaterThan(hubBounds.minX);
    expect(b.x + b.width / 2).toBeLessThan(hubBounds.maxX);
    expect(b.z - b.depth / 2).toBeGreaterThan(hubBounds.minZ);
    expect(b.z + b.depth / 2).toBeLessThan(hubBounds.maxZ);
    const pin = DESTINATIONS.find((d) => d.id === "farmDealer");
    expect(pin?.kind).toBe("shop");
  });

  it("keeps clear of every other building and doorway", () => {
    const b = dealer();
    for (const other of HUB_BUILDINGS) {
      if (other.id === b.id) continue;
      const apart =
        Math.abs(b.x - other.x) > (b.width + other.width) / 2 + 4 ||
        Math.abs(b.z - other.z) > (b.depth + other.depth) / 2 + 4;
      expect(apart, `farmDealer too close to ${other.id}`).toBe(true);
      const door = doorPosition(other);
      expect(
        Math.hypot(door.x - b.x, door.z - b.z),
        `farmDealer blocks the ${other.id} door`,
      ).toBeGreaterThan(b.width / 2 + DOOR_CLEARANCE);
    }
  });

  it("shows a big tractor and a combine on pads with honest tags", () => {
    expect(validateDisplays()).toEqual([]);
    const spots = STORE_DISPLAYS.filter((s) => s.storeId === "farmDealer");
    const types = spots.map((s) =>
      s.item.kind === "vehicle" ? s.item.type : "",
    );
    expect(types).toEqual(expect.arrayContaining(["bigtractor", "combine"]));
    for (const s of spots) {
      expect(s.inside).toBeFalsy();
      expect(s.tag?.price).toBe(displayPrice(s.item));
    }
    expect(displayPickupSpot("farmDealer")).not.toBeNull();
  });
});

/** Size of everything a model draws, in its own units. */
function bounds(parts: Record<string, THREE.BufferGeometry>) {
  const box = new THREE.Box3();
  for (const g of Object.values(parts)) {
    g.computeBoundingBox();
    const position = g.getAttribute("position");
    for (let i = 0; i < position.count * 3; i++)
      expect(Number.isFinite(position.array[i])).toBe(true);
    box.union(g.boundingBox!);
  }
  return box.getSize(new THREE.Vector3());
}

describe("farm models", () => {
  it.each(MACHINES)("builds a %s body without throwing", (id) => {
    const parts = buildLandVehicleParts(id);
    expect(Object.keys(parts)).toEqual(
      expect.arrayContaining(["paint", "glass", "accent"]),
    );
    const size = bounds(parts);
    expect(size.x).toBeGreaterThan(0.5);
    expect(size.y).toBeGreaterThan(0.5);
    // bounds() checks every vertex one expect at a time; allow a busy machine.
  }, 30000);

  it("gives the combines a header wider than the machine", () => {
    // Normalized box: the body is 1 wide, the header hangs out past it.
    expect(bounds(buildLandVehicleParts("combine")).x).toBeGreaterThan(1.4);
    expect(bounds(buildLandVehicleParts("bigcombine")).x).toBeGreaterThan(
      bounds(buildLandVehicleParts("combine")).x,
    );
    // bounds() runs an expect per vertex coordinate, so give it room on a busy machine.
  }, 30000);

  // The spreader's work width is how far it THROWS seed, not how wide it is.
  it.each([...IMPLEMENT_IDS].filter((id) => id !== "spreader"))("draws a %s as wide as it works", (id) => {
    const parts = implementParts(id, 2.45);
    expect(parts.paint ?? parts.steel).toBeDefined();
    const size = bounds(parts);
    // Within half a meter of the work width (wheels and end plates stick out).
    expect(size.x).toBeGreaterThan(IMPLEMENT_SPECS[id].workWidth - 0.5);
    expect(size.x).toBeLessThan(IMPLEMENT_SPECS[id].workWidth + 1);
    // bounds() checks every vertex; give it room on a busy machine.
  }, 30000);

  it("draws a small spreader: on wheels behind a truck, on the 3-point linkage of a tractor", () => {
    const towed = implementParts("spreader", 2.45, "truck");
    const mounted = implementParts("spreader", 2.45, "tractor");
    expect(towed.tire).toBeDefined();
    expect(mounted.tire).toBeUndefined();
    expect(bounds(towed).x).toBeLessThan(2);
  });
});
