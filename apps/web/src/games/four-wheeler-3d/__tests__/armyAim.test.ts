import { describe, expect, it } from "vitest";

import { armyScopeType, aimShot, barrelPitch, maxRange, shotLanding, turretYawTo } from "../lib/armyAim";
import { MILITARY } from "../lib/armyCatalog";
import { slewAngle } from "../lib/armyDrive";
import { WEAPONS } from "../lib/armyWeapons";
import { SCOPE_MOUSE_SPEED, resetScopeMount, scopeLook, scopeMount, turnScope } from "../lib/scopeAim";
import { huntKeyWorks } from "../lib/hunting";

// Sloped ground (uphill one way, downhill the other) the scope can see across.
const hills = (x: number, z: number) => 0.03 * x - 0.02 * z;

describe("aim the tank like the rifle", () => {
  it("lets every armed army ride but jets raise the scope, only while riding it", () => {
    for (const spec of MILITARY) {
      const want = spec.cls === "jet" ? null : spec.type;
      expect(armyScopeType("vehicle", spec.type), spec.type).toBe(want);
      expect(armyScopeType("foot", spec.type)).toBeNull();
    }
    expect(armyScopeType("vehicle", "atv")).toBeNull();
    // G always gets through, on a ride too.
    expect(huntKeyWorks("scope", "vehicle")).toBe(true);
  });

  it("uses the rifle's own mouse speed", () => {
    expect(SCOPE_MOUSE_SPEED).toBe(0.0009);
    scopeLook.yaw = 0;
    scopeLook.pitch = 0;
    turnScope(100, 0, SCOPE_MOUSE_SPEED);
    expect(scopeLook.yaw).toBeCloseTo(-0.09);
    scopeLook.yaw = 0;
  });

  it("swings the turret round until it points at the crosshair", () => {
    const ride = { x: 10, z: -20, heading: 0.7 };
    for (const aim of [
      { x: 60, z: -20 },
      { x: -40, z: 30 },
      { x: 10, z: -200 },
    ]) {
      const want = turretYawTo(ride, aim);
      let yaw = 0;
      for (let i = 0; i < 400; i++) yaw = slewAngle(yaw, turretYawTo(ride, aim), 1.1, 1 / 60);
      expect(Math.abs(Math.atan2(Math.sin(yaw - want), Math.cos(yaw - want)))).toBeLessThan(1e-6);
      // Pointing along the ride's heading plus the turret's turn hits the aim.
      const world = ride.heading + yaw;
      const toAim = Math.atan2(aim.x - ride.x, aim.z - ride.z);
      expect(Math.abs(Math.atan2(Math.sin(world - toAim), Math.cos(world - toAim)))).toBeLessThan(1e-6);
    }
  });

  it("lands the shell on the crosshair spot, uphill or down, near or far", () => {
    for (const spec of MILITARY) {
      const weapon = WEAPONS[spec.weapon];
      if (weapon.gravity <= 0) continue;
      // Within the gun's reach (uphill shortens it a little).
      const reach = Math.min(maxRange(weapon) * 0.6, 600);
      for (const [dist, angle] of [
        [40, 0.3],
        [reach * 0.5, 2.1],
        [reach, -1.2],
      ] as const) {
        const muzzle = { x: 5, y: hills(5, 5) + spec.height, z: 5 };
        const tx = muzzle.x + Math.sin(angle) * dist,
          tz = muzzle.z + Math.cos(angle) * dist;
        const aim = { x: tx, y: hills(tx, tz), z: tz };
        const v = aimShot(muzzle, aim, weapon, spec.weapon);
        const landed = shotLanding(muzzle, v, weapon.gravity, hills);
        expect(Math.hypot(landed.x - aim.x, landed.z - aim.z), `${spec.type} at ${Math.round(dist)} m`).toBeLessThan(
          Math.max(1.5, dist * 0.01),
        );
      }
    }
  });

  it("lifts the barrel for a far shot and lobs the howitzer high", () => {
    const cannon = WEAPONS.cannon;
    const from = { x: 0, y: 2, z: 0 };
    const near = barrelPitch(aimShot(from, { x: 0, y: 0, z: 50 }, cannon, "cannon"));
    const far = barrelPitch(aimShot(from, { x: 0, y: 0, z: 500 }, cannon, "cannon"));
    expect(far).toBeGreaterThan(near);
    const lob = barrelPitch(aimShot(from, { x: 0, y: 0, z: 300 }, WEAPONS.howitzer, "howitzer"));
    expect(lob).toBeGreaterThan(Math.PI / 4);
  });

  it("puts the scope back on the hunter's shoulder", () => {
    scopeMount.height = 2.9;
    scopeMount.yawOnly = true;
    scopeMount.forward = 3;
    resetScopeMount();
    expect(scopeMount).toEqual({ height: 1.55, forward: 0, yawOnly: false });
  });
});
