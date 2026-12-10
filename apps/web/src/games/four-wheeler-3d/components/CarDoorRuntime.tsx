"use client";
/**
 * Runs the car doors, trunks, seats and riders (lib/carDoors.ts,
 * lib/carSeats.ts).
 *
 * - "cardoor:toggle" (payload "<fleet id>:<part>") opens or shuts one door,
 *   trunk or frunk; "cardoor:sit" sits you down behind an open door. They
 *   come from the E prompt beside a door and from the HUD buttons
 *   (components/ui/CarDoorButtons.tsx). The same door pressed again inside
 *   DOOR_GRACE_MS is the same press, so E plus a tap flips it once.
 * - "seat:invite", "seat:dog", "seat:out", "seat:driver", "seat:inside":
 *   invite a friend, let the dog hop in, everybody out, slide over to the
 *   wheel, and the inside view.
 * - Getting in the quick way ("Get in") sits you in the driver's seat;
 *   getting out stands you up.
 * - Opening a door on the move is refused ("Stop first!"), and driving off
 *   with a door, hood or trunk open shuts it for you, with a kind hint.
 * - Every frame it turns the drawn hinges (models/CarDoorModel.tsx).
 * - In the inside view, a drag on the screen (one finger on a phone) turns
 *   your head round the cabin.
 */
import { isRemoteCar, pressRemoteCar } from "../lib/remoteCars";
import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import {
  acceptDoorPress,
  anyPartOpen,
  carDoorSpec,
  DOOR_CLOSE_SPEED,
  DOORS_AUTO_CLOSE_HINT,
  partOf,
  setPart,
  shutAll,
  toggleCarPart,
  useCarDoors,
  isLid,
  isPartOpen,
  type CarDoor,
} from "../lib/carDoors";
import {
  driverSeat,
  dragLook,
  insideLook,
  inviteRider,
  resetLook,
  ridersOut,
  RIDERS,
  seatTaken,
  sitPlayer,
  snapBack,
  standPlayer,
  useCarSeats,
} from "../lib/carSeats";
import { isFirstPersonPreset } from "../lib/cameraPresets";
import { sounds } from "../lib/sounds";
import { rideLabel } from "../lib/rideNames";
import { boardVehicle } from "./AdventureRuntime";
import { setFirstPerson } from "./ui/CameraControls";
import { poseCarParts } from "./models/CarDoorModel";

/** How fast your own ride is going when it is this one, else 0. */
function speedOf(id: string): number {
  const store = useFourWheeler3dStore.getState();
  if (store.mode !== "vehicle" || store.progress.adventure.activeVehicleId !== id) return 0;
  return useAdventureSession.getState().playerSnapshot.speed;
}

/** Your ride, when it is a car with doors and you are in it. */
export function seatedRide() {
  const store = useFourWheeler3dStore.getState(),
    a = store.progress.adventure;
  if (store.mode !== "vehicle" || !a.activeVehicleId) return null;
  const v = a.fleet[a.activeVehicleId];
  const spec = v && carDoorSpec(v.type);
  return v && spec ? { v, spec } : null;
}

/** True while the inside view is on and you sit in a car with doors. */
export function insideViewOn(): boolean {
  const store = useFourWheeler3dStore.getState();
  return !!seatedRide() && (store.progress.settings.helmetCam || isFirstPersonPreset(useAdventureSession.getState().cameraPreset));
}

function sitDown(fleetId: string, part: string) {
  const store = useFourWheeler3dStore.getState();
  const v = store.progress.adventure.fleet[fleetId];
  const spec = v && carDoorSpec(v.type);
  const door = spec && (partOf(spec, part) as CarDoor | null);
  if (!v || !spec || !door || isLid(door)) return;
  if (seatTaken(useCarSeats.getState(), v.id, door.seat)) {
    store.setHint("Somebody is already sitting there! Try another door.");
    return;
  }
  sitPlayer(v.id, door.seat);
  boardVehicle(v.id);
  if (useFourWheeler3dStore.getState().progress.adventure.activeVehicleId !== v.id) {
    standPlayer();
    return;
  }
  // In you go, and the door shuts behind you like in real life.
  setPart(v.id, door.id, false);
  sounds.playThud(0.45);
  const seat = spec.seats.find((s) => s.id === door.seat)!;
  store.setHint(
    seat.driver
      ? `\u{1F4BA} You're in the driver's seat of the ${rideLabel(v.type)}! Tap \u{1F440} Inside view to look around.`
      : `\u{1F4BA} You're riding in the ${seat.row === "back" ? "back" : "front"} seat! Tap \u{1F4BA} Driver seat to drive.`,
  );
}

