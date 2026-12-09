/**
 * Tesla Autopilot to Bucky's: the route reaches a charger bay at the nearest
 * station from roads and from deep woods, and a simulated drive at full
 * speed never touches a tree, then stops in the bay. Only Teslas get it,
 * it turns itself on at 15%, and a kid can always take over.
 */
import { describe, expect, it } from "vitest";
import { AUTOPILOT_STARTS, drive, freeSpot } from "./autopilotSim";
import {
  armForRide,
  autoTrigger,
  crossesWater,
  AUTOPILOT_TRIGGER,
  hasAutopilot,
  kidTookOver,
  nearestRoad,
  planRoute,
  roadGraph,
} from "../lib/autopilot";
import { nearestStation } from "../lib/buckys";
import { distanceToRoad, isRoad } from "../lib/terrain";

describe("Autopilot at 15% (QA: it never switched on)", () => {
  it("starts at exactly 15.0%", () => {
    const arm = { armed: true };
    armForRide(arm, "my-y");
    expect(autoTrigger(arm, 15.0, "teslay")).toBe(true);
  });
  it("starts right after loading (or getting in) already at 12%", () => {
    // A trip earlier this session left it disarmed; a new ride arms fresh.
    const arm = { armed: false, rideId: "old-ride" };
    armForRide(arm, "my-y");
    expect(autoTrigger(arm, 12, "teslay")).toBe(true);
  });
  it("starts when the battery drains down past 15.3%", () => {
    const arm = { armed: true };
    armForRide(arm, "my-y");
    expect(autoTrigger(arm, 15.3, "teslay")).toBe(false);
    expect(autoTrigger(arm, 15.1, "teslay")).toBe(false);
    expect(autoTrigger(arm, 14.99, "teslay")).toBe(true);
  });
  it("starts again when you get back in at 12% after hopping out mid-trip (QA)", () => {
    const arm = { armed: true };
    armForRide(arm, "my-y");
    expect(autoTrigger(arm, 12, "teslay")).toBe(true);
    (arm as { armed: boolean }).armed = false; // the trip started, then the kid hopped out
    armForRide(arm, "my-y", true); // and climbed back in
    expect(autoTrigger(arm, 12, "teslay")).toBe(true);
  });
  it("doesn't start on getting back in after Cancel, until charged past 15%", () => {
    const arm: { armed: boolean; cancelled?: boolean } = { armed: true };
    armForRide(arm, "my-y");
    arm.armed = false;
    arm.cancelled = true; // Cancel
    armForRide(arm, "my-y", true);
    expect(autoTrigger(arm, 12, "teslay")).toBe(false);
    expect(autoTrigger(arm, 60, "teslay")).toBe(false); // charged up
    expect(autoTrigger(arm, 15, "teslay")).toBe(true);
  });
  it("stays off after a trip or Cancel in the same ride until charged past 15%", () => {
    const arm = { armed: true };
    armForRide(arm, "my-y");
    arm.armed = false; // the trip (or Cancel)
    armForRide(arm, "my-y"); // hopping back in the same ride
    expect(autoTrigger(arm, 13, "teslay")).toBe(false);
    expect(autoTrigger(arm, 40, "teslay")).toBe(false);
    expect(autoTrigger(arm, 15, "teslay")).toBe(true);
  });
});

