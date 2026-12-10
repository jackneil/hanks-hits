import type { RapierContext, RapierRigidBody } from "@react-three/rapier";
import type { ControlValues } from "./controls";
import { wheelRadiusAt, type VehicleTuning } from "./vehicles";

export type VehicleController = ReturnType<
  RapierContext["world"]["createVehicleController"]
>;
export type DrivingState = {
  steerAngle: number;
  engine: number;
  /** 0..1, how hard the tires are spinning past their grip. For the visuals. */
  wheelspin?: number;
};

/** The engine sits low in the frame; keep full rotational freedom and box inertia. */
export function chassisMassProperties(tuning: VehicleTuning) {
  const {
    mass,
    chassis: { width, height, length },
  } = tuning;
  return {
    mass,
    centerOfMass: { x: 0, y: -height * 0.35, z: 0 },
    principalAngularInertia: {
      x: (mass * (height * height + length * length)) / 12,
      y: (mass * (width * width + length * length)) / 12,
      z: (mass * (width * width + height * height)) / 12,
    },
    angularInertiaLocalFrame: { x: 0, y: 0, z: 0, w: 1 },
  };
}

/** Set the axes explicitly: Rapier's default forward axis is X, ours is +Z. */
export function configureVehicle(
  vehicle: VehicleController,
  tuning: VehicleTuning,
) {
  vehicle.indexUpAxis = 1;
  vehicle.setIndexForwardAxis = 2;
  tuning.wheelPositions.forEach(([x, y, z], i) => {
    vehicle.addWheel(
      { x, y, z },
      { x: 0, y: -1, z: 0 },
      { x: -1, y: 0, z: 0 },
      tuning.suspension.restLength,
      // Tractors and combines run different tire sizes front and rear.
      wheelRadiusAt(tuning, i),
    );
  });
  for (let i = 0; i < 4; i++) {
    vehicle.setWheelSuspensionStiffness(i, tuning.suspension.stiffness);
    vehicle.setWheelSuspensionCompression(i, tuning.suspension.compression);
    vehicle.setWheelSuspensionRelaxation(i, tuning.suspension.relaxation);
    vehicle.setWheelMaxSuspensionTravel(i, tuning.suspension.maxTravel);
    vehicle.setWheelFrictionSlip(i, tuning.frictionSlip);
    vehicle.setWheelSideFrictionStiffness(i, tuning.sideFrictionStiffness);
    // Heavy rides need a stronger spring cap or they sink onto the chassis.
    vehicle.setWheelMaxSuspensionForce(i, tuning.suspension.maxForce);
  }
}

/**
 * Bottomed out: the body box is lying flat on the ground with no wheel
 * touching. The wheel rays start at the bottom of the body (the wheel mounts
 * sit on its underside), so once the body itself rests on the ground the rays
 * start right on the surface, miss it, and the springs can never push it back
 * up: the ride sits there with the engine running and goes nowhere. A hard
 * landing (or a drop-in spawn) on flat ground can do it, which is how a parked
 * monster truck on the Mudfest Swamp's west bank got pinned.
 *
 * Returns the height to lift the body to once it has been like that for
 * BOTTOMED_SECONDS, or null while all is well.
 */
export const BOTTOMED_SECONDS = 0.3;
export function bottomedOutLift(input: {
  grounded: number;
  upDot: number;
  /** Body centre height and vertical speed. */
  y: number;
  vy: number;
  ground: number;
  chassisHeight: number;
  restLength: number;
  wheelRadius: number;
  /** Seconds it has looked bottomed out so far, and this step's length. */
  heldFor: number;
  dt: number;
}): { heldFor: number; liftTo: number | null } {
  const bottom = input.y - input.chassisHeight / 2;
  const flat =
    input.grounded === 0 &&
    input.upDot > 0.8 &&
    Math.abs(input.vy) < 0.5 &&
    bottom - input.ground < 0.25;
  if (!flat) return { heldFor: 0, liftTo: null };
  const heldFor = input.heldFor + Math.max(0, input.dt);
  if (heldFor < BOTTOMED_SECONDS) return { heldFor, liftTo: null };
  // Lift it so the wheel rays reach well past the ground, then let it settle
  // onto its springs.
  return {
    heldFor: 0,
    liftTo:
      input.ground + input.chassisHeight / 2 + 0.3 * (input.restLength + input.wheelRadius),
  };
}

