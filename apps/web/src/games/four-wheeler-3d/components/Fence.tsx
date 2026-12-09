"use client";
import { useMemo } from "react";
import * as THREE from "three";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { combine } from "./models/modelGeometry";
import { projectUV } from "./architecture/kit";
import { materialFor, SURFACES } from "./architecture/materials";
import { heightAt } from "../lib/terrain";
import { fenceLayout, type FenceGate, type FenceRect } from "../lib/fence";

/** Post top and the two rail heights, measured up from the ground. */
const POST_TOP = 1.35;
/** Three sawn boards, like a real horse-and-cattle board fence. */
const RAIL_HEIGHTS = [0.42, 0.78, 1.14];
const RAIL_THICKNESS = 0.15;
const RAIL_DEPTH = 0.05;
const RAIL_COLLIDER_DEPTH = 0.16;
const POST_KEY = "lumber|#8c7458";
const RAIL_KEY = "lumber|#b29572";

/** One board, built along +x and then swung onto the run it belongs to. */
function board(
  from: THREE.Vector3,
  to: THREE.Vector3,
  height: number,
  depth: number,
) {
  const delta = to.clone().sub(from);
  const geometry = projectUV(
    new THREE.BoxGeometry(delta.length(), height, depth),
    SURFACES.lumber.tile,
  );
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(1, 0, 0),
      delta.clone().normalize(),
    ),
  );
  return geometry.translate(
    ...from.clone().add(to).multiplyScalar(0.5).toArray(),
  );
}

/**
 * A wooden ranch fence around `rect`, with an opening at `gate` so the player
 * can walk or ride through. Posts follow the ground, so rails tilt with it.
 */
export function Fence({
  rect,
  gate,
  spacing = 2.2,
}: {
  rect: FenceRect;
  gate: FenceGate;
  spacing?: number;
}) {
  const { postGeometry, railGeometry, rails } = useMemo(() => {
    const layout = fenceLayout(rect, gate, spacing);
    const ground = (x: number, z: number) => heightAt(x, z);

    // One merged mesh each keeps the whole pen down to two draw calls.
    const postParts = layout.posts.map((p) => {
      const y = ground(p.x, p.z);
      // Square-sawn 6x6 posts, set 30 cm into the ground.
      return projectUV(
        new THREE.BoxGeometry(0.15, POST_TOP + 0.3, 0.15).translate(
          p.x,
          y + (POST_TOP - 0.3) / 2,
          p.z,
        ),
        SURFACES.lumber.tile,
      );
    });

    const railParts: THREE.BufferGeometry[] = [];
    const runs = layout.rails.map((r) => {
      const y1 = ground(r.x1, r.z1);
      const y2 = ground(r.x2, r.z2);
      for (const h of RAIL_HEIGHTS)
        railParts.push(
          board(
            new THREE.Vector3(r.x1, y1 + h, r.z1),
            new THREE.Vector3(r.x2, y2 + h, r.z2),
            RAIL_THICKNESS,
            RAIL_DEPTH,
          ),
        );
      return {
        x: (r.x1 + r.x2) / 2,
        y: (y1 + y2) / 2,
        z: (r.z1 + r.z2) / 2,
        half: Math.hypot(r.x2 - r.x1, r.z2 - r.z1) / 2,
        angle: -Math.atan2(r.z2 - r.z1, r.x2 - r.x1),
      };
    });

    return {
      postGeometry: combine(postParts),
      railGeometry: combine(railParts),
      rails: runs,
    };
  }, [rect, gate, spacing]);

  return (
    <group>
      <mesh
        geometry={postGeometry}
        material={materialFor(POST_KEY)}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={railGeometry}
        material={materialFor(RAIL_KEY)}
        castShadow
        receiveShadow
      />
      {/* No collider across the gate, so the opening stays drivable. */}
      <RigidBody type="fixed" colliders={false}>
        {rails.map((r, i) => (
          <CuboidCollider
            key={i}
            args={[r.half, POST_TOP / 2, RAIL_COLLIDER_DEPTH]}
            position={[r.x, r.y + POST_TOP / 2, r.z]}
            rotation={[0, r.angle, 0]}
          />
        ))}
      </RigidBody>
    </group>
  );
}
