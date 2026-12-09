"use client";
/**
 * A deck trailer you can drive up onto (lib/backDoors.ts deckBoxes): the
 * deck is solid, the shut vault (ramp gate) is a wall across the back, and
 * once the vault is open the gate lies down as a ramp to the ground.
 * Loading a ride for the tow is still the Load button (lib/activities.ts).
 */
import { CuboidCollider } from "@react-three/rapier";
import { trailerLength } from "../lib/activities";
import { backSpec, deckBoxes, useBackDoors } from "../lib/backDoors";
import type { FleetVehicle } from "../lib/adventureTypes";

export function DeckTrailerColliders({ vehicle: v }: { vehicle: FleetVehicle }) {
  const open = useBackDoors((s) => (s.doors[v.id]?.to ?? 0) > 0);
  const spec = backSpec(v.type, v.capacity);
  if (!spec) return null;
  const width = v.type === "megatrailer" ? 2.5 : 2.1;
  return (
    <>
      {deckBoxes(spec, trailerLength(v), width, open).map((b, i) => (
        <CuboidCollider key={`${open ? "open" : "shut"}-${i}`} args={b.half} position={b.at} rotation={[b.tilt, 0, 0]} />
      ))}
    </>
  );
}
