/**
 * The realistic-handling pass: speed-sensitive steering, a real steering
 * speed, surface grip, the stability helper, the spring cap that lets heavy
 * machines carry their weight, the drawn body lean and the closer chase
 * camera. Pure maths first, then real Rapier for the bits that need physics.
 */
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import type { RapierContext } from "@react-three/rapier";
import {
  applyDriving,
  chassisMassProperties,
  configureVehicle,
  FULL_LOCK_SPEED,
  intendedYawRate,
  MUD_TRACTION_ALLOWANCE,
  stabilityCorrection,
  steerLock,
  steerStep,
  steeringTarget,
  tractionLimit,
} from "../lib/driving";
import {
  DEFAULT_MAX_SUSPENSION_FORCE,
  maxSuspensionForceFor,
  parkedPose,
  tuningFor,
  VEHICLE_TUNING,
} from "../lib/vehicles";
import {
  driveSurfaceAt,
  SURFACE_TRACTION,
  surfaceTraction,
} from "../lib/surface";
import { MUD_PATCHES } from "../lib/activities";
import { hubBounds, RUNWAY } from "../lib/landmarks";
import { roadInfluence } from "../lib/terrain";
import {
  createLean,
  leanTarget,
  MAX_BODY_ROLL,
  stepLean,
} from "../lib/bodyLean";
import {
  MAX_TURN_LOOK,
  speedPullBack,
  turnLookOffset,
  vehicleChaseFraming,
} from "../lib/camera";
import { createOrbit, presetCameraTarget } from "../lib/cameraPresets";
import { NEUTRAL } from "../lib/controls";

const MPH = 1 / 2.237;
const atv = tuningFor("atv");

describe("speed-sensitive steering", () => {
  it("gives full lock at walking pace and much less at highway speed", () => {
    for (const id of ["atv", "truck", "semi", "combine", "lambo"]) {
      const t = tuningFor(id);
      expect(steerLock(1, t)).toBeCloseTo(t.maxSteer, 6);
      expect(steerLock(FULL_LOCK_SPEED * 0.5, t)).toBeCloseTo(t.maxSteer, 6);
      if (t.maxSpeed > 40 * MPH)
        expect(steerLock(40 * MPH, t)).toBeLessThan(t.maxSteer * 0.5);
    }
  });

  it("never asks for more than the tires can roughly give", () => {
    // At speed the asked-for pull is grip x 1.25: a gentle push wide, never a snap.
    const v = 30 * MPH;
    const angle = steerLock(v, atv);
    const wheelbase = atv.wheelPositions[0][2] - atv.wheelPositions[2][2];
    const pullG = (v * v * Math.tan(angle)) / wheelbase / 9.81;
    expect(pullG).toBeLessThan(atv.frictionSlip * 1.3);
    expect(pullG).toBeGreaterThan(atv.frictionSlip);
  });

  it("shrinks the lock on slippery ground", () => {
    expect(steerLock(20, atv, 0.45)).toBeLessThan(steerLock(20, atv, 1));
  });

  it("only ever shrinks as speed rises", () => {
    let last = Infinity;
    for (let v = 0; v < 60; v += 1) {
      const lock = steerLock(v, atv);
      expect(lock).toBeLessThanOrEqual(last + 1e-12);
      last = lock;
    }
  });

  it("keeps right as negative wheel angle, reverse included", () => {
    expect(steeringTarget(1, 5, atv)).toBeLessThan(0);
    expect(steeringTarget(-1, -5, atv)).toBeGreaterThan(0);
  });
});

