"use client";

/**
 * The airport around the runway: threshold stripes, edge lights, a windsock,
 * a marked helipad for each helicopter and a run-up spot with a taxi line for
 * each apron plane. Pure decoration: drawn outside <Physics>, so nothing here
 * can block a plane taxiing or a helicopter landing.
 *
 * The pads come from lib/airport.ts, the same table the Aircraft Package
 * parks each aircraft on, so every aircraft sits right on its own spot.
 * Before the package, only the starter runway and the starter helipad show.
 */

import { CylinderCollider, RigidBody } from "@react-three/rapier";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import {
  AIRCRAFT_PADS,
  APRON_BOX,
  HELIPAD_RADIUS,
  type AircraftPad,
} from "../lib/airport";
import { RUNWAY } from "../lib/landmarks";
import { heightAt } from "../lib/terrain";
import { useFourWheeler3dStore } from "../lib/store";

const PAINT_YELLOW = "#f2c230";
const PAINT_WHITE = "#f1efe6";
const LIFT = 0.1;

/** Which pads show: the starter helipad always, the rest once owned. */
export function visiblePads(
  aircraftOwned: boolean,
  types: readonly string[],
): string[] {
  return Object.keys(AIRCRAFT_PADS).filter(
    (type) =>
      AIRCRAFT_PADS[type].kind !== "runway" &&
      (type === "heli" || aircraftOwned || types.includes(type)),
  );
}

export function Airport() {
  const owned = useFourWheeler3dStore(
    (s) => s.progress.adventure.aircraftOwned,
  );
  const typesKey = useFourWheeler3dStore((s) =>
    [...new Set(Object.values(s.progress.adventure.fleet).map((v) => v.type))]
      .sort()
      .join(","),
  );
  const pads = useMemo(
    () => visiblePads(owned, typesKey.split(",")),
    [owned, typesKey],
  );
  return (
    <group>
      <RunwayMarkings />
      <Windsock />
      {pads.map((type) =>
        AIRCRAFT_PADS[type].kind === "helipad" ? (
          <Helipad key={type} pad={AIRCRAFT_PADS[type]} />
        ) : (
          <ApronSpot key={type} pad={AIRCRAFT_PADS[type]} />
        ),
      )}
    </group>
  );
}
export default Airport;

/** A flat painted strip lying on the ground. */
function Strip({
  x,
  z,
  long,
  wide,
  color,
  along = "x",
  lift = LIFT,
}: {
  x: number;
  z: number;
  long: number;
  wide: number;
  color: string;
  along?: "x" | "z";
  lift?: number;
}) {
  return (
    <mesh
      position={[x, heightAt(x, z) + lift, z]}
      rotation={[-Math.PI / 2, 0, along === "x" ? 0 : Math.PI / 2]}
    >
      <planeGeometry args={[long, wide]} />
      <meshStandardMaterial color={color} roughness={0.85} />
    </mesh>
  );
}

