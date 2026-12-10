"use client";

/**
 * Logs, log stacks and the chainsaw riding on a bed rack.
 *
 * Cut logs stay exactly where they fell, so each one is a real fixed collider
 * a ride can bump. A stack is one long ramp-shaped collider, low at the sides,
 * so a kid can drive straight over their own woodpile.
 */
import { memo, useMemo } from "react";
import * as THREE from "three";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { heightAt } from "../lib/terrain";
import { hasChainsawRack } from "../lib/lumber";
import { tuningFor } from "../lib/vehicles";
import type { SavedLog, SavedLogStack } from "../lib/adventureTypes";
import { SURFACES, surfaceMaterial } from "./architecture/materials";
import { TreeCrashRuntime } from "./TreeCrash";
import { WinchRuntime } from "./Winch";

/** One cut log: about a metre and a half of trunk. */
export const LOG_LENGTH = 1.5;
export const LOG_RADIUS = 0.17;
/** Only what is close enough to see gets drawn and collided. */
const DRAW_RANGE = 90;

const LOG_GEOMETRY = (() => {
  const g = new THREE.CylinderGeometry(
    LOG_RADIUS,
    LOG_RADIUS * 1.04,
    LOG_LENGTH,
    14,
  );
  // Bark UVs in real meters: around the trunk and along it.
  const uv = g.attributes.uv,
    tile = SURFACES.bark.tile;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      (uv.getX(i) * Math.PI * 2 * LOG_RADIUS) / tile,
      (uv.getY(i) * LOG_LENGTH) / tile,
    );
  return g.rotateZ(Math.PI / 2);
})();
let cutEnd: THREE.MeshStandardMaterial | null = null;
/** Real bark on the sides; sawn ends show growth rings, sapwood and a check. */
function logMaterials() {
  if (!cutEnd) {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const x = c.getContext("2d")!;
    x.fillStyle = "#4a3524";
    x.fillRect(0, 0, 256, 256);
    for (let r = 124; r > 0; r -= 3 + ((r * 7) % 5)) {
      const sap = r > 100;
      x.fillStyle = sap ? "#dcc196" : r % 2 ? "#c99d68" : "#bf9160";
      x.beginPath();
      x.ellipse(128 + (124 - r) * 0.04, 128, r, r * 0.97, 0, 0, Math.PI * 2);
      x.fill();
      x.strokeStyle = "rgba(110,72,40,0.55)";
      x.lineWidth = 1.2;
      x.stroke();
    }
    x.strokeStyle = "rgba(60,38,20,0.8)";
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(128, 128);
    x.lineTo(205, 92);
    x.stroke();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    cutEnd = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
  }
  return { bark: surfaceMaterial("bark", "#e8dccd"), end: cutEnd };
}

/** The logs in one stack, piled into a low triangle a ride can ride up. */
export function stackRows(count: number): { rows: number[][]; height: number } {
  const rows: number[][] = [];
  const width = Math.max(2, Math.ceil(Math.sqrt(count) + 1));
  let left = Math.max(1, count),
    row = 0;
  while (left > 0 && row < 6) {
    const take = Math.min(left, Math.max(1, width - row));
    rows.push(Array.from({ length: take }, (_, i) => i - (take - 1) / 2));
    left -= take;
    row++;
  }
  return { rows, height: rows.length * LOG_RADIUS * 1.7 + LOG_RADIUS };
}

const LogProp = memo(function LogProp({ log }: { log: SavedLog }) {
  const y = heightAt(log.x, log.z) + LOG_RADIUS;
  const { bark, end } = logMaterials();
  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={[log.x, y, log.z]}
      rotation={[0, log.heading, 0]}
    >
      <CuboidCollider args={[LOG_LENGTH / 2, LOG_RADIUS, LOG_RADIUS]} />
      <mesh geometry={LOG_GEOMETRY} material={bark} castShadow receiveShadow />
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          material={end}
          position={[(side * (LOG_LENGTH / 2 + 0.002)), 0, 0]}
          rotation={[0, (side * Math.PI) / 2, 0]}
        >
          <circleGeometry args={[LOG_RADIUS * 1.02, 14]} />
        </mesh>
      ))}
    </RigidBody>
  );
});

