"use client";
import { useLentRidesStore } from "../lib/borrowedRides";
import { useSummon } from "../lib/summon";
import { memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CuboidCollider,
  RigidBody,
  type RapierRigidBody,
} from "@react-three/rapier";
import { useFourWheeler3dStore } from "../lib/store";

import { TOWED_TRAILER_GROUPS } from "../lib/gooseneck";
const ALL_GROUPS = 0xffffffff;
import { RV_TRAILER_SPECS } from "../lib/rvTownData";
import { useHillCarry } from "../lib/hillWinch";
import { useAdventureSession } from "../lib/adventureSession";
import {
  liftedTuning,
  parkedPose,
  tuningFor,
  wheelRadiusAt,
} from "../lib/vehicles";
import { liftProfile } from "../lib/parts";
import { heightAt } from "../lib/terrain";
import { isAirVehicle, isWaterVehicle, isTrailer } from "../lib/catalog";
import { VehicleModel } from "./models";
import { WheelModel, treadFor, rimColorFor } from "./models/WheelModel";
import type { FleetVehicle } from "../lib/adventureTypes";
import { TransportModel } from "./models/TransportModel";
import { DeckTrailerColliders } from "./DeckTrailerColliders";
import { isDriveOnTrailer } from "../lib/backDoors";
import { TrailerModel } from "./models/TrailerModel";
import { RvExtrasModel } from "./models/RvExtrasModel";
import { ToyHaulerColliders } from "./ToyHaulerModel";
import { trailerTransforms } from "../lib/activitiesSession";
import { trailerLength } from "../lib/activities";
import * as THREE from "three";
import { useLayoutEffect } from "react";
import { BIKES } from "../lib/catalog";
import { wornPaint } from "../lib/condition";
import { atArmyVaultPoint } from "../lib/armyBase";
import { toysAboard } from "../lib/yacht";
import { useYachtTrip } from "../lib/yachtTrip";
import { militarySpec } from "../lib/armyCatalog";
import { ArmyModel } from "./army/ArmyModel";
import { armyGunInfo } from "./army/ArmyModel";
import { rideHalfExtents } from "../lib/sceneryRides";

export function Fleet() {
  const fleet = useFourWheeler3dStore((s) => s.progress.adventure.fleet),
    active = useFourWheeler3dStore((s) => s.progress.adventure.activeVehicleId),
    mode = useFourWheeler3dStore((s) => s.mode);
  const plow = useFourWheeler3dStore(
    (s) => s.progress.adventure.activities.plowVehicleId,
  );
  // The Mudfest hill winch draws the ride it is dragging up (components/Mudfest.tsx).
  const carried = useHillCarry((s) => s.id);
  // Your rides a friend is driving are drawn where they drive them (multiplayer).
  const lent = useLentRidesStore((s) => s.ids);
  const values = useMemo(() => Object.values(fleet), [fleet]);
  const loaded = new Set(values.flatMap((v) => v.cargo));
  const candidates = values.filter(
    (v) =>
      !(plow && v.type === "plow") &&
      !(v.id === active && ["vehicle", "boat", "aircraft"].includes(mode)) &&
      !loaded.has(v.id) &&
      v.id !== carried &&
      !lent[v.id] &&
      // Rides in the Army Garage rooms are drawn (walk in and get in); only
      // overflow waiting at the hidden vault point is out of sight.
      !(v.parked && atArmyVaultPoint(v.position)),
  );
  // Which rides get full models, colliders or the cheap distant look. The
  // player snapshot is new ten times a second; this layout only changes when
  // a ride crosses one of the distance lines, so Fleet re-renders then only.
  const layout = useAdventureSession((s) =>
    fleetLayoutKey(candidates, s.playerSnapshot),
  );
  const { detailed, collision, distant } = useMemo(() => {
    const byId = new Map(values.map((v) => [v.id, v]));
    const [d, c, f] = layout.split("\n");
    const ids = (list: string) => (list ? list.split("\t") : []);
    return {
      detailed: ids(d).map((entry) => ({
        v: byId.get(entry.slice(2))!,
        near: entry[0] === "n",
      })),
      collision: ids(c).map((id) => byId.get(id)!),
      distant: ids(f).map((id) => byId.get(id)!),
    };
  }, [layout, values]);
  return (
    <>
      {detailed.map(({ v, near }) => (
        <MemoParkedVehicle key={v.id} vehicle={v} near={near} />
      ))}
      {collision.map((v) => (
        <MemoParkedVehicle
          key={`collision-${v.id}`}
          vehicle={v}
          collisionOnly
        />
      ))}
      <DistantFleet vehicles={distant} />
    </>
  );
}
const MemoParkedVehicle = memo(ParkedVehicle);

