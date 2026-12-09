"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { YACHT_TOYS, toySpot } from "../../lib/yacht";
import { VehicleModel } from "./index";
import { parkedPose, tuningFor } from "../../lib/vehicles";
import { isWatercraft, transportTuning } from "../../lib/transport";
import { transportParts } from "./transportBodies";
import { bucketMaterial } from "./vehicleParts";
import { solidFinish } from "./materials";

export type TransportModelProps = {
  type: string;
  paint?: string;
  running?: boolean;
  netDeployed?: boolean;
  lightsOn?: boolean;
  canopyOpen?: boolean;
  /**
   * The Mega Yacht's toys still aboard (lib/yacht.ts). Leave it out (stores,
   * previews) to show them all; a launched toy is drawn out on its own.
   */
  toysAboard?: readonly string[];
};

const UTV_TUNING = tuningFor("utv");
const UTV_POSE = parkedPose(UTV_TUNING);

/** The yacht toys' own colors, as they sit aboard. */
const TOY_PAINT: Record<string, string> = { jetski: "#d7b443", minifishingboat: "#eee9d9", heli: "#d2dbe0" };

// Finishes only boats and aircraft use, shared like the rest.
let sailMaterial: THREE.MeshStandardMaterial | null = null;
const navMaterials = new Map<string, THREE.MeshStandardMaterial>();
function navLight(color: string, on: boolean) {
  const key = `${color}|${on}`;
  let m = navMaterials.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: on ? 3 : 0.35,
      roughness: 0.3,
    });
    navMaterials.set(key, m);
  }
  return m;
}
function materialFor(
  key: string,
  paint: string,
  lightsOn: boolean,
  yacht: boolean,
): THREE.Material {
  switch (key) {
    case "deck":
      return solidFinish(yacht ? "#b48a5a" : "#cfd3cb");
    case "wood":
      return solidFinish("#8a5a33");
    case "sail":
      if (!sailMaterial)
        sailMaterial = new THREE.MeshStandardMaterial({
          color: "#f6f1e3",
          roughness: 0.85,
          side: THREE.DoubleSide,
        });
      return sailMaterial;
    case "livery":
      // The airliner's own blue (no real airline's colors).
      return solidFinish("#1f4e9c");
    case "navRed":
      return navLight("#d0302a", lightsOn);
    case "navGreen":
      return navLight("#3fae5c", lightsOn);
    default:
      return bucketMaterial(key, { paint, lights: lightsOn });
  }
}

function Parts({
  parts,
  paint,
  lightsOn = false,
  yacht = false,
}: {
  parts: Record<string, THREE.BufferGeometry>;
  paint: string;
  lightsOn?: boolean;
  yacht?: boolean;
}) {
  return (
    <>
      {Object.entries(parts).map(([key, geometry]) => (
        <mesh
          key={key}
          geometry={geometry}
          material={materialFor(key, paint, lightsOn, yacht)}
          castShadow={key !== "glass"}
          receiveShadow={key === "deck" || key === "paint"}
        />
      ))}
    </>
  );
}

function BoatModel({
  type,
  paint = "#d8e3e4",
  netDeployed = false,
  lightsOn = false,
  canopyOpen = false,
  toysAboard,
}: TransportModelProps) {
  const { length: l, width: w, deckHeight: deck } = transportTuning(type);
  const yacht = type === "yacht";
  const working = ["fishingboat", "minifishingboat", "tugboat"].includes(type);
  const parts = transportParts(type, true);
  return (
    <group name={`boat-${type}`}>
      <Parts parts={parts.body} paint={paint} lightsOn={lightsOn} yacht={yacht} />
      {yacht &&
        YACHT_TOYS.filter((t) => !toysAboard || toysAboard.includes(t.type)).map((t) => {
          const spot = toySpot(t.type);
          return (
            <group key={t.type} position={[spot.x, spot.y, spot.z]} scale={spot.scale}>
              {t.type === "utv" ? (
                <group position={[0, UTV_POSE.chassisY, 0]}>
                  <VehicleModel id="utv" tuning={UTV_TUNING} paint="#b8432f" detail="parked" />
                </group>
              ) : (
                <TransportModel type={t.type} paint={TOY_PAINT[t.type]} />
              )}
            </group>
          );
        })}
      {(type === "pontoon" || yacht) && !canopyOpen && (
        // Bimini top on four poles, folded away when the canopy is open.
        <group position={[0, deck + (yacht ? 6.5 : 1.85), yacht ? -l * 0.08 : -l * 0.05]}>
          <mesh castShadow material={solidFinish("#384e56")}>
            <boxGeometry args={[w * (yacht ? 0.5 : 0.8), 0.06, l * (yacht ? 0.15 : 0.3)]} />
          </mesh>
        </group>
      )}
      {working &&
        netDeployed &&
        [-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * w * 0.6, -0.1, -l * 0.22]}
            rotation={[0, 0, side * 0.5]}
          >
            <planeGeometry args={[2.5, 3, 8, 10]} />
            <meshStandardMaterial color="#bcab77" wireframe side={THREE.DoubleSide} />
          </mesh>
        ))}
    </group>
  );
}

function AircraftModel({
  type,
  paint = "#deded5",
  running = false,
  lightsOn = false,
}: TransportModelProps) {
  const tune = transportTuning(type);
  const l = tune.length;
  const big = type === "chopper";
  const rotor = useRef<THREE.Group>(null);
  const tailRotor = useRef<THREE.Group>(null);
  const parts = transportParts(type, false);
  useFrame((_, dt) => {
    if (!running) return;
    if (rotor.current) {
      if (tune.helicopter) rotor.current.rotation.y += dt * 35;
      else rotor.current.rotation.z += dt * 45;
    }
    if (tailRotor.current) tailRotor.current.rotation.x += dt * 45;
  });
  return (
    <group name={`aircraft-${type}`}>
      <Parts parts={parts.body} paint={paint} lightsOn={lightsOn} />
      {parts.rotor && (
        <group
          ref={rotor}
          position={
            tune.helicopter
              ? [0, (big ? 1.3 : 0.6) + 0.4, 0]
              : [0, 0, l * (type === "jet" ? 0 : 0.44)]
          }
          visible={type !== "jet"}
        >
          <Parts parts={parts.rotor} paint={paint} />
        </group>
      )}
      {parts.tail && (
        <group ref={tailRotor} position={[0.12, 0.75, -l * 0.63]}>
          <Parts parts={parts.tail} paint={paint} />
        </group>
      )}
    </group>
  );
}

/** Also exported for parked fleet rendering; moving propellers only run for the active craft. */
export function TransportModel(props: TransportModelProps) {
  return isWatercraft(props.type) ? (
    <BoatModel {...props} />
  ) : (
    <AircraftModel {...props} />
  );
}

export default TransportModel;
