/**
 * The chase camera math, with no Three.js and no React in it.
 *
 * The camera sits behind and above the seat, catches up with a spring, widens
 * its view as you speed up, and shakes when you land a jump. All of that is
 * plain numbers here so the tests can prove it settles instead of wobbling.
 */

export type Vec3 = { x: number; y: number; z: number };

export type ChaseOptions = {
  /** Meters behind the seat. */
  back: number;
  /** Meters above the seat. */
  up: number;
};

export const CHASE_DEFAULTS: ChaseOptions = { back: 5, up: 2.2 };

/**
 * Where the camera wants to be.
 *
 * The vehicle drives along its local +Z, so "behind" is local -Z turned by the
 * vehicle rotation. The quaternion is applied by hand to keep this file free of
 * Three.js, and the result is written into `out` so nothing is allocated in a
 * frame loop.
 */
export function chaseTarget(
  position: Vec3,
  quaternion: { x: number; y: number; z: number; w: number },
  options: ChaseOptions,
  out: Vec3,
): Vec3 {
  // The local offset: back along -Z, up along +Y.
  const lx = 0;
  const ly = 0;
  const lz = -options.back;

  // Rotate (lx, ly, lz) by the quaternion: v + 2 * q.xyz cross (q.xyz cross v + q.w * v)
  const { x: qx, y: qy, z: qz, w: qw } = quaternion;
  const tx = 2 * (qy * lz - qz * ly);
  const ty = 2 * (qz * lx - qx * lz);
  const tz = 2 * (qx * ly - qy * lx);
  const rx = lx + qw * tx + (qy * tz - qz * ty);
  const ry = ly + qw * ty + (qz * tx - qx * tz);
  const rz = lz + qw * tz + (qx * ty - qy * tx);

  out.x = position.x + rx;
  out.y = position.y + options.up + ry;
  out.z = position.z + rz;
  return out;
}

export type SpringTuning = {
  stiffness: number;
  /** Leave this out for a spring that settles without any bounce. */
  damping?: number;
};

/** A spring that settles with no bounce at all. */
export function criticalDamping(stiffness: number): number {
  return 2 * Math.sqrt(stiffness);
}

/** One axis of the spring: where it is now and how fast it is moving. */
export type SpringState = { value: number; velocity: number };

/**
 * The longest slice of time the spring integrates at once.
 *
 * A long frame integrated in one go can throw the spring past its target. The
 * step is cut into slices no longer than this, so a slow frame settles the
 * same way a fast one does.
 */
const MAX_SUB_STEP = 1 / 120;

/**
 * Move a spring one frame closer to its target.
 *
 * The state is written in place and the new value comes back, because this
 * runs three times per frame and a returned object would be three allocations
 * every frame.
 */
export function springStep(
  state: SpringState,
  target: number,
  dt: number,
  tuning: SpringTuning,
): number {
  const stiffness = tuning.stiffness;
  const damping = tuning.damping ?? criticalDamping(stiffness);
  let remaining = Math.max(0, Math.min(dt, 0.25));

  while (remaining > 0) {
    const step = Math.min(MAX_SUB_STEP, remaining);
    const acceleration =
      stiffness * (target - state.value) - damping * state.velocity;
    state.velocity += acceleration * step;
    state.value += state.velocity * step;
    remaining -= step;
  }

  return state.value;
}

/** The narrowest and widest the view ever gets. */
export const FOV_MIN = 60;
export const FOV_MAX = 75;

/** The view widens with speed, which is what makes fast feel fast. */
export function fovForSpeed(speed: number, maxSpeed: number): number {
  if (maxSpeed <= 0) return FOV_MIN;
  const t = Math.max(0, Math.min(1, Math.abs(speed) / maxSpeed));
  return FOV_MIN + (FOV_MAX - FOV_MIN) * t;
}

/**
 * How much of a landing shake is left.
 *
 * The shake fades fast: a knock this size is gone in about half a second, so
 * it reads as a thump and never as a broken camera.
 */
const SHAKE_FADE_SECONDS = 0.12;

export function shakeEnvelope(time: number, magnitude: number): number {
  if (time < 0) return 0;
  return magnitude * Math.exp(-time / SHAKE_FADE_SECONDS);
}

/**
 * The camera wobble a landing adds, in meters.
 *
 * Two different speeds on the two axes keep it from looking like a bounce.
 * The result is written into `out`, so a frame loop allocates nothing.
 */
export function shakeOffset(time: number, magnitude: number, out: Vec3): Vec3 {
  const envelope = shakeEnvelope(time, magnitude);
  out.x = envelope * Math.sin(time * 62);
  out.y = envelope * Math.sin(time * 47 + 1.3);
  out.z = 0;
  return out;
}

/**
 * First person: where the rider's eyes sit, and how the view settles.
 *
 * Every ride reports its own position differently (feet on the ground, the
 * middle of a chassis, the deck of a boat), so the eye offset is per mode and
 * lives here as plain numbers the tests can check. "forward" is metres along
 * the ride's own forward axis, kept small so the hood or handlebars stay in
 * shot instead of being left behind the camera.
 */
export type EyeOffset = {
  height: number;
  forward: number;
  /** Radians the view tips down, so the handlebars or the hood stay in shot. */
  pitch: number;
};

