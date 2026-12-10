"use client";

/**
 * Everything multiplayer inside the 3D scene:
 *  - other players: their character or their ride, a nickname tag with a
 *    Mute tap, chat and emote bubbles, smooth motion (interpolation.ts);
 *  - their kinematic colliders, so you bump into them (and they into you);
 *  - your own presence, sent ten times a second, and the bumps you cause;
 *  - your own "Bonk!" when somebody bumps you.
 *
 * Renders nothing unless you are in a multiplayer room.
 */
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { CapsuleCollider, CuboidCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";

import { useGameContext } from "../../lib/gameContext";
import { useFourWheeler3dStore } from "../../lib/store";
import { useActivitiesSession } from "../../lib/activitiesSession";
import { useAdventureSession } from "../../lib/adventureSession";
import { heightAt } from "../../lib/terrain";
import { sounds } from "../../lib/sounds";
import { isAirVehicle, isWaterVehicle } from "../../lib/catalog";
import { militarySpec } from "../../lib/armyCatalog";
import { parkedPose, tuningFor, wheelRadiusAt } from "../../lib/vehicles";
import { rideHalfExtents } from "../../lib/sceneryRides";
import { gaitAngle } from "../../lib/foot";
import { VehicleModel } from "../models";
import { WheelModel, rimColorFor, treadFor } from "../models/WheelModel";
import { TransportModel } from "../models/TransportModel";
import { ArmyModel, armyGunInfo } from "../army/ArmyModel";
import { HumanFigure } from "../people/HumanFigure";
import { DRIVER_SEAT, isRideType, LIMITS, type Anim, type ClientMessage, type FleetEntry, type RideType } from "../../multiplayer/protocol";
import { isVisitorRide } from "../../lib/borrowedRides";
import { rideAlong } from "../../lib/rideAlong";
import { asFleetVehicle, lentOut, seatOfPlayer } from "../../multiplayer/sharedCars";
import { SharedCars, localRideIdFor } from "./SharedCars";
import { fleetKey, sameSpotAsOwn, pushOut, PUSH_OUT_SPEED, REMOTE_FLEET_DRAW, remoteVisual, riderPlacement, sharedFleet, shouldCollide, type FlatBox } from "../../multiplayer/fleetShare";
import { markRemoteContact } from "../../multiplayer/contact";
import { rideBox, rideFootprint, setRemoteOccupied } from "../../lib/deliveryLot";
import { trailerTransforms } from "../../lib/activitiesSession";
import { ParkedVehicle } from "../Fleet";
import { driverSeatFor } from "../models/LandVehicleModel";
import { remoteTargets, setFireHint } from "../../multiplayer/fireGuard";
import { bumpStrength, stumblePose, STUMBLE_MS, touching, type Stumble } from "../../multiplayer/bump";
import {
  localPose,
  remoteBuffers,
  send,
  setMultiplayerHooks,
  setPresenceSource,
  showAlert,
  removePlayer,
  reportPlayer,
  toggleMute,
  useMultiplayerStore,
} from "../../multiplayer/session";

/** Tags and bubbles only show for players this close, meters. */
const TAG_RANGE = 160;
const HIDDEN_Y = -5000;
const look = new THREE.Vector3();
/** The fastest a remote body is swept through the world, m/s (faster jumps are put in place). */
const MAX_REMOTE_SPEED = 90;
/** Remote players you are still overlapping (being eased apart): no bumps with them yet. */
const ghosts = new Set<string>();

/** A ride's footprint on the ground, turned to its heading, as an axis-aligned box. */
function flatBox(x: number, z: number, half: [number, number, number], heading: number): FlatBox {
  const c = Math.abs(Math.cos(heading)),
    sn = Math.abs(Math.sin(heading));
  return { x, z, halfX: half[0] * c + half[2] * sn, halfZ: half[0] * sn + half[2] * c };
}

/** Last time each overlap nudged you, so the push-out is a few gentle kicks. */
const lastNudge = new Map<string, number>();
/** Ease yourself out of something you are inside, along the shortest way (lib: fleetShare.pushOut). */
function nudgeOut(key: string, push: { x: number; z: number }, now: number) {
  if (now - (lastNudge.get(key) ?? 0) < 200) return;
  lastNudge.set(key, now);
  const len = Math.hypot(push.x, push.z) || 1;
  useActivitiesSession.setState({ impulse: { x: (push.x / len) * PUSH_OUT_SPEED, y: 0, z: (push.z / len) * PUSH_OUT_SPEED } });
}

/** Everything of the other players that a bought ride must not be parked on (lib/deliveryLot.ts). */
function remoteOccupiedBoxes(): FlatBox[] {
  const state = useMultiplayerStore.getState();
  const out: FlatBox[] = [];
  for (const [id, player] of Object.entries(state.roster)) {
    const pose = remoteBuffers.get(id)?.latest();
    if (pose && pose.a !== "hidden") out.push(flatBox(pose.x, pose.z, rideHalf(isRideType(player.r) ? player.r : "foot"), pose.h));
  }
  for (const entries of Object.values(state.fleets))
    for (const e of entries) {
      const f = rideFootprint(e.r);
      out.push(flatBox(e.x, e.z, [f.halfX, 1, f.halfZ], e.h));
    }
  return out;
}
const BIKES = new Set(["moto", "bike", "kids", "bmx", "cruiser", "mtb", "road", "ebike", "emtb", "supere"]);

/** A ride's half size, meters: [width, height, length] / 2. */
export function rideHalf(type: RideType): [number, number, number] {
  if (type === "foot") return [0.35, 0.9, 0.35];
  if (militarySpec(type)) {
    const half = armyGunInfo(type).half;
    return [half[0], half[1], half[2]];
  }
  return rideHalfExtents(type);
}

/** Just your ride type, for overlap checks every frame. */
function localRide(): RideType {
  const s = useFourWheeler3dStore.getState();
  const a = s.progress.adventure;
  const active = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
  return ["vehicle", "boat", "aircraft"].includes(s.mode) && active && isRideType(active.type) ? active.type : "foot";
}

/** Your own ride or your feet, as the other players should see them. */
function localPresence(): { ride: RideType; paint: string; anim: Anim; model?: string; key?: string } {
  const s = useFourWheeler3dStore.getState();
  const a = s.progress.adventure;
  const active = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
  const riding = ["vehicle", "boat", "aircraft"].includes(s.mode) && active && isRideType(active.type);
  const hex = (c: string | undefined, fallback: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : fallback);
  if (riding && active)
    return {
      ride: active.type as RideType,
      paint: hex(active.paint, "#e0241f"),
      anim: s.mode === "aircraft" ? "fly" : "ride",
      ...(active.model && /^[a-z0-9][a-z0-9-]{0,31}$/.test(active.model) ? { model: active.model } : {}),
      // Your own ride's key, so friends can climb in while you drive (a friend's ride is theirs).
      ...(isVisitorRide(active.id) ? {} : { key: fleetKey(active.id) }),
    };
  const hidden = ["space", "planet", "train"].includes(s.mode) || !s.hasStarted;
  return { ride: "foot", paint: hex(a.outfit?.color, "#d3c6a3"), anim: hidden ? "hidden" : "idle" };
}

export function MultiplayerLayer() {
  const status = useMultiplayerStore((s) => s.status);
  // Players you reported are gone for you: not drawn, not solid, not heard.
  const ids = useMultiplayerStore((s) => Object.keys(s.roster).filter((id) => !s.reported[id]).join(","));
  if (status !== "in" && status !== "connecting") return null;
  return (
    <>
      <LocalPresence />
      <RemoteFleets />
      <SharedCars />
      {ids
        .split(",")
        .filter(Boolean)
        .map((id) => (
          <RemotePlayer key={id} id={id} />
        ))}
    </>
  );
}

/** Your side: send where you are, notice bumps you cause, show your Bonk. */
function LocalPresence() {
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext();
  const last = useRef({ sentAt: 0, x: 0, y: 0, z: 0, h: 0, anim: "" as Anim | "", ride: "", paint: "", model: "", key: "" });
  const fleetSent = useRef({ at: 0, json: "" });
  const lastSent = useRef<ClientMessage | null>(null);
  const previous = useRef<THREE.Vector3 | null>(null);
  const velocity = useRef(new THREE.Vector3());
  const bumpedAt = useRef(new Map<string, number>());
  const euler = useMemo(() => new THREE.Euler(), []);
  const puff = useRef<THREE.Group>(null);
  const bubble = useMultiplayerStore((s) => (s.myId ? s.bubbles[s.myId] : undefined));
  const bonk = useMultiplayerStore((s) => s.bonk);

  useEffect(() => {
    // Bought rides are never parked on another player or their rides (lib/deliveryLot.ts).
    setRemoteOccupied(remoteOccupiedBoxes);
    return () => setRemoteOccupied(() => []);
  }, []);

  useEffect(() => {
    setPresenceSource(() => {
      const me = localPresence();
      return { ride: me.ride, paint: me.paint };
    });
    setFireHint((text) => {
      useFourWheeler3dStore.getState().setHint(text);
      // Also big in the middle: the hint strip can be covered by the scope.
      showAlert(text);
    });
    setMultiplayerHooks({
      mode: () => useFourWheeler3dStore.getState().mode,
      // The same velocity kick the yard toys use; Player.tsx and Vehicle.tsx apply it.
      applyImpulse: (impulse) => useActivitiesSession.setState({ impulse }),
      hint: (text) => useFourWheeler3dStore.getState().setHint(text),
      remoteHorn: (id) => {
        const pose = remoteBuffers.get(id)?.latest();
        const me = playerPos.current;
        if (!pose || Math.hypot(pose.x - me.x, pose.z - me.z) > 90) return;
        sounds.playHorn(true);
      },
    });
    const stop = sounds.onHorn(() => send({ t: "h" }));
    // The server closes a socket that sends no position for 20 s. The frame
    // loop sends one at least every second, but a hidden tab gets no frames:
    // repeat the last one every few seconds so a short trip away is fine.
    const keepAlive = setInterval(() => {
      const l = last.current;
      if (!lastSent.current || performance.now() - l.sentAt < 4000) return;
      if (send(lastSent.current)) last.current = { ...l, sentAt: performance.now() };
    }, 5000);
    // Development only: move yourself for browser checks (two-player screenshots).
    const handle = (window as unknown as { __fw3dMp?: Record<string, unknown> }).__fw3dMp;
    if (process.env.NODE_ENV !== "production" && handle)
      handle.teleport = (x: number, z: number, heading: number) =>
        useAdventureSession.setState({
          relocation: { id: Date.now(), position: { x, y: heightAt(x, z) + 1.2, z }, heading },
        });
    return () => {
      stop();
      clearInterval(keepAlive);
      setFireHint(() => {});
    };
  }, [playerPos]);

  useFrame((_, dt) => {
    const now = performance.now();
    const p = playerPos.current;
    if (previous.current && dt > 0) velocity.current.subVectors(p, previous.current).divideScalar(Math.max(dt, 1 / 120));
    previous.current = (previous.current ?? new THREE.Vector3()).copy(p);
    const me = localPresence();
    const speed = Math.abs(playerSpeedRef.current ?? 0);
    const stumble = useMultiplayerStore.getState().bonk;
    let anim: Anim = me.anim;
    if (anim === "idle") anim = speed < 0.3 ? "idle" : speed < 3.6 ? "walk" : "run";
    if (stumble?.onFoot && now - stumble.startedAt < STUMBLE_MS) anim = "bonk";
    const h = euler.setFromQuaternion(playerQuat.current, "YXZ").y;
    Object.assign(localPose, { x: p.x, y: p.y, z: p.z, h, mode: useFourWheeler3dStore.getState().mode });
    const l = last.current;
    const moved = Math.hypot(p.x - l.x, p.y - l.y, p.z - l.z) > 0.03 || Math.abs(h - l.h) > 0.01;
    const changed = anim !== l.anim || me.ride !== l.ride || me.paint !== l.paint || (me.model ?? "") !== l.model || (me.key ?? "") !== l.key;
    const gap = now - l.sentAt;
    if ((gap >= 1000 / LIMITS.tickHz && (moved || changed)) || gap >= 1000) {
      const pose: ClientMessage = { t: "s", x: p.x, y: p.y, z: p.z, h, v: speed, a: anim, r: me.ride, p: me.paint, ...(me.model ? { m: me.model } : {}), ...(me.key ? { k: me.key } : {}) };
      if (send(pose)) {
        last.current = { sentAt: now, x: p.x, y: p.y, z: p.z, h, anim, ride: me.ride, paint: me.paint, model: me.model ?? "", key: me.key ?? "" };
        lastSent.current = pose;
      }
    }
    // Your parked rides near you, and a trailer you tow, for everyone else.
    if (now - fleetSent.current.at >= LIMITS.fleetMs) {
      const store = useFourWheeler3dStore.getState();
      const riding = me.ride !== "foot";
      const f = sharedFleet(store.progress.adventure, p, riding, (fid) => trailerTransforms.get(fid));
      const json = JSON.stringify(f);
      // Unchanged: once every few seconds is plenty (a newcomer gets it from the server).
      if (json !== fleetSent.current.json || now - fleetSent.current.at > 5000) {
        if (json !== fleetSent.current.json && send({ t: "f", f })) fleetSent.current = { at: now, json };
        else fleetSent.current.at = now;
      }
    }

    // Bumps you cause: you touch someone while moving toward them.
    if (anim !== "hidden" && speed > 1.5) {
      const half = rideHalf(me.ride);
      // The longer half of your ride plus a little: the collision stops you
      // right at their edge, so "touching" starts just before it.
      // A short look-ahead at speed: the collision stops you within a frame,
      // so the bump is caught as you arrive, not after you have stopped.
      const mine = { x: p.x, y: p.y, z: p.z, radius: Math.max(half[0], half[2]) + 0.35 + Math.min(1.5, speed * 0.12) };
      for (const [id, target] of remoteTargets) {
        if (ghosts.has(id) || !touching(mine, target)) continue;
        const dx = target.x - p.x, dz = target.z - p.z;
        const len = Math.hypot(dx, dz) || 1;
        const closing = (velocity.current.x * dx + velocity.current.z * dz) / len;
        if (closing < 1) continue;
        if (now - (bumpedAt.current.get(id) ?? 0) < 900) continue;
        bumpedAt.current.set(id, now);
        send({ t: "b", to: id, dx: dx / len, dz: dz / len, s: bumpStrength(closing) });
      }
    }
    if (puff.current) {
      const pose = stumblePose(stumble, now);
      puff.current.visible = pose.active;
      puff.current.position.set(p.x, p.y + 2.3, p.z);
      puff.current.rotation.y += dt * 4;
    }
  });

  const showBonk = bonk !== null;
  useEffect(() => {
    if (!showBonk) return;
    const timer = setTimeout(() => useMultiplayerStore.setState({ bonk: null }), STUMBLE_MS);
    return () => clearTimeout(timer);
  }, [bonk, showBonk]);

  return (
    <>
      <group ref={puff} visible={false}>
        <Stars />
        {bonk && (
          <Html center zIndexRange={[20, 0]} position={[0, 0.6, 0]}>
            <div className="fw-mp-bonk" role="status">Bonk! 💫</div>
          </Html>
        )}
      </group>
      {bubble && <MyBubble text={bubble.text} until={bubble.until} />}
    </>
  );
}

/** Your own chat or emote, above your head (everyone else sees it too). */
function MyBubble({ text, until }: { text: string; until: number }) {
  const { playerPos } = useGameContext();
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const p = playerPos.current;
    g.position.set(p.x, p.y + 2.6, p.z);
    g.visible = performance.now() < until;
  });
  return (
    <group ref={group}>
      <Html center zIndexRange={[20, 0]}>
        <div className="fw-mp-bubble">{text}</div>
      </Html>
    </group>
  );
}

