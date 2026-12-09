import { describe, expect, it } from "vitest";
import { interiorInteraction } from "../components/HomeLife";
import { RV_COLLIDERS, RV_ROOM, RV_STATIONS, rvInteriorParts } from "../components/models/rvInterior";

describe("the walk-in RV coach", () => {
  it("keeps every action the room had: eat, sleep, change, go outside", () => {
    const at = (id: string) => RV_STATIONS.find((s) => s.id === id)!;
    for (const id of ["home:eat", "home:rest", "home:closet"]) expect(interiorInteraction("rv", at(id)).id).toBe(id);
    expect(interiorInteraction("rv", { x: 0, z: 0.5 }).id).toBe("home:exit");
  });

  it("leaves the house rooms where they were", () => {
    expect(interiorInteraction("house", { x: 4, z: -3 }).id).toBe("home:rest");
    expect(interiorInteraction("house", { x: 0, z: -2 }).id).toBe("home:exit");
  });

  it("is a narrow coach with room to walk the aisle and reach every station", () => {
    expect(RV_ROOM.halfX * 2).toBeCloseTo(2.3, 1);
    expect(RV_ROOM.front - RV_ROOM.back).toBeCloseTo(7.2, 1);
    const inside = (x: number, z: number) =>
      RV_COLLIDERS.slice(5).some(([cx, , cz, hx, , hz]) => Math.abs(x - cx) < hx && Math.abs(z - cz) < hz);
    // The spawn point, the aisle and every station stand clear of furniture.
    for (const p of [{ x: 0, z: 0.5 }, ...RV_STATIONS]) expect(inside(p.x, p.z), JSON.stringify(p)).toBe(false);
  });

  it("is built once and shared, for the motorhome and the travel trailer", () => {
    expect(rvInteriorParts()).toBe(rvInteriorParts("rv"));
    expect(rvInteriorParts("camper")).toBe(rvInteriorParts("camper"));
    expect(rvInteriorParts("camper")).not.toBe(rvInteriorParts("rv"));
  });

  it("gives the travel trailer the same actions", () => {
    for (const s of RV_STATIONS.slice(1)) expect(interiorInteraction("camper", s).id).toBe(s.id);
  });
});

// QA: in the camper, pressing E about 1.1 m from the table sent the kid
// outside. A step early now still uses the nearest station.
describe("pressing E a step early in the RV", () => {
  it("uses the nearest station instead of going outside", async () => {
    const { interiorInteraction } = await import("../components/HomeLife");
    const { RV_STATIONS } = await import("../components/models/rvInterior");
    const eat = RV_STATIONS.find((s) => s.id === "home:eat")!;
    const near = interiorInteraction("camper", { x: eat.x, z: eat.z - 1.1 });
    expect(near.id).toBe("home:eat");
    // Standing by the door still means go outside.
    const door = RV_STATIONS.find((s) => s.id === "home:exit")!;
    expect(interiorInteraction("rv", door).id).toBe("home:exit");
  });
});
