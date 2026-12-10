"use client";

/**
 * Shared cars in multiplayer: get in each other's rides, open each other's
 * doors and trunks, ride along, and drive a friend's car.
 *
 * Hank: "He should be able to get in each other's car, open the trunk and
 * stuff, and do all the stuff that they can do with the car." And: "You
 * should also be able to drive the car, even if you do not own the car."
 *
 * - The server (multiplayer/server/hub.ts) keeps who sits in which seat and
 *   which doors are open, and checks every change. This runs your side.
 * - At another player's ride you get the same prompts as at your own (Open
 *   Door, Open Trunk, Open Hood, Open the back, Sit Down) through
 *   lib/remoteCars.ts. Doors open for everyone.
 * - Sitting in a seat of a ride somebody else drives (or one parked), you
 *   ride along: lib/rideAlong.ts keeps you in the seat, and you are drawn
 *   sitting there for everyone (lib/seatedPlayers.ts).
 * - The driver's seat: whoever sits there drives. A friend's ride you drive
 *   joins your fleet as `mp-<owner>-<key>` while you drive it (it is never
 *   yours: no selling, paint, upgrades, storing or fuel), and leaves it when
 *   you get out. The owner's game stops drawing it parked and shows it where
 *   you drive it; when you get out it stays where you stopped, in the
 *   owner's save too.
 * - Owner only: "🔑 Get my car back" (from about 10 m), "👋 Ask to leave",
 *   and in a game with everybody "🔑 Let others drive" (off to start with).
 */
import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { create } from "zustand";

import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import { carDoorSpec, isPartOpen, partOf, isLid, setPart, useCarDoors, STOP_FIRST } from "../../lib/carDoors";
import { backSpec, isBackOpen, setBack, useBackDoors } from "../../lib/backDoors";
import { sitPlayer, standPlayer, useCarSeats } from "../../lib/carSeats";
import { isVisitorRide, useLentRidesStore } from "../../lib/borrowedRides";
import { useSeatedPlayersStore, type SeatedPlayer } from "../../lib/seatedPlayers";
import { rideAlong } from "../../lib/rideAlong";
import { setRemoteCarPress, setRemoteCars } from "../../lib/remoteCars";
import { heightAt } from "../../lib/terrain";
import { isOffMap, rescueTarget } from "../../lib/rescue";
import { waterDepthAt } from "../../lib/water";
import { isAirVehicle, isWaterVehicle } from "../../lib/catalog";
import { parkingSolidsNow } from "../../lib/deliveryLot";
import { trailerTransforms } from "../../lib/activitiesSession";
import { parkedPose, tuningFor } from "../../lib/vehicles";
import { rideHalfExtents } from "../../lib/sceneryRides";
import type { FleetVehicle } from "../../lib/adventureTypes";
import { sounds } from "../../lib/sounds";
import { boardVehicle, parkActive } from "../AdventureRuntime";
import { DRIVER_SEAT, LIMITS, seatsFor, type ClientMessage, type PlayerState } from "../../multiplayer/protocol";
import { fleetIdForKey, fleetKey, sameSpotAsOwn } from "../../multiplayer/fleetShare";
import {
  asFleetVehicle,
  besideRide,
  carKey,
  driverOf,
  freeSeatsOf,
  lentOut,
  mayDrive,
  mayRide,
  restSpot,
  type RestWorld,
  parseRemoteRideId,
  remoteCarFleet,
  remoteRideId,
  ridePoseNow,
  seatOfPlayer,
  toWorld,
  type CarRef,
} from "../../multiplayer/sharedCars";
import { localPose, onCarEvent, remoteBuffers, send, useMultiplayerStore } from "../../multiplayer/session";

const RIDING = ["vehicle", "boat", "aircraft"];

/** The game's world, for where a friend may leave your ride (multiplayer/sharedCars.ts restSpot). */
const GAME_WORLD: RestWorld = {
  offMap: (x, z) => isOffMap(x, z),
  ground: heightAt,
  tooWet: (x, z) => waterDepthAt(x, z) > 0.6,
  inSolid: (x, z) => parkingSolidsNow().some((b) => Math.abs(x - b.x) < b.halfX && Math.abs(z - b.z) < b.halfZ),
};

