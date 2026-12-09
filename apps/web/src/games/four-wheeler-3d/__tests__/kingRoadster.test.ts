/**
 * Hank: "King of the Sea should look EXACTLY like the normal Tesla Roadster,
 * but with a big wave painted on it, on the doors and on the front."
 *   - King wears the Roadster's body (TeslaModel), wheels, badges and its
 *     chassis, axles and springs, so the body sits right on its wheels
 *   - the wave picture is built once and painted into a copy of the paint
 *     (one per paint color, shared), never into the plain Roadster's paint
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { roadsterBodyFor } from "../components/models";
import { REAL_BODIES } from "../components/models/LandVehicleModel";
import { treadFor } from "../components/models/WheelModel";
import { hasWave, setLiveryBox, waveLiveryTexture, wavePaint } from "../components/models/waveLivery";
import { brandFor } from "../lib/brands";
import { KING } from "../lib/seaCar";
import { tuningFor } from "../lib/vehicles";

describe("King of the Sea is a Tesla Roadster with a wave", () => {
  it("is drawn with the Roadster's body, plus the wave", () => {
    expect(roadsterBodyFor(KING)).toEqual({ livery: "wave" });
    expect(roadsterBodyFor("tesla")).toEqual({});
    expect(roadsterBodyFor("cybertruck")).toBeNull();
    expect(REAL_BODIES.has(KING)).toBe(false);
  });

  it("has the Roadster's chassis, axles, wheels, springs and badges", () => {
    const king = tuningFor(KING),
      roadster = tuningFor("tesla");
    for (const key of ["chassis", "wheelPositions", "wheelRadius"] as const)
      expect(king[key], key).toEqual(roadster[key]);
    expect(treadFor(KING)).toBe(treadFor("tesla"));
    expect(brandFor(KING)?.front).toEqual(brandFor("tesla")?.front);
    expect(brandFor(KING)?.rear).toEqual(brandFor("tesla")?.rear);
  });

  it("builds the wave picture once and shares one wave paint per color", () => {
    expect(waveLiveryTexture()).toBe(waveLiveryTexture());
    const base = new THREE.MeshPhysicalMaterial({ name: "Paint 1", color: "#d40000", clearcoat: 1 });
    const blue = wavePaint(base, "#0f5fa8");
    expect(wavePaint(base, "#0F5FA8")).toBe(blue);
    expect(hasWave(blue)).toBe(true);
    // The Roadster's own paint never gets the wave.
    expect(hasWave(base)).toBe(false);
    // A repaint keeps the wave and changes only the base color.
    const green = wavePaint(base, "#2e8b57");
    expect(green).not.toBe(blue);
    expect(hasWave(green)).toBe(true);
    expect((green as THREE.MeshPhysicalMaterial).color.getHexString()).toBe("2e8b57");
    // It is placed from the body's box.
    setLiveryBox(blue, new THREE.Box3(new THREE.Vector3(-1, 0, -2), new THREE.Vector3(1, 1.2, 2.2)));
    const u = blue.userData.livery as { uBoxMax: { value: THREE.Vector3 } };
    expect(u.uBoxMax.value.z).toBeCloseTo(2.2);
  });
});