/** Little spinning stars: the cartoon "seeing stars" after a bump. */
function Stars() {
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[Math.cos((i * Math.PI) / 2) * 0.45, 0, Math.sin((i * Math.PI) / 2) * 0.45]}>
          <octahedronGeometry args={[0.12, 0]} />
          <meshBasicMaterial color="#ffd23f" toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}

const RemotePlayer = memo(function RemotePlayer({ id }: { id: string }) {
  const player = useMultiplayerStore((s) => s.roster[id]);
  const muted = useMultiplayerStore((s) => Boolean(s.muted[id]));
  const bubble = useMultiplayerStore((s) => s.bubbles[id]);
  // PIN games: the host gets a Remove button on every tag.
  const canRemove = useMultiplayerStore((s) => s.room === "friends" && s.host !== null && s.host === s.myId && s.canRemove);
  const { playerPos } = useGameContext();
  const group = useRef<THREE.Group>(null);
  const figure = useRef<THREE.Group>(null);
  const stars = useRef<THREE.Group>(null);
  const body = useRef<RapierRigidBody>(null);
  const tag = useRef<HTMLDivElement>(null);
  const limbs = useRef<(THREE.Group | null)[]>([]);
  const walked = useRef(0);
  const stumble = useRef<Stumble | null>(null);
  // Solid unless it started inside you (eased apart) or one of you is flying.
  const solid = useRef(true);
  // Riding along in somebody's car: drawn in the seat (CarDoorModel), not here, and not solid.
  // (Sitting in the back of their own ride, nobody driving, they still are that ride.)
  const riding = useMultiplayerStore((s) => {
    const seat = seatOfPlayer(s.cars, id);
    if (!seat || seat.seat === DRIVER_SEAT) return false;
    const p = s.roster[id];
    return !(seat.o === id && p?.k === seat.k && p.r !== "foot");
  });
  // In the same car as you (just climbing in or out): never shoved apart.
  const sameCar = useMultiplayerStore((s) => {
    const theirs = seatOfPlayer(s.cars, id),
      mine = seatOfPlayer(s.cars, s.myId);
    return Boolean(theirs && mine && theirs.o === mine.o && theirs.k === mine.k);
  });
  const sameCarRef = useRef(sameCar);
  useEffect(() => {
    sameCarRef.current = sameCar;
  }, [sameCar]);
  const ridingRef = useRef(riding);
  useEffect(() => {
    ridingRef.current = riding;
  }, [riding]);
  // The fleet id of the ride they drive, in your game (its doors and riders).
  const carId = useMultiplayerStore((s) => {
    for (const [key, seats] of Object.entries(s.cars))
      if (seats[DRIVER_SEAT] === id && !key.startsWith(`${id}:`)) {
        const cut = key.indexOf(":");
        return localRideIdFor(key.slice(0, cut), key.slice(cut + 1));
      }
    const k = s.roster[id]?.k;
    return k ? localRideIdFor(id, k) : "";
  });
  const [now, setNow] = useState(() => performance.now());
  const ride: RideType = player && isRideType(player.r) ? player.r : "foot";
  const half = rideHalf(ride);
  const onFoot = ride === "foot";

  useEffect(() => () => {
    remoteTargets.delete(id);
    ghosts.delete(id);
  }, [id]);
  // Bubbles fade on a timer; one small re-render when one expires.
  useEffect(() => {
    if (!bubble) return;
    const timer = setTimeout(() => setNow(performance.now()), Math.max(0, bubble.until - performance.now()) + 20);
    return () => clearTimeout(timer);
  }, [bubble]);

  useFrame(({ camera }, dt) => {
    const t = performance.now();
    const pose = remoteBuffers.get(id)?.sample(t);
    const g = group.current;
    if (!g) return;
    // Out in space yourself, the county (and everyone in it) is out of sight.
    const away = ["space", "planet"].includes(useFourWheeler3dStore.getState().mode);
    const hidden = !pose || pose.a === "hidden" || away || ridingRef.current;
    g.visible = !hidden;
    if (hidden && tag.current) tag.current.style.display = "none";
    const rb = body.current;
    if (hidden || !pose) {
      remoteTargets.delete(id);
      rb?.setNextKinematicTranslation({ x: 0, y: HIDDEN_Y, z: 0 });
      return;
    }
    g.position.set(pose.x, pose.y, pose.z);
    g.rotation.set(0, pose.h, 0);
    const me = playerPos.current;
    // Solid, always (Hank: "the cars and people should not go through each
    // other"). Two exceptions only: a flying aircraft and someone on the
    // ground pass each other, and two bodies that START inside each other
    // (someone appeared on top of you) are eased apart, you moving out along
    // the shortest way, instead of physics flinging you.
    const myMode = useFourWheeler3dStore.getState().mode;
    const meFlying = myMode === "aircraft" && me.y - heightAt(me.x, me.z) > 3;
    // Riding along in a seat, or in one car together: nothing to bump.
    const collide = shouldCollide(meFlying, pose.a === "fly") && !rideAlong.active && !sameCarRef.current;
    const myHalf = rideHalf(localRide());
    const mine = flatBox(me.x, me.z, myHalf, localPose.h);
    const theirs = flatBox(pose.x, pose.z, half, pose.h);
    const level = Math.abs(pose.y - me.y) <= Math.max(myHalf[1], half[1]) + 1.5;
    const inside = collide && level ? pushOut(mine, theirs) : null;
    solid.current = collide && !inside;
    if (inside) nudgeOut(id, inside, t);
    if (collide && level && Math.hypot(pose.x - me.x, pose.z - me.z) < Math.max(mine.halfX, mine.halfZ) + Math.max(theirs.halfX, theirs.halfZ) + 3)
      markRemoteContact(t);
    if (solid.current) ghosts.delete(id);
    else ghosts.add(id);
    if (rb && rb.isEnabled() !== solid.current) rb.setEnabled(solid.current);
    // Never faster than a ride really goes: a jump (a lost packet, a teleport)
    // is put in place at once instead of sweeping through you at 1000 km/h.
    const was = rb?.translation();
    if (rb && was && Math.hypot(pose.x - was.x, pose.y - was.y, pose.z - was.z) > MAX_REMOTE_SPEED * Math.max(dt, 1 / 120) + 0.5)
      rb.setTranslation({ x: pose.x, y: pose.y, z: pose.z }, true);
    else rb?.setNextKinematicTranslation({ x: pose.x, y: pose.y, z: pose.z });
    rb?.setNextKinematicRotation({ x: 0, y: Math.sin(pose.h / 2), z: 0, w: Math.cos(pose.h / 2) });
    remoteTargets.set(id, onFoot
      ? { x: pose.x, y: pose.y, z: pose.z, radius: 0.45, height: 1.8 }
      : { x: pose.x, y: pose.y - half[1], z: pose.z, radius: Math.max(half[0], half[2]), height: half[1] * 2 + 1.4 });

    // The walk, and the cartoony stumble after a bump.
    if (pose.a === "bonk" && (!stumble.current || t - stumble.current.startedAt > STUMBLE_MS)) stumble.current = { startedAt: t, strength: 0.7 };
    const fall = stumblePose(stumble.current, t);
    if (figure.current) figure.current.rotation.x = -fall.tilt;
    if (stars.current) {
      stars.current.visible = fall.stars;
      stars.current.rotation.y += dt * 5;
    }
    walked.current += Math.abs(pose.v) * dt;
    for (let i = 0; i < 2; i++) {
      const angle = gaitAngle(walked.current, Math.abs(pose.v), i * Math.PI);
      const arm = limbs.current[i], leg = limbs.current[i + 2];
      if (leg) leg.rotation.x = angle;
      if (arm) arm.rotation.x = fall.active ? -2.2 : -angle * 0.65;
    }
    if (tag.current) {
      // Only near players, and only in front of the camera (an Html tag
      // behind the camera would otherwise land in a corner of the screen).
      camera.getWorldDirection(look);
      const ahead = (pose.x - camera.position.x) * look.x + (pose.y - camera.position.y) * look.y + (pose.z - camera.position.z) * look.z;
      tag.current.style.display = ahead > 0.5 && Math.hypot(pose.x - me.x, pose.z - me.z) < TAG_RANGE ? "" : "none";
    }
  });

  if (!player) return null;
  const top = onFoot ? 2.15 : half[1] * 2 + 1.2;
  const showBubble = bubble && !muted && bubble.until > now;
  return (
    <>
      {/* Solid to you (you bump into them), moved only by the network pose. */}
      <RigidBody key={ride} ref={body} type="kinematicPosition" colliders={false} position={[0, HIDDEN_Y, 0]} userData={{ remotePlayer: true }}>
        {onFoot ? (
          <CapsuleCollider args={[0.5, 0.38]} position={[0, 0.9, 0]} />
        ) : (
          <CuboidCollider args={half} />
        )}
      </RigidBody>
      <group ref={group} visible={false} name={`remote-${id}`}>
        <group ref={figure}>
          {onFoot ? (
            <HumanFigure
              outfit={{ shirt: player.p, pants: "#34464d", cap: "#394c36", skin: "#cf9b75" }}
              bindLimb={(i, el) => {
                limbs.current[i] = el;
              }}
            />
          ) : (
            <>
              <RemoteRide type={ride} paint={player.p} model={player.m} rvId={carId || undefined} />
              <RemoteRider type={ride} half={half} />
            </>
          )}
        </group>
        <group ref={stars} position={[0, top - 0.2, 0]} visible={false}>
          <Stars />
        </group>
        <Html center position={[0, top, 0]} zIndexRange={[20, 0]}>
          <div ref={tag} className="fw-mp-tagwrap" style={{ display: "none" }}>
            {showBubble && <div className="fw-mp-bubble">{bubble.text}</div>}
            <div className="fw-mp-tag">
              <span>{player.name}</span>
              <button
                type="button"
                className="fw-mp-mute"
                aria-label={muted ? `Unmute ${player.name}` : `Mute ${player.name}`}
                onClick={() => toggleMute(id)}
              >
                {muted ? "🔈" : "🔇"}
              </button>
              <button
                type="button"
                className="fw-mp-mute"
                aria-label={`Report ${player.name}`}
                title="Report: hide this player for you"
                onClick={() => reportPlayer(id)}
              >
                🚩
              </button>
              {canRemove && (
                <button
                  type="button"
                  className="fw-mp-mute"
                  aria-label={`Remove ${player.name} from your game`}
                  onClick={() => removePlayer(id)}
                >
                  🚪
                </button>
              )}
            </div>
          </div>
        </Html>
      </group>
    </>
  );
});

