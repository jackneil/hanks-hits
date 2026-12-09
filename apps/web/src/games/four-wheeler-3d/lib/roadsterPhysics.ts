/**
 * The Tesla Roadster's stunt physics, as pure math so the live car
 * (components/RoadsterFlight.tsx) and the real-Rapier tests share it.
 *
 * What Tesla showed at the reveal (lib/teslaRoadster.ts): suction fans that
 * hold the car to a curved ramp even upside down, SpaceX cold-gas thrusters
 * for a sub-1-second 0-60, a leap over a row of Teslas, a barrel roll in the
 * air, and a soft thruster landing in a cloud of white smoke.
 */

export const GRAVITY = 9.81;

/** Suction fans: how many g they pull the car onto whatever it drives on. */
export const FAN_G = 2.2;
/** Fans on: extra tire grip on top of the sticky tires. */
export const FAN_GRIP = 1.6;

/** Thruster launch: extra push in g, for this many seconds. */
export const THRUST_G = 1.75;
export const THRUST_BURN = 1.1;

/** The thruster hop: how high it rises (clears a whole row of parked cars). */
export const JUMP_HEIGHT = 9;
export const jumpSpeed = (height = JUMP_HEIGHT) => Math.sqrt(2 * GRAVITY * height);

/** Barrel roll: one full turn in this many seconds. */
export const ROLL_SECONDS = 0.8;
export const ROLL_RATE = (Math.PI * 2) / ROLL_SECONDS;

/** The most the landing thrusters can push, in g. */
export const LAND_THRUST_G = 3;

type V3 = { x: number; y: number; z: number };

/**
 * The fans' pull this step, as an impulse: straight into the surface under
 * the car (its own "down"), only while at least two wheels touch it.
 */
export function fanImpulse(mass: number, up: V3, dt: number, wheelsDown: number): V3 {
  if (wheelsDown < 2) return { x: 0, y: 0, z: 0 };
  // Barely needed on flat ground (it would squash the springs flat); full
  // power once the road tips up past a steep hill, a wall or a ceiling.
  const tip = Math.max(0.1, Math.min(1, 1 - up.y));
  const k = -mass * GRAVITY * FAN_G * tip * dt;
  return { x: up.x * k, y: up.y * k, z: up.z * k };
}

/** The thruster launch push this step (along the nose), or zero after the burn. */
export function thrustImpulse(mass: number, forward: V3, dt: number, burnLeft: number): V3 {
  if (burnLeft <= 0) return { x: 0, y: 0, z: 0 };
  const k = mass * GRAVITY * THRUST_G * Math.min(dt, burnLeft);
  return { x: forward.x * k, y: 0, z: forward.z * k };
}

/**
 * The landing thrusters: the velocity they aim for. Down fast while high,
 * then barely 1.2 m/s for the touchdown. With a `target`, they also steer
 * the car over it (the stunt ramp's landing pad).
 */
export function landingVelocity(
  pos: V3,
  vel: V3,
  heightAboveGround: number,
  target?: { x: number; z: number },
): V3 {
  const down = -Math.max(1.2, Math.min(4.5, (heightAboveGround - 0.4) * 0.9));
  if (!target) return { x: vel.x, y: down, z: vel.z };
  const time = Math.max(0.6, heightAboveGround / -down);
  const clamp = (v: number) => Math.max(-25, Math.min(25, v));
  return {
    x: clamp((target.x - pos.x) / time),
    y: down,
    z: clamp((target.z - pos.z) / time),
  };
}

/** The impulse that moves the velocity toward a wanted one, within thrust limits. */
export function steerImpulse(mass: number, vel: V3, want: V3, dt: number, gain = 4): V3 {
  const max = mass * GRAVITY * LAND_THRUST_G * dt;
  // Gravity is always pulling; the thrusters hold against it too.
  const raw = {
    x: mass * (want.x - vel.x) * gain * dt,
    y: mass * (want.y - vel.y) * gain * dt + mass * GRAVITY * dt,
    z: mass * (want.z - vel.z) * gain * dt,
  };
  const len = Math.hypot(raw.x, raw.y, raw.z);
  const s = len > max ? max / len : 1;
  return { x: raw.x * s, y: Math.max(0, raw.y * s), z: raw.z * s };
}