/** The fleet id a ride has in your game: yours, or `mp-<owner>-<key>`. */
export function localRideIdFor(o: string, k: string): string {
  const me = useMultiplayerStore.getState().myId;
  return o === me ? (fleetIdForKey(k) ?? "") : remoteRideId(o, k);
}

/** What the car buttons show (components/multiplayer/MultiplayerHud.tsx SharedCarButtons). */
export type SharedCarUi = {
  /** Riding along: get up, look inside, slide over to drive. */
  along: { name: string; canDrive: boolean } | null;
  /** Your ride a friend is driving, close enough to take back. */
  takeBack: { k: string; who: string } | null;
  /** Your ride with friends riding in it (not driving). */
  askLeave: { k: string; count: number } | null;
  /** A game with everybody, on your own ride: may others drive it? */
  lend: { k: string; on: boolean; ride: boolean } | null;
};
export const useSharedCarUiStore = create<SharedCarUi>(() => ({ along: null, takeBack: null, askLeave: null, lend: null }));

/** The car messages waiting to go (the server takes one every LIMITS.carMs). */
const outbox: ClientMessage[] = [];
let lastSent = 0;
export function queueCar(message: ClientMessage) {
  // A newer change to the same door or seat replaces the one still waiting.
  const same = (m: ClientMessage) =>
    (m.t === "d" && message.t === "d" && m.o === message.o && m.k === message.k && m.p === message.p) ||
    (m.t === "j" && message.t === "j") ||
    (m.t === "g" && message.t === "g" && m.k === message.k && m.w === message.w);
  const i = outbox.findIndex(same);
  if (i >= 0) outbox[i] = message;
  else outbox.push(message);
}
function flushOutbox(now: number) {
  if (!outbox.length || now - lastSent < LIMITS.carMs + 30) return;
  if (send(outbox[0])) {
    outbox.shift();
    lastSent = now;
  }
}

/** Door changes the server told us about are put in place without being sent back. */
let applying = false;
function applyPart(fleetId: string, part: string, open: boolean) {
  applying = true;
  try {
    if (part === "back") setBack(fleetId, open);
    else setPart(fleetId, part, open);
  } finally {
    applying = false;
  }
}

/** Where the server last said a ride stopped (its driver got out). */
const rests = new Map<string, { x: number; y: number; z: number; h: number }>();

/** Another player's pose now (drawn a moment behind, like everyone else), with what they ride. */
function poseOfPlayer(id: string, now = performance.now()): (Pick<PlayerState, "x" | "y" | "z" | "h" | "r" | "k">) | null {
  const s = useMultiplayerStore.getState();
  if (id === s.myId) return null;
  const sample = remoteBuffers.get(id)?.sample(now);
  const p = s.roster[id];
  return sample && p ? { x: sample.x, y: sample.y, z: sample.z, h: sample.h, r: p.r, k: p.k } : null;
}
/** A ride parked: where its owner's game shares it, where it stopped, or (yours) in your fleet. */
function parkedRide(o: string, k: string) {
  const s = useMultiplayerStore.getState();
  if (o === s.myId) {
    const v = useFourWheeler3dStore.getState().progress.adventure.fleet[fleetIdForKey(k) ?? ""];
    const rest = rests.get(carKey(o, k));
    if (rest && v) return { ...rest, r: v.type };
    return v ? { x: v.position.x, y: v.position.y, z: v.position.z, h: v.heading, r: v.type } : null;
  }
  const e = s.fleets[o]?.find((f) => f.k === k && !f.t);
  const rest = rests.get(carKey(o, k));
  if (e) return { ...(rest ?? e), r: e.r };
  return null;
}
function rideNow(ref: CarRef, now = performance.now()) {
  return ridePoseNow(ref, useMultiplayerStore.getState().cars, (id) => poseOfPlayer(id, now), parkedRide);
}

/** The middle of a ride as its model is drawn (a parked ride sits on its wheels). */
function rideOrigin(pose: { x: number; y: number; z: number; h: number; r: string; moving: boolean }) {
  if (pose.moving) return pose;
  const ground = heightAt(pose.x, pose.z);
  return { ...pose, y: Math.max(pose.y, ground + parkedPose(tuningFor(pose.r)).chassisY) };
}