/** Another player's ride, with its driver: their real model, paint and store model (no physics of its own). */
const RemoteRide = memo(function RemoteRide({ type, paint, model, rvId }: { type: RideType; paint: string; model?: string; rvId?: string }) {
  if (militarySpec(type)) return <ArmyModel type={type} paint={paint} />;
  if (isWaterVehicle(type) || isAirVehicle(type)) return <TransportModel type={type} paint={paint} />;
  const t = tuningFor(type);
  const pose = parkedPose(t);
  const two = BIKES.has(type);
  return (
    <>
      {/* "full" draws the driver in the seat (or on the saddle), like your own ride. */}
      <VehicleModel id={type} model={model} tuning={t} paint={paint} mud={0} parts={[]} detail="full" lightsEnabled={false} rvId={rvId} />
      {t.wheelPositions.map((p, i) =>
        two && i % 2 ? null : (
          <group key={i} position={[two ? 0 : p[0], p[1] - pose.suspension, p[2]]}>
            <WheelModel radius={wheelRadiusAt(t, i)} tread={treadFor(type, [])} rim={rimColorFor(type)} lod="low" />
          </group>
        ),
      )}
    </>
  );
});

/** The other player's person on a ride whose model does not draw one: cockpit, helm, hatch. */
const RemoteRider = memo(function RemoteRider({ type, half }: { type: RideType; half: [number, number, number] }) {
  const place = riderPlacement(type, half, (t) => Boolean(driverSeatFor(t)));
  if (place.kind === "built-in") return null;
  // Sitting: lower them so the legs are in the seat and the body shows in the window.
  const [x, y, z] = place.at;
  return (
    <group position={[x, place.kind === "sit" ? y - 0.55 : y, z]} name="remote-rider">
      <HumanFigure outfit={{ shirt: "#3d6fb6", pants: "#34464d", cap: "#394c36", skin: "#cf9b75" }} />
    </group>
  );
});