const StackProp = memo(function StackProp({ stack }: { stack: SavedLogStack }) {
  const { rows, height } = useMemo(() => stackRows(stack.count), [stack.count]);
  const y = heightAt(stack.x, stack.z);
  const { bark, end } = logMaterials();
  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={[stack.x, y, stack.z]}
      rotation={[0, stack.heading, 0]}
    >
      {/* Two low, wide slabs make a ramp shape, so a ride rolls over the pile
          instead of slamming into a wall of wood. */}
      <CuboidCollider
        args={[LOG_LENGTH / 2 + 0.6, height / 2, rows[0].length * LOG_RADIUS]}
        position={[0, height / 2, 0]}
      />
      {rows.map((row, r) =>
        row.map((slot, i) => (
          <group
            key={`${r}-${i}`}
            position={[0, LOG_RADIUS + r * LOG_RADIUS * 1.7, slot * LOG_RADIUS * 2.1]}
          >
            <mesh
              geometry={LOG_GEOMETRY}
              material={bark}
              castShadow
              receiveShadow
            />
            {[-1, 1].map((side) => (
              <mesh
                key={side}
                material={end}
                position={[side * (LOG_LENGTH / 2 + 0.002), 0, 0]}
                rotation={[0, (side * Math.PI) / 2, 0]}
              >
                <circleGeometry args={[LOG_RADIUS * 1.02, 14]} />
              </mesh>
            ))}
          </group>
        )),
      )}
    </RigidBody>
  );
});

/** The chainsaw itself: an orange body with a grey bar. */
export function ChainsawMesh() {
  return (
    <group name="chainsaw">
      <mesh castShadow>
        <boxGeometry args={[0.36, 0.22, 0.22]} />
        <meshStandardMaterial color="#ff7a1a" roughness={0.45} />
      </mesh>
      <mesh position={[0.46, 0, 0]} castShadow>
        <boxGeometry args={[0.56, 0.06, 0.09]} />
        <meshStandardMaterial color="#b9bfc2" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh position={[-0.08, 0.16, 0]}>
        <boxGeometry args={[0.2, 0.05, 0.2]} />
        <meshStandardMaterial color="#2b2f31" roughness={0.6} />
      </mesh>
    </group>
  );
}

/** The bed rack, plus the saw when it is stowed there. */
function ChainsawRack({
  x,
  z,
  y,
  heading,
  type,
}: {
  x: number;
  z: number;
  y: number;
  heading: number;
  type: string;
}) {
  const t = tuningFor(type);
  return (
    <group position={[x, y, z]} rotation={[0, heading, 0]}>
      <group position={[0, t.chassis.height + 0.25, -t.chassis.length * 0.18]}>
        {[-0.3, 0.3].map((offset) => (
          <mesh key={offset} position={[0, -0.14, offset]} castShadow>
            <boxGeometry args={[0.7, 0.08, 0.08]} />
            <meshStandardMaterial color="#5c6360" metalness={0.6} roughness={0.5} />
          </mesh>
        ))}
        <ChainsawMesh />
      </group>
    </group>
  );
}

/** A stand-in snapshot for when the rack is not riding along (never read). */
const PARKED = { x: 0, y: 0, z: 0, heading: 0, speed: 0 };

/** Everything lumber, drawn only near the player. */
export function Lumber() {
  const logs = useFourWheeler3dStore((s) => s.progress.adventure.logs);
  const stacks = useFourWheeler3dStore((s) => s.progress.adventure.stacks);
  const fleet = useFourWheeler3dStore((s) => s.progress.adventure.fleet);
  const activeId = useFourWheeler3dStore(
    (s) => s.progress.adventure.activeVehicleId,
  );
  const mode = useFourWheeler3dStore((s) => s.mode);
  // Snapped to a 30 m grid so walking around does not re-render every step
  // (selected as numbers: the snapshot object itself is new ten times a second).
  const cell = {
    x: useAdventureSession((s) => Math.round(s.playerSnapshot.x / 30) * 30),
    z: useAdventureSession((s) => Math.round(s.playerSnapshot.z / 30) * 30),
  };
  const near = <T extends { x: number; z: number }>(items: T[]) =>
    items.filter(
      (item) => Math.hypot(item.x - cell.x, item.z - cell.z) < DRAW_RANGE,
    );
  const racked = Object.values(fleet).find(
    (v) => v.rackChainsaw && hasChainsawRack(v.type),
  );
  // The ride you are driving is not where the save says it is, so the rack
  // follows the live player position instead.
  const driving = !!racked && racked.id === activeId && mode === "vehicle";
  // The live position only matters while the rack rides along with you.
  const at = useAdventureSession((s) => (driving ? s.playerSnapshot : PARKED));
  return (
    <group name="lumber">
      {/* Trees knocked over by a crash, and the rider's limp (lib/treeCrash.ts). */}
      <TreeCrashRuntime />
      {/* The winch on every land ride (lib/winch.ts). */}
      <WinchRuntime />
      {near(logs).map((log) => (
        <LogProp key={log.id} log={log} />
      ))}
      {near(stacks).map((stack) => (
        <StackProp key={stack.id} stack={stack} />
      ))}
      {racked && (
        <ChainsawRack
          type={racked.type}
          x={driving ? at.x : racked.position.x}
          z={driving ? at.z : racked.position.z}
          y={
            driving
              ? at.y
              : Math.max(
                  racked.position.y,
                  heightAt(racked.position.x, racked.position.z),
                )
          }
          heading={driving ? at.heading : racked.heading}
        />
      )}
    </group>
  );
}

export default Lumber;