describe("Tesla Autopilot", () => {
  it("is only in Teslas: every other ride has to be driven", () => {
    for (const id of ["tesla", "teslas", "teslax", "teslay", "cybertruck"]) expect(hasAutopilot(id)).toBe(true);
    for (const id of ["lambo", "truck", "atv", "semi", "ebike", null]) expect(hasAutopilot(id)).toBe(false);
  });

  it("turns on by itself at 15% battery, and not again after a cancel until it is charged", () => {
    const arm = { armed: true };
    expect(autoTrigger(arm, 40, "tesla")).toBe(false);
    expect(autoTrigger(arm, AUTOPILOT_TRIGGER, "tesla")).toBe(true);
    // It switched on, then the kid cancelled: the runtime disarms it.
    arm.armed = false;
    expect(autoTrigger(arm, 12, "tesla")).toBe(false);
    expect(autoTrigger(arm, 9, "tesla")).toBe(false);
    // Charged back up above 15%: armed again for next time.
    expect(autoTrigger(arm, 60, "tesla")).toBe(false);
    expect(autoTrigger(arm, 15, "tesla")).toBe(true);
    expect(autoTrigger({ armed: true }, 5, "lambo")).toBe(false);
  });

  it("hands the wheel back the moment a kid presses a drive key", () => {
    expect(kidTookOver({ throttle: 1, steer: 0, brake: 0 })).toBe(true);
    expect(kidTookOver({ throttle: 0, steer: -1, brake: 0 })).toBe(true);
    expect(kidTookOver({ throttle: 0, steer: 0, brake: 1 })).toBe(true);
    // A wobbly phone tilt is not a takeover.
    expect(kidTookOver({ throttle: 0, steer: 0.3, brake: 0 })).toBe(false);
  });

  it("builds one joined-up road graph", () => {
    const g = roadGraph();
    expect(g.nodes.length).toBeGreaterThan(500);
    expect(g.segs.length).toBeGreaterThan(500);
  });

  it("routes along the roads to a charger bay at the nearest station", () => {
    // Out on a long country road, far from any station.
    const start = nearestRoad({ x: 0, z: 400 }).q;
    expect(distanceToRoad(start.x, start.z)).toBeLessThan(0.5);
    const route = planRoute(start);
    expect(route.site).toBe(nearestStation(start.x, start.z));
    const end = route.points[route.points.length - 1];
    expect(Math.hypot(end.x - route.bay.x, end.z - route.bay.z)).toBeLessThan(0.01);
    // Most of the way is on roads.
    let onRoads = 0,
      total = 0;
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1],
        b = route.points[i];
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 5);
      for (let k = 0; k < n; k++) {
        const t = k / n;
        total++;
        if (isRoad(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) onRoads++;
      }
    }
    expect(onRoads / total).toBeGreaterThan(0.6);
  });

  it("never plans a straight line through the lake", () => {
    // Right where the first browser run drove into the water.
    const route = planRoute({ x: -238.6, z: 357.7 });
    for (let i = 1; i < route.points.length; i++) expect(crossesWater(route.points[i - 1], route.points[i]), `leg ${i}`).toBe(false);
  });

  // Hank: "not hit a single tree, not hit a single rock, and not hit anything".
  const STARTS = AUTOPILOT_STARTS;
  it.each(STARTS)("drives itself from %s to a charger with zero contacts", (_, near) => {
    const start = freeSpot(near.x, near.z);
    const run = drive({ ...start, heading: 0.7, speed: 0 });
    expect(run.contacts, `contacts from ${JSON.stringify(start)}`).toEqual([]);
    expect(run.hits).toBe(0);
    expect(run.done).toBe(true);
    expect(Math.hypot(run.pose.x - run.route.bay.x, run.pose.z - run.route.bay.z)).toBeLessThan(2.5);
    console.log(`AUTOPILOT ${_}: ${run.route.meters.toFixed(0)} m in ${run.seconds.toFixed(0)} s, top ${(run.maxSpeed * 2.237).toFixed(0)} mph, closest pass ${run.route.minClearance?.toFixed(2)} m, contacts ${run.hits}`);
  }, 240_000);
});

describe("Autopilot never loops forever (review)", () => {
  it("gives up after a few tries when it can't get anywhere", async () => {
    const { autopilotStep, createDrive, MAX_RETRIES, RAY_ANGLES } = await import("../lib/autopilot");
    const { tuningFor } = await import("../lib/vehicles");
    const [, start] = AUTOPILOT_STARTS[0];
    const at = freeSpot(start.x, start.z);
    const d = createDrive(planRoute(at, { heading: 0 }));
    // Boxed in: every ray sees a wall right ahead, and the car never moves.
    const rays = RAY_ANGLES.map((angle) => ({ angle, dist: 0.5 }));
    const pose = { x: at.x, z: at.z, heading: 0, speed: 0 };
    for (let t = 0; t < 600 && !d.gaveUp; t += 1 / 30) autopilotStep(d, pose, rays, tuningFor("teslay"), 1 / 30, 120);
    expect(d.gaveUp).toBe(true);
    expect(d.retries).toBe(MAX_RETRIES + 1);
    expect(autopilotStep(d, pose, rays, tuningFor("teslay"), 1 / 30, 120)).toEqual({ throttle: 0, steer: 0, brake: 1 });
  }, 120_000);
});
