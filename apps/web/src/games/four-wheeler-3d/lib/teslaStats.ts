/**
 * The Tesla app's numbers that aren't the battery: barrel rolls done in each
 * ride (miles are counted with the battery in lib/fuelSession.ts).
 */
import { useFourWheeler3dStore } from "./store";

/** Count one barrel roll for the ride being driven. */
export function addBarrelRoll() {
  const store = useFourWheeler3dStore.getState();
  const id = store.progress.adventure.activeVehicleId;
  if (!id) return;
  store.updateProgress((p) => {
    const v = Object.hasOwn(p.adventure.fleet, id) ? p.adventure.fleet[id] : undefined;
    if (!v) return p;
    return {
      ...p,
      adventure: {
        ...p.adventure,
        fleet: { ...p.adventure.fleet, [id]: { ...v, barrelRolls: Math.min(1_000_000, (v.barrelRolls ?? 0) + 1) } },
      },
    };
  });
}
