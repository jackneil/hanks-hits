/**
 * Where the hunting scope is looking, as a turn away from the way the hunter
 * faces. Hank's rule: aiming turns the WHOLE scope view (like a real scope),
 * and the crosshair stays in the middle. Lives outside React so the camera can
 * read it every frame without re-rendering anything.
 */
export const scopeLook = { yaw: 0, pitch: 0 };

/** Look no further up or down than this, in radians (about 60 degrees). */
export const SCOPE_MAX_PITCH = 1.05;
/** Radians turned per pixel of mouse movement. Slow, because the scope is zoomed in and Hank wants exact aim. */
export const SCOPE_MOUSE_SPEED = 0.0009;
/** Radians turned per pixel of finger drag. */
export const SCOPE_DRAG_SPEED = 0.0025;
/** Radians turned by one arrow-key press. */
export const SCOPE_KEY_STEP = 0.035;
/**
 * The on-screen aim pad (hold an arrow): radians a second. A full 360 in
 * about 4.5 s, so a kid on a phone can turn the tank's gun right round.
 */
export const SCOPE_PAD_YAW_SPEED = 1.4;
export const SCOPE_PAD_PITCH_SPEED = 0.45;
/**
 * A single mouse move bigger than this (pixels) is a jump, not a turn: the
 * pointer entering the window or the lock starting. It is ignored.
 */
export const SCOPE_MAX_STEP = 250;

/**
 * How far up and down the scope may look. The hunter: about 60 degrees
 * either way. An army gun sets its own range (components/army/ArmyRide.tsx):
 * a tank's barrel can't point at the sky or into the ground.
 */
export const scopeLimits = { minPitch: -SCOPE_MAX_PITCH, maxPitch: SCOPE_MAX_PITCH };

/**
 * Turn the scope. Positive dx looks right, positive dy looks down (screen
 * directions), so it can take mouse and finger movement straight in.
 */
export function turnScope(dx: number, dy: number, speed: number): void {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  // No limit left or right: it keeps turning, all the way round and on.
  const yaw = scopeLook.yaw - dx * speed;
  scopeLook.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  scopeLook.pitch = Math.max(
    scopeLimits.minPitch,
    Math.min(scopeLimits.maxPitch, scopeLook.pitch - dy * speed),
  );
}

/** A mouse move, unless it is a jump (see SCOPE_MAX_STEP). */
export function mouseTurn(dx: number, dy: number): void {
  if (Math.abs(dx) > SCOPE_MAX_STEP || Math.abs(dy) > SCOPE_MAX_STEP) return;
  turnScope(dx, dy, SCOPE_MOUSE_SPEED);
}

/**
 * The way the scope looks, in the world: the ride (or hunter) faces
 * `heading` (forward is (sin h, cos h)), then the scope turns by its yaw
 * (positive is left) and tips by its pitch (positive is up). This is the
 * camera's center line in components/ChaseCamera.tsx, so it is exactly where
 * the crosshair points.
 */
export function scopeForward(heading: number, yaw: number, pitch: number): { x: number; y: number; z: number } {
  const h = heading + yaw,
    c = Math.cos(pitch);
  return { x: Math.sin(h) * c, y: Math.sin(pitch), z: Math.cos(h) * c };
}

/**
 * The exact line through the crosshair on the last frame drawn, written by the
 * camera. A click copies it, so the shot goes where the crosshair WAS when you
 * clicked, even if the view or the animal moves a moment later.
 */
export const scopeRay = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1, ok: false };

/**
 * Where the scope sits. On foot it is at the hunter's eyes (1.55 m up); an
 * army ride (components/army/ArmyRide.tsx) moves it on top of its turret, or
 * under the nose of a helicopter, and turns it with the ride's heading only.
 */
export const scopeMount = { height: 1.55, forward: 0, yawOnly: false };

/** Put the scope back on the hunter's shoulder. */
export function resetScopeMount(): void {
  scopeMount.height = 1.55;
  scopeMount.forward = 0;
  scopeMount.yawOnly = false;
  scopeLimits.minPitch = -SCOPE_MAX_PITCH;
  scopeLimits.maxPitch = SCOPE_MAX_PITCH;
}

/**
 * Looking through the coin binoculars at a roadside overlook (lib/roadside.ts):
 * the same zoomed view as the scope, but nothing to shoot.
 */
export const binoculars = { on: false };

/** How much cold hands sway the whole scope view (0 = steady). */
export const scopeSway = { amount: 0 };

export type AimRay = {
  origin: { x: number; y: number; z: number };
  direction: { x: number; y: number; z: number };
};

/** A copy of the aim line right now, or null before the scope has drawn. */
export function snapshotAim(): AimRay | null {
  if (!scopeRay.ok) return null;
  return {
    origin: { x: scopeRay.ox, y: scopeRay.oy, z: scopeRay.oz },
    direction: { x: scopeRay.dx, y: scopeRay.dy, z: scopeRay.dz },
  };
}

/** Reads an aim line back out of a shot, ignoring anything broken. */
export function parseAim(payload: string | undefined | null): AimRay | null {
  if (!payload) return null;
  try {
    const ray = (JSON.parse(payload) as { ray?: AimRay }).ray;
    if (!ray) return null;
    const values = [
      ray.origin.x,
      ray.origin.y,
      ray.origin.z,
      ray.direction.x,
      ray.direction.y,
      ray.direction.z,
    ];
    if (!values.every((v) => typeof v === "number" && Number.isFinite(v)))
      return null;
    const length = Math.hypot(ray.direction.x, ray.direction.y, ray.direction.z);
    if (length < 1e-6) return null;
    return {
      origin: { ...ray.origin },
      direction: {
        x: ray.direction.x / length,
        y: ray.direction.y / length,
        z: ray.direction.z / length,
      },
    };
  } catch {
    return null;
  }
}

/** Every new scope starts looking straight ahead. */
export function resetScope(): void {
  scopeLook.yaw = 0;
  scopeLook.pitch = 0;
  scopeRay.ok = false;
}

// Dev handle for the browser checks: where the scope is looking.
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production")
  (window as Window & { __fw3dScope?: unknown }).__fw3dScope = { scopeLook, scopeRay };
