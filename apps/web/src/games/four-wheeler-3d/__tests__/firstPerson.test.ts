import { describe, it, expect } from "vitest";
import {
  CAMERA_PRESETS,
  FIRST_PERSON_PRESET,
  cameraPreset,
  cycleCameraPreset,
  isFirstPersonPreset,
} from "../lib/cameraPresets";
import {
  DEFAULT_EYE,
  HEAD_BOB_HEIGHT,
  MAX_LEAN,
  angleDelta,
  dampAngle,
  firstPersonEye,
  headBob,
  leanForTurn,
} from "../lib/camera";

describe("the first person view lives in the View cycle", () => {
  it("is the last entry, and only that entry", () => {
    expect(cameraPreset(FIRST_PERSON_PRESET).name).toBe("Rider Eyes");
    expect(CAMERA_PRESETS.filter((p) => p.firstPerson)).toHaveLength(1);
    expect(isFirstPersonPreset(FIRST_PERSON_PRESET)).toBe(true);
    expect(isFirstPersonPreset(4)).toBe(false);
  });
  it("is reached by pressing the View button, after every chase view", () => {
    let index = 0;
    const seen: number[] = [];
    for (let i = 0; i < CAMERA_PRESETS.length; i++) {
      seen.push(index);
      index = cycleCameraPreset(index);
    }
    expect(seen).toContain(FIRST_PERSON_PRESET);
    expect(seen.indexOf(FIRST_PERSON_PRESET)).toBe(CAMERA_PRESETS.length - 1);
    // And it hands back to the first chase view rather than sticking.
    expect(isFirstPersonPreset(cycleCameraPreset(FIRST_PERSON_PRESET))).toBe(
      false,
    );
  });
});

describe("where the rider's eyes sit", () => {
  it("gives every ride an eye height above its own reported position", () => {
    for (const mode of [
      "foot",
      "stand",
      "parachute",
      "mount",
      "interior",
      "vehicle",
      "boat",
      "deck",
      "aircraft",
      "train",
    ]) {
      const eye = firstPersonEye(mode);
      expect(eye.height).toBeGreaterThan(0.8);
      expect(eye.height).toBeLessThan(3);
      // Seated just behind the controls, tipped down a touch, so the hood or
      // handlebars stay in shot.
      expect(Math.abs(eye.forward)).toBeLessThan(1);
      expect(eye.pitch).toBeGreaterThanOrEqual(0);
      expect(eye.pitch).toBeLessThan(0.3);
    }
  });
  it("seats a horse rider higher than a walker", () => {
    expect(firstPersonEye("mount").height).toBeGreaterThan(
      firstPersonEye("foot").height,
    );
  });
  it("tips the view down in a ride with a hood, and not on foot", () => {
    expect(firstPersonEye("vehicle").pitch).toBeGreaterThan(0);
    expect(firstPersonEye("foot").pitch).toBe(0);
  });
  it("lifts the eye in a taller vehicle only", () => {
    const low = firstPersonEye("vehicle", 0.6),
      tall = firstPersonEye("vehicle", 2);
    expect(tall.height).toBeGreaterThan(low.height);
    expect(firstPersonEye("boat", 2)).toEqual(firstPersonEye("boat", 0));
  });
  it("falls back for a mode it has never heard of", () => {
    expect(firstPersonEye("submarine")).toEqual(DEFAULT_EYE);
  });
});

describe("the view settles instead of snapping", () => {
  it("takes the short way round the circle", () => {
    expect(angleDelta(3.0, -3.0)).toBeCloseTo(2 * Math.PI - 6, 5);
    expect(Math.abs(angleDelta(0, Math.PI - 0.01))).toBeLessThan(Math.PI);
  });
  it("follows a hard steer part way in one frame, and all the way in time", () => {
    const target = 1.2;
    let yaw = 0;
    yaw = dampAngle(yaw, target, 1 / 60, 9);
    expect(yaw).toBeGreaterThan(0);
    expect(yaw).toBeLessThan(target * 0.35);
    for (let i = 0; i < 120; i++) yaw = dampAngle(yaw, target, 1 / 60, 9);
    expect(yaw).toBeCloseTo(target, 3);
  });
  it("settles the same way whatever the frame rate", () => {
    let fast = 0,
      slow = 0;
    for (let i = 0; i < 120; i++) fast = dampAngle(fast, 1, 1 / 120, 9);
    for (let i = 0; i < 30; i++) slow = dampAngle(slow, 1, 1 / 30, 9);
    expect(fast).toBeCloseTo(slow, 2);
  });
  it("never runs away on a stalled frame", () => {
    expect(dampAngle(0, 1, 10, 9)).toBeLessThanOrEqual(1);
    expect(dampAngle(0, 1, -5, 9)).toBe(0);
  });
});

describe("head bob and leaning into turns", () => {
  it("does not bob when you stand still and stays a small step when you run", () => {
    expect(headBob(0, 0)).toBe(0);
    for (let i = 0; i < 200; i++)
      expect(Math.abs(headBob(i * 0.05, 5))).toBeLessThanOrEqual(
        HEAD_BOB_HEIGHT + 1e-9,
      );
  });
  it("rises and falls as you walk on", () => {
    const samples = [];
    for (let i = 0; i < 40; i++) samples.push(headBob(i * 0.1, 3.5));
    expect(Math.max(...samples)).toBeGreaterThan(HEAD_BOB_HEIGHT * 0.9);
    expect(Math.min(...samples)).toBeLessThan(-HEAD_BOB_HEIGHT * 0.9);
  });
  it("leans into a turn, harder when fast, never past the cap", () => {
    const slow = leanForTurn(1, 2, 20),
      fast = leanForTurn(1, 20, 20);
    expect(Math.abs(fast)).toBeGreaterThan(Math.abs(slow));
    expect(leanForTurn(1, 20, 20)).toBeLessThan(0);
    expect(leanForTurn(-1, 20, 20)).toBeGreaterThan(0);
    expect(Math.abs(leanForTurn(500, 20, 20))).toBeLessThanOrEqual(MAX_LEAN);
    expect(Math.abs(leanForTurn(0, 20, 20))).toBe(0);
    expect(leanForTurn(NaN, 20, 20)).toBe(0);
    expect(Math.abs(leanForTurn(1, 0, 0))).toBe(0);
  });
});
