"use client";
/**
 * An electric ride (every Tesla) at Bucky's gas pumps: "⚡ This is an
 * electric car! Charge at the chargers →", riding or on foot, with a button
 * that points the GPS at the nearest charger bay (lib/fuelStops.ts).
 */
import { useEffect, useState } from "react";
import { useAdventureSession } from "../../lib/adventureSession";
import { useFourWheeler3dStore } from "../../lib/store";
import { electricAtPumps, nearestChargerBay } from "../../lib/fuelStops";

export const CHARGER_POINTER = "⚡ This is an electric car! Charge at the chargers →";

export function ChargerPointer() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let pointed = false;
    const id = window.setInterval(() => {
      const store = useFourWheeler3dStore.getState();
      const s = useAdventureSession.getState();
      const ride = electricAtPumps(store.progress.adventure, store.mode, s.playerSnapshot);
      setShow(!!ride);
      // Point the GPS at the chargers once each visit.
      if (ride && !pointed) {
        pointed = true;
        const bay = nearestChargerBay(s.playerSnapshot);
        if (!s.waypoint) s.setWaypoint({ id: "chargers", label: "the chargers", x: bay.x, z: bay.z });
      }
      if (!ride) pointed = false;
    }, 300);
    return () => window.clearInterval(id);
  }, []);
  if (!show) return null;
  const point = () => {
    const s = useAdventureSession.getState();
    const bay = nearestChargerBay(s.playerSnapshot);
    s.setWaypoint({ id: "chargers", label: "the chargers", x: bay.x, z: bay.z });
  };
  return (
    <div className="fw-charger-pointer" role="status">
      <span>{CHARGER_POINTER}</span>
      <button type="button" onClick={point}>
        Show me
      </button>
    </div>
  );
}
export default ChargerPointer;
