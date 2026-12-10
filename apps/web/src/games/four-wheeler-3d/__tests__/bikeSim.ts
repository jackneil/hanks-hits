/**
 * A real-Rapier test track for the two-wheelers (dirt bike, the bike shop
 * bikes and the pedal bike). It builds the ride exactly the way Vehicle.tsx
 * does (same body, mass, damping, raycast wheels and applyDriving, plus
 * automatic Park), then rides scripted maneuvers and counts tip-overs.
 *
 * The balance step is passed in, so the same track measures the ride with
 * and without lib/bikeBalance.ts.
 */
import { createRequire } from "node:module";
import type { RapierContext, RapierRigidBody } from "@react-three/rapier";
import {
  applyDriving,
  chassisMassProperties,
  configureVehicle,
  PARK_BRAKE,
  parkHold,
  type VehicleController,
} from "../lib/driving";
import { NEUTRAL, type ControlValues } from "../lib/controls";
import { tuningFor, type VehicleTuning } from "../lib/vehicles";

const require = createRequire(import.meta.url);
const rapierRequire = createRequire(require.resolve("@react-three/rapier"));
export const R = rapierRequire("@dimforge/rapier3d-compat") as RapierContext["rapier"];

export const DT = 1 / 60;
const MPH = 1 / 2.237;

/** One physics step of the balance helper, called right after updateVehicle. */
export type BalanceStep = (ride: {
  chassis: RapierRigidBody;
  vehicle: VehicleController;
  tuning: VehicleTuning;
  dt: number;
  ground: number;
}) => void;

type Ground = "flat" | "bumpy" | "ramp" | "kicker" | "slope";

/** Ground height under (x, z) for each track, matching the colliders below. */
function heightOf(ground: Ground, x: number, z: number): number {
  if (ground === "bumpy")
    return 0.22 * Math.sin(z / 2.3) * Math.cos(x / 3.1) + 0.12 * Math.sin(z / 0.9 + x);
  if (ground === "slope") return x * SLOPE;
  return 0;
}

/** Cross slope for the hillside traverse: 15 degrees. */
const SLOPE = Math.tan((15 * Math.PI) / 180);

function buildGround(world: InstanceType<typeof R.World>, ground: Ground) {
  if (ground === "bumpy" || ground === "slope") {
    const segments = 256,
      size = 512;
    const heights = new Float32Array((segments + 1) ** 2);
    for (let x = 0; x <= segments; x++)
      for (let z = 0; z <= segments; z++) {
        const wx = (x / segments - 0.5) * size,
          wz = (z / segments - 0.5) * size;
        heights[x * (segments + 1) + z] = heightOf(ground, wx, wz);
      }
    world.createCollider(
      R.ColliderDesc.heightfield(segments, segments, heights, { x: size, y: 1, z: size }),
    );
    return;
  }
  world.createCollider(R.ColliderDesc.cuboid(1000, 1, 1000).setTranslation(0, -1, 0));
  if (ground === "ramp" || ground === "kicker") {
    // A dirt kicker 30 m ahead: 20 degrees, lip 1.5 m up, then flat landing.
    // The "kicker" is the Stunt Park's medium one: 2.2 m up over 6 m.
    const angle = ground === "kicker" ? Math.atan2(2.2, 6) : (20 * Math.PI) / 180;
    const lip = ground === "kicker" ? 2.2 : 1.5;
    const len = lip / Math.sin(angle);
    const q = { x: -Math.sin(angle / 2), y: 0, z: 0, w: Math.cos(angle / 2) };
    world.createCollider(
      R.ColliderDesc.cuboid(2.5, 0.05, len / 2)
        .setRotation(q)
        .setTranslation(0, lip / 2 - 0.05, 30 + (len / 2) * Math.cos(angle)),
    );
  }
}

export type Maneuver = {
  name: string;
  ground: Ground;
  /** Seconds to ride. */
  seconds: number;
  /** Starting pose: x and heading (radians, 0 = +Z). */
  start?: { x?: number; heading?: number };
  /** Controls for time t, given the forward speed in m/s. */
  controls: (t: number, speed: number) => Partial<ControlValues>;
};

/** Hold a speed: full gas below it, a little brake well above it. */
function hold(target: number, speed: number): Partial<ControlValues> {
  if (speed < target - 0.3) return { throttle: 1 };
  if (speed > target + 1.5) return { brake: 0.4 };
  return { throttle: 0.15 };
}

