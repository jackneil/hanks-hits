"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider } from "@react-three/rapier";
import * as THREE from "three";
import type { Solid } from "./kit";
import { materialFor } from "./materials";

/**
 * Draws a kit's merged parts with the shared weathered materials. Parts are
 * built once and cached by their builders, so nothing here is created or
 * thrown away per mount (`dispose={null}` keeps R3F from freeing shared ones).
 * With `near`, the group only draws while the camera is within that many
 * meters (interiors: seen through the door, skipped from across the map).
 */
export function KitMeshes({
  parts,
  near,
  name,
}: {
  parts: readonly { key: string; geometry: THREE.BufferGeometry }[];
  near?: number;
  name?: string;
}) {
  const group = useRef<THREE.Group>(null);
  const at = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const g = group.current;
    if (!g || near === undefined) return;
    g.getWorldPosition(at);
    g.visible = camera.position.distanceTo(at) < near;
  });
  return (
    <group ref={group} name={name}>
      {parts.map(({ key, geometry }) => (
        <mesh
          key={key}
          geometry={geometry}
          material={materialFor(key, true)}
          castShadow={!key.startsWith("glass") && !key.startsWith("lamp") && !key.startsWith("glow")}
          receiveShadow={!key.startsWith("glass")}
          dispose={null}
        />
      ))}
    </group>
  );
}

/** Colliders for kit solids, for use inside an existing fixed RigidBody. */
export function SolidColliders({ solids }: { solids: readonly Solid[] }) {
  return (
    <>
      {solids.map((s, i) => (
        <CuboidCollider key={i} args={s.half} position={s.center} rotation={[0, s.yaw, 0]} />
      ))}
    </>
  );
}
