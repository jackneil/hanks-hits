"use client";
/**
 * "🔓 Open Vault" / "🔒 Close Vault" (lib/backDoors.ts): Hank calls the back
 * of every truck and trailer its vault, like the Cybertruck's.
 *
 * - Driving a truck that has one: a button for its vault, and one for the
 *   trailer on your hitch (tagged "trailer"). The Cybertruck keeps its own
 *   📦 Open vault button (RoadsterFlight.tsx), which drops its tailgate too.
 * - On foot at the back of a ride or trailer: the E prompt says it (the Use
 *   button), so this only adds a button when something else nearby has the
 *   Use button.
 * Every press goes through "back:toggle" (components/BackDoorRuntime.tsx),
 * which folds a double tap into one press.
 */
import { rideAlong } from "../../lib/rideAlong";
import { remoteCarsNow, withRemoteCars } from "../../lib/remoteCars";
import { useAdventureSession } from "../../lib/adventureSession";
import { useFourWheeler3dStore } from "../../lib/store";
import { backLabel, drivingBacks, isBackOpen, nearestBack, useBackDoors } from "../../lib/backDoors";
import { useToyHaulerVault } from "../../lib/toyHauler";
import { HudButton } from "./HudButton";
import "./backDoor.css";

export function BackDoorButtons() {
  const adventure = useFourWheeler3dStore((s) => s.progress.adventure);
  const mode = useFourWheeler3dStore((s) => s.mode);
  const panel = useAdventureSession((s) => s.panel);
  const scope = useAdventureSession((s) => s.scope);
  const interactionId = useAdventureSession((s) => s.interaction?.id ?? null);
  // Rounded so this only re-renders when you move half a meter or so.
  const px = useAdventureSession((s) => (mode === "foot" ? Math.round(s.playerSnapshot.x * 2) / 2 : 0));
  const pz = useAdventureSession((s) => (mode === "foot" ? Math.round(s.playerSnapshot.z * 2) / 2 : 0));
  // Other players' rides and riding along live outside React (lib/remoteCars.ts,
  // lib/rideAlong.ts). While either is in play, redraw with every player
  // snapshot, as the HUD around these buttons used to make them do.
  useAdventureSession((s) =>
    rideAlong.active || Object.keys(remoteCarsNow()).length ? s.playerSnapshot : null,
  );
  // Re-render when a back opens or shuts (and the toy hauler's vault).
  useBackDoors((s) => s.doors);
  useToyHaulerVault((s) => s.vault);
  if (panel || scope) return null;
  const press = (id: string) => useAdventureSession.getState().requestAction("back:toggle", id);
  if (mode === "vehicle") {
    // The Cybertruck's own vault button already does its tailgate.
    const backs = drivingBacks(adventure).filter((b) => b.trailer || b.v.type !== "cybertruck");
    if (!backs.length) return null;
    return (
      <>
        {backs.map(({ v, trailer }) => {
          const open = isBackOpen(v);
          return (
            <HudButton
              key={v.id}
              className="fw-back-button"
              aria-pressed={open}
              aria-label={trailer ? `${open ? "Close" : "Open"} the trailer's vault` : undefined}
              onPress={() => press(v.id)}
            >
              {backLabel(open)}
              {trailer && <small className="fw-back-tag">trailer</small>}
            </HudButton>
          );
        })}
      </>
    );
  }
  if (mode !== "foot") return null;
  // Riding along in a friend's ride: its seat buttons instead (components/multiplayer).
  if (rideAlong.active) return null;
  // Other players' rides too (multiplayer: lib/remoteCars.ts).
  const near = nearestBack(withRemoteCars(adventure), { x: px, z: pz });
  // The Use button already says it.
  if (!near || interactionId === `back:toggle:${near.v.id}`) return null;
  const open = isBackOpen(near.v);
  return (
    <HudButton className="fw-back-button" aria-pressed={open} onPress={() => press(near.v.id)}>
      {backLabel(open)}
    </HudButton>
  );
}
export default BackDoorButtons;
