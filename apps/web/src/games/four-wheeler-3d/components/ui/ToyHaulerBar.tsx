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
  // Rounded so the bar only re-renders when you move half a meter or so.
  const px = useAdventureSession((s) => Math.round(s.playerSnapshot.x * 2) / 2);
  const py = useAdventureSession((s) => Math.round(s.playerSnapshot.y * 2) / 2);
  const pz = useAdventureSession((s) => Math.round(s.playerSnapshot.z * 2) / 2);
  const vault = useToyHaulerVault((s) => s.vault);
  if (panel || scope || (mode !== "foot" && mode !== "vehicle")) return null;
  const near = nearestHauler(adventure, { x: px, y: py, z: pz }, mode);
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
