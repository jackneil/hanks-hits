import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { renderToString } from "react-dom/server";
import { atvGeometry } from "../components/models/AtvModel";
import { WheelModel } from "../components/models/WheelModel";
import { TrailerModel } from "../components/models/TrailerModel";
import { landVehiclePartsAt } from "../components/models/LandVehicleModel";
import type { FleetVehicle } from "../lib/adventureTypes";

/**
 * Every BufferGeometry takes the next id from one global counter, so the
 * gap between two fresh probes is how many geometries were made in between.
 */
function geometriesMadeBy(run: () => void) {
  const before = new THREE.BufferGeometry();
  run();
  const after = new THREE.BufferGeometry();
  before.dispose();
  after.dispose();
  return after.id - before.id - 1;
}

/** Mount once to warm the shared caches, then count what a remount makes. */
function remountCost(element: React.ReactElement) {
  renderToString(element);
  return geometriesMadeBy(() => renderToString(element));
}

function trailer(type: string, extra: Partial<FleetVehicle> = {}): FleetVehicle {
  return { id: `t-${type}`, type, paint: "#6e7673", mud: 0, capacity: 1, cargo: [], logLoad: 0, ...extra } as unknown as FleetVehicle;
}

describe("models reuse their geometry when they mount again", () => {
  // react-dom/server warns about three's intrinsic tags (<mesh>); that is fine here.
  vi.spyOn(console, "error").mockImplementation(() => {});

  it("the quad", () => {
    // Its rider draws name text on a canvas jsdom cannot paint, so the quad
    // is checked through what it mounts: the shared body, built only once.
    expect(geometriesMadeBy(() => atvGeometry())).toBeGreaterThanOrEqual(0);
    expect(geometriesMadeBy(() => atvGeometry())).toBe(0);
    expect(atvGeometry()).toBe(atvGeometry());
  });

  it("treaded wheels", () => {
    for (const tread of ["knobby", "mud", "ag", "hd", "monster"] as const) {
      expect(remountCost(<WheelModel radius={0.36} tread={tread} />), tread).toBe(0);
      expect(remountCost(<WheelModel radius={0.36} tread={tread} lod="low" />), tread).toBe(0);
    }
    // Radii a hair apart (lift-kit math) share one wheel.
    renderToString(<WheelModel radius={0.385} />);
    expect(geometriesMadeBy(() => renderToString(<WheelModel radius={0.38500000000000006} />))).toBe(0);
  });

  it("trailers, their logs and their cargo wheels", () => {
    for (const v of [trailer("trailer"), trailer("lumbertrailer", { logLoad: 12 }), trailer("camper"), trailer("boattrailer")])
      expect(remountCost(<TrailerModel vehicle={v} />), v.type).toBe(0);
  });

  it("land vehicle bodies", () => {
    // The body component needs a live canvas (it picks its far version every
    // frame), so check the parts it mounts: built once per ride and level.
    for (const id of ["truck", "monster", "utv", "semi", "midtractor"])
      for (const level of ["full", "parked", "far"] as const) {
        landVehiclePartsAt(id, level);
        expect(geometriesMadeBy(() => landVehiclePartsAt(id, level)), `${id} ${level}`).toBe(0);
      }
  });
});