/** What the physics world runs at, in m/s^2. */
const GRAVITY = 9.81;

/**
 * How far past the tires' grip the steering may ask, as a multiple. A little
 * over 1 means yanking the wheel too hard too fast pushes the nose wide
 * (understeer, the safe kind of slide) instead of snapping the ride round.
 */
export const STEER_ASK = 1.25;

/** Below this speed the lock never shrinks further, in m/s (about 9 mph). */
export const FULL_LOCK_SPEED = 4;

/** Wheels swing this many times slower at full highway pace than when parking. */
const HIGH_SPEED_STEER_SLOWDOWN = 1.7;

/** The speed the steering counts as "highway pace", in m/s (about 56 mph). */
const STEER_SLOWDOWN_SPEED = 25;

/** Letting go swings the wheels back this much faster than turning in. */
const RETURN_TO_CENTER = 1.6;

/** Front-to-back distance between the axles, in meters. */
export function wheelbaseOf(tuning: VehicleTuning): number {
  return tuning.wheelPositions[0][2] - tuning.wheelPositions[2][2];
}

/**
 * The largest wheel angle at this speed, in radians (speed-sensitive steering).
 *
 * A bicycle model turns at `speed^2 / radius` sideways g, and the radius from
 * a wheel angle is `wheelbase / tan(angle)`. So the angle that asks for a set
 * sideways pull is `atan(wheelbase * pull / speed^2)`. The pull asked for is
 * the tires' grip times `STEER_ASK`: full lock in a parking lot, a few degrees
 * at highway speed, just like a real car.
 */
export function steerLock(speed: number, tuning: VehicleTuning, grip = 1) {
  const v = Math.max(Math.abs(speed), FULL_LOCK_SPEED);
  const pull =
    Math.max(0.05, tuning.frictionSlip * grip) * GRAVITY * STEER_ASK;
  return Math.min(tuning.maxSteer, Math.atan2(wheelbaseOf(tuning) * pull, v * v));
}

/** The wheel angle the stick asks for. Rider's right is -X, so right is negative. */
export function steeringTarget(
  input: number,
  speed: number,
  tuning: VehicleTuning,
  grip = 1,
) {
  return -Math.max(-1, Math.min(1, input)) * steerLock(speed, tuning, grip);
}

/**
 * Swing the wheels toward the target at a real steering speed.
 *
 * Touch buttons are all-or-nothing, so this is what makes a tap feel like a
 * hand on a wheel: the wheels turn in over `steerTime` (slower at speed) and
 * spring back to straight a bit faster when let go, then ease into place.
 */
export function steerStep(
  current: number,
  target: number,
  dt: number,
  speed: number,
  tuning: VehicleTuning,
) {
  const pace = Math.min(1, Math.abs(speed) / STEER_SLOWDOWN_SPEED);
  const seconds =
    Math.max(0.05, tuning.steerTime) *
    (1 + (HIGH_SPEED_STEER_SLOWDOWN - 1) * pace);
  // Rate in radians per second, sized to the lock at this speed, so a full
  // swing takes the same time whether the lock is 30 degrees or 3.
  const lock = Math.max(0.02, steerLock(speed, tuning));
  const centering =
    Math.abs(target) < Math.abs(current) || target * current < 0;
  const rate = (lock / seconds) * (centering ? RETURN_TO_CENTER : 1);
  const eased = (target - current) * (1 - Math.exp(-14 * dt));
  const limit = rate * dt;
  return current + Math.max(-limit, Math.min(limit, eased));
}

/**
 * The yaw rate the front wheels are asking for, in rad/s, held to what the
 * tires can deliver. Positive is turning left (counter-clockwise from above).
 */
export function intendedYawRate(
  speed: number,
  steerAngle: number,
  tuning: VehicleTuning,
  grip = 1,
) {
  const geometric = (speed * Math.tan(steerAngle)) / wheelbaseOf(tuning);
  const v = Math.abs(speed);
  if (v < 0.5) return geometric;
  const ceiling = (Math.max(0.05, tuning.frictionSlip * grip) * GRAVITY) / v;
  return Math.max(-ceiling, Math.min(ceiling, geometric));
}

/**
 * How much of a spin the stability helper takes out per second. Like the
 * stability control in a real car: a slide is allowed, a spin-out is not.
 */
export const STABILITY_RATE = 4;

