"use client";
/**
 * A ride standing in the world that is not in your fleet: solid, at its real
 * size, and (unless it is a dealer show ride) borrowable with "Get in ...".
 * See lib/sceneryRides.ts. Once borrowed, this copy disappears and the
 * fleet draws the ride wherever you park it.
 */
import { useEffect } from "react";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { useFourWheeler3dStore } from "../lib/store";
import {
  isSceneryRideBorrowed,
  registerSceneryRide,
  rideHalfExtents,
  type SceneryRide as Ride,
} from "../lib/sceneryRides";
import { parkedPose, tuningFor, wheelRadiusAt } from "../lib/vehicles";
import { defaultPaintFor } from "../lib/paint";
import { isAirVehicle, isWaterVehicle } from "../lib/catalog";
import { VehicleModel } from "./models";
import { TransportModel } from "./models/TransportModel";
import { WheelModel, rimColorFor, treadFor } from "./models/WheelModel";

export function SceneryRide({ ride }: { ride: Ride }) {
  const borrowed = useFourWheeler3dStore((s) => isSceneryRideBorrowed(s.progress.adventure, ride.id));
  useEffect(() => registerSceneryRide(ride), [ride]);
  if (borrowed) return null;
  const paint = ride.paint ?? defaultPaintFor(ride.type);
  const half = rideHalfExtents(ride.type);
  const transport = isWaterVehicle(ride.type) || isAirVehicle(ride.type);
  const t = tuningFor(ride.type);
  const pose = parkedPose(t);
  const lift = transport ? 0 : pose.chassisY;
  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={[ride.position.x, ride.position.y + lift, ride.position.z]}
      rotation={[0, ride.heading, 0]}
      name={`scenery-ride-${ride.id}`}
    >
      <CuboidCollider args={half} position={[0, transport ? half[1] : 0, 0]} />
      {transport ? (
        <TransportModel type={ride.type} paint={paint} />
      ) : (
        <>
          <VehicleModel id={ride.type} tuning={t} paint={paint} parts={ride.parts} detail="parked" lightsEnabled={false} />
          {t.wheelPositions.map((p, i) => (
            <group key={i} position={[p[0], p[1] - pose.suspension, p[2]]}>
              <WheelModel radius={wheelRadiusAt(t, i)} tread={treadFor(ride.type, ride.parts)} rim={rimColorFor(ride.type)} />
            </group>
          ))}
        </>
      )}
    </RigidBody>
  );
}
export default SceneryRide;
