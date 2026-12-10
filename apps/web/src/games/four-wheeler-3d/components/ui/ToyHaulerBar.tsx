"use client";
/**
 * The toy hauler's buttons, at the back of it (lib/toyHauler.ts): the vault
 * steps in Hank's order, then a Drive out and an Unload for each ride
 * inside once the ramp is down. Big and thumb-friendly.
 */
import { useAdventureSession } from "../../lib/adventureSession";
import { useFourWheeler3dStore } from "../../lib/store";
import { haulerButtons, TOY_HAULER, useToyHaulerVault } from "../../lib/toyHauler";
import { nearestHauler } from "../ToyHaulerRuntime";
import "./toyHauler.css";
import { HudButton } from "./HudButton";

export function ToyHaulerBar() {
  const adventure = useFourWheeler3dStore((s) => s.progress.adventure);
  const mode = useFourWheeler3dStore((s) => s.mode);
  const panel = useAdventureSession((s) => s.panel);
  const scope = useAdventureSession((s) => s.scope);
  // Rounded to half a meter, as before; the bar subscribes to the answer
  // (which hauler, and are you inside it), so it re-renders when that
  // changes rather than every half meter you ride.
  const nearKey = useAdventureSession((s) => {
    const near = nearestHauler(
      adventure,
      {
        x: Math.round(s.playerSnapshot.x * 2) / 2,
        y: Math.round(s.playerSnapshot.y * 2) / 2,
        z: Math.round(s.playerSnapshot.z * 2) / 2,
      },
      mode,
    );
    return near ? `${near.inside ? "in" : "out"}:${near.v.id}` : "";
  });
  const vault = useToyHaulerVault((s) => s.vault);
  if (panel || scope || (mode !== "foot" && mode !== "vehicle")) return null;
  const nearId = nearKey.slice(nearKey.indexOf(":") + 1);
  const near =
    nearKey && Object.hasOwn(adventure.fleet, nearId)
      ? { v: adventure.fleet[nearId], inside: nearKey.startsWith("in:") }
      : null;
  if (!near || (near.inside && mode === "vehicle")) return null;
  const buttons = haulerButtons(near.v, vault[near.v.id]?.state ?? "closed", adventure.fleet, mode === "foot");
  return (
    <div className="fw-hauler-bar" role="toolbar" aria-label="Toy hauler">
      <span className="fw-hauler-count">
        🚗 {near.v.cargo.length}/{TOY_HAULER.capacity}
      </span>
      {buttons.map((b) => (
        <HudButton key={b.id} onPress={() => useAdventureSession.getState().requestAction(b.action, b.payload)}>
          {b.label}
        </HudButton>
      ))}
    </div>
  );
}
export default ToyHaulerBar;
