/**
 * Body roll and pitch: the body leaning on its springs.
 *
 * A real car's body rolls toward the outside of a corner, dips its nose when
 * you brake and squats when you hit the gas, while the wheels stay planted.
 * The physics chassis already tilts a little on its springs; this adds the
 * body lean on top, drawn only, so it can never tip a ride over.
 *
 * Bikes are the other way round: the rider leans INTO the corner.
 *
 * Pure numbers, so the tests can check direction and size without a renderer.
 */

/** Gravity, m/s^2. */
const GRAVITY = 9.81;

/** The most a body ever leans in a corner, radians (about 7 degrees). */
export const MAX_BODY_ROLL = 0.12;

/** The most a nose ever dips or lifts, radians (about 4.6 degrees). */
export const MAX_BODY_PITCH = 0.08;

/** The most a bike leans into a corner, radians (about 35 degrees). */
export const MAX_BIKE_LEAN = 0.6;

/** What the lean reads from the tuning table. */
export type LeanTuning = {
  /** Degrees of body roll per g of cornering. */
  bodyRoll: number;
  /** Degrees of nose dive or squat per g of braking or gas. */
  bodyPitch: number;
  suspension: { stiffness: number };
};

export type LeanState = {
  roll: number;
  rollVelocity: number;
  pitch: number;
  pitchVelocity: number;
};

export function createLean(): LeanState {
  return { roll: 0, rollVelocity: 0, pitch: 0, pitchVelocity: 0 };
}

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

/**
 * Where the body wants to sit for these accelerations, in radians.
 *
 * `lateral` is m/s^2 toward the ride's left (+X), which is what a left turn
 * makes. `longitudinal` is m/s^2 forward: positive on the gas, negative under
 * the brakes. Roll is about the forward axis (+Z): positive tips the roof
 * toward the rider's right (-X), so a left turn rolls the body right, outward.
 * Pitch is about the side axis (+X): positive drops the nose.
 */
export function leanTarget(
  lateral: number,
  longitudinal: number,
  tuning: LeanTuning,
  twoWheels = false,
): { roll: number; pitch: number } {
  const lat = Number.isFinite(lateral) ? lateral : 0;
  const lon = Number.isFinite(longitudinal) ? longitudinal : 0;
  const roll = twoWheels
    ? clamp(-Math.atan(lat / GRAVITY) * 0.85, -MAX_BIKE_LEAN, MAX_BIKE_LEAN)
    : clamp(
        (lat / GRAVITY) * tuning.bodyRoll * DEG,
        -MAX_BODY_ROLL,
        MAX_BODY_ROLL,
      );
  const pitch = clamp(
    (-lon / GRAVITY) * tuning.bodyPitch * DEG,
    -MAX_BODY_PITCH,
    MAX_BODY_PITCH,
  );
  return { roll, pitch };
}

/**
 * A stopped bike rests on its kickstand, leaning a little to the rider's left
 * (+X), radians. Negative roll tips the top toward +X (see `leanTarget`).
 */
export const KICKSTAND_LEAN = -0.1;

/**
 * The kickstand, in meters from the ground under the bike: where it hinges on
 * the frame (`x` out to the left, `height` up, `z` along the bike as a share
 * of its length, behind the middle), how far its foot splays out and rakes
 * back once down, and how far it folds back when tucked away.
 */
export const KICKSTAND = {
  x: 0.08,
  height: 0.3,
  zShare: -0.08,
  splay: 0.35,
  rake: 0.2,
  tucked: 1.45,
} as const;

/**
 * How long the kickstand is, so its foot just touches flat ground when the
 * bike leans KICKSTAND_LEAN onto it (the lean pivots on the tire patches).
 */
export function kickstandLength(lean = KICKSTAND_LEAN): number {
  const { x, height, splay, rake } = KICKSTAND;
  return (
    (x * Math.sin(lean) + height * Math.cos(lean)) /
    (Math.cos(splay) * Math.cos(rake) * Math.cos(lean) - Math.sin(splay) * Math.sin(lean))
  );
}

/**
 * The kickstand's hinge angles for `down` (0 tucked, 1 resting on it):
 * rotation about X (fold back) and Z (splay out to the left).
 */
export function kickstandAngles(down: number): { x: number; z: number } {
  const t = clamp(down, 0, 1);
  return {
    x: KICKSTAND.tucked + (KICKSTAND.rake - KICKSTAND.tucked) * t,
    z: KICKSTAND.splay * t,
  };
}

/** The lean target with the kickstand blended in (`down` 0..1). */
export function withKickstand(roll: number, down: number): number {
  const t = clamp(down, 0, 1);
  return roll + (KICKSTAND_LEAN - roll) * t;
}

/** How bouncy the body is: a little overshoot, then it settles. */
export const LEAN_DAMPING_RATIO = 0.6;

/** Natural frequency of the body on its springs, rad/s. Stiffer springs, quicker body. */
export function leanFrequency(tuning: LeanTuning): number {
  return clamp(Math.sqrt(Math.max(1, tuning.suspension.stiffness)) * 1.6, 5, 12);
}

const MAX_SUB_STEP = 1 / 120;

/** Move the lean one frame toward its target, in place. Frame-rate independent. */
export function stepLean(
  state: LeanState,
  target: { roll: number; pitch: number },
  dt: number,
  frequency: number,
): LeanState {
  const k = frequency * frequency;
  const c = 2 * LEAN_DAMPING_RATIO * frequency;
  let remaining = clamp(dt, 0, 0.25);
  while (remaining > 0) {
    const h = Math.min(MAX_SUB_STEP, remaining);
    state.rollVelocity += (k * (target.roll - state.roll) - c * state.rollVelocity) * h;
    state.roll += state.rollVelocity * h;
    state.pitchVelocity +=
      (k * (target.pitch - state.pitch) - c * state.pitchVelocity) * h;
    state.pitch += state.pitchVelocity * h;
    remaining -= h;
  }
  // A bounce can overshoot a little, never past the hard limits.
  state.roll = clamp(state.roll, -MAX_BIKE_LEAN, MAX_BIKE_LEAN);
  state.pitch = clamp(state.pitch, -MAX_BODY_PITCH * 1.3, MAX_BODY_PITCH * 1.3);
  return state;
}

/** How deep a ride settles into a mud pit, in meters (drawn only). */
export const MUD_SINK = 0.12;

/** How far a heavy ride sinks in mud: tractors and combines more than a quad. */
export function mudSinkDepth(mass: number): number {
  return MUD_SINK * Math.max(0.35, Math.min(1, mass / 8000));
}
