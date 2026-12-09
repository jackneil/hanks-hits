"use client";
/**
 * The Tesla Stunt Ramp in 3D (lib/stuntRamp.ts): the run-up lane, the big
 * half circle on steel towers, the row of parked Teslas you fly over, the
 * landing pad and the sign. Every slab of the curve is solid, so a ride
 * really drives up it; only the Roadster's suction fans hold on at the top.
 */
import { useMemo } from "react";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { Kit } from "./architecture/kit";
import { materialFor } from "./architecture/materials";
import { SceneryRide } from "./SceneryRide";
import type { SceneryRide as SceneryRideSpec } from "../lib/sceneryRides";
import {
  arcPoint,
  arcSlabs,
  ARC_TO,
  LANDING_PAD,
  LANE,
  PARKED_TESLAS_X,
  PARKED_TESLAS_Z,
  SLAB_THICKNESS,
  STUNT_GROUND,
  STUNT_RAMP,
  stuntToWorld,
  TRACK_WIDTH,
} from "../lib/stuntRamp";

const K = {
  track: "paint|#e9edf2|0.35|0.2",
  rail: "paint|#d40000|0.4|0.3",
  steel: "paint|#3b4048|0.5|0.6",
  asphalt: "paint|#2f3236|0.95",
  stripe: "paint|#f4f4ef|0.6",
  pad: "paint|#20242a|0.8",
  padRing: "paint|#ffffff|0.5",
  red: "paint|#d40000|0.5",
} as const;

function stuntGeometry() {
  const k = new Kit();
  const w = TRACK_WIDTH;
  // The curve: white slabs with red rails along both edges.
  for (const s of arcSlabs()) {
    k.box(K.track, [w, SLAB_THICKNESS, s.length], [0, s.y, s.z], { rot: [s.tilt, 0, 0] });
    for (const side of [-1, 1])
      k.at([side * (w / 2 + 0.15), 0, 0], 0, () =>
        k.box(K.rail, [0.3, SLAB_THICKNESS + 0.5, s.length], [0, s.y, s.z], { rot: [s.tilt, 0, 0] }),
      );
  }
  // Steel towers hold the curve up: legs under the climb and the top.
  for (let i = 1; i <= 7; i++) {
    const phi = -Math.PI / 2 + (i / 8) * (ARC_TO + Math.PI / 2);
    const p = arcPoint(phi);
    if (p.y < 1.5) continue;
    for (const side of [-1, 1]) {
      const x = side * (w / 2 + 0.8);
      const top = phi > 0 ? p.y + 0.6 : p.y - 0.4;
      k.box(K.steel, [0.45, top, 0.45], [x, top / 2, p.z + (phi > 0 ? 0 : 0.6)]);
    }
  }
  // Cross beams over the top, tying the two towers together.
  for (const phi of [Math.PI / 2, ARC_TO])
    k.box(K.steel, [w + 2, 0.4, 0.4], [0, arcPoint(phi).y + 0.8, arcPoint(phi).z]);
  // The run-up lane, with START painted across it.
  const laneLen = LANE.toZ - LANE.fromZ;
  k.box(K.asphalt, [w + 2, 0.06, laneLen], [0, 0.03, (LANE.fromZ + LANE.toZ) / 2]);
  for (const side of [-1, 1]) k.box(K.stripe, [0.2, 0.07, laneLen], [side * (w / 2 + 0.6), 0.035, (LANE.fromZ + LANE.toZ) / 2]);
  for (let i = 0; i < 6; i++) k.box(i % 2 ? K.stripe : K.red, [(w + 1) / 6, 0.075, 0.8], [-w / 2 + (i + 0.5) * ((w + 1) / 6) - 0.5, 0.04, LANE.fromZ + 5]);
  // The landing pad: a dark circle with a white ring and a red T.
  k.cylinder(K.pad, LANDING_PAD.radius, LANDING_PAD.radius, 0.06, [0, 0.03, LANDING_PAD.z], 48);
  k.raw(K.padRing, new THREE.RingGeometry(LANDING_PAD.radius - 0.8, LANDING_PAD.radius - 0.3, 48).rotateX(-Math.PI / 2), [0, 0.07, LANDING_PAD.z]);
  k.box(K.red, [6, 0.08, 1.2], [0, 0.07, LANDING_PAD.z + 2.4]);
  k.box(K.red, [1.2, 0.08, 6], [0, 0.07, LANDING_PAD.z - 0.6]);
  return k.build();
}

/**
 * The row of parked Teslas you leap over: real scenery rides, solid and
 * borrowable ("Ride Tesla Roadster"), placed in world meters.
 */
const PARKED_TESLAS: SceneryRideSpec[] = PARKED_TESLAS_X.map((x, i) => ({
  id: `stunt-tesla-${i + 1}`,
  type: "tesla",
  paint: x === 0 ? "#f4f4f4" : x < 0 ? "#d40000" : "#111111",
  position: { ...stuntToWorld(x, PARKED_TESLAS_Z), y: STUNT_GROUND },
  heading: STUNT_RAMP.yaw,
}));

function useSignTexture() {
  return useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 256;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#111418";
    ctx.fillRect(0, 0, 1024, 256);
    ctx.fillStyle = "#d40000";
    ctx.fillRect(0, 0, 1024, 18);
    ctx.fillRect(0, 238, 1024, 18);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 92px 'Arial Black', Arial, sans-serif";
    ctx.fillText("TESLA STUNT RAMP", 512, 108);
    ctx.font = "700 40px Arial, sans-serif";
    ctx.fillStyle = "#ffd86b";
    ctx.fillText("Fans ON, floor it, and hang on!", 512, 192);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}

export function StuntRamp() {
  const parts = useMemo(() => stuntGeometry(), []);
  const sign = useSignTexture();
  const slabs = useMemo(() => arcSlabs(), []);
  return (
    <>
    {PARKED_TESLAS.map((ride) => (
      <SceneryRide key={ride.id} ride={ride} />
    ))}
    <RigidBody
      type="fixed"
      colliders={false}
      position={[STUNT_RAMP.x, STUNT_GROUND, STUNT_RAMP.z]}
      rotation={[0, STUNT_RAMP.yaw, 0]}
      name="tesla-stunt-ramp"
    >
      {parts.map(({ key, geometry }) => (
        <mesh key={key} geometry={geometry} material={materialFor(key)} castShadow receiveShadow />
      ))}
      {slabs.map((s, i) => (
        <CuboidCollider
          key={i}
          args={[TRACK_WIDTH / 2, SLAB_THICKNESS / 2, s.length / 2]}
          position={[0, s.y, s.z]}
          rotation={[s.tilt, 0, 0]}
        />
      ))}
      {sign && (
        <group position={[TRACK_WIDTH / 2 + 7, 0, LANE.fromZ + 6]} rotation={[0, -Math.PI / 2, 0]}>
          <mesh position={[0, 4.2, 0]}>
            <planeGeometry args={[9, 2.25]} />
            <meshStandardMaterial map={sign} emissiveMap={sign} emissive="#ffffff" emissiveIntensity={0.25} side={THREE.DoubleSide} />
          </mesh>
          {[-3.6, 3.6].map((x) => (
            <mesh key={x} position={[x, 1.6, -0.05]}>
              <boxGeometry args={[0.25, 3.2, 0.25]} />
              <meshStandardMaterial color="#3b4048" />
            </mesh>
          ))}
        </group>
      )}
    </RigidBody>
    </>
  );
}

export default StuntRamp;