export function CarDoorRuntime() {
  const canvas = useThree((s) => s.gl.domElement);
  const scene = useThree((s) => s.scene);
  const seen = useRef(useAdventureSession.getState().action?.id ?? -1);

  useEffect(() => {
    const handle = () => {
      const action = useAdventureSession.getState().action;
      if (!action || action.id === seen.current) return;
      const name = action.name;
      if (!name.startsWith("cardoor:") && !name.startsWith("seat:")) return;
      seen.current = action.id;
      const store = useFourWheeler3dStore.getState();
      if (!store.hasStarted || store.isPaused) return;
      if (name === "cardoor:toggle" || name === "cardoor:sit") {
        const payload = action.payload ?? "";
        const cut = payload.lastIndexOf(":");
        const fleetId = payload.slice(0, cut),
          part = payload.slice(cut + 1);
        const v = store.progress.adventure.fleet[fleetId];
        // Another player's ride (multiplayer): their doors, their seats (components/multiplayer/SharedCars.tsx).
        if (!v && isRemoteCar(fleetId) && cut > 0 && acceptDoorPress(`${name}|${payload}`, performance.now()))
          return pressRemoteCar(name === "cardoor:sit" ? "sit" : "toggle", fleetId, part);
        if (!v || cut < 1 || !acceptDoorPress(`${name}|${payload}`, performance.now())) return;
        if (name === "cardoor:sit") return sitDown(fleetId, part);
        const result = toggleCarPart(v, part, speedOf(v.id));
        store.setHint(result.message);
        if (result.ok) sounds.playThud(result.open ? 0.25 : 0.5);
        return;
      }
      const ride = seatedRide();
      if (!ride) return;
      if (!acceptDoorPress(name, performance.now())) return;
      const { v, spec } = ride;
      if (name === "seat:inside") {
        const on = !insideViewOn();
        resetLook();
        setFirstPerson(on);
        store.setHint(on ? "\u{1F440} Inside view! Drag the screen to look around the car." : "\u{1F3A5} Outside view.");
        return;
      }
      if (name === "seat:driver") {
        const seat = driverSeat(spec);
        if (seatTaken(useCarSeats.getState(), v.id, seat.id) && useCarSeats.getState().player?.seat !== seat.id) {
          store.setHint("Somebody is in the driver's seat!");
          return;
        }
        sitPlayer(v.id, seat.id);
        store.setHint("\u{1F4BA} You slid over to the driver's seat. Let's drive!");
        return;
      }
      if (Math.abs(useAdventureSession.getState().playerSnapshot.speed) > 1.5) {
        store.setHint("Stop first, then let riders in or out! \u{1F6D1}");
        return;
      }
      if (name === "seat:invite" || name === "seat:dog") {
        if (name === "seat:dog" && !store.progress.adventure.dog.alive) return;
        const r = inviteRider(v.id, v.type, name === "seat:dog" ? "dog" : "friend");
        store.setHint(r.message);
        if (r.ok) sounds.playThud(0.3);
        return;
      }
      if (name === "seat:out") {
        const before = useCarSeats.getState().riders[v.id] ?? {};
        const n = ridersOut(v.id);
        if (n) {
          const names = Object.values(before).map((k) => RIDERS[k].name);
          store.setHint(`\u{1F44B} ${names.length === 1 ? names[0] : "Everybody"} hopped out. Bye! See you next ride!`);
        }
      }
    };
    return useAdventureSession.subscribe(handle);
  }, []);

  // The inside view: drag anywhere on the game (not a button) to look round the cabin.
  useEffect(() => {
    let pointer: number | null = null,
      lastX = 0,
      lastY = 0;
    const down = (e: PointerEvent) => {
      if (pointer !== null || !insideViewOn() || useAdventureSession.getState().panel) return;
      pointer = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      insideLook.idle = 0;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      if (!insideViewOn()) {
        pointer = null;
        return;
      }
      const rect = canvas.getBoundingClientRect();
      dragLook(insideLook, e.clientX - lastX, e.clientY - lastY, rect.width, rect.height);
      insideLook.idle = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId === pointer) pointer = null;
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
    };
  }, [canvas]);

  // A development handle for browser checks (never in a production build).
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as Window & { __fw3dDoors?: unknown };
    w.__fw3dDoors = { store: useFourWheeler3dStore, session: useAdventureSession, doors: useCarDoors, seats: useCarSeats, setPart, inviteRider, look: insideLook, scene, engine: () => sounds.isEngineRunning() };
    return () => {
      delete w.__fw3dDoors;
    };
  }, [scene]);

  const tried = useRef(0);
  const lastMode = useRef("");
  useFrame((_, dt) => {
    // Every door, trunk and frunk on screen swings to where it is now.
    poseCarParts();
    const store = useFourWheeler3dStore.getState(),
      a = store.progress.adventure;
    const seats = useCarSeats.getState();
    const ride = seatedRide();
    // You sit wherever you got in; out of the ride you are standing again.
    if (!ride) {
      if (seats.player) standPlayer();
    } else if (seats.player?.rideId !== ride.v.id) {
      // In the quick way ("Get in"): the driver's seat, and its door shuts behind you.
      const seat = driverSeat(ride.spec);
      sitPlayer(ride.v.id, seat.id);
      if (seat.door && isPartOpen(ride.v.id, seat.door)) setPart(ride.v.id, seat.door, false);
    }
    if (lastMode.current !== store.mode) {
      lastMode.current = store.mode;
      resetLook();
    }
    if (!ride || !store.hasStarted || store.isPaused) return;
    const speed = useAdventureSession.getState().playerSnapshot.speed;
    snapBack(insideLook, Math.min(dt, 0.1), Math.abs(speed) > 3);
    // Driving off with a door open: shut it, once, with a hint.
    if (Math.abs(speed) <= DOOR_CLOSE_SPEED || !anyPartOpen(a.activeVehicleId ?? undefined)) return;
    const now = performance.now();
    if (now - tried.current < 1000) return;
    tried.current = now;
    if (shutAll(ride.v.id)) {
      sounds.playThud(0.5);
      store.setHint(DOORS_AUTO_CLOSE_HINT);
    }
  });
  return null;
}
