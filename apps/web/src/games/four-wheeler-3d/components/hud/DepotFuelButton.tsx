"use client";
/**
 * "⛽ Fuel ($200)" beside an aircraft or army ride that needs gas, on foot at
 * the airport, the army base or the Marina (lib/fuelStops.ts depotFuelOffer).
 *
 * It is its own button in the context row, next to "Get in", so filling up
 * never hides the way back into the ride. Tapping it runs the same fill-up as
 * a Bucky's pump (components/Buckys.tsx BuckysPumps).
 */
import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import { depotFuelOffer } from "../../lib/fuelStops";
import { HudButton } from "../ui/HudButton";

export function DepotFuelButton() {
  const mode = useFourWheeler3dStore((s) => s.mode);
  const adventure = useFourWheeler3dStore((s) => s.progress.adventure);
  // The button shows a label and sends a payload: subscribe to those two
  // strings, so it re-renders when the offer changes, not on every snapshot.
  const label = useAdventureSession(
    (s) => depotFuelOffer(adventure, mode, s.playerSnapshot)?.label ?? null,
  );
  const payload = useAdventureSession(
    (s) => depotFuelOffer(adventure, mode, s.playerSnapshot)?.payload ?? null,
  );
  const offer = label !== null && payload !== null ? { label, payload } : null;
  if (!offer) return null;
  return (
    <HudButton
      className="fw-primary"
      onPress={() => useAdventureSession.getState().requestAction("buckys:fill", offer.payload)}
    >
      {offer.label}
    </HudButton>
  );
}
export default DepotFuelButton;
