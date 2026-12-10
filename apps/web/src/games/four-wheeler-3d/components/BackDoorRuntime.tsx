"use client";
/**
 * Opens and shuts the backs of trucks and trailers (lib/backDoors.ts).
 *
 * - "back:toggle" (payload: the fleet id) arrives from the E prompt at the
 *   back of a ride and from the HUD buttons (components/ui/BackDoorButtons.tsx).
 *   The same back pressed again inside BACK_GRACE_MS is the same press, so
 *   E plus a tap, or a phone's double tap, flips it once.
 * - The toy hauler's back is its vault: the press becomes its own Open Vault
 *   or Close Vault (lib/toyHauler.ts), so those keep working the same way.
 * - Driving off with a back open shuts it for you, with a kind hint.
 * - Every frame it turns the drawn hinges (models/BackDoorModel.tsx poseBacks).
 */
import { isRemoteCar, pressRemoteCar } from "../lib/remoteCars";
import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import {
  acceptBackPress,
  AUTO_CLOSE_HINT,
  BACK_OPEN_SPEED,
  STOP_FIRST_HINT,
  backsToAutoClose,
  isBackOpen,
  setBack,
  toggleBack,
} from "../lib/backDoors";
import { isToyHauler } from "../lib/toyHauler";
import { useVault } from "../lib/cybertruck";
import { sounds } from "../lib/sounds";
import type { FleetVehicle } from "../lib/adventureTypes";
import { poseBacks } from "./models/BackDoorModel";

/** How fast the ride carrying this back is going: yours when you drive it or tow it, else 0. */
function speedOf(id: string): number {
  const store = useFourWheeler3dStore.getState(),
    a = store.progress.adventure;
  if (store.mode !== "vehicle" || !a.activeVehicleId) return 0;
  const ride = a.fleet[a.activeVehicleId];
  if (!ride || (ride.id !== id && ride.hitch !== id)) return 0;
  return useAdventureSession.getState().playerSnapshot.speed;
}

/** Press the back of one ride or trailer. */
export function pressBack(v: FleetVehicle) {
  const store = useFourWheeler3dStore.getState(),
    session = useAdventureSession.getState();
  const speed = speedOf(v.id);
  if (isToyHauler(v.type)) {
    const open = isBackOpen(v);
    if (!open && Math.abs(speed) > BACK_OPEN_SPEED) return store.setHint(STOP_FIRST_HINT);
    session.requestAction(open ? "toyhauler:close" : "toyhauler:open", JSON.stringify({ id: v.id }));
    return;
  }
  const result = toggleBack(v, speed);
  store.setHint(result.message);
  // A soft clunk as it unlatches, a firmer one as it shuts.
  if (result.ok) sounds.playThud(result.open ? 0.25 : 0.5);
}

export function BackDoorRuntime() {
  const seen = useRef(useAdventureSession.getState().action?.id ?? -1);
  useEffect(() => {
    const handle = () => {
      const action = useAdventureSession.getState().action;
      if (!action || action.id === seen.current || action.name !== "back:toggle") return;
      seen.current = action.id;
      const store = useFourWheeler3dStore.getState();
      if (!store.hasStarted || store.isPaused || !action.payload) return;
      const v = store.progress.adventure.fleet[action.payload];
      // Another player's ride (multiplayer: components/multiplayer/SharedCars.tsx).
      if (!v && isRemoteCar(action.payload) && acceptBackPress(action.payload, performance.now()))
        return pressRemoteCar("back", action.payload, "back");
      if (!v || !acceptBackPress(v.id, performance.now())) return;
      pressBack(v);
    };
    return useAdventureSession.subscribe(handle);
  }, []);

  // The Cybertruck's 📦 Open vault (the cover) lowers its tailgate with it,
  // so the vault opens the same way on every truck.
  useEffect(
    () =>
      useVault.subscribe((s, prev) => {
        if (s.open === prev.open) return;
        const store = useFourWheeler3dStore.getState(),
          a = store.progress.adventure,
          ride = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
        if (store.mode !== "vehicle" || ride?.type !== "cybertruck") return;
        if (s.open && Math.abs(useAdventureSession.getState().playerSnapshot.speed) > BACK_OPEN_SPEED) return;
        setBack(ride.id, s.open);
        sounds.playThud(s.open ? 0.25 : 0.5);
      }),
    [],
  );

  // Driving off with a back open: shut it, once, with a hint.
  const tried = useRef(new Map<string, number>());
  useFrame(() => {
    // Every tailgate and door on screen swings to where it is now.
    poseBacks();
    const store = useFourWheeler3dStore.getState();
    if (!store.hasStarted || store.isPaused || store.mode !== "vehicle") return;
    const open = backsToAutoClose(store.progress.adventure, useAdventureSession.getState().playerSnapshot.speed);
    if (!open.length) return;
    const now = performance.now();
    for (const v of open) {
      if (now - (tried.current.get(v.id) ?? -Infinity) < 1000) continue;
      tried.current.set(v.id, now);
      if (isToyHauler(v.type)) useAdventureSession.getState().requestAction("toyhauler:close", JSON.stringify({ id: v.id }));
      else {
        setBack(v.id, false);
        sounds.playThud(0.5);
      }
      store.setHint(AUTO_CLOSE_HINT);
    }
  });
  return null;
}
