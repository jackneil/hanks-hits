"use client";
/**
 * The toy hauler (lib/toyHauler.ts) drawn and made solid.
 *
 * ToyHaulerModel: the body (rvBodies.ts buildToyHauler), plus the parts that
 * move, each built once and swung on its own hinge group: the ramp door, the
 * patio side rails and gate rails, the fold-down stairs, and the patio and
 * garage lights. It also shows the rides parked in the garage (the trailer's
 * cargo) and records where the trailer is each frame (haulerPoses), so the
 * buttons and the drive-in check use exactly where it is drawn.
 *
 * ToyHaulerColliders: its walls, floor and roof instead of one solid box, so
 * you can drive in, plus the door as a wall, a patio deck with rails and
 * stairs, or a ramp, whichever way the vault is.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider } from "@react-three/rapier";
import * as THREE from "three";
import type { FleetVehicle } from "../lib/adventureTypes";
import { useFourWheeler3dStore } from "../lib/store";
import { liftedTuning, parkedPose, tuningFor, wheelRadiusAt } from "../lib/vehicles";
import { liftProfile } from "../lib/parts";
import { MeterKit } from "./models/carBodies";
import {
  buildToyHauler,
  buildToyHaulerDoor,
  buildToyHaulerEndRail,
  buildToyHaulerLights,
  buildToyHaulerRail,
  buildToyHaulerStairs,
  TRAILER_AXLES,
  TRAILER_GROUND,
} from "./models/rvBodies";
import { PartMeshes, mergeBuckets, type Buckets } from "./models/vehicleParts";
import { WheelModel, treadFor, rimColorFor } from "./models/WheelModel";
import { VehicleModel } from "./models";
import { ArmyModel } from "./army/ArmyModel";
import { militarySpec } from "../lib/armyCatalog";
import {
  doorAngle,
  FLOOR_Y,
  haulerBoxes,
  PATIO_GATE,
  PATIO_RAIL_X,
  patioOut,
  REAR_Z,
  cargoSlots,
  TOY_HAULER,
  useToyHaulerVault,
  vaultEase,
  type HaulerPose,
  type VaultState,
} from "../lib/toyHauler";

const ACCENT = "#f2a400";
const built = new Map<string, Record<string, THREE.BufferGeometry>>();
function parts(key: string, build: (k: MeterKit) => void) {
  let hit = built.get(key);
  if (!hit) {
    const b: Buckets = {};
    build(new MeterKit(b));
    hit = mergeBuckets(b);
    built.set(key, hit);
  }
  return hit;
}
const GATE = PATIO_GATE;
const RAIL_X = PATIO_RAIL_X;

/** Where each toy hauler is right now (body origin and heading), for the buttons and the drive-in check. */
export const haulerPoses: Map<string, HaulerPose> = ((globalThis as { __fw3dHaulerPoses?: Map<string, HaulerPose> }).__fw3dHaulerPoses ??= new Map());

/** The stairs swing from hanging to the ground to tucked flat under the deck. */
const STAIRS_TUCK = (() => {
  const hang = Math.atan2(-1.0, -TOY_HAULER.floor),
    tucked = Math.atan2(1.0, -0.1);
  let a = tucked - hang;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
})();

