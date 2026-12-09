"use client";

/**
 * The bullseye targets from the Hunting Store.
 *
 * A kid buys Targets, presses T to stand one up, walks back and shoots it for
 * pocket money. Every target is a stand with a red and white face that you can
 * hit from either side, so there is no wrong way to line one up.
 */

import { useFourWheeler3dStore } from "../lib/store";
import { heightAt } from "../lib/terrain";
import { TARGET_HEIGHT, TARGET_RADIUS } from "../lib/hunting";

/** Red, white, red, white, then the gold middle: the classic bullseye. */
const RINGS = [
  { r: TARGET_RADIUS, color: "#e0241f" },
  { r: TARGET_RADIUS * 0.78, color: "#f4f4f4" },
  { r: TARGET_RADIUS * 0.56, color: "#e0241f" },
  { r: TARGET_RADIUS * 0.34, color: "#f4f4f4" },
  { r: TARGET_RADIUS * 0.18, color: "#ffd23f" },
];

export function PracticeTargets() {
  const targets = useFourWheeler3dStore(
    (s) => s.progress.adventure.hunting.targets,
  );
  if (!targets.length) return null;
  return (
    <group name="practice-targets">
      {targets.map((target) => {
        const floor = heightAt(target.position.x, target.position.z);
        return (
          <group
            key={target.id}
            position={[target.position.x, floor, target.position.z]}
            rotation={[0, target.heading, 0]}
          >
            <mesh
              position={[0, (TARGET_HEIGHT - TARGET_RADIUS) / 2, 0]}
              castShadow
            >
              <boxGeometry
                args={[0.1, TARGET_HEIGHT - TARGET_RADIUS + 0.1, 0.1]}
              />
              <meshStandardMaterial color="#8a5a2a" roughness={0.9} />
            </mesh>
            {RINGS.map((ring, i) => (
              <mesh
                key={ring.r}
                position={[0, TARGET_HEIGHT, 0.012 * i]}
                castShadow={i === 0}
              >
                <circleGeometry args={[ring.r, 28]} />
                <meshStandardMaterial color={ring.color} roughness={0.85} />
              </mesh>
            ))}
            {/* The back of the face, so the target is solid from behind too. */}
            <mesh
              position={[0, TARGET_HEIGHT, -0.02]}
              rotation={[0, Math.PI, 0]}
            >
              <circleGeometry args={[TARGET_RADIUS, 28]} />
              <meshStandardMaterial color="#d8d2c2" roughness={0.95} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
