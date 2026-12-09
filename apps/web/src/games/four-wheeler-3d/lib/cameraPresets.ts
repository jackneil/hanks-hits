import type { Vec3 } from "./camera";
/**
 * Original names, zoom and tilt are retained. Pitch is their perspective-camera
 * equivalent. "Rider Eyes" is the one first-person view: it ignores zoom, tilt
 * and pitch and sits the camera in the rider's head instead.
 */
export const CAMERA_PRESETS = [
  { name: "Top-Down", zoom: 1, tilt: 1, pitch: 1.48, firstPerson: false },
  { name: "Close", zoom: 1.5, tilt: 1, pitch: 1.35, firstPerson: false },
  { name: "Far", zoom: 0.7, tilt: 1, pitch: 1.43, firstPerson: false },
  { name: "Bird's Eye", zoom: 0.5, tilt: 1, pitch: 1.48, firstPerson: false },
  { name: "Oblique", zoom: 1.1, tilt: 0.7, pitch: 0.4, firstPerson: false },
  { name: "Low Angle", zoom: 1.4, tilt: 0.55, pitch: 0.22, firstPerson: false },
  { name: "Cinematic", zoom: 0.9, tilt: 0.8, pitch: 0.52, firstPerson: false },
  { name: "Action", zoom: 1.7, tilt: 0.5, pitch: 0.16, firstPerson: false },
  { name: "Wide", zoom: 0.6, tilt: 0.85, pitch: 0.64, firstPerson: false },
  { name: "Super Zoom", zoom: 2, tilt: 0.9, pitch: 0.83, firstPerson: false },
  { name: "Rider Eyes", zoom: 1, tilt: 0.5, pitch: 0.2, firstPerson: true },
] as const;
export const DEFAULT_CAMERA_PRESET = 4;
/** The first-person entry is always last, so the cycle reaches it after every chase view. */
export const FIRST_PERSON_PRESET = CAMERA_PRESETS.length - 1;
export function isFirstPersonPreset(index: number) {
  return cameraPreset(index).firstPerson;
}
/**
 * The view the game starts in is a free look (Hank's request): drag to spin
 * the head all the way round, look almost straight down at the ride or tip
 * right back to look up at the sky.
 */
export const FREE_LOOK_PRESET = DEFAULT_CAMERA_PRESET;
export function isFreeLookPreset(index: number) {
  return (
    cameraPreset(index) === CAMERA_PRESETS[FREE_LOOK_PRESET] &&
    !cameraPreset(index).firstPerson
  );
}
/** Highest camera angle: almost straight down at the ride (about 85 degrees). */
export const MAX_LOOK_DOWN = 1.49;
/** The other chase views never go lower than this. */
export const MIN_CHASE_PITCH = 0.1;
/**
 * Free look can tip past level to look up, almost straight up (about 80
 * degrees). Below `LOOK_UP_FROM` the camera stops dropping and tilts its view
 * up instead, so it never digs into the ground.
 */
export const MAX_LOOK_UP = -1.4;
export const LOOK_UP_FROM = 0.05;
/** Seconds without a touch before free look swings back behind a moving ride. */
export const SWING_BACK_DELAY = 3;
/** How quickly it swings back, per second. Gentle: about a second and a half. */
export const SWING_BACK_RATE = 1.8;
/** The camera angle range for a preset, as absolute radians above level. */
export function pitchRange(preset: number): [number, number] {
  return [
    isFreeLookPreset(preset) ? MAX_LOOK_UP : MIN_CHASE_PITCH,
    MAX_LOOK_DOWN,
  ];
}
export type OrbitState = {
  yaw: number;
  pitch: number;
  zoom: number;
  velocityYaw: number;
  velocityPitch: number;
  dragging: boolean;
  /** Seconds since the player last dragged or zoomed. */
  idle: number;
};
export function createOrbit(): OrbitState {
  return {
    yaw: 0,
    pitch: 0,
    zoom: 1,
    velocityYaw: 0,
    velocityPitch: 0,
    dragging: false,
    idle: 0,
  };
}
const wrap = (index: number) =>
  ((Math.trunc(index) % CAMERA_PRESETS.length) + CAMERA_PRESETS.length) %
  CAMERA_PRESETS.length;
