"use client";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import type { Solid } from "./kit";

/**
 * Static colliders for everything a kit marked solid (porch posts, railings,
 * benches, tanks, towers, roofs). One fixed body per set; colliders are cheap
 * for Rapier and never render.
 */
export function SolidBoxes({
  solids,
  name,
  position,
  yaw = 0,
}: {
  solids: readonly Solid[];
  name: string;
  position?: [number, number, number];
  yaw?: number;
}) {
  if (!solids.length) return null;
  return (
    <RigidBody type="fixed" colliders={false} name={name} position={position} rotation={[0, yaw, 0]}>
      {solids.map((s, i) => (
        <CuboidCollider key={i} args={s.half} position={s.center} rotation={[0, s.yaw, 0]} />
      ))}
    </RigidBody>
  );
}
