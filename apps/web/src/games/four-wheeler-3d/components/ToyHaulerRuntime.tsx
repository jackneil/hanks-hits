"use client";
/**
 * The toy hauler's buttons and the drive-in check (lib/toyHauler.ts).
 *
 * - "📦 Open Vault", "⬇️ Put the rest of the way down", "⬆️ Close Vault",
 *   "🚗 Drive out" and "📤 Unload" arrive as session actions (the E prompt
 *   and the bar by the back of the trailer, components/ui/ToyHaulerBar.tsx).
 * - With the ramp down, a ride driven all the way into the garage parks in
 *   the next free slot and you hop out behind the trailer. An army ground
 *   ride (the Humvee) cannot climb the ramp, so pulling up square to the
 *   lowered ramp parks it, and it drives out from behind the ramp.
 * - While you drive in, the camera stays under the garage roof.
 */
import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { heightAt } from "../lib/terrain";
import type { AdventureProgress, FleetVehicle } from "../lib/adventureTypes";
import {
  atRampFoot,
  byTheVault,
  FLOOR_Y,
  inGarage,
  isToyHauler,
  loadToyHauler,
  onRampOrDoorway,
  parkedInside,
  isToyHaulerCommand,
  pressVault,
  rampFoot,
  TOY_HAULER,
  toyHaulerCamera,
  unloadToyHauler,
  useToyHaulerVault,
  VAULT_LABELS,
  vaultActions,
  vaultOf,
  worldToHauler,
  type HaulerPose,
  cargoSlots,
  cantLoad,
  rideSize,
  type VaultAction,
} from "../lib/toyHauler";
import { rideLabel } from "../lib/rideNames";
import { isArmyGround } from "../lib/armyCatalog";
import { trailerTransforms } from "../lib/activitiesSession";
import { haulerPoses } from "./ToyHaulerModel";
import { boardVehicle } from "./AdventureRuntime";

/** The last toy hauler button pressed (to fold a double tap into one). */
const lastPress = { key: "", at: 0 };
/** Rides being driven out: not parked again until they are off the ramp. */
const leaving = new Set<string>();

/** Where a toy hauler is: as drawn this frame, else where it was saved. */
export function haulerPose(v: FleetVehicle): HaulerPose {
  const drawn = haulerPoses.get(v.id);
  if (drawn) return drawn;
  const live = trailerTransforms.get(v.id);
  const p = live?.position ?? v.position;
  return { x: p.x, y: heightAt(p.x, p.z) - TOY_HAULER.ground, z: p.z, heading: live?.heading ?? v.heading };
}

const local = { x: 0, y: 0, z: 0 };
/** The toy hauler you are at the back of (or in), and where you are in its frame. */
export function nearestHauler(a: AdventureProgress, p: { x: number; y: number; z: number }, mode: string) {
  let best: { v: FleetVehicle; d: number; inside: boolean } | null = null;
  for (const v of Object.values(a.fleet)) {
    if (!isToyHauler(v.type) || Object.values(a.fleet).some((o) => o.cargo.includes(v.id))) continue;
    const pose = haulerPose(v);
    if (Math.hypot(p.x - pose.x, p.z - pose.z) > 30) continue;
    worldToHauler(pose, p.x, p.y, p.z, local);
    const inside = inGarage(local);
    if (!inside && !byTheVault(local, mode)) continue;
    const d = Math.hypot(local.x, local.z - (-TOY_HAULER.length / 2));
    if (!best || d < best.d) best = { v, d, inside };
  }
  return best;
}

