"use client";
/**
 * The gooseneck ball plate in a pickup's bed (lib/gooseneck.ts): the F-250
 * and the Cybertruck, just ahead of the rear axle. A fifth-wheel or toy
 * hauler's pin box comes down onto the ball. Other rides have none (Hank:
 * only trucks get a gooseneck). Geometry and materials are built once and
 * shared by every truck.
 */
import * as THREE from "three";
import { gooseneckMount } from "../../lib/gooseneck";
import type { VehicleTuning } from "../../lib/vehicles";

const steel = new THREE.MeshStandardMaterial({ color: "#2b2d31", metalness: 0.6, roughness: 0.45 });
const chrome = new THREE.MeshStandardMaterial({ color: "#d7dadf", metalness: 0.9, roughness: 0.2 });
const ball = new THREE.SphereGeometry(0.065, 14, 10);
const neck = new THREE.CylinderGeometry(0.035, 0.045, 0.1, 10);
const plate = new THREE.BoxGeometry(0.42, 0.04, 0.34);

export function GooseneckHitch({ id, tuning }: { id: string; tuning: VehicleTuning }) {
  const m = gooseneckMount(id, tuning);
  if (!m) return null;
  // Plate on the bed floor (just under the ball), a short neck, the ball.
  const plateY = m.y - 0.17;
  return (
    <group position={[0, 0, m.z]} name="gooseneck-plate">
      <mesh geometry={plate} material={steel} position={[0, plateY, 0]} />
      <mesh geometry={neck} material={steel} position={[0, plateY + 0.06, 0]} />
      <mesh geometry={ball} material={chrome} position={[0, m.y - 0.065, 0]} />
    </group>
  );
}
