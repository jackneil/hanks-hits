"use client";

/**
 * The Mega Yacht's big button row (lib/yacht.ts): "🚶 Get on deck",
 * "🛋️ Go in cabin", "🔁 Swap to ..." for every toy aboard, "🛥️ Drive the
 * yacht", and on a toy "🏠 Go home" (and "🛬 Land" in the helicopter).
 * Always on screen when they apply, so a kid never has to dig in a menu.
 */
import { useAdventureSession } from "../../lib/adventureSession";
import { useFourWheeler3dStore } from "../../lib/store";
import { yachtButtons } from "../../lib/yacht";
import { useMemo } from "react";
import { useYachtTrip } from "../../lib/yachtTrip";
import "./yacht.css";

export function YachtBar() {
  const adventure = useFourWheeler3dStore((s) => s.progress.adventure);
  const mode = useFourWheeler3dStore((s) => s.mode);
  const panel = useAdventureSession((s) => s.panel);
  const interior = useAdventureSession((s) => s.interior);
  const trip = useYachtTrip((s) => s.trip);
  // Rounded to a meter, as before; the row subscribes to the buttons it would
  // show, so it re-renders when they change rather than every meter you ride.
  const shown = useAdventureSession((s) =>
    JSON.stringify(
      yachtButtons(
        adventure,
        mode,
        { x: Math.round(s.playerSnapshot.x), z: Math.round(s.playerSnapshot.z) },
        trip,
        interior,
      ),
    ),
  );
  const buttons = useMemo(() => JSON.parse(shown) as ReturnType<typeof yachtButtons>, [shown]);
  if (panel) return null;
  if (!buttons.length) return null;
  return (
    <div className="fw-yacht-bar" role="toolbar" aria-label="Mega Yacht">
      {buttons.map((b) => (
        <button key={b.id} onClick={() => useAdventureSession.getState().requestAction(b.action, b.payload)}>
          {b.label}
        </button>
      ))}
    </div>
  );
}