/**
 * The fleet's draw layout from where the player is, as one string, so it can
 * be compared: the detailed rides (nearest first, the nearest 24 inside 70 m,
 * with "n" for the ones close enough for full wheels), then the collision-only
 * rides inside 90 m, then the distant ones inside 240 m. Only membership
 * matters past the detailed list, so those two are sorted by id and walking
 * past rides that only swap places in the distance order changes nothing.
 */
export function fleetLayoutKey(
  vehicles: readonly FleetVehicle[],
  player: { x: number; z: number },
): string {
  const visible = vehicles
    .map((v) => {
      const at = trailerTransforms.get(v.id)?.position ?? v.position;
      return { v, distance: Math.hypot(at.x - player.x, at.z - player.z) };
    })
    .filter((item) => item.distance < 240)
    .sort((a, b) => a.distance - b.distance);
  const detailed = visible.filter((item) => item.distance < 70).slice(0, 24);
  const detailedIds = new Set(detailed.map((item) => item.v.id));
  const rest = visible.filter((item) => !detailedIds.has(item.v.id));
  const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [
    detailed.map((item) => `${item.distance < 18 ? "n" : "f"}:${item.v.id}`).join("\t"),
    rest.filter((item) => item.distance < 90).map((item) => item.v.id).sort(byId).join("\t"),
    rest.map((item) => item.v.id).sort(byId).join("\t"),
  ].join("\n");
}

/** Every owned ride remains visible, with bounded full models around the player. */
function DistantFleet({ vehicles }: { vehicles: FleetVehicle[] }) {
  const bodies = useRef<THREE.InstancedMesh>(null),
    wheels = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!bodies.current || !wheels.current) return;
    const transform = new THREE.Object3D(),
      color = new THREE.Color();
    let wheel = 0;
    vehicles.forEach((v, index) => {
      // Same lifted springs and tires the live ride runs, so a lifted truck
      // sits just as tall parked as it does when you are driving it.
      const t = liftedTuning(tuningFor(v.type), liftProfile(v)),
        water = isWaterVehicle(v.type),
        air = isAirVehicle(v.type);
      const p = trailerTransforms.get(v.id)?.position ?? v.position;
      const pose = parkedPose(t);
      const y = water ? 0 : Math.max(p.y, heightAt(p.x, p.z) + pose.chassisY);
      transform.position.set(p.x, y, p.z);
      transform.rotation.set(0, v.heading, 0);
      transform.scale.set(t.chassis.width, t.chassis.height, t.chassis.length);
      transform.updateMatrix();
      bodies.current!.setMatrixAt(index, transform.matrix);
      bodies.current!.setColorAt(index, color.set(v.paint));
      if (!water && !air)
        t.wheelPositions.forEach((offset, i) => {
          const r = wheelRadiusAt(t, i);
          transform.position.set(
            p.x +
              Math.cos(v.heading) * offset[0] +
              Math.sin(v.heading) * offset[2],
            y + offset[1] - pose.suspension,
            p.z -
              Math.sin(v.heading) * offset[0] +
              Math.cos(v.heading) * offset[2],
          );
          transform.rotation.set(0, v.heading, Math.PI / 2);
          transform.scale.set(r, r * 0.8, r);
          transform.updateMatrix();
          wheels.current!.setMatrixAt(wheel++, transform.matrix);
        });
    });
    bodies.current.count = vehicles.length;
    wheels.current.count = wheel;
    for (const mesh of [bodies.current, wheels.current]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [vehicles]);
  return (
    <>
      <instancedMesh ref={bodies} args={[undefined, undefined, 500]}>
        <boxGeometry />
        <meshStandardMaterial roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={wheels} args={[undefined, undefined, 2000]}>
        <cylinderGeometry args={[1, 1, 1, 8]} />
        <meshStandardMaterial color="#20241f" roughness={0.95} />
      </instancedMesh>
    </>
  );
}

