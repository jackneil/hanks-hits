import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  FOOT_LOOK_HEIGHT,
  SHOULDER_RIGHT,
  footShoulderOffset,
} from "../lib/cameraPresets";

/** Where a point lands on screen: +x is the right half of the picture. */
function screenX(camera: THREE.Vector3, look: THREE.Vector3, point: THREE.Vector3) {
  const cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 100);
  cam.position.copy(camera);
  cam.lookAt(look);
  cam.updateMatrixWorld();
  return point.clone().project(cam).x;
}

describe("on-foot over-the-shoulder view", () => {
  it("shifts the camera and its target to the walker's right", () => {
    for (const yaw of [0, 1, -2.5, Math.PI]) {
      // Camera behind a walker facing (sin yaw, cos yaw).
      const walker = { x: 3, z: -4 };
      const camera = { x: walker.x - Math.sin(yaw) * 6, z: walker.z - Math.cos(yaw) * 6 };
      const out = footShoulderOffset(camera, walker, { x: 0, z: 0 });
      expect(Math.hypot(out.x, out.z)).toBeCloseTo(SHOULDER_RIGHT);
      // Sideways only: no push forward or back.
      expect(out.x * Math.sin(yaw) + out.z * Math.cos(yaw)).toBeCloseTo(0);
    }
  });
  it("puts the walker on the left of the screen and the middle over their head", () => {
    const walker = new THREE.Vector3(0, 0, 0);
    const camera = new THREE.Vector3(0, 4, -6);
    const shift = footShoulderOffset(camera, walker, { x: 0, z: 0 });
    camera.x += shift.x;
    camera.z += shift.z;
    const look = new THREE.Vector3(shift.x, FOOT_LOOK_HEIGHT, shift.z);
    expect(screenX(camera, look, new THREE.Vector3(0, 1, 0))).toBeLessThan(-0.05);
    expect(FOOT_LOOK_HEIGHT).toBeGreaterThan(1.4);
  });
  it("does nothing when the camera sits right on top of the walker", () => {
    expect(footShoulderOffset({ x: 1, z: 1 }, { x: 1, z: 1 }, { x: 9, z: 9 })).toEqual({ x: 0, z: 0 });
  });
});
