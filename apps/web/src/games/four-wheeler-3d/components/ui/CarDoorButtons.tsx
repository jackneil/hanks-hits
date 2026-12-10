"use client";
/**
 * The car door buttons (lib/carDoors.ts, lib/carSeats.ts).
 *
 * - On foot beside a car: the E prompt (the Use button) says the main thing
 *   for that door ("🚪 Open Door", then "💺 Sit Down"); these add what is
 *   left: "🚪 Close Door" once it is open, and "🚗 Get in" so the quick way
 *   in still takes one tap from beside a door.
 * - Sitting in a car: "👀 Inside view", "💺 Driver seat" when you ride as a
 *   passenger, and "🚗 Car" ("Car controls" with a keyboard), which opens a
 *   small sheet: every door by its seat, the hood (or frunk), the trunk, and
 *   "👋 Invite a rider", "🐶 Dog hop in" and "👋 Riders out".
 * Every press goes through "cardoor:*" or "seat:*" (components/CarDoorRuntime.tsx),
 * which folds a double tap into one press.
 */
import { rideAlong } from "../../lib/rideAlong";
import { remoteCarsNow, withRemoteCars } from "../../lib/remoteCars";
import { useAdventureSession } from "../../lib/adventureSession";
import { useFourWheeler3dStore } from "../../lib/store";
import {
  carDoorSpec,
  doorLabel,
  isLid,
  isPartOpen,
  lidLabel,
  lidPart,
  nearestCarPart,
  parseCarDoorId,
  partOf,
  useCarDoors,
  type CarDoorSpec,
  type CarLid,
} from "../../lib/carDoors";
import { driverSeat, freeSeats, isPassenger, ridersIn, useCarSeats } from "../../lib/carSeats";
import { isFirstPersonPreset } from "../../lib/cameraPresets";
import { HudButton } from "./HudButton";
import { useState } from "react";
import { useTouchScreen } from "../../hooks/useTouchScreen";
import "./carDoors.css";

const press = (name: string, payload?: string) => useAdventureSession.getState().requestAction(name, payload);

/** What a door is called from inside: by the seat it is next to. */
export function doorName(id: string): string {
  return { fl: "Driver door", fr: "Passenger door", rl: "Back left door", rr: "Back right door" }[id] ?? "Door";
}

/**
 * The car controls while you sit inside: every door by its seat, the hood
 * (or frunk) and the trunk, and the riders. A small sheet of big buttons,
 * opened by the one "🚗 Car" button so it never crowds the pedals.
 */
export function CarSheet({ rideId, spec, passenger, stopped, onClose }: { rideId: string; spec: CarDoorSpec; passenger: boolean; stopped: boolean; onClose: () => void }) {
  const seats = useCarSeats((s) => s);
  const dogAlive = useFourWheeler3dStore((s) => s.progress.adventure.dog.alive);
  useCarDoors((s) => s.parts);
  const free = freeSeats(seats, rideId, spec).filter((x) => !x.driver);
  const dogIn = Object.values(seats.riders).some((r) => Object.values(r).includes("dog"));
  const toggle = (part: string) => press("cardoor:toggle", `${rideId}:${part}`);
  return (
    <div className="fw-car-sheet" id="fw-car-sheet" role="group" aria-label="Car controls">
      {spec.doors.map((d) => {
        const open = isPartOpen(rideId, d.id);
        return (
          <HudButton key={d.id} className="fw-car-button" aria-pressed={open} onPress={() => toggle(d.id)}>
            {`\u{1F6AA} ${open ? "Close" : "Open"} ${doorName(d.id)}`}
          </HudButton>
        );
      })}
      {([spec.hood, spec.trunk].filter(Boolean) as CarLid[]).map((lid) => {
        const open = isPartOpen(rideId, lidPart(lid));
        return (
          <HudButton key={lid.kind} className="fw-car-button" aria-pressed={open} onPress={() => toggle(lidPart(lid))}>
            {lidLabel(lid.kind, open)}
          </HudButton>
        );
      })}
      {!passenger && stopped && free.length > 0 && (
        <HudButton className="fw-car-button" onPress={() => press("seat:invite")}>
          {"\u{1F44B} Invite a rider"}
        </HudButton>
      )}
      {!passenger && stopped && free.length > 0 && dogAlive && !dogIn && (
        <HudButton className="fw-car-button" onPress={() => press("seat:dog")}>
          {"\u{1F436} Dog hop in"}
        </HudButton>
      )}
      {stopped && ridersIn(seats, rideId) > 0 && (
        <HudButton className="fw-car-button" onPress={() => press("seat:out")}>
          {"\u{1F44B} Riders out"}
        </HudButton>
      )}
      <HudButton className="fw-car-button fw-car-sheet-close" aria-label="Close car controls" onPress={onClose}>
        {"\u2716"}
      </HudButton>
    </div>
  );
}