/** Grip for the Roadster: sticky tires, and much more with the fans on. */
export function roadsterGrip(fansOn: boolean): number {
  return fansOn ? FAN_GRIP : 1;
}

/** Just the body calls the stunt controller needs (a Rapier rigid body). */
export type StuntBody = {
  translation(): V3;
  linvel(): V3;
  rotation(): { x: number; y: number; z: number; w: number };
  setRotation(q: { x: number; y: number; z: number; w: number }, wake: boolean): void;
  setAngvel(v: V3, wake: boolean): void;
  applyImpulse(v: V3, wake: boolean): void;
};

/** Rotate a vector by a quaternion. */
export function rotate(q: { x: number; y: number; z: number; w: number }, v: V3): V3 {
  const { x, y, z, w } = q;
  const ix = w * v.x + y * v.z - z * v.y,
    iy = w * v.y + z * v.x - x * v.z,
    iz = w * v.z + x * v.y - y * v.x,
    iw = -x * v.x - y * v.y - z * v.z;
  return {
    x: ix * w + iw * -x + iy * -z - iz * -y,
    y: iy * w + iw * -y + iz * -x - ix * -z,
    z: iz * w + iw * -z + ix * -y - iy * -x,
  };
}

/** Upright, facing `heading` (radians, 0 = +z). */
function yawQuat(heading: number) {
  return { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) };
}

function slerp(
  a: { x: number; y: number; z: number; w: number },
  b: { x: number; y: number; z: number; w: number },
  t: number,
) {
  let dot = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  let bx = b.x, by = b.y, bz = b.z, bw = b.w;
  if (dot < 0) {
    dot = -dot;
    bx = -bx; by = -by; bz = -bz; bw = -bw;
  }
  if (dot > 0.9995) {
    const r = { x: a.x + (bx - a.x) * t, y: a.y + (by - a.y) * t, z: a.z + (bz - a.z) * t, w: a.w + (bw - a.w) * t };
    const n = Math.hypot(r.x, r.y, r.z, r.w);
    return { x: r.x / n, y: r.y / n, z: r.z / n, w: r.w / n };
  }
  const th = Math.acos(dot),
    s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s,
    wb = Math.sin(t * th) / s;
  return { x: a.x * wa + bx * wb, y: a.y * wa + by * wb, z: a.z * wa + bz * wb, w: a.w * wa + bw * wb };
}

/**
 * One step of a thruster flight with no wheels on the ground (off the stunt
 * ramp, or after a hop): the thrusters turn the car right side up, facing
 * the way it is flying, and bring it down softly (over `target` if given).
 * Returns the height above the ground.
 */
export function thrusterFlightStep(
  body: StuntBody,
  mass: number,
  dt: number,
  groundY: number,
  chassisY: number,
  target?: { x: number; z: number },
  rightSelf = true,
): number {
  const p = body.translation(),
    v = body.linvel();
  const height = p.y - groundY - chassisY;
  if (rightSelf) {
    const speed = Math.hypot(v.x, v.z);
    const nose = rotate(body.rotation(), { x: 0, y: 0, z: 1 });
    // Face the way it is flying when moving, else keep the nose's heading.
    const heading = speed > 2 ? Math.atan2(v.x, v.z) : Math.atan2(nose.x, nose.z);
    body.setRotation(slerp(body.rotation(), yawQuat(heading), 1 - Math.exp(-4 * dt)), true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  const want = landingVelocity(p, v, height, target);
  body.applyImpulse(steerImpulse(mass, v, want, dt), true);
  return height;
}
