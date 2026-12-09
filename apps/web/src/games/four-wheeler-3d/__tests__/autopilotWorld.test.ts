/**
 * QA round 3: Autopilot nosed into the Fence Station train platform (the
 * planner only knew a hand list of solids), summon parked 25 m away by the
 * lake, and an electric ride at the gas pumps got no hint.
 *   - Anything solid the live world reports (components/worldSolids.ts) is
 *     planned round, and a jam is remembered so the next plan goes another way.
 *   - Replanning keeps the trip's goal (a summon never turns into a Bucky's run).
 *   - Summon parks on a dry, clear spot 6-8 m from you.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createDrive, planRoute, replan, type P } from "../lib/autopilot";
import { clearanceAt, setWorldSolidsProvider, solidsIn, type WorldSolids } from "../lib/autopilotPlan";
import { summonSpot } from "../lib/summon";
import { waterDepthAt } from "../lib/water";
import { electricAtPumps, nearestChargerBay } from "../lib/fuelStops";
import { BUCKYS_SITE, lotToWorld } from "../lib/buckys";
import { defaultProgress } from "../lib/store";
import { drive, freeSpot } from "./autopilotSim";

afterEach(() => setWorldSolidsProvider(null));

/** The smallest gap between a route and a box. */
function closest(points: P[], r: { minX: number; maxX: number; minZ: number; maxZ: number }) {
  let best = Infinity;
  for (let i = 1; i < points.length; i++)
    for (let t = 0; t <= 1; t += 0.05) {
      const x = points[i - 1].x + (points[i].x - points[i - 1].x) * t,
        z = points[i - 1].z + (points[i].z - points[i - 1].z) * t;
      best = Math.min(best, Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ)));
    }
  return best;
}

describe("Autopilot plans round everything solid in the world", () => {
  it("goes round a platform only the live world knows about, and drives it with zero contacts", () => {
    const from = freeSpot(-437, 18);
    const before = planRoute(from, { heading: 0 });
    // A long platform right across the first stretch of the planned way.
    const a = before.points[Math.min(2, before.points.length - 1)];
    const platform = { minX: a.x - 14, maxX: a.x + 14, minZ: a.z - 3, maxZ: a.z + 3 };
    const world: WorldSolids = { circles: [], rects: [platform] };
    setWorldSolidsProvider(() => world);
    const after = planRoute(from, { heading: 0 });
    expect(closest(after.points, platform)).toBeGreaterThan(1.5);
    const run = drive({ ...from, heading: 0, speed: 0 });
    expect(run.contacts).toEqual([]);
    expect(run.done).toBe(true);
  }, 120_000);

  it("remembers a jam and replans round it, keeping the trip's goal", () => {
    const from = freeSpot(-437, 18);
    const goal = freeSpot(-300, 160);
    const s = createDrive(planRoute(from, { goal, heading: 0 }));
    const firstLeg = s.route.points[Math.min(2, s.route.points.length - 1)];
    replan(s, { ...from, heading: 0 }, firstLeg);
    expect(s.blocked).toHaveLength(1);
    expect(s.route.goal).toEqual(goal);
    // It still ends at the goal, not at Bucky's...
    const end = s.route.points[s.route.points.length - 1];
    expect(Math.hypot(end.x - goal.x, end.z - goal.z)).toBeLessThan(40);
    // ...and goes round the spot it got stuck on.
    const near = solidsIn({ minX: firstLeg.x - 10, maxX: firstLeg.x + 10, minZ: firstLeg.z - 10, maxZ: firstLeg.z + 10 }, 0);
    expect(clearanceAt(near, firstLeg.x, firstLeg.z)).toBeLessThan(0.5);
  });
});

describe("Summon parks right beside you", () => {
  it("finds a dry, clear spot 6-8 m away, even at the lake shore", () => {
    for (const me of [freeSpot(-370, 60), freeSpot(-400, 40), freeSpot(300, -380), freeSpot(-437, 18)]) {
      const spot = summonSpot(me, { x: me.x - 200, z: me.z });
      expect(spot).not.toBeNull();
      const d = Math.hypot(spot!.x - me.x, spot!.z - me.z);
      expect(d).toBeGreaterThan(5.5);
      expect(d).toBeLessThan(8.5);
      expect(waterDepthAt(spot!.x, spot!.z)).toBe(0);
    }
  });
});

describe("an electric ride at the gas pumps", () => {
  it("is spotted riding or on foot, and pointed at the nearest charger bay", () => {
    const pump = lotToWorld((BUCKYS_SITE.layout.gas.minX + BUCKYS_SITE.layout.gas.maxX) / 2, (BUCKYS_SITE.layout.gas.minZ + BUCKYS_SITE.layout.gas.maxZ) / 2, BUCKYS_SITE);
    const a = structuredClone(defaultProgress.adventure);
    const base = Object.values(a.fleet)[0];
    a.fleet["my-ct"] = { ...base, id: "my-ct", type: "cybertruck", position: { x: pump.x, y: 0, z: pump.z } };
    a.activeVehicleId = "my-ct";
    expect(electricAtPumps(a, "vehicle", pump)?.id).toBe("my-ct");
    expect(electricAtPumps(a, "foot", { x: pump.x + 2, z: pump.z })?.id).toBe("my-ct");
    // A gas ride at the pumps is right where it should be.
    a.fleet["my-ct"] = { ...a.fleet["my-ct"], type: "truck" };
    expect(electricAtPumps(a, "vehicle", pump)).toBeNull();
    const bay = nearestChargerBay(pump);
    expect(Math.hypot(bay.x - pump.x, bay.z - pump.z)).toBeLessThan(80);
  });
});
