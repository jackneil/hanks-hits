import { describe, expect, it } from "vitest";
import {
  ARMY_BASE,
  ARMY_BUCKYS,
  ARMY_BUILDINGS,
  ARMY_DESTINATIONS,
  ARMY_GATE_APRON,
  ARMY_GARAGE_SPOT,
  ARMY_KIOSK,
  ARMY_RUNWAY,
  ARMY_VAULT,
  BASE_DEFENSES,
  POPUP_TARGETS,
  ROBOT_BASE,
  TARGET_HOUSES,
  TURRET_PADS,
  buildingAt,
  insideArmyBase,
} from "../lib/armyBase";
import {
  CABINS,
  LAKE,
  LAND_PLOTS,
  RUNWAY,
  TREESTANDS,
  hubBounds,
} from "../lib/landmarks";
import { MUDFEST_CENTER, MUDFEST_HALF } from "../lib/mudfest";
import { MUD_PATCHES } from "../lib/activities";
import { FIELDS } from "../lib/fields";
import { heightAt, isRoad } from "../lib/terrain";
import { DESTINATIONS } from "../lib/destinations";
import { WORLD } from "../lib/constants";

const squareGap = (
  a: { x: number; z: number; half: number },
  b: { minX: number; maxX: number; minZ: number; maxZ: number },
) => {
  const dx = Math.max(b.minX - (a.x + a.half), 0, a.x - a.half - b.maxX);
  const dz = Math.max(b.minZ - (a.z + a.half), 0, a.z - a.half - b.maxZ);
  return Math.hypot(dx, dz);
};
const box = (p: { x: number; z: number }, half: number) => ({
  minX: p.x - half,
  maxX: p.x + half,
  minZ: p.z - half,
  maxZ: p.z + half,
});

describe("army base placement", () => {
  const sites = [
    { name: "army base", ...ARMY_BASE, half: ARMY_BASE.half + ARMY_BASE.skirt },
    { name: "robot base", ...ROBOT_BASE, half: ROBOT_BASE.half + ROBOT_BASE.skirt },
  ];

  it("sits inside the world with room to spare", () => {
    for (const s of sites) {
      expect(Math.abs(s.x) + s.half).toBeLessThan(WORLD.SIZE / 2 - 40);
      expect(Math.abs(s.z) + s.half).toBeLessThan(WORLD.SIZE / 2 - 40);
    }
  });

  it("keeps clear of the hub, lake, plots, cabins, stands, Mudfest, fields, airstrip and mud", () => {
    for (const s of sites) {
      expect(squareGap(s, hubBounds)).toBeGreaterThan(300);
      expect(squareGap(s, box(LAKE, LAKE.r))).toBeGreaterThan(200);
      expect(squareGap(s, box(MUDFEST_CENTER, MUDFEST_HALF))).toBeGreaterThan(300);
      expect(squareGap(s, box(RUNWAY, RUNWAY.length))).toBeGreaterThan(300);
      for (const p of LAND_PLOTS) expect(squareGap(s, box(p, p.size * 1.5))).toBeGreaterThan(20);
      for (const p of [...CABINS, ...TREESTANDS]) expect(squareGap(s, box(p, 20))).toBeGreaterThan(20);
      for (const m of MUD_PATCHES) expect(squareGap(s, box(m, m.radius))).toBeGreaterThan(10);
      for (const f of FIELDS) expect(squareGap(s, f.rect)).toBeGreaterThan(50);
    }
    // The two bases are a valley apart.
    expect(ROBOT_BASE.z - ROBOT_BASE.half - (ARMY_BASE.z + ARMY_BASE.half)).toBeGreaterThan(300);
  });

  it("is a flat pad, connected to the road at the gate", () => {
    const floor = heightAt(ARMY_BASE.x, ARMY_BASE.z);
    for (let x = -ARMY_BASE.half; x <= ARMY_BASE.half; x += 25)
      for (let z = -ARMY_BASE.half; z <= ARMY_BASE.half; z += 25)
        expect(Math.abs(heightAt(ARMY_BASE.x + x, ARMY_BASE.z + z) - floor)).toBeLessThan(0.05);
    expect(isRoad(ARMY_GATE_APRON.x - 20, ARMY_GATE_APRON.z)).toBe(true);
    expect(isRoad(700, 0)).toBe(true);
  });

  it("puts every building, target and gun inside the fence with no overlaps", () => {
    const boxes = [
      ...ARMY_BUILDINGS.map((b) => ({ id: b.id, x: b.x, z: b.z, w: b.w, d: b.d })),
      ...TARGET_HOUSES.map((h) => ({ id: h.id, x: h.x, z: h.z, w: h.w, d: h.d })),
      ...[...BASE_DEFENSES, ...TURRET_PADS].map((p, i) => ({ id: `gun-${i}`, x: p.x, z: p.z, w: 7, d: 7 })),
      ...POPUP_TARGETS.map((t) => ({ id: t.id, x: t.x, z: t.z, w: 1, d: 2 })),
      { id: "armyBuckys", x: ARMY_BUCKYS.x, z: ARMY_BUCKYS.z, w: ARMY_BUCKYS.halfX * 2, d: ARMY_BUCKYS.halfZ * 2 },
      { id: "runway", x: ARMY_RUNWAY.x, z: ARMY_RUNWAY.z, w: ARMY_RUNWAY.length, d: ARMY_RUNWAY.width },
    ];
    for (const b of boxes) {
      expect(insideArmyBase(b.x - b.w / 2, b.z - b.d / 2), b.id).toBe(true);
      expect(insideArmyBase(b.x + b.w / 2, b.z + b.d / 2), b.id).toBe(true);
    }
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j];
        const overlap = Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.z - b.z) < (a.d + b.d) / 2;
        expect(overlap, `${a.id} overlaps ${b.id}`).toBe(false);
      }
  });

  it("puts the army garage and the army house right at the front, beside each other", () => {
    const garage = ARMY_BUILDINGS.find((b) => b.id === "armyGarageHall")!;
    const house = ARMY_BUILDINGS.find((b) => b.id === "armyHouse")!;
    expect(garage.x - (ARMY_BASE.x - ARMY_BASE.half)).toBeLessThan(70);
    expect(Math.abs(house.x - garage.x)).toBeLessThan(30);
    expect(Math.hypot(ARMY_KIOSK.x - garage.x, ARMY_KIOSK.z - garage.z)).toBeLessThan(35);
  });

  it("hides the garage vault out of reach and leaves the call-out spot clear", () => {
    const garage = buildingAt(ARMY_VAULT.x, ARMY_VAULT.z)!;
    expect(garage.id).toBe("armyGarageHall");
    // Everyone stays outside the walls, so the 8.4 m "hop on" reach never gets there.
    expect(Math.min(garage.w, garage.d) / 2).toBeGreaterThan(8.4 + 0.5);
    expect(buildingAt(ARMY_GARAGE_SPOT.x, ARMY_GARAGE_SPOT.z, 4)).toBeNull();
  });

  it("puts the base, store, garage, hut and army house on the GPS", () => {
    for (const d of ARMY_DESTINATIONS) expect(DESTINATIONS.some((x) => x.id === d.id && x.kind === d.kind)).toBe(true);
    expect(DESTINATIONS.find((d) => d.id === "armyHouse")?.kind).toBe("home");
    expect(DESTINATIONS.find((d) => d.id === "armyHut")?.kind).toBe("army");
  });
});