/** The toy types aboard a yacht, as a stable list (undefined for other rides). */
export function useYachtToysAboard(v: FleetVehicle): readonly string[] | undefined {
  const ferrying = useYachtTrip((s) => s.ferry?.yachtId === v.id);
  const key = useFourWheeler3dStore((s) =>
    v.type === "yacht"
      ? toysAboard(s.progress.adventure, v)
          // The side-by-side is still out on the water ferry.
          .filter((t) => !(ferrying && t === "utv"))
          .join(",")
      : "",
  );
  return useMemo(() => (v.type === "yacht" ? (key ? key.split(",") : []) : undefined), [key, v.type]);
}

export function ParkedVehicle({
  vehicle: v,
  collisionOnly = false,
  near = false,
}: {
  vehicle: FleetVehicle;
  collisionOnly?: boolean;
  /** Close enough to see tread blocks: full wheels, else the cheap ones. */
  near?: boolean;
}) {
  // The Mega Yacht shows the toys still aboard it (lib/yacht.ts).
  const aboard = useYachtToysAboard(v);
  // The parked copy stands on the same lifted springs and tires as the live one.
  const t = liftedTuning(tuningFor(v.type), liftProfile(v)),
    water = isWaterVehicle(v.type),
    air = isAirVehicle(v.type);
  const body = useRef<RapierRigidBody>(null),
    trailer = isTrailer(v.type),
    rvSpec = RV_TRAILER_SPECS[v.type];
  const summoned = useSummon((s) => s.rideId === v.id);
  // A toy hauler is a fixed body unless you are driving the truck towing it,
  // so you can always walk and drive in its garage (a moving body can't be
  // walked on); towing, it moves like every other trailer.
  const towed = useFourWheeler3dStore((s) => {
    const a = s.progress.adventure,
      driving = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
    return v.type === "toyhauler" && s.mode === "vehicle" && driving?.hitch === v.id;
  });
  const still = v.type === "toyhauler" && !towed;
  // Where it really is (a towed trailer's saved spot can lag behind).
  const stillAt = still ? trailerTransforms.get(v.id) : undefined;
  const towedNow = useRef({ on: false, handle: -1 });
  useFrame(() => {
    const transform = trailerTransforms.get(v.id);
    // A trailer on the hitch never touches the ride towing it: its box (a
    // fifth-wheel nose reaches over the bed) shoving the chassis was what sent
    // rigs spinning and flying. It still bumps into people on foot. A parked
    // toy hauler (fixed, `still`) stays solid so you can drive into its garage;
    // a body rebuilt on a fixed/kinematic switch gets its groups set again.
    const towed = trailer && !still && Boolean(transform);
    const handle = body.current?.handle ?? -1;
    if (body.current && (towed !== towedNow.current.on || handle !== towedNow.current.handle)) {
      towedNow.current = { on: towed, handle };
      for (let i = 0; i < body.current.numColliders(); i += 1)
        body.current.collider(i).setCollisionGroups(towed ? TOWED_TRAILER_GROUPS : ALL_GROUPS);
    }
    if (!transform || !body.current) return;
    body.current.setNextKinematicTranslation({
      ...transform.position,
      // A trailer rides on its hitch; a Tesla driving itself sits on its wheels.
      // A Tesla coming to you sets its own height (it may be flying).
      y: summoned ? transform.position.y : heightAt(transform.position.x, transform.position.z) + 0.7,
    });
    body.current.setNextKinematicRotation({
      x: 0,
      y: Math.sin(transform.heading / 2),
      z: 0,
      w: Math.cos(transform.heading / 2),
    });
  });
  const twoWheels =
    v.type === "moto" ||
    v.type === "bike" ||
    BIKES.some((b) => b[0] === v.type);
  // The same pose the live ride settles into, so the tires sit ON the ground.
  const pose = parkedPose(t);
  const y = water
    ? 0
    : Math.max(
        v.position.y,
        heightAt(v.position.x, v.position.z) + pose.chassisY,
      );
  // Tanks, army trucks, turrets and army aircraft (components/army).
  const army = militarySpec(v.type);
  if (army) {
    const half = armyGunInfo(v.type).half;
    const floats = army.cls === "boat";
    const gy = floats ? 0 : heightAt(v.position.x, v.position.z);
    return (
      <RigidBody
        type="fixed"
        colliders={false}
        position={[v.position.x, gy, v.position.z]}
        rotation={[0, v.heading, 0]}
      >
        <CuboidCollider args={[half[0], half[1], half[2]]} position={[0, half[1], 0]} />
        {!collisionOnly && <ArmyModel type={v.type} id={v.id} paint={v.paint} mud={v.mud} />}
      </RigidBody>
    );
  }
  if (water || air) {
    // Boats and aircraft are solid too (lib/sceneryRides.ts rideHalfExtents):
    // the hull, or an aircraft's fuselage, so you can still walk under a wing.
    const half = rideHalfExtents(v.type);
    const at: [number, number, number] = [v.position.x, water ? 0 : Math.max(y, v.position.y), v.position.z];
    const ground = water ? 0 : heightAt(v.position.x, v.position.z);
    return (
      <RigidBody type="fixed" colliders={false} position={at} rotation={[0, v.heading, 0]}>
        <CuboidCollider args={half} position={[0, ground - at[1] + half[1], 0]} />
        {!collisionOnly && <TransportModel type={v.type} paint={v.paint} toysAboard={aboard} />}
      </RigidBody>
    );
  }
  return (
    <RigidBody
      ref={body}
      // A summoned Tesla moves (lib/summon.ts), so it is kinematic while it drives.
      key={summoned ? "moving" : still ? "still" : "parked"}
      type={(trailer && !still) || summoned ? "kinematicPosition" : "fixed"}
      colliders={false}
      position={stillAt ? [stillAt.position.x, heightAt(stillAt.position.x, stillAt.position.z) + 0.6, stillAt.position.z] : [v.position.x, y, v.position.z]}
      rotation={[0, stillAt ? stillAt.heading : v.heading, 0]}
    >
      {v.type === "toyhauler" ? (
        // The toy hauler's garage you can drive into (components/ToyHaulerModel.tsx).
        <ToyHaulerColliders vehicle={v} />
      ) : rvSpec ? (
        // RV Town's campers and tents are solid at their real size (lib/rvTownData.ts).
        <CuboidCollider
          args={[rvSpec.width / 2, rvSpec.height / 2, rvSpec.length / 2]}
          position={[0, -0.56 + rvSpec.height / 2, 0]}
        />
      ) : isDriveOnTrailer(v.type) ? (
        // A deck trailer: drive up its ramp once its vault is open (lib/backDoors.ts).
        <DeckTrailerColliders vehicle={v} />
      ) : (
        <CuboidCollider
          args={[
            trailer ? 1 : t.chassis.width / 2,
            t.chassis.height / 2,
            trailer ? trailerLength(v) / 2 : t.chassis.length / 2,
          ]}
        />
      )}
      {collisionOnly ? null : trailer ? (
        <>
          <TrailerModel vehicle={v} />
          {/* The little travel trailer's awnings (lib/rvExtras.ts). */}
          {v.type === "camper" && <RvExtrasModel type="camper" id={v.id} paint="#efebe2" mud={v.mud} />}
        </>
      ) : (
        <>
          <VehicleModel
            id={v.type}
            model={v.model}
            tuning={t}
            // Faded paint shows on parked rides too (lib/condition.ts).
            paint={wornPaint(v.paint, v.wear)}
            mud={v.mud}
            parts={v.parts}
            detail="parked"
            lightsEnabled={false}
            rvId={v.id}
          />
          {t.wheelPositions.map((p, i) =>
            twoWheels && i % 2 ? null : (
              <group
                key={i}
                position={[
                  twoWheels ? 0 : p[0],
                  p[1] - pose.suspension,
                  p[2],
                ]}
              >
                <WheelModel
                  radius={wheelRadiusAt(t, i)}
                  tread={treadFor(v.type, v.parts)} rim={rimColorFor(v.type)}
                  mud={v.mud}
                  lod={near ? "full" : "low"}
                />
              </group>
            ),
          )}
        </>
      )}
    </RigidBody>
  );
}
