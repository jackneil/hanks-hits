import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { HUB_BUILDINGS } from "../components/Buildings";
import { hubArchitecture } from "../components/architecture/hub";
import { hubInterior, homeInterior } from "../components/architecture/interiors";
import { plotBuildingParts } from "../components/architecture/plot";
import { projectUV } from "../components/architecture/kit";
import { SURFACES } from "../components/architecture/materials";
import { buildingDimensions } from "../lib/property";
import { breedFor, livestockGeometry } from "../components/livestock/livestock";
import { dogGeometry } from "../components/livestock/dog";
import { elevatorParts, farmSiloParts } from "../components/architecture/grain";

const tris = (parts: { geometry: THREE.BufferGeometry }[]) =>
  parts.reduce((n, p) => n + p.geometry.attributes.position.count / 3, 0);

describe("realistic building shells", () => {
  const hub = hubArchitecture(HUB_BUILDINGS);

  it("merges the whole town into a few draws and a modest triangle count", () => {
    expect(hub.length).toBeLessThan(70);
    // Two-story farmhouse, Main Street upper floors, porches and louvered
    // shutters: still a light load for one merged town.
    expect(tris(hub)).toBeLessThan(90000);
  });

  it("builds finite geometry with metric UVs for every material", () => {
    for (const { key, geometry } of hub) {
      expect(key).toMatch(/^(paint|glass|atlas|lamp|[a-zA-Z]+)\|/);
      expect(geometry.attributes.uv).toBeDefined();
      const p = geometry.attributes.position.array as Float32Array;
      expect(p.every(Number.isFinite)).toBe(true);
    }
  });

  it("keeps every doorway open: nothing sits inside the walk-in opening", () => {
    for (const b of HUB_BUILDINGS) {
      const door = b.garage ? 5 : 2.5;
      // A probe box in the middle of the doorway, at chest height.
      const probe = new THREE.Box3(
        new THREE.Vector3(b.x - door / 2 + 0.2, 2 + 0.9, b.z + b.depth / 2 - 0.05),
        new THREE.Vector3(b.x + door / 2 - 0.2, 2 + 1.6, b.z + b.depth / 2 + 0.05),
      );
      for (const { key, geometry } of hub) {
        if (key.startsWith("glass")) continue;
        const p = geometry.attributes.position;
        let inside = 0;
        for (let i = 0; i < p.count; i++)
          if (probe.containsPoint(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i))))
            inside++;
        expect(inside, `${b.id} ${key}`).toBe(0);
      }
    }
  });

  it("projects siding UVs at real-world scale", () => {
    const g = projectUV(new THREE.BoxGeometry(2.4, 2.4, 0.1), SURFACES.lapSiding.tile);
    const uv = g.attributes.uv;
    let max = 0;
    for (let i = 0; i < uv.count; i++) max = Math.max(max, Math.abs(uv.getY(i)));
    expect(max).toBeCloseTo(1.2 / SURFACES.lapSiding.tile, 5);
  });

  it("furnishes interiors and plot buildings", () => {
    for (const b of HUB_BUILDINGS)
      expect(hubInterior(b.id, b.width, b.depth).length).toBeGreaterThan(0);
    expect(tris(homeInterior(2, false))).toBeGreaterThan(500);
    for (const type of ["garage", "trophy", "house-small", "house-medium", "house-huge"] as const)
      expect(plotBuildingParts(type, buildingDimensions(type)).length).toBeGreaterThan(3);
  });

  it("builds the grain bins, the elevator, real-size livestock and the dog", () => {
    expect(farmSiloParts().length).toBeGreaterThan(3);
    expect(elevatorParts().length).toBeGreaterThan(3);
    for (const kind of ["horse", "holstein", "angus", "hereford"] as const) {
      const set = livestockGeometry(kind);
      set.body.computeBoundingBox();
      const top = set.body.boundingBox!.max.y;
      // Withers/back about 1.45 m; every coat is vertex-painted.
      expect(top).toBeGreaterThan(1.3);
      expect(top).toBeLessThan(1.6);
      expect(set.body.getAttribute("color")).toBeDefined();
      expect(set.legs).toHaveLength(4);
    }
    expect(["holstein", "holstein2", "holstein3", "angus", "hereford"]).toContain(breedFor("cow-3"));
    expect(Object.keys(dogGeometry())).toEqual(
      expect.arrayContaining(["torso", "head", "tail", "foreUpper", "hindUpper", "lower"]),
    );
  });
});
