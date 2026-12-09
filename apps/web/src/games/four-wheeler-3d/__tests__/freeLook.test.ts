/**
 * Free look on the first camera (Hank: "you can spin your head, look up,
 * look down, look sideways"), and the gentle swing back behind a moving ride.
 */
import { describe, expect, it } from "vitest";
import {
  cameraPreset,
  createOrbit,
  DEFAULT_CAMERA_PRESET,
  dragOrbit,
  FIRST_PERSON_PRESET,
  FREE_LOOK_PRESET,
  isFreeLookPreset,
  LOOK_UP_FROM,
  lookUpTilt,
  MAX_LOOK_DOWN,
  MAX_LOOK_UP,
  MIN_CHASE_PITCH,
  presetCameraTarget,
  SWING_BACK_DELAY,
  swingBack,
  zoomOrbit,
} from "../lib/cameraPresets";

const W = 1280,
  H = 800;
const angle = (preset: number, pitch: number) =>
  cameraPreset(preset).pitch + pitch;

describe("free look on the first camera", () => {
  it("is the view the game starts in, and only that chase view", () => {
    expect(FREE_LOOK_PRESET).toBe(DEFAULT_CAMERA_PRESET);
    expect(isFreeLookPreset(DEFAULT_CAMERA_PRESET)).toBe(true);
    expect(isFreeLookPreset(0)).toBe(false);
    expect(isFreeLookPreset(FIRST_PERSON_PRESET)).toBe(false);
  });

  it("spins all the way round", () => {
    const o = createOrbit();
    for (let i = 0; i < 8; i++)
      dragOrbit(o, -W / 8, 0, W, H, 0.016, FREE_LOOK_PRESET);
    // Eight eighths of the screen is one full turn, back to where it began.
    expect(Math.abs(Math.sin(o.yaw))).toBeLessThan(1e-6);
    const half = createOrbit();
    dragOrbit(half, -W / 2, 0, W, H, 0.016, FREE_LOOK_PRESET);
    expect(Math.abs(half.yaw)).toBeCloseTo(Math.PI, 6);
  });

  it("looks almost straight down and stops there", () => {
    const o = createOrbit();
    dragOrbit(o, 0, -H * 10, W, H, 0.016, FREE_LOOK_PRESET);
    expect(angle(FREE_LOOK_PRESET, o.pitch)).toBeCloseTo(MAX_LOOK_DOWN, 6);
  });

  it("tips past level to look almost straight up, and stops there", () => {
    const o = createOrbit();
    dragOrbit(o, 0, H * 10, W, H, 0.016, FREE_LOOK_PRESET);
    expect(angle(FREE_LOOK_PRESET, o.pitch)).toBeCloseTo(MAX_LOOK_UP, 6);
    // The view tilts up about 80 degrees; the camera itself stays above ground.
    expect(lookUpTilt(FREE_LOOK_PRESET, o)).toBeCloseTo(
      LOOK_UP_FROM - MAX_LOOK_UP,
      6,
    );
    const out = presetCameraTarget(
      { x: 0, y: 0, z: 0 },
      0,
      1.9,
      FREE_LOOK_PRESET,
      o,
      { x: 0, y: 0, z: 0 },
      0.75,
      4.5,
    );
    expect(out.y).toBeGreaterThan(0.75);
  });

  it("does not tilt up until the camera reaches its lowest point", () => {
    expect(lookUpTilt(FREE_LOOK_PRESET, createOrbit())).toBe(0);
  });

  it("keeps the other chase views above level, as before", () => {
    const o = createOrbit();
    dragOrbit(o, 0, H * 10, W, H, 0.016, 6);
    expect(angle(6, o.pitch)).toBeCloseTo(MIN_CHASE_PITCH, 6);
    expect(lookUpTilt(6, o)).toBe(0);
  });
});

describe("free look swing back", () => {
  const looked = () => {
    const o = createOrbit();
    dragOrbit(o, -W / 4, H / 4, W, H, 0.016, FREE_LOOK_PRESET);
    o.velocityYaw = o.velocityPitch = 0;
    return o;
  };
  const run = (
    o: ReturnType<typeof createOrbit>,
    seconds: number,
    moving: boolean,
    preset = FREE_LOOK_PRESET,
  ) => {
    for (let t = 0; t < seconds; t += 1 / 60) swingBack(o, 1 / 60, moving, preset);
    return o;
  };

  it("waits about three seconds after the last touch", () => {
    const o = looked(),
      yaw = o.yaw;
    run(o, SWING_BACK_DELAY - 0.2, true);
    expect(o.yaw).toBe(yaw);
  });

  it("then eases back behind a moving ride", () => {
    const o = looked(),
      yaw = o.yaw;
    run(o, SWING_BACK_DELAY + 0.5, true);
    expect(Math.abs(o.yaw)).toBeLessThan(Math.abs(yaw));
    expect(Math.abs(o.yaw)).toBeGreaterThan(0);
    run(o, 5, true);
    expect(o.yaw).toBe(0);
    expect(o.pitch).toBe(0);
  });

  it("stays where it was put while parked or on foot", () => {
    const o = looked(),
      yaw = o.yaw,
      pitch = o.pitch;
    run(o, 10, false);
    expect(o.yaw).toBe(yaw);
    expect(o.pitch).toBe(pitch);
  });

  it("restarts the wait on every drag or zoom, and never fights a held drag", () => {
    const o = looked();
    run(o, SWING_BACK_DELAY - 0.5, true);
    zoomOrbit(o, 10);
    expect(o.idle).toBe(0);
    const yaw = o.yaw;
    run(o, 1, true);
    expect(o.yaw).toBe(yaw);
    o.dragging = true;
    run(o, 10, true);
    expect(o.yaw).toBe(yaw);
  });

  it("leaves the other camera views alone", () => {
    const o = createOrbit();
    dragOrbit(o, -W / 4, 0, W, H, 0.016, 6);
    const yaw = o.yaw;
    run(o, 10, true, 6);
    expect(o.yaw).toBe(yaw);
  });
});
