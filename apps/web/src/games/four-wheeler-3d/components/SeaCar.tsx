"use client";
/**
 * King of the Sea and the sea Roadsters in the world (lib/seaCar.ts):
 * the 🚤 Turn into boat / 🚗 Turn into car / 🫧 Turn into submarine /
 * ⬆️ Surface buttons, the hold-to-dive Up and Down buttons (keys Q and Z),
 * the depth gauge, and the switch between driving (Vehicle.tsx) and sailing
 * (Transport.tsx, store mode "boat"). Hank picks when it changes: nothing
 * happens until he taps.
 */
import { unhitchForMode } from "../lib/activities";
import { useEffect } from "react";
import { keyBelongsToTarget } from "@/shared/lib/keyboardTarget";
import { useAdventureSession } from "../lib/adventureSession";
import type { AdventurePosition } from "../lib/adventureTypes";
import { useFourWheeler3dStore } from "../lib/store";
import { heightAt } from "../lib/terrain";
import { sounds } from "../lib/sounds";
import { parkedPose, tuningFor } from "../lib/vehicles";
import { waterDepthAt } from "../lib/water";
import { isRoadster } from "../lib/teslaRoadster";
import {
  feetDeep,
  seaAbility,
  seaButtons,
  seaHandoff,
  seaTap,
  SUB_TOP,
  useSea,
  type SeaButton,
  type SeaMode,
} from "../lib/seaCar";
import { startRoadsterFlight } from "./RoadsterFlight";

function activeRide() {
  const store = useFourWheeler3dStore.getState();
  const a = store.progress.adventure;
  const v = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
  return { store, v };
}

/** The sea mode of the ride you're in ("car" unless it changed). */
export function currentSeaMode(rideId: string | null | undefined): SeaMode {
  const s = useSea.getState();
  return rideId && s.rideId === rideId ? s.mode : "car";
}

/** Hand the ride to the other controller (car ↔ boat), like the Roadster's Fly. */
function switchRide(to: "vehicle" | "boat", position: AdventurePosition, heading: number) {
  const { store, v } = activeRide();
  if (!v) return;
  const dropTrailer = unhitchForMode(v, to);
  store.updateProgress((prev) => ({
    ...prev,
    adventure: {
      ...prev.adventure,
      rider: { ...prev.adventure.rider, mode: to, position, heading },
      fleet: { ...prev.adventure.fleet, [v.id]: { ...prev.adventure.fleet[v.id], position, heading, parked: false, ...(dropTrailer ? { hitch: null } : {}) } },
    },
  }));
  store.setMode(to);
  // A trailer can't follow into the sky or the sea (lib/activities.ts unhitchForMode).
  if (dropTrailer) store.setHint(dropTrailer.hint);
  useAdventureSession.getState().relocate(position, heading);
}

function whoosh(seconds: number) {
  sounds.setEnabled(useFourWheeler3dStore.getState().progress.settings.soundEnabled);
  sounds.playWhoosh(seconds);
}

/** Change to a new sea mode right where the ride is. */
function goSea(to: SeaMode) {
  const { v } = activeRide();
  if (!v) return;
  const from = currentSeaMode(v.id);
  const p = useAdventureSession.getState().playerSnapshot;
  const now = performance.now();
  useSea.setState({ rideId: v.id, mode: to, from, since: now, depth: to === "sub" ? SUB_TOP : 0, dive: 0 });
  whoosh(to === "sub" ? 1.4 : 1);
  if (from === "car" && to !== "car") switchRide("boat", { x: p.x, y: 0, z: p.z }, p.heading);
  if (to === "car" && from !== "car") {
    seaHandoff.until = now + 1000;
    const ground = heightAt(p.x, p.z);
    switchRide("vehicle", { x: p.x, y: Math.max(ground, -1) + parkedPose(tuningFor(v.type)).chassisY + 0.25, z: p.z }, p.heading);
  }
}