const EYES: Record<string, EyeOffset> = {
  foot: { height: 1.15, forward: 0.1, pitch: 0 },
  stand: { height: 1.15, forward: 0.1, pitch: 0 },
  parachute: { height: 1.15, forward: 0.1, pitch: 0.1 },
  mount: { height: 2.05, forward: 0.05, pitch: 0.14 },
  interior: { height: 1.55, forward: 0.1, pitch: 0 },
  vehicle: { height: 0.95, forward: -0.2, pitch: 0.16 },
  boat: { height: 1.4, forward: -0.3, pitch: 0.14 },
  deck: { height: 1.4, forward: -0.3, pitch: 0.14 },
  aircraft: { height: 1.1, forward: -0.2, pitch: 0.14 },
  train: { height: 1.1, forward: 0.4, pitch: 0.08 },
};
export const DEFAULT_EYE: EyeOffset = { height: 1.15, forward: 0.1, pitch: 0 };

/**
 * A taller vehicle seats the rider higher, so the chassis height nudges the
 * eye up. Anything else ignores it.
 */
export function firstPersonEye(mode: string, chassisHeight = 0): EyeOffset {
  const eye = EYES[mode] ?? DEFAULT_EYE;
  if (mode !== "vehicle") return eye;
  return {
    ...eye,
    height: eye.height + Math.max(0, chassisHeight * 0.5 - 0.35),
  };
}

/** The shortest way round from one angle to another, in radians. */
export function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/**
 * Follow an angle without snapping to it.
 *
 * Steering swings the ride instantly; the head does not. The exponential form
 * settles the same way at 30, 60 or 120Hz.
 */
export function dampAngle(
  current: number,
  target: number,
  dt: number,
  rate: number,
): number {
  const step = Math.max(0, Math.min(dt, 0.25));
  return current + angleDelta(current, target) * (1 - Math.exp(-rate * step));
}

/** How fast the head follows the ride, and how far the body pitch can tip the view. */
export const FIRST_PERSON_YAW_RATE = 9;
export const FIRST_PERSON_PITCH_RATE = 6;
export const FIRST_PERSON_MAX_PITCH = 0.7;

/** How far a walking head rises and falls, in metres, and the walking pace. */
export const HEAD_BOB_HEIGHT = 0.045;
export const HEAD_BOB_STEPS_PER_METER = 1.1;

/**
 * The rise and fall of a walking head.
 *
 * Phase is carried in metres walked rather than seconds, so the bob keeps step
 * with the legs and never jumps when the pace changes.
 */
export function headBob(phase: number, speed: number): number {
  const strength = Math.min(1, Math.abs(speed) / 3.5);
  return (
    Math.sin(phase * HEAD_BOB_STEPS_PER_METER * Math.PI * 2) *
    HEAD_BOB_HEIGHT *
    strength
  );
}

/** The most the horizon may ever tilt in a turn, in radians (about 7 degrees). */
export const MAX_LEAN = 0.13;

/**
 * Lean into a turn: a little at walking pace, the full tilt flat out.
 *
 * Turning left rolls the view to the left, which is the way a rider's head
 * actually goes.
 */
export function leanForTurn(
  yawRate: number,
  speed: number,
  maxSpeed: number,
): number {
  if (!Number.isFinite(yawRate)) return 0;
  const pace = maxSpeed > 0 ? Math.min(1, Math.abs(speed) / maxSpeed) : 0;
  const lean = -yawRate * 0.09 * pace;
  return Math.max(-MAX_LEAN, Math.min(MAX_LEAN, lean));
}

/**
 * How a land vehicle is framed in the chase views: how far back the camera
 * sits (before the preset's zoom) and how high above the chassis centre it
 * aims. Small rides get a close, low camera so they look their real size;
 * big machines still get room to fit in the shot.
 */
export function vehicleChaseFraming(
  length: number,
  height: number,
): { distance: number; lookUp: number } {
  const distance = Math.max(4.2, length * 1.15 + 2.3, height * 1.9 + 1.5);
  const lookUp = Math.max(0.7, Math.min(2.4, height * 0.5 + 0.45));
  return { distance, lookUp };
}

/** How fast the chase camera swings round behind the ride, per second. */
export const FOLLOW_YAW_RATE = 6;

/** The camera eases back this much further at top speed (12%). */
export const SPEED_PULL_BACK = 0.12;

/** A little extra distance at speed, which is what makes fast look fast. */
export function speedPullBack(speed: number, maxSpeed: number): number {
  if (!(maxSpeed > 0) || !Number.isFinite(speed)) return 1;
  return 1 + SPEED_PULL_BACK * Math.min(1, Math.abs(speed) / maxSpeed);
}

/** The most the camera looks into a turn, in meters to the side. */
export const MAX_TURN_LOOK = 1.1;

/**
 * Look into the turn: how far toward the inside of the corner the camera aims,
 * in meters toward the ride's left (+). A left turn (positive yaw rate) looks
 * left. Nothing at a crawl, the full amount from a jog upward.
 */
export function turnLookOffset(yawRate: number, speed: number): number {
  if (!Number.isFinite(yawRate) || !Number.isFinite(speed)) return 0;
  const pace = Math.min(1, Math.abs(speed) / 8);
  return Math.max(
    -MAX_TURN_LOOK,
    Math.min(MAX_TURN_LOOK, yawRate * 0.9 * pace),
  );
}