/** Where a seat of a ride is in the world (feet on the cushion). */
function seatInWorld(pose: { x: number; y: number; z: number; h: number; r: string; moving: boolean }, seatId: string) {
  const spec = carDoorSpec(pose.r);
  const seat = spec?.seats.find((s) => s.id === seatId);
  const local = seat ? { x: seat.x, y: seat.y, z: seat.z } : { x: 0, y: 0.5, z: 0 };
  return toWorld(rideOrigin(pose), local);
}

function nameOf(id: string): string {
  return useMultiplayerStore.getState().roster[id]?.name ?? "Your friend";
}
function hint(text: string) {
  useFourWheeler3dStore.getState().setHint(text);
}

/** Step out of the ride you are on without walking anywhere (you are about to ride along instead). */
function stepOutQuietly() {
  const store = useFourWheeler3dStore.getState();
  if (!RIDING.includes(store.mode)) return;
  parkActive();
  store.updateProgress((p) => ({ ...p, adventure: { ...p.adventure, activeVehicleId: null } }));
  store.setMode("foot");
  standPlayer();
}

/** Your rides a friend drives right now (not drawn parked, not yours to board until they are back). */
function refreshLent() {
  const mp = useMultiplayerStore.getState();
  const me = mp.myId;
  const lent: Record<string, true> = {};
  if (me)
    for (const [key, seats] of Object.entries(mp.cars))
      if (key.startsWith(`${me}:`) && seats[DRIVER_SEAT] && seats[DRIVER_SEAT] !== me) {
        const id = fleetIdForKey(key.slice(me.length + 1));
        if (id) lent[id] = true;
      }
  if (JSON.stringify(lent) !== JSON.stringify(useLentRidesStore.getState().ids)) useLentRidesStore.setState({ ids: lent });
}

/** Stand beside a ride, on the ground. */
function standBeside(pose: { x: number; y: number; z: number; h: number; r: string } | null) {
  if (!pose) return;
  const half = rideHalfExtents(pose.r);
  const at = besideRide(pose, half[0]);
  const y = Math.max(0.1, heightAt(at.x, at.z));
  useAdventureSession.getState().relocate({ x: at.x, y, z: at.z }, pose.h);
  useFourWheeler3dStore.getState().updateProgress((p) => ({
    ...p,
    adventure: { ...p.adventure, rider: { mode: "foot", position: { x: at.x, y, z: at.z }, heading: pose.h } },
  }));
}

/** Take a friend's ride out of your fleet (you got out, or it went back to its owner). */
function dropVisitorRides() {
  const store = useFourWheeler3dStore.getState();
  const ids = Object.keys(store.progress.adventure.fleet).filter(isVisitorRide);
  if (!ids.length) return;
  store.updateProgress((p) => {
    const fleet = { ...p.adventure.fleet };
    for (const id of ids) {
      // A trailer of yours it was towing stays where it is now.
      const towed = fleet[id].hitch ? fleet[fleet[id].hitch!] : undefined;
      const at = towed && trailerTransforms.get(towed.id);
      if (towed) fleet[towed.id] = { ...towed, parked: true, ...(at ? { position: { ...at.position }, heading: at.heading } : {}) };
      delete fleet[id];
    }
    const active = p.adventure.activeVehicleId && ids.includes(p.adventure.activeVehicleId) ? null : p.adventure.activeVehicleId;
    return { ...p, adventure: { ...p.adventure, fleet, activeVehicleId: active } };
  });
}

