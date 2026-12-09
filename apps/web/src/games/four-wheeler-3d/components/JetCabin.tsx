"use client";

/**
 * Inside a big jet: the Gulfstream G700's cabin or the 737 airliner's
 * (components/architecture/jetCabins.ts, measurements in lib/jetCabins.ts).
 * Solid walls, seats, bed and galleys; the airport's sky outside every
 * window; you walk it like the RV.
 */
import { useMemo } from "react";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { KitMeshes, SolidColliders } from "./architecture/KitMeshes";
import { jetCabin } from "./architecture/jetCabins";
import { JET_CABINS, type CabinKind } from "../lib/jetCabins";

export function JetCabin({ kind, floorY }: { kind: CabinKind; floorY: number }) {
  const { parts, solids } = useMemo(() => jetCabin(kind), [kind]);
  const { room } = JET_CABINS[kind];
  const len = room.front - room.back,
    mid = (room.front + room.back) / 2;
  const lights = useMemo(() => {
    const out: number[] = [];
    for (let z = room.bulkhead - 1.5; z > room.back + 0.5; z -= 4) out.push(z);
    return out;
  }, [room.bulkhead, room.back]);
  return (
    <group position={[0, floorY, 0]} name={`jet-cabin-${kind}`}>
      <ambientLight intensity={1.05} />
      {lights.map((z) => (
        <pointLight key={z} position={[0, room.ceiling - 0.3, z]} intensity={7} color="#ffe9c7" distance={7} decay={2} />
      ))}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[room.halfX + 0.2, 0.1, len / 2 + 0.2]} position={[0, -0.1, mid]} />
        <SolidColliders solids={solids} />
      </RigidBody>
      <KitMeshes parts={parts} name={`jet-cabin-${kind}-room`} />
      {/* The airport's ground and sky outside the windows. */}
      <mesh position={[0, -3.2, mid]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[300, 300]} />
        <meshBasicMaterial color="#8f9a78" />
      </mesh>
    </group>
  );
}
export default JetCabin;
