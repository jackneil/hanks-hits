"use client";
/**
 * RV Town's towed campers and tents (shapes in rvBodies.ts), drawn on the
 * same origin as every other trailer: the ground is TRAILER_GROUND below it.
 */
import { useMemo } from "react";
import type { FleetVehicle } from "../../lib/adventureTypes";
import { MeterKit } from "./carBodies";
import { RV_TRAILER_BUILDERS, TRAILER_AXLES, TRAILER_GROUND } from "./rvBodies";
import { PartMeshes, mergeBuckets, type Buckets } from "./vehicleParts";
import { WheelModel } from "./WheelModel";
import { ToyHaulerModel } from "../ToyHaulerModel";
import { RvExtrasModel } from "./RvExtrasModel";
import { hasRvExtras } from "../../lib/rvExtras";

const CACHE = new Map<string, ReturnType<typeof mergeBuckets>>();
/** The merged shape for one camper or tent type, built once. */
export function rvTrailerParts(type: string) {
  let hit = CACHE.get(type);
  if (!hit) {
    const b: Buckets = {};
    RV_TRAILER_BUILDERS[type]?.(new MeterKit(b));
    hit = mergeBuckets(b);
    CACHE.set(type, hit);
  }
  return hit;
}

/** Second fabric color for each tent and the rooftop tent. */
const ACCENT: Record<string, string> = {
  tentdome: "#e6e1d3",
  tentcabin: "#5d6a3f",
  tentfamily: "#e8e2d2",
  tentroof: "#8b9a6a",
  toyhauler: "#f2a400",
};

export function RvTrailerModel({ vehicle }: { vehicle: Pick<FleetVehicle, "type" | "paint" | "mud"> & Partial<Pick<FleetVehicle, "id" | "cargo">> }) {
  // The toy hauler's vault door, patio and garage move (components/ToyHaulerModel.tsx).
  // Slide-outs and awnings (lib/rvExtras.ts) ride along on the ones that have them.
  const extras = hasRvExtras(vehicle.type) && (
    <RvExtrasModel type={vehicle.type} id={vehicle.id} paint={vehicle.paint} mud={vehicle.mud} />
  );
  if (vehicle.type === "toyhauler")
    return (
      <>
        <ToyHaulerModel vehicle={vehicle} />
        {extras}
      </>
    );
  return (
    <>
      <RvShell vehicle={vehicle} />
      {extras}
    </>
  );
}

function RvShell({ vehicle: v }: { vehicle: Pick<FleetVehicle, "type" | "paint" | "mud"> }) {
  const parts = useMemo(() => rvTrailerParts(v.type), [v.type]);
  const axles = TRAILER_AXLES[v.type];
  return (
    <group name={`rv-trailer-${v.type}`}>
      <PartMeshes parts={parts} paint={v.paint} mud={v.mud} accent={ACCENT[v.type]} shadows="body" />
      {axles?.z.flatMap((z) =>
        [-1, 1].map((s) => (
          <group key={`${z}${s}`} position={[s * axles.x, TRAILER_GROUND + axles.r, z]}>
            <WheelModel radius={axles.r} mud={v.mud} />
          </group>
        )),
      )}
    </group>
  );
}