export function SharedCars() {
  const borrow = useRef<(CarRef & { id: string }) | null>(null);
  const along = useRef<(CarRef & { seat: string }) | null>(null);
  const lastWish = useRef({ json: "", at: 0 });
  const slow = useRef(0);
  const pendingBoard = useRef<string | null>(null);
  const borrowedFrom = useRef<{ currentVehicle: string; paint: string } | null>(null);
  const failedBorrow = useRef<string | null>(null);

  // A friend's ride left in your fleet from an earlier game goes (it was never yours).
  useEffect(() => {
    dropVisitorRides();
    return () => {
      // Leaving the game: out of any friend's ride, and every shared thing forgotten.
      const store = useFourWheeler3dStore.getState();
      const active = store.progress.adventure.activeVehicleId;
      if (active && isVisitorRide(active) && RIDING.includes(store.mode)) {
        const v = store.progress.adventure.fleet[active];
        stepOutQuietly();
        if (v) standBeside({ x: v.position.x, y: v.position.y, z: v.position.z, h: v.heading, r: v.type });
      }
      dropVisitorRides();
      rideAlong.active = false;
      rests.clear();
      outbox.length = 0;
      useLentRidesStore.setState({ ids: {} });
      myLends.clear();
      myRideLends.clear();
      useSeatedPlayersStore.setState({ byRide: {} });
      useSharedCarUiStore.setState({ along: null, takeBack: null, askLeave: null, lend: null });
      setRemoteCars({}, () => false);
    };
  }, []);

  // Doors and seats the server tells us about.
  useEffect(
    () =>
      onCarEvent((e) => {
        const me = useMultiplayerStore.getState().myId;
        const id = e.o === me ? fleetIdForKey(e.k) : remoteRideId(e.o, e.k);
        if (!id) return;
        if (e.kind === "part") return applyPart(id, e.p, e.v === 1);
        const key = carKey(e.o, e.k);
        if (e.at) rests.set(key, e.at);
        if (e.o !== me) return;
        refreshLent();
        // Your own ride: where a friend left it is where it is now (your save
        // too), if that is a real spot for it; otherwise where you parked it.
        if (e.at) {
          const v0 = useFourWheeler3dStore.getState().progress.adventure.fleet[id];
          if (!v0) return;
          const land = !isWaterVehicle(v0.type) && !isAirVehicle(v0.type);
          const at = restSpot(e.at, land, { ...v0.position, h: v0.heading }, GAME_WORLD);
          rests.set(key, at);
          useFourWheeler3dStore.getState().updateProgress((p) => {
            const v = p.adventure.fleet[id];
            if (!v) return p;
            return {
              ...p,
              adventure: {
                ...p.adventure,
                fleet: { ...p.adventure.fleet, [id]: { ...v, position: { x: at.x, y: at.y, z: at.z }, heading: at.h, parked: true } },
              },
            };
          });
        }
        const before = e.before[DRIVER_SEAT];
        const now = e.s[DRIVER_SEAT];
        if (before && before !== me && now === me) pendingBoard.current = id; // "Get my car back"
        if (before && before !== me && now !== before && now !== me) hint(`\u{1F697} ${nameOf(before)} parked your ride. It's all yours again!`);
        if (now && now !== me && before !== now) hint(`\u{1F697} ${nameOf(now)} is driving your ride! Tap \u{1F511} Get my car back any time.`);
      }),
    [],
  );

  // Doors you open or shut on a shared ride go to everybody.
  useEffect(() => {
    const changed = (fleetId: string, part: string, open: boolean) => {
      if (applying) return;
      const mp = useMultiplayerStore.getState();
      if (!mp.myId || mp.status !== "in") return;
      const remote = parseRemoteRideId(fleetId);
      if (remote) return queueCar({ t: "d", o: remote.o, k: remote.k, p: part, v: open ? 1 : 0 });
      // Your own ride (it has a key once it was shared or ridden).
      if (useFourWheeler3dStore.getState().progress.adventure.fleet[fleetId])
        queueCar({ t: "d", o: mp.myId, k: fleetKey(fleetId), p: part, v: open ? 1 : 0 });
    };
    const offDoors = useCarDoors.subscribe((s, prev) => {
      for (const key of Object.keys(s.parts)) {
        const was = (prev.parts[key]?.to ?? 0) > 0,
          is = s.parts[key].to > 0;
        if (was === is) continue;
        const cut = key.lastIndexOf(":");
        changed(key.slice(0, cut), key.slice(cut + 1), is);
      }
    });
    const offBacks = useBackDoors.subscribe((s, prev) => {
      for (const id of Object.keys(s.doors)) {
        const was = (prev.doors[id]?.to ?? 0) > 0,
          is = s.doors[id].to > 0;
        if (was !== is) changed(id, "back", is);
      }
    });
    return () => {
      offDoors();
      offBacks();
    };
  }, []);

  // A door, back or seat pressed at another player's ride.
  useEffect(() => {
    setRemoteCarPress((action, fleetId, part) => {
      const ref = parseRemoteRideId(fleetId);
      const mp = useMultiplayerStore.getState();
      if (!ref || !mp.myId) return;
      const pose = rideNow(ref);
      if (!pose) return;
      if (action === "back") {
        const v = { id: fleetId, type: pose.r };
        if (!backSpec(pose.r)) return;
        const open = !isBackOpen(v);
        if (open && pose.moving && Math.abs(remoteSpeed(ref)) > 1.5) return hint(STOP_FIRST);
        setBack(fleetId, open);
        sounds.playThud(open ? 0.25 : 0.5);
        return;
      }
      const spec = carDoorSpec(pose.r);
      if (action === "toggle") {
        const thing = spec && partOf(spec, part);
        if (!thing) return;
        const open = !isPartOpen(fleetId, part);
        if (open && pose.moving && Math.abs(remoteSpeed(ref)) > 1.5) return hint(STOP_FIRST);
        setPart(fleetId, part, open);
        sounds.playThud(open ? 0.25 : 0.5);
        if (open && !isLid(thing)) hint("\u{1F6AA} Door open! Tap \u{1F4BA} Sit Down to hop in.");
        return;
      }
      // Sit down: the seat behind that door, or the next free one.
      const door = spec?.doors.find((d) => d.id === part);
      const canDrive = mayDrive(mp.room, mp.lends, mp.cars, mp.myId, ref);
      const canRide = mayRide(mp.room, mp.lends, mp.rideLends, mp.myId, ref);
      const seats = mp.cars[carKey(ref.o, ref.k)];
      const wanted = door?.seat ?? DRIVER_SEAT;
      const free = freeSeatsOf(pose.r, seats, canDrive, canRide);
      const seat = free.includes(wanted) ? wanted : free.find((s) => s !== DRIVER_SEAT) ?? free[0];
      if (!seat) {
        if (!seatsFor(pose.r).length) return hint("This ride has no seats to share.");
        if (!canRide) return hint(`\u{1F4BA} Ask ${nameOf(ref.o)} to tap "Let others ride" first!`);
        return hint("Every seat is taken! \u{1F697}");
      }
      queueCar({ t: "j", o: ref.o, k: ref.k, s: seat });
    });
    return () => setRemoteCarPress(() => {});
  }, []);

  useFrame(() => {
    const now = performance.now();
    const mp = useMultiplayerStore.getState();
    const me = mp.myId;
    if (!me) return;
    const store = useFourWheeler3dStore.getState();
    const mine = seatOfPlayer(mp.cars, me);

    // --- Driving a friend's ride --------------------------------------
    const shouldBorrow = mine && mine.o !== me && mine.seat === DRIVER_SEAT ? mine : null;
    const borrowId = shouldBorrow ? remoteRideId(shouldBorrow.o, shouldBorrow.k) : null;
    // One try per seat: a ride you could not get into waits for the server to free the seat.
    if (shouldBorrow && borrow.current?.id !== borrowId && failedBorrow.current !== borrowId) {
      if (!startBorrow(shouldBorrow)) failedBorrow.current = borrowId;
    } else if (!shouldBorrow && borrow.current) endBorrow();
    if (!shouldBorrow) failedBorrow.current = null;

    // --- Riding along --------------------------------------------------
    const shouldAlong = mine && mine.seat !== DRIVER_SEAT && (mine.o !== me || lentOut(mp.cars, me, mine.k)) ? mine : null;
    if (shouldAlong && (!along.current || carKey(along.current.o, along.current.k) !== carKey(shouldAlong.o, shouldAlong.k) || along.current.seat !== shouldAlong.seat)) {
      stepOutQuietly();
      along.current = shouldAlong;
      rideAlong.active = true;
      hint(`\u{1F4BA} You're riding along! Tap \u{1F44B} Get up to hop out.`);
    } else if (!shouldAlong && along.current) {
      const was = along.current;
      along.current = null;
      rideAlong.active = false;
      const pose = rideNow(was);
      // Still in your own ride (a friend parked it with you inside): you sit in it again.
      if (mine && mine.o === me && was.o === me) {
        const id = fleetIdForKey(mine.k);
        if (id) pendingBoard.current = `${id}|${mine.seat}`;
      } else if (pendingBoard.current === null) standBeside(pose);
    }
    if (along.current) {
      const pose = rideNow(along.current, now);
      if (pose) {
        const at = seatInWorld(pose, along.current.seat);
        // Never off the map or under the ground (that is also where a save would wake you).
        if (isOffMap(at.x, at.z)) Object.assign(at, rescueTarget(at.x, at.z));
        at.y = Math.max(at.y, heightAt(at.x, at.z));
        Object.assign(rideAlong, { x: at.x, y: at.y, z: at.z, heading: pose.h });
        useAdventureSession.setState((s) => ({ playerSnapshot: { ...s.playerSnapshot, x: at.x, y: at.y, z: at.z, heading: pose.h } }));
      }
    }

    // --- Your own ride back (from a friend, or "Get my car back") --------
    if (pendingBoard.current && !along.current && store.mode === "foot") {
      const [id, seat] = pendingBoard.current.split("|");
      pendingBoard.current = null;
      const v = store.progress.adventure.fleet[id];
      if (v && Math.hypot(v.position.x - localPose.x, v.position.z - localPose.z) > LIMITS.takeBackReach + 2) {
        // Far away: it is yours again, parked where your friend stopped.
        hint(`\u{1F511} Your ride is back! It's parked where your friend stopped it.`);
      } else if (v) {
        if (carDoorSpec(v.type)) sitPlayer(id, seat ?? DRIVER_SEAT);
        useAdventureSession.setState((s) => ({ playerSnapshot: { ...s.playerSnapshot, x: v.position.x, y: v.position.y, z: v.position.z } }));
        boardVehicle(id);
      }
    }

    flushOutbox(now);
    if (now - slow.current < 200) return;
    slow.current = now;

    // --- Tell the server where you sit in your own ride ------------------
    const a = store.progress.adventure;
    const active = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
    let wish: { o: string; k: string; s: string } | null = null;
    if (along.current) wish = { o: along.current.o, k: along.current.k, s: along.current.seat };
    else if (active && RIDING.includes(store.mode)) {
      const seats = seatsFor(active.type);
      const cs = useCarSeats.getState().player;
      const seat = cs?.rideId === active.id ? cs.seat : DRIVER_SEAT;
      if (borrow.current && active.id === borrow.current.id) wish = { o: borrow.current.o, k: borrow.current.k, s: seat };
      else if (!isVisitorRide(active.id) && seats.includes(seat)) wish = { o: me, k: fleetKey(active.id), s: seat };
    }
    const same = wish ? mine && mine.o === wish.o && mine.k === wish.k && mine.seat === wish.s : !mine;
    if (!same) {
      const json = JSON.stringify(wish);
      if (json !== lastWish.current.json || now - lastWish.current.at > 2000) {
        lastWish.current = { json, at: now };
        if (wish) queueCar({ t: "j", ...wish });
        else if (mine) {
          // Out of a friend's ride you drove: it stays where you stopped it.
          const copy = borrow.current ? a.fleet[borrow.current.id] : undefined;
          queueCar({ t: "j", o: mine.o, k: mine.k, s: null, ...(copy ? { at: { x: copy.position.x, y: copy.position.y, z: copy.position.z, h: copy.heading } } : {}) });
        }
      }
    }

    refreshLent();

    // --- Everybody sitting in a car, drawn in their seats ------------------
    const byRide: Record<string, Record<string, SeatedPlayer>> = {};
    for (const [key, seats] of Object.entries(mp.cars)) {
      const cut = key.indexOf(":");
      const id = localRideIdFor(key.slice(0, cut), key.slice(cut + 1));
      if (!id) continue;
      for (const [seat, who] of Object.entries(seats)) {
        if (mp.reported[who]) continue;
        // You are drawn by your own ride, unless you ride along.
        if (who === me && !along.current) continue;
        (byRide[id] ??= {})[seat] = who === me ? { shirt: a.outfit?.color ?? "#d3c6a3", me: true } : { shirt: mp.roster[who]?.p ?? "#3d6fb6" };
      }
    }
    if (JSON.stringify(byRide) !== JSON.stringify(useSeatedPlayersStore.getState().byRide)) useSeatedPlayersStore.setState({ byRide });

    // --- Other players' rides you can walk up to --------------------------
    const poses: Record<string, Pick<PlayerState, "x" | "y" | "z" | "h" | "r" | "p" | "k" | "m">> = {};
    for (const [id, p] of Object.entries(mp.roster)) {
      const last = remoteBuffers.get(id)?.latest();
      if (last && last.a !== "hidden") poses[id] = { x: last.x, y: last.y, z: last.z, h: last.h, r: p.r, p: p.p, k: p.k, m: p.m };
    }
    const nearby: Record<string, FleetVehicle> = {};
    const ownParked = Object.values(a.fleet).filter((v) => v.parked).map((v) => v.position);
    for (const [id, v] of Object.entries(remoteCarFleet(mp.fleets, poses, mp.cars, me, mp.reported))) {
      if (Math.hypot(v.position.x - localPose.x, v.position.z - localPose.z) >= 30) continue;
      // Not one hiding under your own ride in the same garage spot.
      const ref = parseRemoteRideId(id);
      const ridden = ref && (poses[ref.o]?.k === ref.k || lentOut(mp.cars, ref.o, ref.k));
      if (!ridden && sameSpotAsOwn(v.position, ownParked)) continue;
      nearby[id] = v;
    }
    setRemoteCars(nearby, (fleetId, seat) => {
      const ref = parseRemoteRideId(fleetId);
      if (!ref) return true;
      const st = useMultiplayerStore.getState();
      if (st.cars[carKey(ref.o, ref.k)]?.[seat]) return true;
      // The wheel, and in a game with everybody every seat, needs the owner's OK.
      return seat === DRIVER_SEAT ? !mayDrive(st.room, st.lends, st.cars, me, ref) : !mayRide(st.room, st.lends, st.rideLends, me, ref);
    });

    // --- The buttons --------------------------------------------------------
    const ui: SharedCarUi = { along: null, takeBack: null, askLeave: null, lend: null };
    if (along.current) {
      const ref = along.current;
      const pose = rideNow(ref);
      const driver = driverOf(mp.cars, ref.o, ref.k);
      ui.along = {
        name: ref.o === me ? "your ride" : `${nameOf(ref.o)}'s ride`,
        canDrive: !driver && Boolean(pose && !pose.moving) && mayDrive(mp.room, mp.lends, mp.cars, me, ref),
      };
    }
    for (const [key, seats] of Object.entries(mp.cars)) {
      if (!key.startsWith(`${me}:`)) continue;
      const k = key.slice(me.length + 1);
      const pose = rideNow({ o: me, k });
      const close = pose && Math.hypot(pose.x - localPose.x, pose.z - localPose.z) < LIMITS.takeBackReach;
      const driver = seats[DRIVER_SEAT];
      // From anywhere: close by you get in; far away it stops where it is.
      if (driver && driver !== me) ui.takeBack = { k, who: nameOf(driver) };
      const riders = Object.entries(seats).filter(([seat, who]) => who !== me && seat !== DRIVER_SEAT).length;
      if (riders && close) ui.askLeave = { k, count: riders };
    }
    if (mp.room === "everybody" && active && RIDING.includes(store.mode) && !isVisitorRide(active.id) && seatsFor(active.type).length) {
      const k = fleetKey(active.id);
      ui.lend = { k, on: myLends.has(k), ride: myRideLends.has(k) };
    }
    const cur = useSharedCarUiStore.getState();
    if (JSON.stringify(cur) !== JSON.stringify(ui)) useSharedCarUiStore.setState(ui);
  });

  function startBorrow(ref: CarRef): boolean {
    const id = remoteRideId(ref.o, ref.k);
    const pose = rideNow(ref);
    const mp = useMultiplayerStore.getState();
    const owner = mp.roster[ref.o];
    const entry = mp.fleets[ref.o]?.find((f) => f.k === ref.k);
    if (!pose || !owner) {
      queueCar({ t: "j", o: ref.o, k: ref.k, s: null });
      return false;
    }
    borrow.current = { ...ref, id };
    const was = useFourWheeler3dStore.getState().progress;
    borrowedFrom.current = { currentVehicle: was.currentVehicle, paint: was.paint };
    // Their ride, in their paint and model, where it is: yours to drive until you get out.
    const copy = asFleetVehicle(id, { k: ref.k, r: pose.r, p: entry?.p ?? owner.p, ...(entry?.m ?? owner.m ? { m: entry?.m ?? owner.m } : {}), x: pose.x, y: pose.y, z: pose.z, h: pose.h });
    const store = useFourWheeler3dStore.getState();
    store.updateProgress((p) => ({ ...p, adventure: { ...p.adventure, fleet: { ...p.adventure.fleet, [id]: copy } } }));
    if (carDoorSpec(copy.type)) sitPlayer(id, DRIVER_SEAT);
    useAdventureSession.setState((s) => ({ playerSnapshot: { ...s.playerSnapshot, x: pose.x, y: pose.y, z: pose.z } }));
    boardVehicle(id);
    const after = useFourWheeler3dStore.getState();
    if (after.progress.adventure.activeVehicleId !== id) {
      // Could not get in (under water, say): give the seat back.
      standPlayer();
      borrow.current = null;
      dropVisitorRides();
      queueCar({ t: "j", o: ref.o, k: ref.k, s: null });
      return false;
    }
    // In you go, and the door shuts behind you.
    if (carDoorSpec(copy.type)) setPart(id, "fl", false);
    hint(`\u{1F697} You're driving ${nameOf(ref.o)}'s ride! Be nice to it. Hop off to give it back.`);
    return true;
  }

  function endBorrow() {
    const was = borrow.current;
    borrow.current = null;
    if (!was) return;
    const store = useFourWheeler3dStore.getState();
    const a = store.progress.adventure;
    if (a.activeVehicleId === was.id && RIDING.includes(store.mode)) {
      // Taken back by its owner (or they left): out, beside it, gently.
      stepOutQuietly();
      const copy = useFourWheeler3dStore.getState().progress.adventure.fleet[was.id];
      standBeside(copy ? { x: copy.position.x, y: copy.position.y, z: copy.position.z, h: copy.heading, r: copy.type } : null);
      hint(`\u{1F511} ${nameOf(was.o)} took their ride back. Thanks for driving!`);
    }
    dropVisitorRides();
    // Your own ride and paint choice, as they were before you drove theirs.
    const before = borrowedFrom.current;
    borrowedFrom.current = null;
    if (before) useFourWheeler3dStore.getState().updateProgress((p) => ({ ...p, currentVehicle: before.currentVehicle, paint: before.paint }));
  }

  return null;
}