/** Slides slower than this (m/s) are left alone, so parking stays untouched. */
const STABILITY_MIN_SPEED = 4;

/**
 * The yaw rate to remove this step: only the part that spins the ride MORE
 * than the steering asks for (oversteer). Understeer is left alone.
 */
export function stabilityCorrection(
  yawRate: number,
  intended: number,
  speed: number,
  dt: number,
  rate = STABILITY_RATE,
) {
  if (Math.abs(speed) < STABILITY_MIN_SPEED) return 0;
  const excess = yawRate - intended;
  // Spinning further the same way as the turn, or against the steering.
  const oversteer =
    Math.sign(excess) === Math.sign(yawRate) &&
    Math.abs(yawRate) > Math.abs(intended);
  if (!oversteer) return 0;
  return -excess * (1 - Math.exp(-rate * dt));
}

/**
 * How hard the engine may push per wheel before the tires just spin, in
 * newtons. Rapier counts the drive at half weight against the grip circle,
 * so the tires break loose at twice load x grip. `allowance` below 1 keeps a
 * margin for cornering (traction control); above 1 lets the wheels spin.
 */
export function tractionLimit(
  tuning: VehicleTuning,
  grip: number,
  allowance: number,
) {
  return (
    2 *
    Math.max(0.05, tuning.frictionSlip * grip) *
    ((tuning.mass * GRAVITY) / 4) *
    allowance
  );
}

/** Traction control keeps this share of the grip for steering. */
export const TRACTION_ALLOWANCE = 0.85;

/** In mud the traction control lets the wheels spin a little. */
export const MUD_TRACTION_ALLOWANCE = 1.15;

/** The most a speed boost (NOS) may multiply engine force, whatever it does to top speed. */
const MAX_FORCE_BOOST = 1.25;

export type DrivingConditions = {
  /** Top speed and push multiplier (NOS, races, mud, weather, damage). */
  boost?: number;
  /** Engine push multiplier from the ground (grass and sand are soft). */
  surfaceFactor?: number;
  /** Older callers' hard ice switch. */
  icy?: boolean;
  /** Tire grip multiplier: weather, tires and the ground together. */
  grip?: number;
  /** Extra grip multiplier for the back tires, below 1 on loose ground. */
  rearGrip?: number;
  /** Traction control margin, see `tractionLimit`. */
  allowance?: number;
  /**
   * A hard top speed in m/s that leaves the push alone: an empty gas tank
   * crawls at 8 mph but can still climb a hill (lib/fuel.ts).
   */
  speedCap?: number;
};

