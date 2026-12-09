import { beforeEach, describe, expect, it } from "vitest";
import {
  resetScope,
  SCOPE_MAX_PITCH,
  scopeLook,
  turnScope,
} from "../lib/scopeAim";

// Hank: "It should move the whole entire scope", not just the crosshair.
describe("scope aiming turns the view", () => {
  beforeEach(() => resetScope());

  it("moving right looks right and moving down looks down", () => {
    turnScope(100, 0, 0.002);
    expect(scopeLook.yaw).toBeLessThan(0);
    turnScope(0, 100, 0.002);
    expect(scopeLook.pitch).toBeLessThan(0);
  });

  it("can turn all the way around but never flips upside down", () => {
    for (let i = 0; i < 100; i++) turnScope(200, -200, 0.01);
    expect(Math.abs(scopeLook.yaw)).toBeLessThanOrEqual(Math.PI);
    expect(scopeLook.pitch).toBe(SCOPE_MAX_PITCH);
  });

  it("ignores broken input and starts each scope straight ahead", () => {
    turnScope(Number.NaN, 5, 0.01);
    expect(scopeLook).toEqual({ yaw: 0, pitch: 0 });
    turnScope(50, 50, 0.01);
    resetScope();
    expect(scopeLook).toEqual({ yaw: 0, pitch: 0 });
  });
});

// Hank (army scope): "When you move the crosshairs, it moves the crosshairs
// and the whole entire scope. You can do a 360 view of a shot with the tank."
describe("the army gun scope turns all the way round", () => {
  beforeEach(async () => {
    const { resetScopeMount } = await import("../lib/scopeAim");
    resetScopeMount();
    resetScope();
  });

  it("keeps turning past 360 degrees with no stop, and lands back where it started", async () => {
    const { SCOPE_MOUSE_SPEED, mouseTurn } = await import("../lib/scopeAim");
    // Small mouse moves, one full turn and a quarter.
    const step = 40;
    const perTurn = (2 * Math.PI) / (step * SCOPE_MOUSE_SPEED);
    let unwrapped = 0,
      prev = scopeLook.yaw;
    for (let i = 0; i < Math.round(perTurn * 1.25); i++) {
      mouseTurn(step, 0);
      const d = Math.atan2(Math.sin(scopeLook.yaw - prev), Math.cos(scopeLook.yaw - prev));
      // Every step turns the same small amount: no jump at the wrap.
      expect(d).toBeCloseTo(-step * SCOPE_MOUSE_SPEED, 6);
      unwrapped += d;
      prev = scopeLook.yaw;
    }
    expect(unwrapped).toBeLessThan(-2 * Math.PI);
    resetScope();
    for (let i = 0; i < 4; i++) turnScope(Math.PI / 2, 0, 1);
    expect(Math.abs(Math.sin(scopeLook.yaw))).toBeLessThan(1e-9);
    expect(Math.cos(scopeLook.yaw)).toBeCloseTo(1, 9);
  });

  it("ignores a big mouse jump (the pointer entering the window)", async () => {
    const { mouseTurn } = await import("../lib/scopeAim");
    mouseTurn(640, 400);
    expect(scopeLook.yaw).toBe(0);
    expect(scopeLook.pitch).toBe(0);
  });

  it("tips only as far as a tank's barrel can, but a mortar's scope keeps its full range", async () => {
    const { scopeLimits } = await import("../lib/scopeAim");
    const { scopePitchRange, gunElevation } = await import("../lib/armyAim");
    Object.assign(scopeLimits, scopePitchRange("tank", "shell", false));
    const { lo, hi } = gunElevation("tank", "shell");
    turnScope(0, 100000, 1);
    expect(scopeLook.pitch).toBe(lo);
    turnScope(0, -100000, 1);
    expect(scopeLook.pitch).toBe(hi);
    expect(scopePitchRange("turret", "mortar", false)).toEqual({ minPitch: -SCOPE_MAX_PITCH, maxPitch: SCOPE_MAX_PITCH });
  });

  it("aims exactly through the middle of the view (the camera's center line)", async () => {
    const THREE = await import("three");
    const { scopeForward } = await import("../lib/scopeAim");
    // Built the way components/ChaseCamera.tsx builds the scope camera.
    for (const [heading, yaw, pitch] of [
      [0, 0, 0],
      [Math.PI / 2, 0.7, 0.2],
      [-2.1, 3.0, -0.1],
      [1, -2.5, 0.6],
    ]) {
      const cam = new THREE.PerspectiveCamera();
      cam.quaternion.setFromEuler(new THREE.Euler(0, heading, 0, "YXZ"));
      cam.rotateY(Math.PI);
      cam.rotateY(yaw);
      cam.rotateX(pitch);
      cam.updateMatrixWorld();
      const center = cam.getWorldDirection(new THREE.Vector3());
      const f = scopeForward(heading, yaw, pitch);
      expect(center.x).toBeCloseTo(f.x, 6);
      expect(center.y).toBeCloseTo(f.y, 6);
      expect(center.z).toBeCloseTo(f.z, 6);
    }
  });
});