/**
 * Every other player's shared parked rides (and a trailer they tow): drawn
 * like your own parked rides, solid, at the same distance your own show.
 */
function RemoteFleets() {
  const fleets = useMultiplayerStore((s) => s.fleets);
  const reported = useMultiplayerStore((s) => s.reported);
  const { playerPos } = useGameContext();
  // Everyone starts with the same rides in the same garage spots: where one of
  // yours already sits, theirs is not drawn on top of it (yours is right there).
  const mine = useFourWheeler3dStore((st) => st.progress.adventure.fleet);
  const own = useMemo(() => Object.values(mine).filter((v) => v.parked).map(rideBox), [mine]);
  // Look again every second, so rides come into view as you drive up to them.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  // A ride a friend drives is drawn where they drive it, not parked too.
  const cars = useMultiplayerStore((s) => s.cars);
  const entries = useMemo(() => {
    void tick;
    const near = playerPos.current;
    return Object.entries(fleets)
      .filter(([pid]) => !reported[pid])
      .flatMap(([pid, list]) => list.map((e) => ({ pid, e })))
      .filter(({ pid, e }) => !lentOut(cars, pid, e.k))
      .filter(({ e }) => e.t || (Math.hypot(e.x - near.x, e.z - near.z) < REMOTE_FLEET_DRAW && !sameSpotAsOwn(e, own)));
  }, [fleets, reported, own, tick, playerPos, cars]);
  // Towed trailers glide to each new pose; parked ones just sit. Overlaps ease you out.
  useFrame((_, dt) => {
    const me = playerPos.current;
    const myHalf = rideHalf(localRide());
    const mineBox = flatBox(me.x, me.z, myHalf, localPose.h);
    const k = 1 - Math.exp(-dt * 8);
    for (const { pid, e } of entries) {
      const id = remoteFleetId(pid, e.k);
      if (e.t) {
        const cur = trailerTransforms.get(id);
        if (!cur) trailerTransforms.set(id, { position: { x: e.x, y: e.y, z: e.z }, heading: e.h });
        else {
          cur.position.x += (e.x - cur.position.x) * k;
          cur.position.y += (e.y - cur.position.y) * k;
          cur.position.z += (e.z - cur.position.z) * k;
          cur.heading += Math.atan2(Math.sin(e.h - cur.heading), Math.cos(e.h - cur.heading)) * k;
        }
      }
      const f = rideFootprint(e.r);
      const theirs = flatBox(e.x, e.z, [f.halfX, 1, f.halfZ], e.h);
      if (Math.abs(e.y - me.y) > myHalf[1] + 3 || rideAlong.active) continue;
      const inside = pushOut(mineBox, theirs);
      if (inside) nudgeOut(id, inside, performance.now());
      if (Math.hypot(e.x - me.x, e.z - me.z) < Math.max(theirs.halfX, theirs.halfZ) + 6) markRemoteContact();
    }
  });
  useEffect(() => {
    const ids = entries.filter(({ e }) => e.t).map(({ pid, e }) => remoteFleetId(pid, e.k));
    return () => {
      for (const id of ids) trailerTransforms.delete(id);
    };
  }, [entries]);
  return (
    <>
      {entries.map(({ pid, e }) => (
        <RemoteParked key={`${remoteFleetId(pid, e.k)}:${e.r}:${e.t ? "t" : "p"}`} pid={pid} e={e} />
      ))}
    </>
  );
}

