import { describe, expect, it } from "vitest";

import { VEHICLE_IDS, parkedPose, tuningFor } from "../lib/vehicles";

/**
 * A parked ride has to stand the way the live ride stands: tires ON the
 * ground, body held up by settled springs. Before this, parked wheels were
 * drawn half a chassis too low and sank into the terrain.
 */
describe("parkedPose", () => {
  it("puts the ATV's tires exactly on the ground", () => {
    const t = tuningFor("atv");
    const pose = parkedPose(t);
    expect(pose.wheelY - t.wheelRadius).toBeCloseTo(0, 6);
  });

  it("puts the 18-wheeler's tires exactly on the ground", () => {
    const t = tuningFor("semi");
    const pose = parkedPose(t);
    expect(pose.wheelY - t.wheelRadius).toBeCloseTo(0, 6);
  });

  it("hangs the chassis a settled spring above the wheel centres", () => {
    for (const id of ["atv", "semi"] as const) {
      const t = tuningFor(id);
      const pose = parkedPose(t);
      // The mount sits at the bottom of the chassis, the wheel one settled
      // suspension below it.
      const mountY = pose.chassisY + t.wheelPositions[0][1];
      expect(mountY - pose.suspension).toBeCloseTo(pose.wheelY, 6);
    }
  });

  it("settles the spring shorter than rest but never past zero", () => {
    for (const id of VEHICLE_IDS) {
      const t = tuningFor(id);
      const pose = parkedPose(t);
      expect(pose.suspension).toBeGreaterThanOrEqual(0);
      expect(pose.suspension).toBeLessThan(t.suspension.restLength);
      // The squash stays inside what the spring is allowed to travel.
      expect(t.suspension.restLength - pose.suspension).toBeLessThanOrEqual(
        t.suspension.maxTravel,
      );
    }
  });

  it("matches the hand-checked ATV numbers", () => {
    const pose = parkedPose(tuningFor("atv"));
    // squash = 9.81 / (4 * 32) = 0.0766
    expect(pose.suspension).toBeCloseTo(0.2234, 3);
    expect(pose.wheelY).toBeCloseTo(0.35, 6);
    expect(pose.chassisY).toBeCloseTo(0.8734, 3);
  });

  it("lifts every ride clear of the ground it used to sink into", () => {
    for (const id of VEHICLE_IDS) {
      const t = tuningFor(id);
      const pose = parkedPose(t);
      const old = t.wheelRadius + t.suspension.restLength;
      expect(pose.chassisY).toBeGreaterThan(old - t.chassis.height / 2);
      // The old wheel centre sat a half chassis low, so the tire was buried.
      expect(pose.wheelY).toBeGreaterThan(old - t.suspension.restLength - 0.001);
    }
  });
});
