/**
 * The Farm Equipment machines in real Rapier, the same harness as
 * driving.test.ts: tall combines and big tractors must stay on their wheels
 * at full lock, on a banked rough field and under hard braking.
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

function ride(id: string, roughGround = false) {
  const tuning = tuningFor(id);
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  if (roughGround) {
    // Eight-degree cross slope with rolling 30cm rises, like driving.test.ts.
    const segments = 128;
    const heights = new Float32Array((segments + 1) ** 2);
    for (let x = 0; x <= segments; x++)
      for (let z = 0; z <= segments; z++) {
        const wx = (x / segments - 0.5) * 512;
        const wz = (z / segments - 0.5) * 512;
        heights[x * (segments + 1) + z] = wx * 0.14 + 0.3 * Math.sin(wz / 6);
      }
    world.createCollider(
      R.ColliderDesc.heightfield(segments, segments, heights, {
        x: 512,
        y: 1,
        z: 512,
      }),
    );
  } else {
    world.createCollider(
      R.ColliderDesc.cuboid(1000, 1, 1000).setTranslation(0, -1, 0),
    );
  }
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
  const step = (seconds: number, input = {}, boost = 1) => {
    let minUp = 1;
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      applyDriving(vehicle, tuning, { ...NEUTRAL, ...input }, state, dt, {
        boost,
      });
      vehicle.updateVehicle(dt);
      world.step();
      const q = body.rotation();
      minUp = Math.min(minUp, 1 - 2 * (q.x * q.x + q.z * q.z));
    }
    return minUp;
  };
  step(2);
  return { world, body, vehicle, step, tuning };
}

const MACHINES = ["midtractor", "bigtractor", "combine", "bigcombine"];

describe("farm machines in real Rapier", () => {
  it.each(MACHINES)("%s rides on its wheels and reaches work speed", (id) => {
    const r = ride(id);
    try {
      // Standing on its springs, not dragging its belly on the ground.
      expect(r.body.translation().y).toBeGreaterThan(
        r.tuning.chassis.height / 2 + r.tuning.wheelRadius * 0.8,
      );
      r.step(8, { throttle: 1 });
      expect(r.body.translation().z).toBeGreaterThan(10);
      expect(r.vehicle.currentVehicleSpeed()).toBeGreaterThan(
        r.tuning.maxSpeed * 0.6,
      );
    } finally {
      r.world.free();
    }
  });

  it.each(
    MACHINES.flatMap((id) => [
      [id, 1],
      [id, 2],
    ]),
  )(
    "%s stays on its wheels through full-lock turns at boost %s",
    (id, boost) => {
      const r = ride(id as string);
      try {
        r.step(8, { throttle: 1 }, boost as number);
        const minUp = r.step(8, { throttle: 1, steer: 1 }, boost as number);
        expect(minUp).toBeGreaterThan(0.7);
      } finally {
        r.world.free();
      }
    },
  );

  it.each(MACHINES)("%s corners on a banked rough field", (id) => {
    const r = ride(id, true);
    try {
      r.step(6, { throttle: 1 });
      const minUp = r.step(8, { throttle: 1, steer: 1 });
      expect(minUp).toBeGreaterThan(0.6);
    } finally {
      r.world.free();
    }
  });

  it.each(MACHINES)("%s brakes to a stop without a nose-over", (id) => {
    const r = ride(id);
    try {
      r.step(8, { throttle: 1 });
      let slowest = Infinity,
        minUp = 1;
      // Rapier lets a braked ride creep a little once stopped (the quad does
      // too), so this checks that it really came to a stop within 4 seconds.
      for (let i = 0; i < 16; i++) {
        minUp = Math.min(minUp, r.step(0.25, { brake: 1 }));
        slowest = Math.min(slowest, Math.abs(r.vehicle.currentVehicleSpeed()));
      }
      expect(slowest).toBeLessThan(0.5);
      expect(minUp).toBeGreaterThan(0.7);
    } finally {
      r.world.free();
    }
  });
});
