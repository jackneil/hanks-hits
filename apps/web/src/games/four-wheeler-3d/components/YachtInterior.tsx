"use client";

/**
 * Inside the Mega Yacht's cabin (components/architecture/yachtInterior.ts):
 * the luxury salon, dining, galley, master bedroom and bathroom, with the
 * lake outside every window. Solid walls and furniture.
 */
import { useEffect, useMemo } from "react";
import { interiorCamera } from "../lib/interiorCamera";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { KitMeshes } from "./architecture/KitMeshes";
import { SolidColliders } from "./architecture/KitMeshes";
import { YACHT_ROOM, yachtInterior } from "./architecture/yachtInterior";

export function YachtInterior({ floorY }: { floorY: number }) {
  const { parts, solids } = useMemo(() => yachtInterior(), []);
  const { minX, maxX, minZ, maxZ, height: h } = YACHT_ROOM;
  // The follow camera stays inside the cabin (lib/interiorCamera.ts).
  useEffect(() => {
    interiorCamera.room = { minX, maxX, minY: floorY, maxY: floorY + h, minZ, maxZ };
    return () => {
      interiorCamera.room = null;
    };
  }, [floorY, minX, maxX, minZ, maxZ, h]);
  const w = maxX - minX,
    cx = (minX + maxX) / 2,
    d = maxZ - minZ;
  return (
    <group position={[0, floorY, 0]} name="yacht-cabin">
      <ambientLight intensity={1.1} />
      <pointLight position={[0, h - 0.4, 2]} intensity={40} color="#ffe2b0" distance={22} />
      <pointLight position={[8, h - 0.4, -2]} intensity={25} color="#fff1d8" distance={16} />
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[w / 2, 0.1, d / 2]} position={[cx, -0.1, 0]} />
        {/* The ceiling, so the camera's wall check stops under it too. */}
        <CuboidCollider args={[w / 2, 0.1, d / 2]} position={[cx, h + 0.1, 0]} />
        <CuboidCollider args={[w / 2, h / 2, 0.1]} position={[cx, h / 2, minZ]} />
        <CuboidCollider args={[w / 2, h / 2, 0.1]} position={[cx, h / 2, maxZ]} />
        <CuboidCollider args={[0.1, h / 2, d / 2]} position={[minX, h / 2, 0]} />
        <CuboidCollider args={[0.1, h / 2, d / 2]} position={[maxX, h / 2, 0]} />
        <SolidColliders solids={solids} />
      </RigidBody>
      <KitMeshes parts={parts} name="yacht-cabin-room" />
      {/* The lake all around, and the sky above it, outside the glass. */}
      <mesh position={[cx, -1.2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[400, 400]} />
        <meshBasicMaterial color="#2f7ea3" />
      </mesh>
      <mesh position={[cx, 0, 0]}>
        <sphereGeometry args={[180, 24, 12]} />
        <meshBasicMaterial color="#a9d8f2" side={THREE.BackSide} />
      </mesh>
    </group>
  );
}
