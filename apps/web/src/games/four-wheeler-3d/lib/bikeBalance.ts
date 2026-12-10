/**
 * Two-wheeler balance: the arcade "the bike never just falls over" helper.
 *
 * Every ride is a Rapier raycast vehicle with four wheel rays. A bike's rays
 * sit only 30 cm apart side to side, under a body whose weight rides about
 * 60 cm up, so the physics tips it over at a quarter g of cornering (any turn
 * at all), on a hillside past 14 degrees, and over the first bump. Real bikes
 * stay up because the rider steers under them; arcade bike games fake that.
 *
 * So does this, one physics step at a time, right after `updateVehicle`
 * (Vehicle.tsx and the real-Rapier tests call it in the same place):
 *
 * - On the ground, the body's roll (about its own forward axis) is steered
 *   back to upright: world up on normal ground and hillsides, the ground's
 *   own up on a steep wall, a bowl or the loop. It sets the roll speed rather
 *   than pushing with a torque, so it can never overshoot or wobble. Pitch
 *   and yaw are left alone, so wheelies, jumps and steering feel the same.
 *   The lean into a corner is drawn (lib/bodyLean.ts), never physical.
 * - In the air the roll is damped and gently leveled while the bike is right
 *   side up, and the nose eases toward the way it is flying (never past
 *   PITCH_LIMIT), so a jump lands on its wheels instead of its front fender.
 *   Upside down it is left alone: landing on your head is a crash.
 * - Lying on its side or roof, nearly stopped, for half a second: it stands
 *   back up smoothly over about half a second, facing the same way.
 *
 * Nothing here allocates per step.
 */
import type { RapierRigidBody } from "@react-three/rapier";
import { BIKES } from "./catalog";
import type { VehicleController } from "./driving";
import { parkedPose, type VehicleTuning } from "./vehicles";

/** Every ride that balances on two wheels: the dirt bike, the pedal bike and the bike shop. */
export function isTwoWheeler(id: string): boolean {
  return id === "moto" || id === "bike" || BIKES.some((b) => b[0] === id);
}

/** On the ground, how fast a roll error is taken out, per second. */
export const GROUND_ROLL_RATE = 10;
/** The fastest the balance ever rolls the body, in rad/s. */
export const MAX_ROLL_RATE = 5;
/** In the air, how quickly a roll spin is damped, per second. */
export const AIR_ROLL_DAMP = 6;
/** In the air, how fast a right-side-up bike levels itself, per second. */
export const AIR_LEVEL_RATE = 2.5;
/** Only level in the air while this upright (chassis up . world up). */
export const AIR_LEVEL_MIN_UP = 0.3;
/** In the air, how fast the nose follows the flight path, per second. */
export const AIR_PITCH_RATE = 2;
/** In the air, how quickly a pitch spin settles toward that, per second. */
export const AIR_PITCH_DAMP = 3;
/** The steepest nose up or down the air assist ever aims for, radians (about 34 degrees). */
export const PITCH_LIMIT = 0.6;
/** Slower than this along the ground (m/s), a hop just levels out instead. */
export const FLIGHT_PATH_SPEED = 4;
/**
 * Ground steeper than this (normal . world up) starts to count as a wall: the
 * bike follows the ground's up instead of the sky's, fully by STEEP_FULL.
 * Normal hills (up to about 30 degrees) keep the bike straight up.
 */
export const STEEP_START = 0.85;
export const STEEP_FULL = 0.5;
/** Fallen: lying on a side (|right . world up| past this) ... */
export const FALLEN_SIDE = 0.7;
/** ... or on its roof (chassis up . world up below this). */
export const FALLEN_ROOF = -0.3;
/** Slower than this (m/s) a fallen bike counts as stopped. */
export const GETUP_SPEED = 3;
/** How long a fallen bike lies there before it gets up, in seconds. */
export const DOWN_SECONDS = 0.5;
/** How long getting back up takes, in seconds. */
export const STAND_UP_SECONDS = 0.5;

type Quat = { x: number; y: number; z: number; w: number };

export type BikeBalance = {
  /** Seconds it has lain fallen and stopped. */
  downFor: number;
  /** Seconds into standing back up, or -1 when not. */
  standing: number;
  /** Where the stand-up started from. */
  from: Quat;
  fromY: number;
  toY: number;
  /** Facing kept through the stand-up, as a yaw-only quaternion. */
  to: Quat;
  /** Times it has stood back up (dev checks). */
  rightings: number;
};

export function createBikeBalance(): BikeBalance {
  return {
    downFor: 0,
    standing: -1,
    from: { x: 0, y: 0, z: 0, w: 1 },
    fromY: 0,
    toY: 0,
    to: { x: 0, y: 0, z: 0, w: 1 },
    rightings: 0,
  };
}

/**
 * The roll error, in radians: how far to turn about `f` (the forward axis)
 * to bring `u` (the body's up) onto `d` (the up it should have). Positive is
 * counter-clockwise looking down `f`. NaN when `f` is too close to `d` for
 * roll to mean anything (pointing straight up or down a wall).
 */
