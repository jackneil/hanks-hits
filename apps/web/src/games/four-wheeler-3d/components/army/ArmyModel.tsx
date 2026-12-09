"use client";

/**
 * Draws one military ride (components/army/armyGeometry.ts) with the shared
 * vehicle materials, so "paint" wears the woodland camo and gets muddy like
 * every other ride. The moving parts are exposed through `rig`, which the
 * driving component turns every frame: turret yaw, gun lift, wheel spin and
 * rotor spin. Parked copies just show the resting pose.
 */

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { bucketMaterial } from "../models/vehicleParts";
import { armyModelParts } from "./armyGeometry";
import { CAMO_PAINT } from "../../lib/armyCamo";
import { isArmyGround, militarySpec } from "../../lib/armyCatalog";
import { BackDoorModel } from "../models/BackDoorModel";

export type ArmyRig = {
  turret: THREE.Group | null;
  gun: THREE.Group | null;
  wheels: THREE.Group[];
  rotors: { group: THREE.Group; axis: "y" | "x" }[];
};

function Meshes({
  parts,
  paint,
  mud,
  lights,
  shadows,
}: {
  parts: Record<string, THREE.BufferGeometry>;
  paint: string;
  mud: number;
  lights: boolean;
  shadows: boolean;
}) {
  return (
    <>
      {Object.entries(parts).map(([key, geometry]) => (
        <mesh
          key={key}
          geometry={geometry}
          material={bucketMaterial(key, { paint, mud, lights })}
          castShadow={shadows && key !== "glass"}
          receiveShadow={shadows && (key === "paint" || key === "dark")}
          dispose={null}
        />
      ))}
    </>
  );
}

// The bumper hitch: built once, shared by every army ride.
const HITCH_STEEL = new THREE.MeshStandardMaterial({ color: "#2b2d31", metalness: 0.6, roughness: 0.45 });
const HITCH_CHROME = new THREE.MeshStandardMaterial({ color: "#d7dadf", metalness: 0.9, roughness: 0.2 });
const HITCH_BAR = new THREE.BoxGeometry(0.12, 0.1, 0.5);
const HITCH_BALL = new THREE.SphereGeometry(0.07, 14, 10);

export function ArmyModel({
  type,
  paint = CAMO_PAINT,
  mud = 0,
  lights = false,
  onRig,
  shadows = true,
  rotorBlur = false,
  id,
}: {
  type: string;
  /** The fleet id, so its back (a tailgate, rear door or ramp) shows open or shut (lib/backDoors.ts). */
  id?: string;
  paint?: string;
  mud?: number;
  lights?: boolean;
  /** Hands the moving parts to whoever drives this model. */
  onRig?: (rig: ArmyRig | null) => void;
  shadows?: boolean;
  /** Draw spinning rotors as a soft disc (a flying helicopter). */
  rotorBlur?: boolean;
}) {
  const m = useMemo(() => armyModelParts(type), [type]);
  const turret = useRef<THREE.Group>(null);
  const gun = useRef<THREE.Group>(null);
  const wheels = useRef<THREE.Group[]>([]);
  const rotors = useRef<{ group: THREE.Group; axis: "y" | "x" }[]>([]);
  useLayoutEffect(() => {
    if (!onRig) return;
    onRig({
      turret: turret.current,
      gun: gun.current,
      wheels: wheels.current.filter(Boolean),
      rotors: rotors.current.filter(Boolean),
    });
    return () => onRig(null);
  }, [onRig, type]);
  const hitchAt = isArmyGround(type) ? -(militarySpec(type)?.length ?? 4) / 2 : null;
  return (
    <group>
      <Meshes parts={m.body} paint={paint} mud={mud} lights={lights} shadows={shadows} />
      <BackDoorModel type={type} id={id} paint={paint} mud={mud} />
      {/* The bumper hitch every army ground ride has (lib/gooseneck.ts isTowRide). */}
      {hitchAt !== null && (
        <group position={[0, 0.55, hitchAt]} name="army-hitch">
          <mesh geometry={HITCH_BAR} material={HITCH_STEEL} position={[0, 0, -0.18]} />
          <mesh geometry={HITCH_BALL} material={HITCH_CHROME} position={[0, 0.09, -0.36]} />
        </group>
      )}
      {m.turret && (
        <group position={m.turretAt} ref={turret}>
          <Meshes parts={m.turret} paint={paint} mud={mud} lights={lights} shadows={shadows} />
          {m.gun && (
            <group position={m.gunAt} rotation={[-m.gunRest, 0, 0]} ref={gun}>
              <Meshes parts={m.gun} paint={paint} mud={mud} lights={lights} shadows={shadows} />
            </group>
          )}
        </group>
      )}
      {m.wheels &&
        m.wheels.at.map((p, i) => (
          <group
            key={i}
            position={p}
            ref={(g) => {
              if (g) wheels.current[i] = g;
            }}
          >
            <Meshes parts={m.wheels!.parts} paint={paint} mud={mud} lights={false} shadows={shadows} />
          </group>
        ))}
      {m.rotors.map((r, i) => (
        <group
          key={i}
          position={r.at}
          ref={(g) => {
            if (g) rotors.current[i] = { group: g, axis: r.axis };
          }}
        >
          <group visible={!rotorBlur || r.radius < 1}>
            <Meshes parts={r.parts} paint={paint} mud={0} lights={false} shadows={shadows} />
          </group>
          {rotorBlur && r.radius >= 1 && (
            <mesh rotation={r.axis === "y" ? [-Math.PI / 2, 0, 0] : [0, Math.PI / 2, 0]}>
              <circleGeometry args={[r.radius, 32]} />
              <meshBasicMaterial color="#2a2c28" transparent opacity={0.16} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

/** The muzzle point and gun pivot data, for the weapons. */
export function armyGunInfo(type: string) {
  const m = armyModelParts(type);
  return { gunAt: m.gunAt, turretAt: m.turretAt, muzzle: m.muzzle, gunRest: m.gunRest, half: m.half, hasTurret: !!m.turret };
}