describe("steering speed", () => {
  const swing = (speed: number, from: number, to: number) => {
    let angle = from;
    for (let i = 1; i <= 240; i++) {
      angle = steerStep(angle, to, 1 / 60, speed, atv);
      if (Math.abs(angle - to) <= Math.abs(to - from) * 0.1) return i / 60;
    }
    return Infinity;
  };

  it("turns the wheels in over about steerTime instead of snapping", () => {
    const t = swing(0, 0, atv.maxSteer);
    expect(t).toBeGreaterThan(atv.steerTime * 0.6);
    expect(t).toBeLessThan(atv.steerTime * 1.5);
  });

  it("swings back to straight faster than it turns in", () => {
    expect(swing(0, atv.maxSteer, 0)).toBeLessThan(swing(0, 0, atv.maxSteer));
  });

  it("turns in more slowly at highway speed", () => {
    const lock = steerLock(25, atv);
    expect(swing(25, 0, lock)).toBeGreaterThan(swing(0, 0, atv.maxSteer));
  });

  it("gives big machines a slower wheel than the quad", () => {
    expect(tuningFor("combine").steerTime).toBeGreaterThan(atv.steerTime);
    expect(tuningFor("semi").steerTime).toBeGreaterThan(atv.steerTime);
  });
});

describe("stability helper", () => {
  it("leaves understeer and parking alone", () => {
    expect(stabilityCorrection(0.2, 0.5, 15, 1 / 60)).toBe(0);
    expect(stabilityCorrection(2, 0.1, 2, 1 / 60)).toBe(0);
  });

  it("takes some of a spin away, never more than the excess", () => {
    const fix = stabilityCorrection(1.2, 0.5, 15, 1 / 60);
    expect(fix).toBeLessThan(0);
    expect(Math.abs(fix)).toBeLessThan(0.7);
    // A tail swinging against the steering is caught too.
    expect(stabilityCorrection(-0.8, 0.3, 15, 1 / 60)).toBeGreaterThan(0);
  });

  it("holds the intended yaw rate to what the grip allows", () => {
    const yaw = intendedYawRate(20, 0.5, atv, 1);
    expect(Math.abs(yaw * 20)).toBeLessThanOrEqual(atv.frictionSlip * 9.81 + 1e-9);
  });
});

describe("tire grip and surfaces", () => {
  it("grips best on asphalt and least in mud", () => {
    const order = ["asphalt", "dirt", "grass", "sand", "mud"] as const;
    for (let i = 1; i < order.length; i++)
      expect(SURFACE_TRACTION[order[i]].grip).toBeLessThan(
        SURFACE_TRACTION[order[i - 1]].grip,
      );
    // The tail only ever gets a little looser, never a spin-out setting.
    for (const s of order)
      expect(surfaceTraction(s).rearGrip).toBeGreaterThanOrEqual(0.85);
  });

  it("reads mud pits, the runway, paved hub roads and dirt country roads", () => {
    const pit = MUD_PATCHES[0];
    expect(driveSurfaceAt(pit.x, pit.z)).toBe("mud");
    expect(driveSurfaceAt(RUNWAY.x, RUNWAY.z)).toBe("asphalt");
    let paved = false,
      dirt = false;
    for (let x = hubBounds.minX - 300; x < hubBounds.maxX + 300; x += 3)
      for (let z = hubBounds.minZ - 300; z < hubBounds.maxZ + 300; z += 3) {
        if (roadInfluence(x, z).t <= 0.5) continue;
        const inside =
          x > hubBounds.minX + 10 &&
          x < hubBounds.maxX - 10 &&
          z > hubBounds.minZ + 10 &&
          z < hubBounds.maxZ - 10;
        const outside =
          x < hubBounds.minX - 10 ||
          x > hubBounds.maxX + 10 ||
          z < hubBounds.minZ - 10 ||
          z > hubBounds.maxZ + 10;
        if (inside) paved ||= driveSurfaceAt(x, z) === "asphalt";
        if (outside) dirt ||= driveSurfaceAt(x, z) === "dirt";
      }
    expect(paved).toBe(true);
    expect(dirt).toBe(true);
  });

  it("gives race cars the stickiest tires and farm machines the least", () => {
    expect(tuningFor("racecar").frictionSlip).toBeGreaterThan(
      tuningFor("atv").frictionSlip,
    );
    expect(tuningFor("combine").frictionSlip).toBeLessThan(
      tuningFor("atv").frictionSlip,
    );
  });

  it("lets mud spin the wheels where traction control holds back elsewhere", () => {
    expect(tractionLimit(atv, 0.45, MUD_TRACTION_ALLOWANCE)).toBeGreaterThan(
      tractionLimit(atv, 0.45, 1),
    );
  });
});