export function rollError(
  f: readonly [number, number, number],
  u: readonly [number, number, number],
  d: readonly [number, number, number],
): number {
  // The wanted up, flattened onto the plane the body can roll in.
  const along = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  const px = d[0] - f[0] * along,
    py = d[1] - f[1] * along,
    pz = d[2] - f[2] * along;
  if (px * px + py * py + pz * pz < 0.09) return NaN;
  // atan2(f . (u x p), u . p)
  const cx = u[1] * pz - u[2] * py,
    cy = u[2] * px - u[0] * pz,
    cz = u[0] * py - u[1] * px;
  return Math.atan2(
    f[0] * cx + f[1] * cy + f[2] * cz,
    u[0] * px + u[1] * py + u[2] * pz,
  );
}

/**
 * The roll speed to set this step (rad/s). On the ground it heads straight
 * for upright; in the air it damps the spin and, right side up, levels it.
 */
export function rollRateTarget(input: {
  error: number;
  rollRate: number;
  grounded: boolean;
  upDot: number;
  stuntAssist: boolean;
  dt: number;
}): number {
  const { error, rollRate, dt } = input;
  const level = Number.isFinite(error) ? error : 0;
  const cap = (v: number) => Math.max(-MAX_ROLL_RATE, Math.min(MAX_ROLL_RATE, v));
  if (input.grounded) return cap(GROUND_ROLL_RATE * level);
  const settle = 1 - Math.exp(-AIR_ROLL_DAMP * Math.max(0, dt));
  const aim =
    input.upDot > AIR_LEVEL_MIN_UP && !input.stuntAssist ? cap(AIR_LEVEL_RATE * level) : 0;
  return rollRate + (aim - rollRate) * settle;
}

/**
 * The pitch speed to set this step in the air (rad/s about the body's +X,
 * where positive drops the nose). The nose eases toward the flight path:
 * up off a ramp, down on the way back to the ground, never steeper than
 * PITCH_LIMIT, and level for a slow hop.
 */
export function airPitchRate(input: {
  /** Nose angle above the horizon, radians. */
  pitch: number;
  pitchRate: number;
  /** Speed along the ground and up, m/s. */
  across: number;
  up: number;
  dt: number;
}): number {
  const k = Math.max(0, Math.min(1, (input.across - FLIGHT_PATH_SPEED / 2) / (FLIGHT_PATH_SPEED / 2)));
  const path = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, Math.atan2(input.up, Math.max(0.01, input.across))));
  const aim = -AIR_PITCH_RATE * (path * k - input.pitch);
  const settle = 1 - Math.exp(-AIR_PITCH_DAMP * Math.max(0, input.dt));
  return input.pitchRate + (aim - input.pitchRate) * settle;
}

/** Lying on a side or the roof (not just pitched up a ramp or a half-pipe). */
export function isFallen(rightY: number, upDot: number): boolean {
  return Math.abs(rightY) > FALLEN_SIDE || upDot < FALLEN_ROOF;
}

/** Ease in and out, 0..1. */
const ease = (t: number) => t * t * (3 - 2 * t);

