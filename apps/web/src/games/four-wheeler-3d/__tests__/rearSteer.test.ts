/**
 * Combines steer with their back wheels, like the real thing. In real Rapier
 * (same harness as farmMachinesDriving.test.ts) the rear wheels must do the
 * steering, the fronts stay straight, and a left stick still turns left.
 */
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import type { RapierContext } from "@react-three/rapier";
import {
  applyDriving,
  chassisMassProperties,
  configureVehicle,
} from "../lib/driving";
import { parkedPose, tuningFor } from "../lib/vehicles";
import { NEUTRAL } from "../lib/controls";

const require = createRequire(import.meta.url);
const rapierRequire = createRequire(require.resolve("@react-three/rapier"));
const R = rapierRequire("@dimforge/rapier3d-compat") as RapierContext["rapier"];
const dt = 1 / 60;
beforeAll(async () => {
  await R.init();
});

function ride(id: string) {
  const tuning = tuningFor(id);
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  world.createCollider(R.ColliderDesc.cuboid(1000, 1, 1000).setTranslation(0, -1, 0));
  const { width, height, length } = tuning.chassis;
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(0, parkedPose(tuning).chassisY + 0.05, 0)
      .setLinearDamping(0.1)
      .setAngularDamping(1)
      .setCcdEnabled(true),
  );
  const mass = chassisMassProperties(tuning);
  world.createCollider(
    R.ColliderDesc.cuboid(width / 2, height / 2, length / 2).setMassProperties(
      mass.mass,
      mass.centerOfMass,
      mass.principalAngularInertia,
      mass.angularInertiaLocalFrame,
    ),
    body,
  );
  const vehicle = world.createVehicleController(body);
  configureVehicle(vehicle, tuning);
  const state = { steerAngle: 0, engine: 0 };
  const step = (seconds: number, input = {}) => {
    let minUp = 1;
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      applyDriving(vehicle, tuning, { ...NEUTRAL, ...input }, state, dt, {});
      vehicle.updateVehicle(dt);
      world.step();
      const q = body.rotation();
      minUp = Math.min(minUp, 1 - 2 * (q.x * q.x + q.z * q.z));
    }
    return minUp;
  };
  const yaw = () => {
    const q = body.rotation();
    return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
  };
  step(2);
  return { world, body, vehicle, step, yaw, tuning };
}

describe("rear-wheel steering", () => {
  it("is on for the combines and off for everything else", () => {
    expect(tuningFor("combine").rearSteer).toBe(true);
    expect(tuningFor("bigcombine").rearSteer).toBe(true);
    expect(tuningFor("midtractor").rearSteer).toBeFalsy();
    expect(tuningFor("truck").rearSteer).toBeFalsy();
  });

  it.each(["combine", "bigcombine"])(
    "%s steers with its back wheels and still turns the way the stick says",
    (id) => {
      const r = ride(id);
      const front = ride("midtractor");
      try {
        r.step(5, { throttle: 1 });
        front.step(5, { throttle: 1 });
        const start = r.yaw(),
          frontStart = front.yaw();
        const minUp = r.step(3, { throttle: 1, steer: 1 });
        front.step(3, { throttle: 1, steer: 1 });
        // Rear wheels turned, fronts straight.
        expect(Math.abs(r.vehicle.wheelSteering(2) ?? 0)).toBeGreaterThan(0.05);
        expect(Math.abs(r.vehicle.wheelSteering(0) ?? 0)).toBeLessThan(1e-6);
        // Same turning direction as a front-steer tractor, and it stays upright.
        const turned = r.yaw() - start,
          frontTurned = front.yaw() - frontStart;
        expect(Math.abs(turned)).toBeGreaterThan(0.2);
        expect(Math.sign(turned)).toBe(Math.sign(frontTurned));
        expect(minUp).toBeGreaterThan(0.7);
      } finally {
        r.world.free();
        front.world.free();
      }
    },
  );
});