/** Shared by the live vehicle and real Rapier regression tests. Forces are per wheel. */
export function applyDriving(
  vehicle: VehicleController,
  tuning: VehicleTuning,
  controls: ControlValues,
  state: DrivingState,
  dt: number,
  {
    boost = 1,
    surfaceFactor = 1,
    icy = false,
    grip = 1,
    rearGrip = 1,
    allowance = TRACTION_ALLOWANCE,
    speedCap = Infinity,
  }: DrivingConditions = {},
) {
  const speed = vehicle.currentVehicleSpeed();
  const traction = (icy ? 0.4 : 1) * grip;
  const target = steeringTarget(controls.steer, speed, tuning, traction);
  state.steerAngle = steerStep(state.steerAngle, target, dt, speed, tuning);
  // A combine steers from the back: the rear wheels swing the other way, so
  // the same stick turns it the same direction as every other ride.
  const front = tuning.rearSteer ? 0 : state.steerAngle;
  const rear = tuning.rearSteer ? -state.steerAngle : 0;
  vehicle.setWheelSteering(0, front);
  vehicle.setWheelSteering(1, front);
  vehicle.setWheelSteering(2, rear);
  vehicle.setWheelSteering(3, rear);

  let push = 0;
  if (
    controls.throttle > 0 &&
    speed < Math.min(tuning.maxSpeed * boost, speedCap)
  ) {
    // NOS doubles the top speed but only adds a little extra shove: with the
    // punchier engine, doubling the force too flips the quad onto its back.
    push =
      controls.throttle *
      tuning.engineForce *
      Math.min(boost, MAX_FORCE_BOOST) *
      surfaceFactor;
  } else if (
    controls.throttle < 0 &&
    speed > -tuning.maxSpeed * tuning.reverseFactor
  ) {
    // Reverse pushes at least as hard as 3/4 throttle so it grabs right away,
    // even though its top speed is still capped by reverseFactor above.
    push =
      controls.throttle *
      tuning.engineForce *
      Math.max(0.75, tuning.reverseFactor) *
      surfaceFactor;
  }
  // Traction control: more push than the tires can hold only spins them.
  const limit = tractionLimit(tuning, traction, allowance);
  state.wheelspin = Math.max(
    0,
    Math.min(1, (Math.abs(push) / tractionLimit(tuning, traction, 1) - 0.8) * 3),
  );
  state.engine = Math.max(-limit, Math.min(limit, push));

  for (let i = 0; i < 4; i++) {
    const rear = i >= 2;
    const rearHandbrake = rear && controls.handbrake;
    vehicle.setWheelEngineForce(i, state.engine);
    // Rapier expects a maximum braking IMPULSE, not a force in newtons.
    vehicle.setWheelBrake(
      i,
      tuning.brakeForce * dt * (controls.brake + (rearHandbrake ? 1.4 : 0)),
    );
    vehicle.setWheelFrictionSlip(
      i,
      tuning.frictionSlip * traction * (rear ? rearGrip : 1),
    );
    vehicle.setWheelSideFrictionStiffness(
      i,
      tuning.sideFrictionStiffness * (rearHandbrake ? 0.35 : 1),
    );
  }

  // Stability control: catch a tail that swings round further than the
  // steering asks. A handbrake slide is on purpose, so it only gets a nudge.
  const chassis = vehicle.chassis();
  let grounded = 0;
  for (let i = 0; i < 4; i++) if (vehicle.wheelIsInContact(i)) grounded++;
  if (grounded >= 2) {
    const yawRate = chassis.angvel().y;
    const fix = stabilityCorrection(
      yawRate,
      intendedYawRate(speed, state.steerAngle, tuning, traction),
      speed,
      dt,
      controls.handbrake ? STABILITY_RATE * 0.25 : STABILITY_RATE,
    );
    if (fix !== 0) {
      // The same yaw inertia chassisMassProperties gives the body.
      const { width, length } = tuning.chassis;
      const inertia = (tuning.mass * (width * width + length * length)) / 12;
      chassis.applyTorqueImpulse({ x: 0, y: fix * inertia, z: 0 }, true);
    }
  }
}