/** Spherical blend between two unit quaternions, written into `out`. */
function slerp(a: Quat, b: Quat, t: number, out: Quat): Quat {
  let bx = b.x,
    by = b.y,
    bz = b.z,
    bw = b.w;
  let cos = a.x * bx + a.y * by + a.z * bz + a.w * bw;
  if (cos < 0) {
    cos = -cos;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  let ka = 1 - t,
    kb = t;
  if (cos < 0.9995) {
    const angle = Math.acos(Math.min(1, cos)),
      sin = Math.sin(angle);
    ka = Math.sin((1 - t) * angle) / sin;
    kb = Math.sin(t * angle) / sin;
  }
  out.x = a.x * ka + bx * kb;
  out.y = a.y * ka + by * kb;
  out.z = a.z * ka + bz * kb;
  out.w = a.w * ka + bw * kb;
  const n = Math.hypot(out.x, out.y, out.z, out.w) || 1;
  out.x /= n;
  out.y /= n;
  out.z /= n;
  out.w /= n;
  return out;
}

// Scratch values, made once.
const fwd: [number, number, number] = [0, 0, 1];
const up: [number, number, number] = [0, 1, 0];
const want: [number, number, number] = [0, 1, 0];
const pose: Quat = { x: 0, y: 0, z: 0, w: 1 };
const spot = { x: 0, y: 0, z: 0 };
const vel = { x: 0, y: 0, z: 0 };

export type BalanceInput = {
  dt: number;
  /** Terrain height under the bike. */
  ground: number;
  /** On a Stunt Park feature with its own grip assist (the loop, the wall-ride). */
  stuntAssist?: boolean;
};

/**
 * One physics step of the balance, right after `vehicle.updateVehicle(dt)`.
 * Returns true on the step the bike finishes standing back up.
 */
export function balanceBike(
  chassis: RapierRigidBody,
  vehicle: VehicleController,
  tuning: VehicleTuning,
  state: BikeBalance,
  input: BalanceInput,
): boolean {
  const { dt } = input;
  const stunt = Boolean(input.stuntAssist);

  // Standing back up: turn and lift smoothly, then hand back to the physics.
  if (state.standing >= 0) {
    state.standing += dt;
    const k = ease(Math.min(1, state.standing / STAND_UP_SECONDS));
    chassis.setRotation(slerp(state.from, state.to, k, pose), true);
    const at = chassis.translation();
    spot.x = at.x;
    spot.y = state.fromY + (state.toY - state.fromY) * k;
    spot.z = at.z;
    chassis.setTranslation(spot, true);
    vel.x = vel.y = vel.z = 0;
    chassis.setLinvel(vel, true);
    chassis.setAngvel(vel, true);
    if (k < 1) return false;
    state.standing = -1;
    state.downFor = 0;
    state.rightings += 1;
    return true;
  }

  const q = chassis.rotation();
  // The body's forward (+Z), up (+Y) and right-side (+X) axes in the world.
  fwd[0] = 2 * (q.x * q.z + q.w * q.y);
  fwd[1] = 2 * (q.y * q.z - q.w * q.x);
  fwd[2] = 1 - 2 * (q.x * q.x + q.y * q.y);
  up[0] = 2 * (q.x * q.y - q.w * q.z);
  up[1] = 1 - 2 * (q.x * q.x + q.z * q.z);
  up[2] = 2 * (q.y * q.z + q.w * q.x);
  const sideY = 2 * (q.x * q.y + q.w * q.z);

  let wheels = 0,
    nx = 0,
    ny = 0,
    nz = 0;
  for (let i = 0; i < 4; i++) {
    if (!vehicle.wheelIsInContact(i)) continue;
    wheels++;
    const n = vehicle.wheelContactNormal(i);
    if (n) {
      nx += n.x;
      ny += n.y;
      nz += n.z;
    }
  }

  // Fallen over and stopped: count, then stand up.
  const lv = chassis.linvel();
  const speed = Math.hypot(lv.x, lv.y, lv.z);
  if (wheels === 0 && !stunt && isFallen(sideY, up[1]) && speed < GETUP_SPEED) {
    state.downFor += dt;
    if (state.downFor >= DOWN_SECONDS) {
      const at = chassis.translation();
      state.standing = 0;
      state.from.x = q.x;
      state.from.y = q.y;
      state.from.z = q.z;
      state.from.w = q.w;
      // Keep the way it faces; on its nose, fall back to which way its roof points.
      const flat = Math.hypot(fwd[0], fwd[2]) > 0.2;
      const yaw = flat ? Math.atan2(fwd[0], fwd[2]) : Math.atan2(up[0], up[2]);
      state.to.x = 0;
      state.to.y = Math.sin(yaw / 2);
      state.to.z = 0;
      state.to.w = Math.cos(yaw / 2);
      state.fromY = at.y;
      // Up onto its wheels from whatever it lies on (terrain, or a ramp's deck).
      state.toY =
        Math.max(input.ground, at.y - tuning.chassis.width / 2) + parkedPose(tuning).chassisY + 0.05;
    }
    return false;
  }
  state.downFor = 0;

  // Which way is up: the sky, or a steep wall's own up under the wheels.
  want[0] = 0;
  want[1] = 1;
  want[2] = 0;
  const nLen = Math.hypot(nx, ny, nz);
  if (wheels > 0 && nLen > 0) {
    const steep = Math.max(0, Math.min(1, (STEEP_START - ny / nLen) / (STEEP_START - STEEP_FULL)));
    if (steep > 0) {
      want[0] = (nx / nLen) * steep;
      want[1] = 1 - steep + (ny / nLen) * steep;
      want[2] = (nz / nLen) * steep;
    }
  }
  const error = rollError(fwd, up, want);
  const w = chassis.angvel();
  const roll = w.x * fwd[0] + w.y * fwd[1] + w.z * fwd[2];
  const target = rollRateTarget({
    error,
    rollRate: roll,
    grounded: wheels > 0,
    upDot: up[1],
    stuntAssist: stunt,
    dt,
  });
  // Swap only the roll part of the spin: pitch and yaw stay the rider's.
  const change = target - roll;
  vel.x = w.x + fwd[0] * change;
  vel.y = w.y + fwd[1] * change;
  vel.z = w.z + fwd[2] * change;
  // In the air, right side up, the nose also eases toward the flight path.
  if (wheels === 0 && up[1] > AIR_LEVEL_MIN_UP && !stunt) {
    const sx = 1 - 2 * (q.y * q.y + q.z * q.z),
      sz = 2 * (q.x * q.z - q.w * q.y);
    const pitchRate = vel.x * sx + vel.y * sideY + vel.z * sz;
    const nose = airPitchRate({
      pitch: Math.asin(Math.max(-1, Math.min(1, fwd[1]))),
      pitchRate,
      across: Math.hypot(lv.x, lv.z),
      up: lv.y,
      dt,
    });
    const turn = nose - pitchRate;
    vel.x += sx * turn;
    vel.y += sideY * turn;
    vel.z += sz * turn;
  }
  chassis.setAngvel(vel, true);
  return false;
}
