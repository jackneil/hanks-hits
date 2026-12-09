/**
 * The Tesla phone app: it lists only Teslas, counts miles and barrel rolls
 * per ride, and "Drive to you" brings the car to a clear spot beside you
 * without touching anything.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { ownedTeslas, fullRange } from "../components/ui/phone/TeslaApp";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { fuelTick, saveFuel, setLiveFuel, startFuel, stopFuel } from "../lib/fuelSession";
import { addBarrelRoll } from "../lib/teslaStats";
import { createDrive } from "../lib/autopilot";
import { clearanceAt, solidsIn } from "../lib/autopilotPlan";
import { planSummon, startSummon, stopSummon, summonBlocker, summonTakenOver, summonFlight, summonFlightStep, summonState, summonStep, type SummonPose } from "../lib/summon";
import { heightAt } from "../lib/terrain";
import { tuningFor } from "../lib/vehicles";
import { distanceToRoad } from "../lib/terrain";
import { RAY_OFF_ROAD, RAY_ON_ROAD } from "../lib/autopilot";
import { castRays, freeSpot, outline } from "./autopilotSim";
import type { FleetVehicle } from "../lib/adventureTypes";

const base = () => structuredClone(defaultProgress.adventure.fleet["starter-atv"]) as FleetVehicle;
const ride = (id: string, type: string, x = -400, z = 12, extra: Partial<FleetVehicle> = {}): FleetVehicle => ({
  ...base(),
  id,
  type,
  position: { x, y: 3, z },
  heading: 0,
  ...extra,
});

beforeEach(() => {
  useFourWheeler3dStore.setState({ progress: structuredClone(defaultProgress) });
});

describe("the Tesla app", () => {
  it("lists only the Teslas", () => {
    const fleet = {
      a: ride("a", "tesla"),
      b: ride("b", "cybertruck"),
      c: ride("c", "lambo"),
      d: ride("d", "atv"),
      e: ride("e", "teslay"),
    };
    expect(ownedTeslas(fleet).map((v) => v.id).sort()).toEqual(["a", "b", "e"]);
    expect(fullRange(fleet.a)).toBe(620);
    expect(fullRange(fleet.b)).toBe(320);
  });

  it("counts the miles driven and the barrel rolls on each ride", () => {
    const v = ride("my-roadster", "tesla");
    useFourWheeler3dStore.getState().updateProgress((p) => ({
      ...p,
      adventure: { ...p.adventure, fleet: { ...p.adventure.fleet, [v.id]: v }, activeVehicleId: v.id },
    }));
    startFuel(v.id, "tesla");
    setLiveFuel(100);
    // One minute at 60 mph is one mile.
    for (let i = 0; i < 60 * 60; i++) fuelTick(1 / 60, 60 / 2.237, 1, tuningFor("tesla").maxSpeed);
    saveFuel();
    stopFuel();
    addBarrelRoll();
    addBarrelRoll();
    const after = useFourWheeler3dStore.getState().progress.adventure.fleet[v.id];
    expect(after.miles).toBeGreaterThan(0.95);
    expect(after.miles).toBeLessThan(1.05);
    expect(after.barrelRolls).toBe(2);
  });

  it("says kindly why it can't come", () => {
    // On dry land, well away from the lake.
    const me = { x: 500, z: 0, inRideId: null };
    expect(summonBlocker(ride("x", "lambo", 600, 100), me)).toMatch(/Only Teslas/);
    expect(summonBlocker(ride("x", "tesla", 600, 100, { fuel: 2 }), me)).toMatch(/battery is too low/);
    expect(summonBlocker(ride("x", "tesla", 600, 100), { ...me, inRideId: "x" })).toMatch(/already sitting in it/);
    expect(summonBlocker(ride("x", "tesla", 600, 100), me)).toBeNull();
    // A sea car bobbing out in the lake can't drive to you.
    expect(summonBlocker(ride("x", "kingofsea", 100, 100), me)).toMatch(/floating in the lake/);
  });

  it.each([
    ["across town", { x: -238.6, z: 357.7 }, { x: -400, z: 12 }],
    ["through the forest", { x: -1300, z: 300 }, { x: -1100, z: 420 }],
  ])("Drive to you brings it %s to a spot beside you with zero contacts", (_, carAt, meAt) => {
    const car = freeSpot(carAt.x, carAt.z),
      me = freeSpot(meAt.x, meAt.z);
    const v = ride("summoned", "tesla", car.x, car.z, { heading: 0.7 });
    const route = planSummon(v, me, []);
    const drive = createDrive(route);
    const pose: SummonPose = { x: car.x, z: car.z, heading: 0.7, speed: 0, steerAngle: 0 };
    const tuning = tuningFor("tesla");
    let local = solidsIn({ minX: pose.x - 140, maxX: pose.x + 140, minZ: pose.z - 140, maxZ: pose.z + 140 }, 0),
      at = { x: pose.x, z: pose.z },
      contacts = 0;
    for (let t = 0; t < 400 && !drive.done; t += 1 / 30) {
      if (Math.hypot(pose.x - at.x, pose.z - at.z) > 20) {
        at = { x: pose.x, z: pose.z };
        local = solidsIn({ minX: pose.x - 140, maxX: pose.x + 140, minZ: pose.z - 140, maxZ: pose.z + 140 }, 0);
      }
      const reach = distanceToRoad(pose.x, pose.z) < 6 ? RAY_ON_ROAD : RAY_OFF_ROAD;
      summonStep(drive, pose, castRays(pose, local, reach), tuning, 1 / 30, reach);
      const near = { circles: local.circles.filter((k) => Math.abs(k.x - pose.x) < 8 && Math.abs(k.z - pose.z) < 8), rects: local.rects, lots: local.lots };
      if (outline(pose).some((q) => clearanceAt(near, q.x, q.z) < 0.01)) contacts++;
    }
    expect(contacts).toBe(0);
    expect(drive.done).toBe(true);
    // Parked right beside you (not on top of you).
    const d = Math.hypot(pose.x - me.x, pose.z - me.z);
    expect(d).toBeLessThan(14);
    expect(d).toBeGreaterThan(2);
  }, 120_000);

  it("flies a far-away Roadster to you when the battery allows, and drives otherwise", () => {
    const me = { x: -400, z: 40 };
    const far = ride("far", "tesla", 300, 600, { fuel: 90, parts: ["battery-long"] });
    expect(summonFlight(far, me)).not.toBeNull();
    // Close by, or a Cybertruck, or not enough battery for the regular one: drive.
    expect(summonFlight(ride("near", "tesla", -250, 40), me)).toBeNull();
    expect(summonFlight(ride("ct", "cybertruck", 300, 600), me)).toBeNull();
    expect(summonFlight(ride("low", "tesla", 300, 600, { fuel: 30 }), me)).toBeNull();
  });

  it("lands a flying summon softly on a clear spot beside you", () => {
    const me = { x: -400, z: 40 };
    const v = ride("flyer", "tesla", 300, 600, { fuel: 90, parts: ["battery-long"] });
    startSummon(v, me, []);
    expect(summonState.flight).not.toBeNull();
    let highest = 0,
      landed = false,
      touchdown = 0;
    for (let t = 0; t < 120 && !landed; t += 1 / 30) {
      const before = summonState.flight!.state.y;
      landed = summonFlightStep(1 / 30);
      const s = summonState.flight!.state;
      const above = s.y - Math.max(0, heightAt(s.x, s.z));
      highest = Math.max(highest, above);
      // How fast it sinks over the last few meters: a soft landing, not a drop.
      if (above < 4) touchdown = Math.max(touchdown, (before - s.y) * 30);
    }
    expect(touchdown).toBeLessThan(2.5);
    const s = summonState.flight!.state;
    stopSummon();
    expect(landed).toBe(true);
    expect(highest).toBeGreaterThan(30);
    const d = Math.hypot(s.x - me.x, s.z - me.z);
    expect(d).toBeLessThan(20);
    const near = solidsIn({ minX: s.x - 8, maxX: s.x + 8, minZ: s.z - 8, maxZ: s.z + 8 }, 0);
    expect(clearanceAt(near, s.x, s.z)).toBeGreaterThan(2);
  }, 60_000);
});

describe("getting into a Tesla that is still on its way", () => {
  it("hands it to the kid: the summon lets go", () => {
    // Review: the summon kept moving and saving the car under the kid.
    expect(summonTakenOver("t1", "t1", "vehicle")).toBe(true);
    expect(summonTakenOver("t1", "t1", "aircraft")).toBe(true);
    // On foot the parked Tesla can still be the "active" ride: keep coming.
    expect(summonTakenOver("t1", "t1", "foot")).toBe(false);
    expect(summonTakenOver("t1", "other", "vehicle")).toBe(false);
  });
});

describe("getting into a summoned Tesla saves where it really is (review)", () => {
  it("moves the saved spot to the live pose and ends the summon", async () => {
    const { takeOverSummon, useSummon } = await import("../lib/summon");
    const a = structuredClone(defaultProgress.adventure);
    const id = Object.keys(a.fleet)[0];
    useSummon.setState({ rideId: id, meters: 10, flying: false });
    summonState.pose = { x: 123, z: -45, heading: 1, speed: 4, steerAngle: 0 };
    summonState.flight = null;
    const next = takeOverSummon(a, id);
    expect(next.fleet[id].position.x).toBe(123);
    expect(next.fleet[id].position.z).toBe(-45);
    expect(next.fleet[id].heading).toBe(1);
    expect(useSummon.getState().rideId).toBeNull();
    // Not being summoned: nothing changes.
    expect(takeOverSummon(next, id)).toBe(next);
  });
});