/** The E prompt at the back of a toy hauler: the next vault step. */
export function toyHaulerInteraction(a: AdventureProgress, p: { x: number; y: number; z: number }, mode: string) {
  if (mode !== "foot" && mode !== "vehicle") return null;
  const near = nearestHauler(a, p, mode);
  // Driving inside the garage: no prompt (just park).
  if (!near || (near.inside && mode === "vehicle")) return null;
  // On foot beside a parked ride with the ramp down: its usual "Get in".
  if (mode === "foot" && vaultOf(near.v.id) === "ramp") {
    worldToHauler(haulerPose(near.v), p.x, p.y, p.z, local);
    const rides = near.v.cargo.map((id) => a.fleet[id]).filter((r): r is FleetVehicle => !!r);
    const slots = cargoSlots(rides.map((r) => r.type));
    for (let i = 0; i < rides.length; i++) {
      const ride = rides[i];
      const half = rideSize(ride.type).length / 2 + 1.6;
      if (Math.abs(local.z - slots[i]) < half && Math.abs(local.x) < TOY_HAULER.halfWidth + 1)
        return {
          id: `toyhauler:driveout:${near.v.id}:${ride.id}`,
          label: `🚗 Get in ${rideLabel(ride.type)}`,
          icon: "↗",
          kind: "toyhauler" as const,
          distance: 0.5,
          ready: true,
        };
    }
  }
  const action: VaultAction = vaultActions(vaultOf(near.v.id))[0];
  return {
    id: `toyhauler:${action}:${near.v.id}`,
    label: VAULT_LABELS[action],
    icon: action === "open" ? "📦" : action === "down" ? "⬇️" : "⬆️",
    kind: "toyhauler" as const,
    distance: Math.min(near.d, 3),
    ready: true,
  };
}

/** A ride (not loaded) sitting in the doorway, on the ramp, or in the garage. */
function rampBusy(a: AdventureProgress, hauler: FleetVehicle, pose: HaulerPose): boolean {
  const s = useAdventureSession.getState(),
    store = useFourWheeler3dStore.getState();
  const loaded = new Set(Object.values(a.fleet).flatMap((v) => v.cargo));
  for (const v of Object.values(a.fleet)) {
    if (v.id === hauler.id || loaded.has(v.id) || isToyHauler(v.type)) continue;
    const at = v.id === a.activeVehicleId && store.mode === "vehicle" ? s.playerSnapshot : (trailerTransforms.get(v.id)?.position ?? v.position);
    worldToHauler(pose, at.x, at.y ?? pose.y, at.z, local);
    if (onRampOrDoorway(local) || inGarage({ x: local.x, y: TOY_HAULER.ground + TOY_HAULER.floor + 0.5, z: local.z })) return true;
  }
  return false;
}