/** Many little lights in one draw call. */
function Lights({
  points,
  color,
  size = 0.16,
}: {
  points: Array<[number, number]>;
  color: string;
  size?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    points.forEach(([x, z], i) => {
      m.makeTranslation(x, heightAt(x, z) + 0.22, z);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [points]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, points.length]}>
      <sphereGeometry args={[size, 8, 6]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={1.6}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

/** Threshold "piano keys" at both ends and edge lights down both sides. */
function RunwayMarkings() {
  const half = RUNWAY.length / 2,
    edge = RUNWAY.width / 2;
  const keys = useMemo(() => {
    const out: Array<{ x: number; z: number }> = [];
    for (const end of [-1, 1])
      for (let i = 0; i < 6; i++)
        out.push({
          x: RUNWAY.x + end * (half - 2.6),
          z: RUNWAY.z - edge + 0.75 + i * ((RUNWAY.width - 1.5) / 5),
        });
    return out;
  }, [half, edge]);
  const sideLights = useMemo(() => {
    const pts: Array<[number, number]> = [];
    for (let x = -half + 3; x <= half - 3; x += 6)
      for (const side of [-1, 1])
        pts.push([RUNWAY.x + x, RUNWAY.z + side * (edge + 0.5)]);
    return pts;
  }, [half, edge]);
  // Green lights mark where you take off from, red where the runway ends.
  const endLights = useMemo(() => {
    const green: Array<[number, number]> = [],
      red: Array<[number, number]> = [];
    for (let i = 0; i < 5; i++) {
      const z = RUNWAY.z - edge + i * (RUNWAY.width / 4);
      green.push([RUNWAY.x - half - 0.6, z]);
      red.push([RUNWAY.x + half + 0.6, z]);
    }
    return { green, red };
  }, [half, edge]);
  return (
    <group>
      {keys.map((k, i) => (
        <Strip
          key={i}
          x={k.x}
          z={k.z}
          long={4}
          wide={0.55}
          color={PAINT_WHITE}
        />
      ))}
      {/* Edge lines down both sides. */}
      {[-1, 1].map((side) => (
        <Strip
          key={side}
          x={RUNWAY.x}
          z={RUNWAY.z + side * (edge - 0.3)}
          long={RUNWAY.length - 1}
          wide={0.2}
          color={PAINT_WHITE}
        />
      ))}
      <Lights points={sideLights} color="#fff4d0" />
      <Lights points={endLights.green} color="#46ff6a" />
      <Lights points={endLights.red} color="#ff3b30" />
    </group>
  );
}

const WINDSOCK = {
  x: RUNWAY.x + RUNWAY.length / 2 - 6,
  z: RUNWAY.z - RUNWAY.width / 2 - 7,
};

/**
 * The airport's solid parts. The airport itself is drawn outside <Physics>,
 * so this is mounted from inside it (Buildings.tsx): the windsock pole.
 */
export function AirportSolids() {
  const y = heightAt(WINDSOCK.x, WINDSOCK.z);
  return (
    <RigidBody type="fixed" colliders={false} name="windsock" position={[WINDSOCK.x, y, WINDSOCK.z]}>
      <CylinderCollider args={[2.5, 0.12]} position={[0, 2.5, 0]} />
    </RigidBody>
  );
}

/** An orange and white windsock on a pole, off the east end of the runway. */
function Windsock() {
  const { x, z } = WINDSOCK;
  const y = heightAt(x, z);
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 2.5, 0]}>
        <cylinderGeometry args={[0.07, 0.09, 5, 8]} />
        <meshStandardMaterial color="#c9ccd1" metalness={0.5} roughness={0.4} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh
          key={i}
          position={[0.45 + i * 0.6, 4.8, 0]}
          rotation={[0, 0, -Math.PI / 2 + 0.12]}
        >
          <cylinderGeometry
            args={[0.34 - i * 0.07, 0.4 - i * 0.07, 0.6, 12, 1, true]}
          />
          <meshStandardMaterial
            color={i % 2 ? PAINT_WHITE : "#ff6a1a"}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

/** A concrete helipad: yellow ring, a big white H and green edge lights. */
function Helipad({ pad }: { pad: AircraftPad }) {
  const y = heightAt(pad.x, pad.z);
  const lights = useMemo(() => {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      pts.push([
        pad.x + Math.cos(a) * (HELIPAD_RADIUS + 0.2),
        pad.z + Math.sin(a) * (HELIPAD_RADIUS + 0.2),
      ]);
    }
    return pts;
  }, [pad]);
  return (
    <group>
      <group position={[pad.x, y, pad.z]} rotation={[0, pad.heading, 0]}>
        <mesh position={[0, 0.07, 0]} receiveShadow>
          <cylinderGeometry
            args={[HELIPAD_RADIUS, HELIPAD_RADIUS + 0.15, 0.16, 32]}
          />
          <meshStandardMaterial color="#9a9c97" roughness={0.95} />
        </mesh>
        <mesh position={[0, 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry
            args={[HELIPAD_RADIUS - 0.9, HELIPAD_RADIUS - 0.5, 40]}
          />
          <meshStandardMaterial color={PAINT_YELLOW} roughness={0.8} />
        </mesh>
        {/* The H: two legs and the bar between them. */}
        {[-0.8, 0.8].map((x) => (
          <mesh
            key={x}
            position={[x, 0.165, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[0.45, 2.6]} />
            <meshStandardMaterial color={PAINT_WHITE} roughness={0.8} />
          </mesh>
        ))}
        <mesh position={[0, 0.165, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.6, 0.45]} />
          <meshStandardMaterial color={PAINT_WHITE} roughness={0.8} />
        </mesh>
      </group>
      <Lights points={lights} color="#46ff6a" size={0.14} />
    </group>
  );
}

/**
 * A run-up spot beside the runway: a yellow parking box, a stop bar where the
 * nose sits, and a taxi line from the spot onto the runway centerline.
 */
function ApronSpot({ pad }: { pad: AircraftPad }) {
  const { long, wide } = pad.box ?? APRON_BOX;
  const turn = pad.turn ?? 1;
  // North of the runway the plane faces it (south, -z); the big jets' aprons
  // sit south of it. Either way the taxi line runs from the box's runway
  // side straight onto the runway.
  const south = pad.z < RUNWAY.z;
  const front = south ? pad.z + wide / 2 : pad.z - wide / 2;
  const runwayEdge = RUNWAY.z + (south ? -1 : 1) * (RUNWAY.width / 2);
  const taxiLength = Math.abs(front - runwayEdge);
  return (
    <group>
      {/* The big jets park on a concrete apron (lib/terrain.ts levels it). */}
      {south && (
        <Strip x={pad.x} z={pad.z} long={long + 4} wide={wide + 4} color="#a7a79f" lift={LIFT - 0.04} />
      )}
      {/* The box: two long sides and two short ends. */}
      <Strip
        x={pad.x}
        z={pad.z + wide / 2}
        long={long}
        wide={0.25}
        color={PAINT_YELLOW}
      />
      <Strip x={pad.x} z={front} long={long} wide={0.25} color={PAINT_YELLOW} />
      {[-1, 1].map((side) => (
        <Strip
          key={side}
          x={pad.x + side * (long / 2)}
          z={pad.z}
          long={wide}
          wide={0.25}
          color={PAINT_YELLOW}
          along="z"
        />
      ))}
      {/* Center mark under the plane and the taxi line out to the runway. */}
      <Strip
        x={pad.x}
        z={pad.z}
        long={1.6}
        wide={1.6}
        color={PAINT_YELLOW}
        lift={LIFT + 0.01}
      />
      {taxiLength > 0 && (
        <Strip
          x={pad.x}
          z={(runwayEdge + front) / 2}
          long={taxiLength + 0.6}
          wide={0.3}
          color={PAINT_YELLOW}
          along="z"
        />
      )}
      {/* The taxi line turns onto the runway centerline (east, or west for the jet). */}
      <Strip
        x={pad.x + turn * 3}
        z={RUNWAY.z + 0.01}
        long={6}
        wide={0.3}
        color={PAINT_YELLOW}
        lift={LIFT + 0.02}
      />
      <Strip
        x={pad.x}
        z={(runwayEdge + RUNWAY.z) / 2}
        long={RUNWAY.width / 2}
        wide={0.3}
        color={PAINT_YELLOW}
        along="z"
        lift={LIFT + 0.02}
      />
    </group>
  );
}