/** How fast another player's ride is going (their pose), m/s. */
function remoteSpeed(ref: CarRef): number {
  const cars = useMultiplayerStore.getState().cars;
  const driver = driverOf(cars, ref.o, ref.k) ?? ref.o;
  return remoteBuffers.get(driver)?.latest()?.v ?? 0;
}

/** The rides you said others may drive, and ride in (a game with everybody). */
const myLends = new Set<string>();
const myRideLends = new Set<string>();
export function setLend(k: string, on: boolean, what: "drive" | "ride" = "drive") {
  const list = what === "ride" ? myRideLends : myLends;
  if (on) list.add(k);
  else list.delete(k);
  queueCar({ t: "g", k, on, w: what });
}
/** Your ride back from a friend driving it. */
export function takeBack(k: string) {
  const me = useMultiplayerStore.getState().myId;
  if (me) queueCar({ t: "j", o: me, k, s: DRIVER_SEAT, take: 1 });
}
/** Your friends out of your ride (a friend driving it is "Get my car back"). */
export function askToLeave(k: string) {
  queueCar({ t: "x", k });
}
/** Riding along: get up and out, beside the ride. */
export function getUp() {
  const mp = useMultiplayerStore.getState();
  const mine = seatOfPlayer(mp.cars, mp.myId);
  if (mine) queueCar({ t: "j", o: mine.o, k: mine.k, s: null });
}
/** Riding along: slide over to the wheel (when it is free and you may drive). */
export function slideToDriver() {
  const mp = useMultiplayerStore.getState();
  const mine = seatOfPlayer(mp.cars, mp.myId);
  if (mine) queueCar({ t: "j", o: mine.o, k: mine.k, s: DRIVER_SEAT });
}
