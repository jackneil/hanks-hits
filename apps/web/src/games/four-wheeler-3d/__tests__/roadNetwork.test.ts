import { describe, expect, it } from "vitest";
import { DESTINATIONS } from "../lib/destinations";
import { FIELDS } from "../lib/fields";
import {
  distanceToRoad,
  heightAt,
  roadInfluence,
  roadPolylines,
  roadSegmentsForTests,
} from "../lib/terrain";
import {
  BUILDING_RECTS,
  MOUNTAIN,
  MOUNTAIN_CONCRETE_SHARE,
  inMudfest,
  inRect,
  mountainRoadKinds,
  mountainRoadPoints,
} from "../lib/roadNetwork";
import { MUDFEST_HILL, MUDFEST_CENTER } from "../lib/mudfest";

/** Places that are reached some other way, with the reason. */
const OFF_ROAD: Record<string, string> = {
  // The store sits at the back of its own paved lot, whose front edge meets
  // the northwest road (lib/buckys.ts; __tests__/buckys.test.ts checks it).
  buckys: "paved lot opens onto the road",
  // Inside the army base fence, on the base's own flat pad (lib/armyBase.ts).
  buckysArmy: "on the army base pad",
  // The little roadside Bucky's: each lot's front meets the road
  // (__tests__/miniBuckys.test.ts checks it).
  "buckys:mini-mudfest": "paved lot opens onto the road",
  "buckys:mini-mountain": "paved lot opens onto the road",
  "buckys:mini-army": "paved lot opens onto the road",
  // An open stunt field you drive onto from the grass (lib/stuntRamp.ts).
  stuntRamp: "open stunt field",
  // A 1.8 km drag strip on open ground, starting at the stunt park (lib/speedStrip.ts).
  speedStrip: "open drag strip",
  // The Long Launch's run-up starts on open ground at the stunt park's south fence (lib/stuntPark.ts).
  longLaunch: "open launch run-up",
  // Mudfest Mud Trucks: the sales office is at the back of its dirt display
  // lot; the driveway meets the lot's front edge (lib/mudfest.ts).
  mudDealer: "dirt lot opens onto its driveway",
  mudfestSwamp: "the middle of a swamp inside the Mudfest mud park",
  rvTown: "RV Town's office stands on its own gravel lot inside the Mudfest mud park",
};
/** Mud pits keep their track a few meters back from the rim (mudPatches tests). */
const PIT_GAP = 7.5;

describe("a road to every single thing", () => {
  it("every GPS place is within a few meters of a road", () => {
    // Pits inside Mudfest sit on the park's own mud trail loop instead.
    const far = DESTINATIONS.filter(
      (d) => !OFF_ROAD[d.id] && !(d.id.startsWith("deepMud") && inMudfest(d.x, d.z)),
    )
      .map((d) => ({ id: d.id, gap: distanceToRoad(d.x, d.z) - d.radius }))
      .filter((d) => d.gap > (d.id.startsWith("deepMud") ? PIT_GAP : 4));
    expect(far).toEqual([]);
  });

  it("roads never run through a building or a crop field", () => {
    const hits: string[] = [];
    for (const seg of roadSegmentsForTests()) {
      for (let i = 0; i <= 4; i++) {
        const p = { x: seg.x1 + ((seg.x2 - seg.x1) * i) / 4, z: seg.z1 + ((seg.z2 - seg.z1) * i) / 4 };
        for (const b of BUILDING_RECTS) if (inRect(p, b.rect)) hits.push(`${b.id}@${p.x.toFixed(0)},${p.z.toFixed(0)} ${seg.kind} ${seg.halfWidth} ${seg.x1.toFixed(0)},${seg.z1.toFixed(0)}`);
        for (const f of FIELDS) if (inRect(p, f.rect)) hits.push(`field ${f.id}@${p.x.toFixed(0)},${p.z.toFixed(0)}`);
      }
    }
    expect([...new Set(hits)]).toEqual([]);
  });

  it("town streets are asphalt and Mudfest roads are mud", () => {
    expect(roadInfluence(-417, -20).kind).toBe("asphalt");
    const muddy = roadSegmentsForTests().filter(
      (s) => Math.abs(s.x1 - MUDFEST_CENTER.x) < 120 && Math.abs(s.z1 - MUDFEST_CENTER.z) < 120,
    );
    expect(muddy.length).toBeGreaterThan(0);
    expect(muddy.every((s) => s.kind === "mud")).toBe(true);
  });

  it("the map gets every road as polylines", () => {
    const lines = roadPolylines();
    expect(lines.length).toBeGreaterThan(10);
    expect(lines.some((l) => l.kind === "concrete")).toBe(true);
  });
});

describe("the mountain", () => {
  it("is a real mountain, much bigger than the Mudfest hill, and away from it", () => {
    const top = heightAt(MOUNTAIN.x, MOUNTAIN.z);
    const foot = heightAt(MOUNTAIN.x + MOUNTAIN.radius + 40, MOUNTAIN.z);
    expect(top - foot).toBeGreaterThan(MUDFEST_HILL.height * 5);
    expect(Math.hypot(MOUNTAIN.x - MUDFEST_HILL.x, MOUNTAIN.z - MUDFEST_HILL.z)).toBeGreaterThan(1000);
  });

  it("has a switchback road to the top: concrete first, then dirt and mud, and steep", () => {
    const pts = mountainRoadPoints();
    const kinds = mountainRoadKinds(pts);
    expect(kinds[0]).toBe("concrete");
    const concrete = kinds.filter((k) => k === "concrete").length / kinds.length;
    expect(concrete).toBeGreaterThan(MOUNTAIN_CONCRETE_SHARE - 0.03);
    expect(concrete).toBeLessThan(MOUNTAIN_CONCRETE_SHARE + 0.03);
    expect(kinds.includes("mud")).toBe(true);
    // It ends at the summit, and the drivable surface climbs all the way.
    const last = pts[pts.length - 1];
    expect(Math.hypot(last.x - MOUNTAIN.x, last.z - MOUNTAIN.z)).toBeLessThan(1);
    let steepest = 0;
    for (let i = 1; i < pts.length; i++) {
      const rise = heightAt(pts[i].x, pts[i].z) - heightAt(pts[i - 1].x, pts[i - 1].z);
      steepest = Math.max(steepest, rise / Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    }
    expect(steepest).toBeGreaterThan(0.1); // hard to climb
    expect(steepest).toBeLessThan(0.6); // but never a wall
    // A switchback: the road turns back on itself at least twice.
    let turns = 0;
    for (let i = 2; i < pts.length; i++) {
      const a1 = Math.atan2(pts[i - 1].z - MOUNTAIN.z, pts[i - 1].x - MOUNTAIN.x);
      const a0 = Math.atan2(pts[i - 2].z - MOUNTAIN.z, pts[i - 2].x - MOUNTAIN.x);
      const a2 = Math.atan2(pts[i].z - MOUNTAIN.z, pts[i].x - MOUNTAIN.x);
      if (Math.sign(a1 - a0) !== Math.sign(a2 - a1)) turns++;
    }
    expect(turns).toBeGreaterThanOrEqual(2);
    // The road surface really sits on the road ribbon.
    const mid = pts[Math.floor(pts.length / 2)];
    expect(roadInfluence(mid.x, mid.z).t).toBeGreaterThan(0.5);
  });
});
