import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildLandVehicleParts, landVehiclePartsAt, REAL_BODIES } from "../components/models/LandVehicleModel";
import { lowWheelGeometry, treadFor, wheelGeometry } from "../components/models/WheelModel";
import { F250_REAL } from "../components/models/f250Body";
import { REAL_CAR_SIZES } from "../components/models/realCars";
import { MAVERICK_REAL } from "../components/models/utvBody";
import { wheelsOf } from "../components/models/carBodies";
import { tuningFor, VEHICLE_IDS } from "../lib/vehicles";
import { createAdventureProgress } from "../lib/adventureTypes";
import { sellVehicle } from "../lib/economy";
import {
  borrowedFleetId,
  borrowSceneryRide,
  canEnterSceneryRide,
  isBorrowedRide,
  registerSceneryRide,
  rideHalfExtents,
  sceneryRideInteraction,
  SCENERY_PROMPT_PREFIX,
  type SceneryRide,
} from "../lib/sceneryRides";
import { OFFERS } from "../lib/catalog";

/** World-size bounds of a built body (it is built in a unit box, scaled by the chassis). */
function bounds(id: string) {
  const parts = buildLandVehicleParts(id);
  const c = tuningFor(id).chassis;
  const box = new THREE.Box3();
  for (const g of Object.values(parts)) {
    g.computeBoundingBox();
    box.union(g.boundingBox!);
  }
  const ground = wheelsOf(id).ground;
  return {
    length: (box.max.z - box.min.z) * c.length,
    width: (box.max.x - box.min.x) * c.width,
    height: box.max.y * c.height - ground,
    parts,
  };
}
const near = (actual: number, real: number, tolerance = 0.05) =>
  expect(Math.abs(actual - real) / real).toBeLessThanOrEqual(tolerance);

describe("real-size vehicle bodies", () => {
  it("builds the F-250 at the real Super Duty size", () => {
    const b = bounds("truck");
    near(b.length, F250_REAL.length);
    // The widest point is the tow mirrors.
    near(b.width, F250_REAL.mirrorWidth);
    near(b.height, F250_REAL.height);
    const t = tuningFor("truck");
    near(t.wheelPositions[0][2] - t.wheelPositions[2][2], F250_REAL.wheelbase, 0.02);
    near(t.wheelPositions[0][0] * 2, F250_REAL.track, 0.03);
  });

  it("builds the side-by-side at the real Maverick X3 size", () => {
    const b = bounds("utv");
    near(b.length, MAVERICK_REAL.length);
    near(b.width, MAVERICK_REAL.width);
    near(b.height, MAVERICK_REAL.height);
    const t = tuningFor("utv");
    near(t.wheelPositions[0][2] - t.wheelPositions[2][2], MAVERICK_REAL.wheelbase, 0.02);
    near(t.wheelPositions[0][0] * 2, MAVERICK_REAL.track, 0.03);
  });

  it.each(Object.entries(REAL_CAR_SIZES))("builds the %s at its real size", (id, real) => {
    const b = bounds(id);
    near(b.length, real.length);
    near(b.height, real.height);
    // Mirrors stick out past the body on a car too.
    expect(b.width).toBeGreaterThanOrEqual(real.width * 0.95);
    expect(b.width).toBeLessThanOrEqual(real.width * 1.2);
    const t = tuningFor(id);
    near(t.wheelPositions[0][2] - t.wheelPositions[2][2], real.wheelbase, 0.02);
  });

  const tris = (parts: Record<string, THREE.BufferGeometry | undefined>) =>
    Object.values(parts).reduce((sum, g) => sum + (g?.getAttribute("position")?.count ?? 0) / 3, 0);

  it("keeps every real body inside its draw-call and triangle budget", () => {
    for (const id of REAL_BODIES) {
      const t = tuningFor(id);
      const tread = treadFor(id);
      const full = landVehiclePartsAt(id, "full"),
        parked = landVehiclePartsAt(id, "parked"),
        far = landVehiclePartsAt(id, "far");
      // The ride you drive: body plus four full wheels under 80k triangles.
      expect(Object.keys(full).length, id).toBeLessThanOrEqual(10);
      expect(tris(full) + 4 * tris(wheelGeometry(t.wheelRadius, tread)), id).toBeLessThan(80_000);
      // Parked: a handful of meshes, under 25k with the cheap wheels.
      expect(Object.keys(parked).length, id).toBeLessThanOrEqual(6);
      expect(tris(parked) + 4 * tris(lowWheelGeometry(t.wheelRadius, tread)), id).toBeLessThan(25_000);
      // Far away: under 5k triangles and well under 8 draw calls.
      expect(Object.keys(far).length, id).toBeLessThanOrEqual(6);
      expect(tris(far), id).toBeLessThan(5_000);
    }
  });

  it("folds every land ride into a few meshes when parked", () => {
    for (const id of VEHICLE_IDS) {
      if (id === "foot" || id === "tesla") continue;
      expect(Object.keys(landVehiclePartsAt(id, "parked")).length, id).toBeLessThanOrEqual(8);
    }
  });

  it("builds every land ride type without errors", () => {
    for (const id of VEHICLE_IDS) {
      if (id === "foot" || id === "tesla") continue;
      const parts = buildLandVehicleParts(id);
      expect(Object.keys(parts).length, id).toBeGreaterThan(0);
      for (const g of Object.values(parts)) {
        const pos = g.getAttribute("position");
        expect(pos.count, id).toBeGreaterThan(0);
        for (let i = 0; i < pos.count; i += 97) expect(Number.isFinite(pos.getY(i)), id).toBe(true);
      }
    }
  });
});