/** A tap on one of the sea buttons. */
export function seaPress(tap: SeaButton) {
  const { store, v } = activeRide();
  if (!v) return;
  const mode = currentSeaMode(v.id);
  const p = useAdventureSession.getState().playerSnapshot;
  const next = seaTap(mode, tap, seaAbility(v.type, v.parts), waterDepthAt(p.x, p.z));
  if (next.hint) store.setHint(next.hint);
  if (next.mode !== mode) goSea(next.mode);
}

/** Driven up the beach (or too shallow to dive): change by itself. */
export function seaAutoChange(to: SeaMode) {
  const { store, v } = activeRide();
  if (!v || currentSeaMode(v.id) === to) return;
  store.setHint(to === "car" ? "\u{1F697} Land ho! Wheels down, back to a car." : "⬆️ Too shallow to dive. Back up to the surface!");
  goSea(to);
}

/** The Boat/Sub Roadster takes off right off the water. */
function seaFly() {
  const { v } = activeRide();
  if (!v || !isRoadster(v.type)) return;
  goSea("car");
  startRoadsterFlight();
}

/** Forget the sea mode (getting off, or a new ride). */
export function resetSea() {
  useSea.setState({ rideId: null, mode: "car", from: "car", since: 0, depth: 0, dive: 0, water: 0 });
}

const LABELS: Record<SeaButton, string> = {
  boat: "\u{1F6A4} Turn into boat",
  car: "\u{1F697} Turn into car",
  sub: "\u{1FAE7} Turn into submarine",
  surface: "⬆️ Surface",
};

/** The sea buttons in the HUD's action row. */
export function SeaButtons() {
  const mode = useFourWheeler3dStore((s) => s.mode);
  const ride = useFourWheeler3dStore((s) => {
    const a = s.progress.adventure;
    return a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
  });
  const seaMode = useSea((s) => (ride && s.rideId === ride.id ? s.mode : "car"));
  // Rounded so the buttons only redraw when they would change.
  const water = useSea((s) => Math.round(s.water * 10) / 10);
  const feet = useSea((s) => feetDeep(s.depth));
  const ability = seaAbility(ride?.type, ride?.parts);
  const sub = seaMode === "sub";
  useEffect(() => {
    if (!sub) return;
    const keys: Record<string, number> = { KeyQ: -1, KeyZ: 1 };
    const down = (e: KeyboardEvent) => {
      if (!(e.code in keys) || keyBelongsToTarget(e) || e.target instanceof HTMLInputElement) return;
      e.preventDefault();
      useSea.setState({ dive: keys[e.code] });
    };
    const up = (e: KeyboardEvent) => {
      if (e.code in keys) useSea.setState({ dive: 0 });
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      // No dive reset here: the HUD can redraw this mid-dive (a held key
      // doesn't repeat). Changing mode resets it (goSea).
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [sub]);
  if (!ride || !ability.boat || !["vehicle", "boat"].includes(mode)) return null;
  const buttons = seaButtons(seaMode, ability, water);
  const hold = (dive: number) => ({
    onPointerDown: () => useSea.setState({ dive }),
    onPointerUp: () => useSea.setState({ dive: 0 }),
    onPointerLeave: () => useSea.setState({ dive: 0 }),
    onPointerCancel: () => useSea.setState({ dive: 0 }),
  });
  return (
    <>
      {buttons.map((b) => (
        <button key={b} type="button" className="fw-sea-button" onClick={() => seaPress(b)}>
          {LABELS[b]}
        </button>
      ))}
      {sub && (
        <>
          <button type="button" className="fw-sea-button" aria-label="Rise up" {...hold(-1)}>
            <kbd>Q</kbd>⬆️ Up
          </button>
          <button type="button" className="fw-sea-button" aria-label="Dive down" {...hold(1)}>
            <kbd>Z</kbd>⬇️ Down
          </button>
          <span className="fw-sea-depth" role="status">
            {"\u{1FAE7}"} {feet} ft deep
          </span>
        </>
      )}
      {seaMode === "boat" && isRoadster(ride.type) && (
        <button type="button" className="fw-sea-button" onClick={seaFly}>
          ✈️ Fly
        </button>
      )}
    </>
  );
}