export function cameraPreset(index: number) {
  return CAMERA_PRESETS[
    Number.isFinite(index) ? wrap(index) : DEFAULT_CAMERA_PRESET
  ];
}
export function cycleCameraPreset(index: number) {
  return Number.isFinite(index)
    ? (wrap(index) + 1) % CAMERA_PRESETS.length
    : DEFAULT_CAMERA_PRESET;
}
const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));
/** Dragging right carries the camera toward the rider's right, without changing steering. */
export function dragOrbit(
  state: OrbitState,
  dx: number,
  dy: number,
  width: number,
  height: number,
  elapsedSeconds: number,
  preset: number,
) {
  const yaw = (-dx / Math.max(240, width)) * Math.PI * 2,
    pitch = (-dy / Math.max(200, height)) * Math.PI;
  state.yaw = Math.atan2(Math.sin(state.yaw + yaw), Math.cos(state.yaw + yaw));
  const base = cameraPreset(preset).pitch,
    old = state.pitch,
    [low, high] = pitchRange(preset);
  state.pitch = clamp(state.pitch + pitch, low - base, high - base);
  state.idle = 0;
  const dt = clamp(elapsedSeconds, 0.008, 0.1);
  state.velocityYaw = clamp(yaw / dt, -3, 3);
  state.velocityPitch = clamp((state.pitch - old) / dt, -2, 2);
}
export function zoomOrbit(state: OrbitState, delta: number) {
  state.idle = 0;
  state.zoom = clamp(
    state.zoom * Math.exp(clamp(delta, -500, 500) * 0.0015),
    0.55,
    3,
  );
}
/** Exact exponential momentum is stable across 30/60/120Hz and stops immediately when re-grabbed. */
export function advanceOrbit(
  state: OrbitState,
  dt: number,
  reducedMotion: boolean,
  preset: number,
) {
  if (state.dragging) return;
  if (reducedMotion) {
    state.velocityYaw = state.velocityPitch = 0;
    return;
  }
  const decay = Math.exp(-9 * clamp(dt, 0, 0.1)),
    integral = (1 - decay) / 9;
  state.yaw += state.velocityYaw * integral;
  const base = cameraPreset(preset).pitch,
    [low, high] = pitchRange(preset);
  state.pitch = clamp(
    state.pitch + state.velocityPitch * integral,
    low - base,
    high - base,
  );
  state.velocityYaw *= decay;
  state.velocityPitch *= decay;
  if (Math.abs(state.velocityYaw) < 0.001) state.velocityYaw = 0;
  if (Math.abs(state.velocityPitch) < 0.001) state.velocityPitch = 0;
}
/**
 * Free look's swing back: once the player has let go for SWING_BACK_DELAY
 * seconds, a ride that is moving eases the camera back behind it. Parked, or
 * on foot (`moving` false), the view stays where it was put.
 */
export function swingBack(
  state: OrbitState,
  dt: number,
  moving: boolean,
  preset: number,
) {
  const step = clamp(dt, 0, 0.25);
  if (state.dragging) {
    state.idle = 0;
    return;
  }
  state.idle += step;
  if (!isFreeLookPreset(preset) || !moving || state.idle < SWING_BACK_DELAY)
    return;
  const ease = 1 - Math.exp(-SWING_BACK_RATE * step);
  const yaw = Math.atan2(Math.sin(state.yaw), Math.cos(state.yaw));
  state.yaw = yaw - yaw * ease;
  state.pitch -= state.pitch * ease;
  state.velocityYaw = state.velocityPitch = 0;
  if (Math.abs(state.yaw) < 1e-4) state.yaw = 0;
  if (Math.abs(state.pitch) < 1e-4) state.pitch = 0;
}
/**
 * How far free look tips the view up past level, in radians. Zero unless the
 * player has dragged the camera below LOOK_UP_FROM.
 */
export function lookUpTilt(preset: number, orbit: OrbitState): number {
  if (!isFreeLookPreset(preset)) return 0;
  const angle = cameraPreset(preset).pitch + orbit.pitch;
  return Math.max(0, LOOK_UP_FROM - Math.max(MAX_LOOK_UP, angle));
}
/** Only vehicle yaw enters a chase pose: suspension pitch and body roll cannot roll the horizon. */
export function presetCameraTarget(
  position: Vec3,
  heading: number,
  length: number,
  preset: number,
  orbit: OrbitState,
  out: Vec3,
  lookUp = 1,
  /**
   * The chase distance a land vehicle wants (see vehicleChaseFraming). Only
   * the chase views use it; the straight-down views keep their own height.
   */
  chaseDistance?: number,
) {
  const p = cameraPreset(preset),
    base = p.tilt === 1 ? 14 : 7.5,
    reach =
      p.tilt !== 1 && chaseDistance !== undefined && chaseDistance > 0
        ? chaseDistance
        : Math.max(base, Math.max(1, length) * 1.5),
    distance = (reach / p.zoom) * orbit.zoom;
  // Free look's camera stops dropping at LOOK_UP_FROM; lookUpTilt does the rest.
  const pitch = isFreeLookPreset(preset)
      ? clamp(p.pitch + orbit.pitch, LOOK_UP_FROM, MAX_LOOK_DOWN)
      : clamp(p.pitch + orbit.pitch, MIN_CHASE_PITCH, MAX_LOOK_DOWN),
    yaw = heading + orbit.yaw,
    flat = Math.cos(pitch) * distance;
  out.x = position.x - Math.sin(yaw) * flat;
  out.y = position.y + lookUp + Math.sin(pitch) * distance;
  out.z = position.z - Math.cos(yaw) * flat;
  return out;
}

/** On foot, free look frames you from over your right shoulder. */
export const SHOULDER_RIGHT = 0.6;
/** ...looking at head height, so the "+" lands where your head points. */
export const FOOT_LOOK_HEIGHT = 1.6;

/**
 * The sideways shift for the over-the-shoulder view: SHOULDER_RIGHT meters to
 * the right of the line from the camera to the walker. Added to both the
 * camera and the spot it looks at, so you stand on the left of the screen and
 * the middle of the screen is the world in front of you, not your belt.
 */
export function footShoulderOffset(
  camera: { x: number; z: number },
  target: { x: number; z: number },
  out: { x: number; z: number },
) {
  const fx = target.x - camera.x,
    fz = target.z - camera.z,
    length = Math.hypot(fx, fz);
  if (length < 1e-6) {
    out.x = out.z = 0;
    return out;
  }
  // Looking along (fx, fz) with +Y up, the right hand is (-fz, fx).
  out.x = (-fz / length) * SHOULDER_RIGHT;
  out.z = (fx / length) * SHOULDER_RIGHT;
  return out;
}