const remoteFleetId = (pid: string, key: string) => `mp-${pid}-${key}`;


/** One shared parked ride as a fleet ride of yours would look (components/Fleet.tsx ParkedVehicle). */
const RemoteParked = memo(function RemoteParked({ pid, e }: { pid: string; e: FleetEntry }) {
  const id = remoteFleetId(pid, e.k);
  const visual = remoteVisual(e.r);
  // A towed trailer follows trailerTransforms; a parked ride is placed once per move.
  const vehicle = useMemo(
    () => asFleetVehicle(id, e),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, e.r, e.p, e.m, e.t ? 0 : e.x, e.t ? 0 : e.z, e.t ? 0 : e.h],
  );
  if (visual === "box") {
    const f = rideFootprint(e.r);
    return (
      <RigidBody type="fixed" colliders={false} position={[e.x, e.y, e.z]} rotation={[0, e.h, 0]}>
        <CuboidCollider args={[f.halfX, 1, f.halfZ]} position={[0, 1, 0]} />
        <mesh position={[0, 1, 0]} castShadow>
          <boxGeometry args={[f.halfX * 2, 2, f.halfZ * 2]} />
          <meshStandardMaterial color={e.p} roughness={0.6} />
        </mesh>
      </RigidBody>
    );
  }
  return <ParkedVehicle vehicle={vehicle} />;
});