type Anim = { door: number; out: number; lights: number; garage: number };
function poseFor(state: VaultState): Anim {
  return { door: doorAngle(state), out: patioOut(state), lights: state === "closed" ? 0 : 1, garage: state === "closed" ? 0 : 1 };
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function ToyHaulerModel({ vehicle: v }: { vehicle: Pick<FleetVehicle, "type" | "paint" | "mud"> & Partial<Pick<FleetVehicle, "id" | "cargo">> }) {
  const body = useMemo(() => parts("body", buildToyHauler), []);
  const door = useMemo(() => parts("door", buildToyHaulerDoor), []);
  const rail = useMemo(() => parts("rail", buildToyHaulerRail), []);
  const endRail = useMemo(() => parts("end", (k) => buildToyHaulerEndRail(k, RAIL_X - GATE)), []);
  const stairs = useMemo(() => parts("stairs", buildToyHaulerStairs), []);
  const lamps = useMemo(() => parts("lights", buildToyHaulerLights), []);
  const axles = TRAILER_AXLES.toyhauler;
  const entry = useToyHaulerVault((s) => (v.id ? s.vault[v.id] : undefined));
  const lit = (entry?.state ?? "closed") !== "closed";
  // Parked nose to tail from the front wall, each by its own length.
  const parkedTypes = useFourWheeler3dStore((s) => (v.cargo ?? []).map((id) => s.progress.adventure.fleet[id]?.type ?? "atv").join(","));
  const slots = useMemo(() => cargoSlots(parkedTypes ? parkedTypes.split(",") : []), [parkedTypes]);
  const root = useRef<THREE.Group>(null),
    hinge = useRef<THREE.Group>(null),
    stair = useRef<THREE.Group>(null),
    left = useRef<THREE.Group>(null),
    right = useRef<THREE.Group>(null),
    endLeft = useRef<THREE.Group>(null),
    endRight = useRef<THREE.Group>(null);
  const scratch = useMemo(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Euler() }), []);
  useFrame(() => {
    // Where the trailer is drawn, for the buttons and the drive-in check.
    if (v.id && root.current) {
      root.current.getWorldPosition(scratch.p);
      root.current.getWorldQuaternion(scratch.q);
      scratch.e.setFromQuaternion(scratch.q, "YXZ");
      const pose = haulerPoses.get(v.id);
      if (pose) {
        pose.x = scratch.p.x;
        pose.y = scratch.p.y;
        pose.z = scratch.p.z;
        pose.heading = scratch.e.y;
      } else haulerPoses.set(v.id, { x: scratch.p.x, y: scratch.p.y, z: scratch.p.z, heading: scratch.e.y });
    }
    const from = poseFor(entry?.from ?? "closed"),
      to = poseFor(entry?.state ?? "closed");
    const t = entry ? vaultEase((performance.now() - entry.at) / 1000) : 1;
    // Folding things move first when they fold away, last when they come out.
    const out = to.out > from.out ? Math.max(0, t * 2 - 1) : Math.min(1, t * 2);
    const rails = lerp(from.out, to.out, out);
    if (hinge.current) hinge.current.rotation.x = lerp(from.door, to.door, t);
    // Side rails fold in flat onto the deck.
    if (left.current) left.current.rotation.z = -(1 - rails) * (Math.PI / 2);
    if (right.current) right.current.rotation.z = (1 - rails) * (Math.PI / 2);
    if (endLeft.current) endLeft.current.rotation.x = (1 - rails) * (Math.PI / 2);
    if (endRight.current) endRight.current.rotation.x = (1 - rails) * (Math.PI / 2);
    if (stair.current) stair.current.rotation.x = (1 - rails) * STAIRS_TUCK;
    // Folded all the way, they are put away inside the door (not lying on the ramp).
    const shown = rails > 0.01;
    for (const g of [left.current, right.current, endLeft.current, endRight.current, stair.current]) if (g) g.visible = shown;
  });
  return (
    <group ref={root} name="toy-hauler">
      <PartMeshes parts={body} paint={v.paint} mud={v.mud} accent={ACCENT} shadows="body" />
      <PartMeshes parts={lamps} paint={v.paint} lights={lit} />
      {axles.z.flatMap((z) =>
        [-1, 1].map((s) => (
          <group key={`${z}${s}`} position={[s * axles.x, TRAILER_GROUND + axles.r, z]}>
            <WheelModel radius={axles.r} mud={v.mud} />
          </group>
        )),
      )}
      <group ref={hinge} position={[0, FLOOR_Y, REAR_Z]} rotation={[Math.PI / 2, 0, 0]}>
        <PartMeshes parts={door} paint={v.paint} mud={v.mud} accent={ACCENT} shadows="body" />
        <group ref={left} position={[-RAIL_X, 0.02, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <PartMeshes parts={rail} paint={v.paint} />
        </group>
        <group ref={right} position={[RAIL_X, 0.02, 0]} rotation={[0, 0, Math.PI / 2]}>
          <PartMeshes parts={rail} paint={v.paint} />
        </group>
        <group ref={endLeft} position={[-RAIL_X, 0.05, -TOY_HAULER.door + 0.06]} rotation={[Math.PI / 2, 0, 0]}>
          <PartMeshes parts={endRail} paint={v.paint} />
        </group>
        <group ref={endRight} position={[RAIL_X, 0.05, -TOY_HAULER.door + 0.06]} rotation={[Math.PI / 2, Math.PI, 0]}>
          <PartMeshes parts={endRail} paint={v.paint} />
        </group>
        <group ref={stair} position={[0, -0.04, -TOY_HAULER.door]} rotation={[STAIRS_TUCK, 0, 0]}>
          <PartMeshes parts={stairs} paint={v.paint} />
        </group>
      </group>
      {v.cargo?.map((id, i) => <GarageRide key={id} id={id} z={slots[i] ?? 0} />)}
    </group>
  );
}

/** A ride parked in the garage: on its wheels on the floor, nose to the front wall. */
function GarageRide({ id, z }: { id: string; z: number }) {
  const ride = useFourWheeler3dStore((s) => s.progress.adventure.fleet[id]);
  if (!ride) return null;
  // An army ride (the Humvee) has its own model and no driving tuning.
  if (militarySpec(ride.type))
    return (
      <group position={[0, FLOOR_Y, z]}>
        <ArmyModel type={ride.type} paint={ride.paint || undefined} mud={ride.mud} shadows={false} />
      </group>
    );
  const t = liftedTuning(tuningFor(ride.type), liftProfile(ride)),
    pose = parkedPose(t);
  return (
    <group position={[0, FLOOR_Y + pose.chassisY, z]}>
      <VehicleModel id={ride.type} tuning={t} paint={ride.paint} mud={ride.mud} parts={ride.parts} detail="parked" lightsEnabled={false} />
      {t.wheelPositions.map((p, i) => (
        <group key={i} position={[p[0], p[1] - pose.suspension, p[2]]}>
          <WheelModel radius={wheelRadiusAt(t, i)} tread={treadFor(ride.type, ride.parts)} rim={rimColorFor(ride.type)} mud={ride.mud} lod="low" />
        </group>
      ))}
    </group>
  );
}

/** The garage walls, floor and roof, the living area, and the door in whichever position it is (lib/toyHauler.ts haulerBoxes). */
export function ToyHaulerColliders({ vehicle: v }: { vehicle: Pick<FleetVehicle, "id" | "cargo" | "type"> }) {
  const state = useToyHaulerVault((s) => s.vault[v.id]?.state ?? "closed");
  const types = useFourWheeler3dStore((s) => v.cargo.map((id) => s.progress.adventure.fleet[id]?.type ?? "").join(","));
  const boxes = useMemo(() => haulerBoxes(state, types ? types.split(",").filter(Boolean) : []), [state, types]);
  return (
    <>
      {boxes.map((b) => (
        <CuboidCollider key={b.name} args={b.half} position={b.pos} rotation={[b.tilt ?? 0, 0, 0]} />
      ))}
    </>
  );
}