/** Keep the projected forward heading and give the suspension clearance to settle. */
export function recoverVehicle(chassis: RapierRigidBody, groundHeight: number) {
  const q = chassis.rotation();
  const yaw = Math.atan2(
    2 * (q.w * q.y + q.x * q.z),
    1 - 2 * (q.x * q.x + q.y * q.y),
  );
  chassis.setRotation(
    { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
    true,
  );
  const p = chassis.translation();
  chassis.setTranslation(
    { x: p.x, y: Math.max(p.y, groundHeight) + 1, z: p.z },
    true,
  );
  chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
  chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
}

/** How hard Park holds, as a brake pedal share (over 1: firmer than a kid's stop). */
export const PARK_BRAKE = 4;
/** Under this speed (m/s) Park pins the ride outright (no slow slip down a slope). */
export const PARK_PIN_SPEED = 0.3;
/** Below this speed (m/s) with no gas, a ride sits in Park and holds still. */
export const PARK_SPEED = 1;
/**
 * Park only holds a ride that is near upright on drivable ground: the chassis
 * up-vector dotted with world up must beat this (0.8, about 37 degrees).
 * Steeper (a half-pipe wall, a bowl, the wall-ride, upside down in the loop)
 * gravity takes it, so a ride out of speed never sticks sideways.
 */
export const PARK_MIN_UP = 0.8;

/**
 * Automatic Park: a ride that is stopped with nobody pressing gas or reverse
 * holds still on a slope instead of creeping away. It lets go the moment the
 * kid presses gas or reverse, in NEUTRAL (that gear is for rolling), while a
 * winch or tow is moving it, and where sliding is the rule (the Mudfest
 * hill's slick face). It never holds a ride tipped past PARK_MIN_UP or on
 * the Stunt Park's loop.
 */
export function parkHold(input: {
  throttle: number;
  speed: number;
  neutral: boolean;
  towed: boolean;
  sliding: boolean;
  /** Chassis up-vector . world up (1 = flat and upright). */
  upDot?: number;
  /** On a Stunt Park feature with the grip assist (the loop, the wall-ride). */
  stuntAssist?: boolean;
}): boolean {
  return (
    input.throttle === 0 &&
    (input.upDot ?? 1) >= PARK_MIN_UP &&
    !input.stuntAssist &&
    !input.neutral &&
    !input.towed &&
    !input.sliding &&
    Math.abs(input.speed) < PARK_SPEED
  );
}

/** Where Park is holding a stopped ride. */
export type ParkPin = { on: boolean; x: number; z: number };

/**
 * One physics step of Park's pin. Returns true when the ride should be pinned
 * at (pin.x, pin.z) this step. Gas, reverse or anything else that lifts Park
 * (held false) releases it in the SAME step, before the engine pushes.
 */
export function parkPinStep(
  pin: ParkPin,
  held: boolean,
  speed: number,
  wheels: number,
  at: { x: number; z: number },
): boolean {
  if (!held || Math.abs(speed) >= PARK_PIN_SPEED || wheels < 3) {
    pin.on = false;
    return false;
  }
  if (!pin.on || Math.hypot(at.x - pin.x, at.z - pin.z) > 0.5) {
    pin.on = true;
    pin.x = at.x;
    pin.z = at.z;
  }
  return true;
}

/** Righting (the "Flipped back over!" reset) only for a ride truly stuck on its side or roof. */
export const RIGHTING_UP = 0.3;
/** Nearly stopped: faster than this (m/s) it is still tumbling or sliding. */
export const RIGHTING_SPEED = 1.5;
/** How long it must sit stuck before the game rights it (s). */
export const RIGHTING_SECONDS = 1.5;

/**
 * One physics step of the righting timer. A bump, a hop, a hard lean, a jump
 * (airborne) or a tumble still in motion never counts: only a ride lying on
 * its side or roof, on the ground, nearly stopped, with under two wheels
 * down, for RIGHTING_SECONDS in a row.
 */
export function rightingStep(input: {
  heldFor: number;
  dt: number;
  upDot: number;
  /** Whole-body speed (m/s), not just forward speed. */
  speed: number;
  wheels: number;
  /** Chassis centre close enough to the ground to be lying on it. */
  onGround: boolean;
}): { heldFor: number; right: boolean } {
  const stuck =
    input.upDot < RIGHTING_UP &&
    input.speed < RIGHTING_SPEED &&
    input.wheels < 2 &&
    input.onGround;
  if (!stuck) return { heldFor: 0, right: false };
  const heldFor = input.heldFor + Math.max(0, input.dt);
  return heldFor >= RIGHTING_SECONDS ? { heldFor: 0, right: true } : { heldFor, right: false };
}

/** Lying on the ground: the chassis centre within its own size (plus a little) of the ground. */
export function lyingOnGround(centreY: number, ground: number, chassis: { width: number; height: number }) {
  return centreY - ground < Math.max(chassis.width, chassis.height) / 2 + 1;
}

/** A towing rig (or a motorhome) never gains more than this speed in one step (m/s). */
export const SPIKE_SPEED_JUMP = 25;
/** Touching another player's ride (multiplayer), a smaller one-step jump is already a shove too far. */
export const CONTACT_SPEED_JUMP = 10;
/** ...nor spins faster than this (rad/s): a real rig never does. */
export const SPIKE_SPIN = 6;

type V3 = { x: number; y: number; z: number };
/**
 * Safety net against a bad contact launching a rig: a one-step speed jump
 * past SPIKE_SPEED_JUMP is thrown away (the ride keeps its last velocity), and
 * a spin past SPIKE_SPIN is cut back to it. Returns null when nothing changes.
 */
export function clampSpike(
  prevLin: V3,
  lin: V3,
  ang: V3,
  jumpLimit = SPIKE_SPEED_JUMP,
): { lin: V3 | null; ang: V3 | null } {
  const jump = Math.hypot(lin.x - prevLin.x, lin.y - prevLin.y, lin.z - prevLin.z);
  const spin = Math.hypot(ang.x, ang.y, ang.z);
  const k = spin > SPIKE_SPIN ? SPIKE_SPIN / spin : 1;
  return {
    lin: jump > jumpLimit ? { ...prevLin } : null,
    ang: k < 1 ? { x: ang.x * k, y: ang.y * k, z: ang.z * k } : null,
  };
}