describe("spring cap", () => {
  it("keeps Rapier's default for light rides and grows with mass", () => {
    expect(maxSuspensionForceFor(320)).toBe(DEFAULT_MAX_SUSPENSION_FORCE);
    expect(maxSuspensionForceFor(18000)).toBeGreaterThan(
      (18000 * 9.81) / 4 * 3,
    );
  });

  it("can hold up every ride's corner with room for a landing", () => {
    for (const t of Object.values(VEHICLE_TUNING))
      expect(t.suspension.maxForce).toBeGreaterThan(((t.mass * 9.81) / 4) * 2);
  });
});

describe("body lean", () => {
  const truck = tuningFor("truck");

  it("rolls a car outward in a corner and dips the nose under the brakes", () => {
    // Left turn: pull toward +X, so the body rolls right (positive about +Z).
    expect(leanTarget(5, 0, truck).roll).toBeGreaterThan(0);
    expect(leanTarget(-5, 0, truck).roll).toBeLessThan(0);
    expect(leanTarget(0, -6, truck).pitch).toBeGreaterThan(0);
    expect(leanTarget(0, 4, truck).pitch).toBeLessThan(0);
  });

  it("leans a bike into the corner instead", () => {
    expect(leanTarget(5, 0, tuningFor("bike"), true).roll).toBeLessThan(0);
  });

  it("rolls a tall truck more than a race car, and never past the limit", () => {
    expect(leanTarget(8, 0, truck).roll).toBeGreaterThan(
      leanTarget(8, 0, tuningFor("racecar")).roll,
    );
    expect(leanTarget(1e6, 0, truck).roll).toBe(MAX_BODY_ROLL);
    const broken = leanTarget(NaN, NaN, truck);
    expect(Math.abs(broken.roll) + Math.abs(broken.pitch)).toBe(0);
  });

  it("settles on its target the same way at 30 and 120 fps", () => {
    const settle = (fps: number) => {
      const s = createLean();
      for (let i = 0; i < fps * 2; i++)
        stepLean(s, { roll: 0.08, pitch: 0.03 }, 1 / fps, 8);
      return s;
    };
    expect(settle(30).roll).toBeCloseTo(0.08, 3);
    expect(settle(120).roll).toBeCloseTo(settle(30).roll, 3);
  });
});

describe("chase camera framing", () => {
  it("sits close behind small rides and still fits the big ones", () => {
    const quad = vehicleChaseFraming(1.9, 0.6);
    const combine = vehicleChaseFraming(8.4, 3.5);
    expect(quad.distance).toBeLessThan(5);
    expect(combine.distance).toBeGreaterThan(10);
    expect(quad.lookUp).toBeLessThan(1);
  });

  it("brings a land vehicle's chase view closer than the old 7.5 m floor", () => {
    const at = { x: 0, y: 0, z: 0 },
      out = { x: 0, y: 0, z: 0 };
    const near = presetCameraTarget(at, 0, 1.9, 4, createOrbit(), { ...out }, 0.75, 4.5);
    const old = presetCameraTarget(at, 0, 1.9, 4, createOrbit(), { ...out });
    expect(Math.hypot(near.x, near.z)).toBeLessThan(Math.hypot(old.x, old.z) * 0.7);
    // The straight-down views ignore it.
    const top = presetCameraTarget(at, 0, 1.9, 0, createOrbit(), { ...out }, 1, 4.5);
    const topOld = presetCameraTarget(at, 0, 1.9, 0, createOrbit(), { ...out });
    expect(top.y).toBeCloseTo(topOld.y, 6);
  });

  it("looks into the turn, a little, and pulls back slightly at speed", () => {
    expect(turnLookOffset(0.6, 15)).toBeGreaterThan(0);
    expect(turnLookOffset(-0.6, 15)).toBeLessThan(0);
    expect(turnLookOffset(50, 15)).toBe(MAX_TURN_LOOK);
    expect(turnLookOffset(0.6, 0)).toBe(0);
    expect(speedPullBack(0, 20)).toBe(1);
    expect(speedPullBack(20, 20)).toBeCloseTo(1.12, 6);
  });
});