/** The scripted maneuvers. Speeds above a ride's top speed just mean "flat out". */
export function maneuvers(tuning: VehicleTuning): Maneuver[] {
  const top = tuning.maxSpeed * 0.95;
  const at = (mph: number) => Math.min(top, mph * MPH);
  const turn = (mph: number, steer: number): Maneuver => ({
    name: `hard turn ${steer > 0 ? "left" : "right"} at ${mph} mph`,
    ground: "flat",
    seconds: 10,
    controls: (t, v) => (t < 5 ? hold(at(mph), v) : { ...hold(at(mph), v), steer }),
  });
  return [
    {
      name: "slalom",
      ground: "flat",
      seconds: 14,
      controls: (t, v) => ({
        ...hold(at(18), v),
        steer: t < 4 ? 0 : Math.sin((t - 4) * Math.PI * 0.8) > 0 ? 1 : -1,
      }),
    },
    turn(10, 1),
    turn(20, 1),
    turn(20, -1),
    turn(30, 1),
    turn(30, -1),
    {
      name: "brake hard from 30 mph",
      ground: "flat",
      seconds: 10,
      controls: (t, v) => (t < 6 ? hold(at(30), v) : { brake: 1 }),
    },
    {
      name: "brake hard in a turn",
      ground: "flat",
      seconds: 10,
      controls: (t, v) => (t < 6 ? hold(at(25), v) : { brake: 1, steer: 1 }),
    },
    {
      name: "bumpy trail",
      ground: "bumpy",
      seconds: 14,
      controls: (t, v) => ({ ...hold(at(22), v), steer: 0.6 * Math.sin(t * 0.9) }),
    },
    {
      name: "ramp jump and landing",
      ground: "ramp",
      seconds: 9,
      controls: (_t, v) => hold(at(30), v),
    },
    {
      name: "big kicker flat out",
      ground: "kicker",
      seconds: 9,
      controls: (_t, v) => hold(at(50), v),
    },
    {
      name: "slow ride at 2-3 mph",
      ground: "flat",
      seconds: 10,
      controls: (t, v) => ({ ...hold(2.5 * MPH, v), steer: t > 2 ? Math.sign(Math.sin(t * 1.3)) : 0 }),
    },
    {
      name: "stopped for 5 s",
      ground: "flat",
      seconds: 7,
      controls: (t) => (t < 2 ? {} : { steer: t < 4.5 ? 1 : -1 }),
    },
    {
      name: "across the hillside",
      ground: "slope",
      seconds: 14,
      // Heading +Z runs along the contour; the hill rises toward +X.
      controls: (t, v) => (t < 10 ? { ...hold(at(15), v), steer: t > 6 ? 0.5 : 0 } : {}),
    },
  ];
}

export type RideResult = {
  name: string;
  /** Times the ride went past 60 degrees from upright. */
  tipOvers: number;
  /** The least upright it got (chassis up . world up). */
  minUp: number;
  topSpeed: number;
  airtime: number;
  /** How far it turned in all, radians (both ways added up). */
  turned: number;
};

type Track = {
  world: InstanceType<typeof R.World>;
  body: RapierRigidBody;
  vehicle: VehicleController;
  tuning: VehicleTuning;
  ground: Ground;
};

function track(id: string, ground: Ground, start: Maneuver["start"] = {}): Track {
  const tuning = tuningFor(id);
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  buildGround(world, ground);
  const x = start.x ?? 0,
    heading = start.heading ?? 0;
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(x, heightOf(ground, x, 0) + 1.1, 0)
      .setRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) })
      .setLinearDamping(0.1)
      .setAngularDamping(1)
      .setCcdEnabled(true),
  ) as unknown as RapierRigidBody;
  const { width, height, length } = tuning.chassis;
  const mass = chassisMassProperties(tuning);
  world.createCollider(
    R.ColliderDesc.cuboid(width / 2, height / 2, length / 2).setMassProperties(
      mass.mass,
      mass.centerOfMass,
      mass.principalAngularInertia,
      mass.angularInertiaLocalFrame,
    ),
    body as never,
  );
  const vehicle = world.createVehicleController(body as never) as VehicleController;
  configureVehicle(vehicle, tuning);
  return { world, body, vehicle, tuning, ground };
}

export function upDotOf(body: RapierRigidBody): number {
  const q = body.rotation();
  return 1 - 2 * (q.x * q.x + q.z * q.z);
}

/** One step, in Vehicle.tsx's order: drive (with Park), wheels, balance, world. */
function stepRide(
  t: Track,
  state: { steerAngle: number; engine: number },
  input: Partial<ControlValues>,
  balance?: BalanceStep,
) {
  const controls = { ...NEUTRAL, ...input };
  const speed = t.vehicle.currentVehicleSpeed();
  const held = parkHold({
    throttle: controls.throttle,
    speed,
    neutral: false,
    towed: false,
    sliding: false,
    upDot: upDotOf(t.body),
  });
  applyDriving(
    t.vehicle,
    t.tuning,
    held ? { ...controls, brake: Math.max(controls.brake, PARK_BRAKE) } : controls,
    state,
    DT,
  );
  t.vehicle.updateVehicle(DT);
  const p = t.body.translation();
  balance?.({ chassis: t.body, vehicle: t.vehicle, tuning: t.tuning, dt: DT, ground: heightOf(t.ground, p.x, p.z) });
  t.world.step();
}

/** Tipped: more than 60 degrees from upright. */
const TIPPED_UP = 0.5;