describe("every ride is solid and every scenery ride can be borrowed", () => {
  const scenery: SceneryRide = {
    id: "test-lot-truck",
    type: "truck",
    paint: "#2f6fb0",
    position: { x: 100, y: 2, z: 50 },
    heading: 0.5,
  };
  const showroom: SceneryRide = { ...scenery, id: "test-dealer-lambo", type: "lambo", display: true };

  it("has a real-size solid box for every ride type", () => {
    const types = new Set<string>([...VEHICLE_IDS.filter((id) => id !== "foot"), ...OFFERS.map((o) => o.key)]);
    for (const type of types) {
      const half = rideHalfExtents(type);
      for (const h of half) {
        expect(Number.isFinite(h), type).toBe(true);
        expect(h, type).toBeGreaterThan(0.1);
      }
    }
    expect(rideHalfExtents("truck")[2] * 2).toBeCloseTo(F250_REAL.length, 1);
  });

  it("never lets a dealer show ride be entered", () => {
    expect(canEnterSceneryRide(showroom)).toBe(false);
    expect(borrowSceneryRide(createAdventureProgress(), showroom)).toBeNull();
    const off = registerSceneryRide(showroom);
    expect(sceneryRideInteraction({ x: 100, z: 50 }, createAdventureProgress(), "foot")).toBeNull();
    off();
  });

  it("offers Ride on a scenery ride, then borrows it for free", () => {
    const off = registerSceneryRide(scenery);
    const adventure = createAdventureProgress();
    const prompt = sceneryRideInteraction({ x: 102, z: 51 }, adventure, "foot");
    expect(prompt?.id).toBe(`${SCENERY_PROMPT_PREFIX}${scenery.id}`);
    expect(prompt?.kind).toBe("vehicle");
    // Not from a seat, and not from across the map.
    expect(sceneryRideInteraction({ x: 102, z: 51 }, adventure, "vehicle")).toBeNull();
    expect(sceneryRideInteraction({ x: 160, z: 51 }, adventure, "foot")).toBeNull();
    const borrowed = borrowSceneryRide(adventure, scenery)!;
    const id = borrowedFleetId(scenery.id);
    expect(isBorrowedRide(id)).toBe(true);
    expect(borrowed.fleet[id]).toMatchObject({ type: "truck", purchasePrice: 0, position: scenery.position, heading: 0.5 });
    // Borrowed rides are not offered again, and borrowing twice changes nothing.
    expect(sceneryRideInteraction({ x: 102, z: 51 }, borrowed, "foot")).toBeNull();
    expect(borrowSceneryRide(borrowed, scenery)).toBe(borrowed);
    off();
  });

  it("never turns a borrowed ride into money", () => {
    const adventure = borrowSceneryRide(createAdventureProgress(), scenery)!;
    const result = sellVehicle({ money: 10, totalEarned: 0, ownedVehicles: [], adventure }, borrowedFleetId(scenery.id));
    expect(result.ok).toBe(false);
  });
});