// ---------------------------------------------------------------------------
// Real Rapier
// ---------------------------------------------------------------------------

const require = createRequire(import.meta.url);
const rapierRequire = createRequire(require.resolve("@react-three/rapier"));
const R = rapierRequire("@dimforge/rapier3d-compat") as RapierContext["rapier"];
const dt = 1 / 60;
beforeAll(async () => {
  await R.init();
});

function ride(id: string, conditions: Record<string, number> = {}) {
  const tuning = tuningFor(id);
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  world.createCollider(
    R.ColliderDesc.cuboid(2000, 1, 2000).setTranslation(0, -1, 0),
  );
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(0, parkedPose(tuning).chassisY + 0.05, 0)
      .setLinearDamping(0.1)
      .setAngularDamping(1)
      .setCcdEnabled(true),
  );
  const { width, height, length } = tuning.chassis;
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
  const state = { steerAngle: 0, engine: 0, wheelspin: 0 };
  let turned = 0;
  const step = (seconds: number, input = {}) => {
    let minUp = 1;
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      applyDriving(vehicle, tuning, { ...NEUTRAL, ...input }, state, dt, conditions);
      vehicle.updateVehicle(dt);
      world.step();
      const q = body.rotation();
      minUp = Math.min(minUp, 1 - 2 * (q.x * q.x + q.z * q.z));
      turned += body.angvel().y * dt;
    }
    return minUp;
  };
  step(2);
  return { world, body, vehicle, state, step, tuning, turned: () => turned };
}

describe("real Rapier handling", () => {
  it.each(["truck", "monster", "semi", "firetruck", "rv", "bigcombine"])(
    "%s stands on its springs at its parked height instead of sagging",
    (id) => {
      const r = ride(id);
      try {
        r.step(1);
        expect(r.body.translation().y).toBeCloseTo(
          parkedPose(r.tuning).chassisY,
          1,
        );
      } finally {
        r.world.free();
      }
    },
  );

  it("corners the quad at a believable g, not a cartoon 1.4 g", () => {
    const r = ride("atv");
    try {
      r.step(4, { throttle: 1 });
      r.step(3, { throttle: 0.6, steer: 1 });
      const v = r.vehicle.currentVehicleSpeed();
      const g = Math.abs(v * r.body.angvel().y) / 9.81;
      expect(g).toBeGreaterThan(0.5);
      expect(g).toBeLessThan(1.15);
    } finally {
      r.world.free();
    }
  });

  it("spins its wheels in mud without spinning the quad out", () => {
    const r = ride("atv", {
      grip: SURFACE_TRACTION.mud.grip,
      rearGrip: SURFACE_TRACTION.mud.rearGrip,
      surfaceFactor: SURFACE_TRACTION.mud.push,
      allowance: MUD_TRACTION_ALLOWANCE,
    });
    try {
      const minUp = r.step(4, { throttle: 1, steer: 1 });
      expect(r.state.wheelspin).toBeGreaterThan(0.5);
      expect(minUp).toBeGreaterThan(0.8);
      // Turned less than a full circle: a slide, never a spin-out.
      expect(Math.abs(r.turned())).toBeLessThan(Math.PI * 2);
    } finally {
      r.world.free();
    }
  });

  it("goes wider on dirt than on asphalt at the same speed", () => {
    const radius = (grip: number, rearGrip: number) => {
      const r = ride("truck", { grip, rearGrip });
      try {
        r.step(4, { throttle: 1 });
        for (let i = 0; i < 180; i++) {
          const v = r.vehicle.currentVehicleSpeed();
          r.step(dt, { throttle: v < 15 ? 0.6 : 0, steer: 1 });
        }
        return Math.abs(r.vehicle.currentVehicleSpeed() / r.body.angvel().y);
      } finally {
        r.world.free();
      }
    };
    const dirt = SURFACE_TRACTION.dirt;
    expect(radius(dirt.grip, dirt.rearGrip)).toBeGreaterThan(radius(1, 1));
  });
});
