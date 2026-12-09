import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { placeBadges } from "../components/models/badges";
import { landVehiclePartsAt } from "../components/models/LandVehicleModel";
import { LAND_BRANDS } from "../lib/brands";
import { BIKES } from "../lib/catalog";
import { tuningFor } from "../lib/vehicles";

/** Rides whose body is drawn by LandVehicleModel (the Teslas, the Cybertruck and the ATV have their own). */
const RIDES = Object.keys(LAND_BRANDS).filter(
  (id) => id !== "atv" && id !== "cybertruck" && !id.startsWith("tesla") && tuningFor(id),
);
const twoWheels = (id: string) => id === "bike" || id === "moto" || BIKES.some(([k]) => k === id);

/** The body the way LandVehicleModel scales it, plus a rider where the rider sits. */
function rideScene(id: string) {
  const root = new THREE.Group();
  const t = tuningFor(id);
  const body = new THREE.Group();
  if (twoWheels(id)) body.scale.set(id === "kids" ? 0.8 : 1, id === "kids" ? 0.8 : 1, t.chassis.length / 1.7);
  else body.scale.set(t.chassis.width, t.chassis.height, t.chassis.length);
  root.add(body);
  for (const g of Object.values(landVehiclePartsAt(id, "full"))) body.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial()));
  if (twoWheels(id)) {
    // A torso right where a side badge aimed at the tank would hit it.
    const rider = new THREE.Group();
    rider.name = "helmeted-trail-rider";
    rider.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.7, 0.3).translate(0, 0.75, 0)));
    root.add(rider);
  }
  const skip = new THREE.Group();
  root.add(skip);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  body.traverse((m) => {
    if (m instanceof THREE.Mesh) {
      m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld));
    }
  });
  return { root, skip, box };
}

describe("brand badges", () => {
  it.each(RIDES)("%s: every badge lands on the body, none floats", (id) => {
    const brand = LAND_BRANDS[id];
    const { root, skip, box } = rideScene(id);
    const placed = placeBadges(id, root, skip);
    const expected = (brand.front ? 1 : 0) + (brand.rear ? 1 : 0) + 2 * (brand.sides?.length ?? 0);
    expect(placed.length).toBe(expected);
    const inside = box.clone().expandByScalar(0.03);
    for (const b of placed) expect(inside.containsPoint(new THREE.Vector3(...b.position)), `${id} ${b.key}`).toBe(true);
  });
});