export function ToyHaulerRuntime() {
  const seen = useRef(useAdventureSession.getState().action?.id ?? -1);
  useEffect(() => {
    const handle = () => {
      const session = useAdventureSession.getState(),
        action = session.action;
      if (!action || action.id === seen.current || !action.name.startsWith("toyhauler:")) return;
      seen.current = action.id;
      const store = useFourWheeler3dStore.getState();
      if (!store.hasStarted || store.isPaused) return;
      let payload: { id?: string; ride?: string } = {};
      try {
        payload = JSON.parse(action.payload ?? "{}");
      } catch {
        return;
      }
      const a = store.progress.adventure,
        hauler = payload.id ? a.fleet[payload.id] : undefined;
      if (!hauler || !isToyHauler(hauler.type)) return;
      const pose = haulerPose(hauler),
        command = action.name.slice(10),
        state = vaultOf(hauler.id);
      if (!isToyHaulerCommand(command)) return;
      // A phone tap can arrive twice: the same button again right away is one press.
      const now = performance.now();
      if (lastPress.key === `${command}:${hauler.id}` && now - lastPress.at < 600) return;
      lastPress.key = `${command}:${hauler.id}`;
      lastPress.at = now;
      if (command === "open" || command === "down" || command === "close") {
        const result = pressVault(state, command, command === "close" && rampBusy(a, hauler, pose));
        if ("error" in result) return store.setHint(result.error);
        if (result.state === state) return;
        useToyHaulerVault.getState().set(hauler.id, result.state);
        if (result.message) store.setHint(result.message);
        // Shutting the vault with you inside or on the patio: you step off first.
        if (result.state === "closed" && store.mode === "foot") {
          const me = session.playerSnapshot;
          worldToHauler(pose, me.x, me.y, me.z, local);
          if (inGarage(local) || onRampOrDoorway(local)) {
            const foot = rampFoot(pose);
            session.relocate({ x: foot.x, y: heightAt(foot.x, foot.z) + 0.1, z: foot.z }, pose.heading);
          }
        }
        return;
      }
      if (!payload.ride) return;
      if (state !== "ramp") return store.setHint("Put the ramp the rest of the way down first!");
      if (command === "unload") {
        const r = unloadToyHauler(a, hauler.id, payload.ride, pose, "ramp");
        if (r.ok) store.updateProgress((p) => ({ ...p, adventure: r.adventure }));
        store.setHint(r.message);
        return;
      }
      if (command === "driveout") {
        if (store.mode !== "foot") return store.setHint("Hop off first, then pick a ride to drive out.");
        // An army ride cannot drive down the ramp (it drives on the ground
        // only), so it is set down behind the ramp, ready to drive off.
        const r = unloadToyHauler(a, hauler.id, payload.ride, pose, isArmyGround(a.fleet[payload.ride]?.type ?? "") ? "ramp" : "slot");
        if (!r.ok) return store.setHint(r.message);
        store.updateProgress((p) => ({ ...p, adventure: r.adventure }));
        leaving.add(payload.ride);
        const ride = r.adventure.fleet[payload.ride];
        session.relocate({ ...ride.position }, ride.heading);
        boardVehicle(payload.ride);
        store.setHint(r.message);
      }
    };
    return useAdventureSession.subscribe(handle);
  }, []);

  // The drive-in check and the garage camera, every frame (no garbage).
  const nag = useRef({ at: 0, text: "" });
  const here = useRef({ x: 0, y: 0, z: 0 });
  useFrame(() => {
    const store = useFourWheeler3dStore.getState();
    toyHaulerCamera.pose = null;
    if (!store.hasStarted || store.isPaused) return;
    // On foot in the garage (or on the patio): the camera stays under the roof too.
    if (store.mode === "foot") {
      const me = useAdventureSession.getState().playerSnapshot;
      for (const id in store.progress.adventure.fleet) {
        const pose = haulerPoses.get(id);
        if (!pose || Math.abs(me.x - pose.x) > 20 || Math.abs(me.z - pose.z) > 20) continue;
        const at = worldToHauler(pose, me.x, me.y, me.z, here.current);
        if (inGarage(at) || (onRampOrDoorway(at) && at.y > FLOOR_Y - 0.3)) toyHaulerCamera.pose = pose;
      }
      return;
    }
    if (store.mode !== "vehicle") return;
    const a = store.progress.adventure,
      rideId = a.activeVehicleId,
      ride = rideId ? a.fleet[rideId] : undefined;
    if (!ride || isToyHauler(ride.type)) return;
    const s = useAdventureSession.getState(),
      me = s.playerSnapshot;
    for (const id in a.fleet) {
      const hauler = a.fleet[id];
      if (!isToyHauler(hauler.type) || hauler.id === ride.hitch) continue;
      const pose = haulerPoses.get(id);
      if (!pose || Math.abs(me.x - pose.x) > 20 || Math.abs(me.z - pose.z) > 20) continue;
      const at = worldToHauler(pose, me.x, me.y, me.z, here.current);
      const inside = inGarage(at),
        ramp = onRampOrDoorway(at),
        // Army ground rides cannot climb the ramp: pulling up to it is driving in.
        atRamp = isArmyGround(ride.type) && vaultOf(id) === "ramp" && atRampFoot(at, rideSize(ride.type).length / 2, me.heading - pose.heading, me.speed);
      if (inside || ramp) toyHaulerCamera.pose = pose;
      // Driving out: free to park again once it is off the ramp.
      if (leaving.has(ride.id)) {
        if (!inside && !ramp && !atRamp) leaving.delete(ride.id);
        continue;
      }
      if (vaultOf(id) !== "ramp" || !(inside || ramp || atRamp)) continue;
      const text = cantLoad(a, hauler, ride.type);
      if (text) {
        const now = performance.now();
        if (nag.current.text !== text || now - nag.current.at > 4000) {
          nag.current = { at: now, text };
          store.setHint(text);
        }
        continue;
      }
      // rideSize: army rides (the Humvee) have their own size, no driving tuning.
      if (!atRamp && !parkedInside(at, rideSize(ride.type).length / 2, me.speed)) continue;
      const r = loadToyHauler(a, id, ride.id);
      store.setHint(r.message);
      if (!r.ok) continue;
      store.updateProgress((p) => ({ ...p, adventure: r.adventure }));
      store.setMode("foot");
      const foot = rampFoot(pose);
      s.relocate({ x: foot.x, y: heightAt(foot.x, foot.z) + 0.1, z: foot.z }, pose.heading);
      toyHaulerCamera.pose = null;
      return;
    }
  });
  return null;
}
export default ToyHaulerRuntime;