export function CarDoorButtons() {
  // The car controls are open for one sitting: getting out (or into another
  // seat) folds them away, so they start shut next time.
  const [sheetFor, setSheetFor] = useState<object | null>(null);
  const touch = useTouchScreen();
  const adventure = useFourWheeler3dStore((s) => s.progress.adventure);
  const mode = useFourWheeler3dStore((s) => s.mode);
  const helmet = useFourWheeler3dStore((s) => s.progress.settings.helmetCam);
  const preset = useAdventureSession((s) => s.cameraPreset);
  const panel = useAdventureSession((s) => s.panel);
  const scope = useAdventureSession((s) => s.scope);
  const interactionId = useAdventureSession((s) => s.interaction?.id ?? null);
  // Rounded so this only re-renders when you move half a meter or so, or stop and go.
  const px = useAdventureSession((s) => (mode === "foot" ? Math.round(s.playerSnapshot.x * 2) / 2 : 0));
  const pz = useAdventureSession((s) => (mode === "foot" ? Math.round(s.playerSnapshot.z * 2) / 2 : 0));
  const stopped = useAdventureSession((s) => Math.abs(s.playerSnapshot.speed) < 1.5);
  // Other players' rides and riding along live outside React (lib/remoteCars.ts,
  // lib/rideAlong.ts). While either is in play, redraw with every player
  // snapshot, as the HUD around these buttons used to make them do.
  useAdventureSession((s) =>
    rideAlong.active || Object.keys(remoteCarsNow()).length ? s.playerSnapshot : null,
  );

  useCarDoors((s) => s.parts);
  const seats = useCarSeats((s) => s);
  const sheet = sheetFor !== null && sheetFor === seats.player;
  const setSheet = (on: boolean) => setSheetFor(on ? seats.player : null);
  if (panel || scope) return null;

  if (mode === "vehicle") {
    const ride = adventure.activeVehicleId ? adventure.fleet[adventure.activeVehicleId] : undefined;
    const spec = ride && carDoorSpec(ride.type);
    if (!ride || !spec) return null;
    const inside = helmet || isFirstPersonPreset(preset);
    const passenger = isPassenger(ride.type, ride.id, seats);
    return (
      <>
        <HudButton className="fw-car-button" aria-pressed={inside} onPress={() => press("seat:inside")}>
          {inside ? "\u{1F3A5} Outside view" : "\u{1F440} Inside view"}
        </HudButton>
        {passenger && (
          <HudButton className="fw-car-button" onPress={() => press("seat:driver")}>
            {"\u{1F4BA} Driver seat"}
          </HudButton>
        )}
        <HudButton className="fw-car-button" aria-expanded={sheet} aria-controls="fw-car-sheet" onPress={() => setSheet(!sheet)}>
          {touch ? "\u{1F697} Car" : "\u{1F697} Car controls"}
        </HudButton>
        {sheet && <CarSheet rideId={ride.id} spec={spec} passenger={passenger} stopped={stopped} onClose={() => setSheet(false)} />}
      </>
    );
  }
  if (mode !== "foot") return null;
  // Riding along in a friend's ride: its seat buttons instead (components/multiplayer).
  if (rideAlong.active) return null;
  // Other players' rides too (multiplayer: lib/remoteCars.ts).
  const near = nearestCarPart(withRemoteCars(adventure), { x: px, z: pz });
  if (!near) return null;
  const thing = partOf(near.spec, near.part);
  if (!thing) return null;
  const open = isPartOpen(near.v.id, near.part);
  const payload = `${near.v.id}:${near.part}`;
  const held = interactionId ? parseCarDoorId(interactionId) : null;
  const heldHere = held?.fleetId === near.v.id && held.part === near.part;
  const toggle = (
    <HudButton key="toggle" className="fw-car-button" aria-pressed={open} onPress={() => press("cardoor:toggle", payload)}>
      {isLid(thing) ? lidLabel(thing.kind, open) : doorLabel(open)}
    </HudButton>
  );
  return (
    <>
      {/* The Use button already says Open Door; once it says Sit Down, Close Door is here. */}
      {(!heldHere || held?.what === "sit") && toggle}
      {/* The quick way in, from right beside a door. */}
      {heldHere && !isLid(thing) && (
        <HudButton className="fw-car-button" onPress={() => press("cardoor:sit", `${near.v.id}:${driverSeat(near.spec).door ?? "fl"}`)}>
          {"\u{1F697} Get in"}
        </HudButton>
      )}
    </>
  );
}
export default CarDoorButtons;