export function rideManeuver(id: string, m: Maneuver, balance?: BalanceStep): RideResult {
  const t = track(id, m.ground, m.start);
  const state = { steerAngle: 0, engine: 0 };
  try {
    // Settle onto the springs first.
    for (let i = 0; i < 90; i++) stepRide(t, state, {}, balance);
    let tipOvers = 0,
      tipped = false,
      minUp = 1,
      topSpeed = 0,
      air = 0,
      airtime = 0,
      turned = 0;
    for (let i = 0; i < Math.round(m.seconds / DT); i++) {
      const speed = t.vehicle.currentVehicleSpeed();
      stepRide(t, state, m.controls(i * DT, speed), balance);
      const up = upDotOf(t.body);
      minUp = Math.min(minUp, up);
      topSpeed = Math.max(topSpeed, Math.abs(speed));
      if (up < TIPPED_UP && !tipped) tipOvers++;
      // Back on its wheels counts as a fresh start for the next fall.
      tipped = up < TIPPED_UP ? true : up > 0.9 ? false : tipped;
      let wheels = 0;
      for (let w = 0; w < 4; w++) if (t.vehicle.wheelIsInContact(w)) wheels++;
      air = wheels === 0 ? air + DT : 0;
      turned += Math.abs(t.body.angvel().y) * DT;
      airtime = Math.max(airtime, air);
    }
    return { name: m.name, tipOvers, minUp, topSpeed, airtime, turned };
  } finally {
    t.world.free();
  }
}

/**
 * A forced huge crash: the ride dropped upside down from 1.5 m at a walk.
 * Returns the seconds from the drop until it is back on its wheels (upright
 * and at least two wheels down), or Infinity if it never gets up in 6 s.
 */
export function crashRecovery(id: string, balance?: BalanceStep): number {
  const t = track(id, "flat");
  const state = { steerAngle: 0, engine: 0 };
  try {
    for (let i = 0; i < 60; i++) stepRide(t, state, {}, balance);
    t.body.setTranslation({ x: 0, y: 1.5, z: 0 }, true);
    // Upside down (rolled 180 degrees about forward), sliding a little.
    t.body.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true);
    t.body.setLinvel({ x: 1, y: 0, z: 2 }, true);
    t.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (let i = 0; i < 6 / DT; i++) {
      stepRide(t, state, {}, balance);
      let wheels = 0;
      for (let w = 0; w < 4; w++) if (t.vehicle.wheelIsInContact(w)) wheels++;
      if (i > 10 && upDotOf(t.body) > 0.9 && wheels >= 2) return (i + 1) * DT;
    }
    return Infinity;
  } finally {
    t.world.free();
  }
}

/** Then ride away: the forward distance covered in 3 s of gas after the recovery. */
export function rideAwayAfterCrash(id: string, balance: BalanceStep): number {
  const t = track(id, "flat");
  const state = { steerAngle: 0, engine: 0 };
  try {
    for (let i = 0; i < 60; i++) stepRide(t, state, {}, balance);
    t.body.setTranslation({ x: 0, y: 1.5, z: 0 }, true);
    t.body.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true);
    for (let i = 0; i < 3 / DT; i++) stepRide(t, state, {}, balance);
    const from = t.body.translation().z;
    for (let i = 0; i < 3 / DT; i++) stepRide(t, state, { throttle: 1 }, balance);
    return upDotOf(t.body) > 0.9 ? t.body.translation().z - from : 0;
  } finally {
    t.world.free();
  }
}

export async function initRapier() {
  await R.init();
}

/**
 * Off the lip with the nose already pitching down hard (the way a steep
 * kicker can throw it): 4 m up at 12 m/s with a 2.5 rad/s nose-down spin.
 * Returns the least upright it got from the moment it touched down, and
 * whether it ever tipped past 60 degrees.
 */
export function noseDiveLanding(id: string, balance?: BalanceStep) {
  const t = track(id, "flat");
  const state = { steerAngle: 0, engine: 0 };
  try {
    for (let i = 0; i < 60; i++) stepRide(t, state, {}, balance);
    t.body.setTranslation({ x: 0, y: 4, z: 0 }, true);
    t.body.setLinvel({ x: 0, y: 2, z: 12 }, true);
    t.body.setAngvel({ x: 2.5, y: 0, z: 0 }, true);
    let landed = false,
      minUp = 1,
      minAir = 1;
    for (let i = 0; i < 4 / DT; i++) {
      stepRide(t, state, { throttle: 0.3 }, balance);
      let wheels = 0;
      for (let w = 0; w < 4; w++) if (t.vehicle.wheelIsInContact(w)) wheels++;
      if (wheels > 0 && i > 5) landed = true;
      if (landed) minUp = Math.min(minUp, upDotOf(t.body));
      else minAir = Math.min(minAir, upDotOf(t.body));
    }
    return { minAir, minUp, finalUp: upDotOf(t.body) };
  } finally {
    t.world.free();
  }
}
