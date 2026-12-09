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
import { isRideType, LIMITS, type Anim, type ClientMessage, type RideType } from "../../multiplayer/protocol";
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
/** A remote body moving faster than this (m/s) passes through you. */
const MAX_SOLID_SPEED = 25;
/** Remote players you are still overlapping (ghosts): no bumps with them yet. */
const ghosts = new Set<string>();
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
function localPresence(): { ride: RideType; paint: string; anim: Anim } {
  const s = useFourWheeler3dStore.getState();
  const a = s.progress.adventure;
  const active = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
  const riding = ["vehicle", "boat", "aircraft"].includes(s.mode) && active && isRideType(active.type);
  const hex = (c: string | undefined, fallback: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : fallback);
  if (riding && active)
    return { ride: active.type as RideType, paint: hex(active.paint, "#e0241f"), anim: s.mode === "aircraft" ? "fly" : "ride" };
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
  const last = useRef({ sentAt: 0, x: 0, y: 0, z: 0, h: 0, anim: "" as Anim | "", ride: "", paint: "" });
  const lastSent = useRef<ClientMessage | null>(null);
  const previous = useRef<THREE.Vector3 | null>(null);
  const velocity = useRef(new THREE.Vector3());
  const bumpedAt = useRef(new Map<string, number>());
  const euler = useMemo(() => new THREE.Euler(), []);
  const puff = useRef<THREE.Group>(null);
  const bubble = useMultiplayerStore((s) => (s.myId ? s.bubbles[s.myId] : undefined));
  const bonk = useMultiplayerStore((s) => s.bonk);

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
    const changed = anim !== l.anim || me.ride !== l.ride || me.paint !== l.paint;
    const gap = now - l.sentAt;
    if ((gap >= 1000 / LIMITS.tickHz && (moved || changed)) || gap >= 1000) {
      const pose: ClientMessage = { t: "s", x: p.x, y: p.y, z: p.z, h, v: speed, a: anim, r: me.ride, p: me.paint };
      if (send(pose)) {
        last.current = { sentAt: now, x: p.x, y: p.y, z: p.z, h, anim, ride: me.ride, paint: me.paint };
        lastSent.current = pose;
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
  // A player who appears right on top of you (everyone starts at the garage)
  // is a ghost until you are apart; only then do you bump into each other.
  const solid = useRef(false);
  const lastPose = useRef<{ x: number; y: number; z: number } | null>(null);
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
    const hidden = !pose || pose.a === "hidden" || away;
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
    const myHalf = rideHalf(localRide());
    const reach = Math.max(half[0], half[2]) + Math.max(myHalf[0], myHalf[2]);
    const gap = Math.hypot(pose.x - me.x, pose.z - me.z);
    const apart = gap > reach + 0.5 || Math.abs(pose.y - me.y) > 4;
    // Any overlap at all (somebody appears on top of you, or parks on you):
    // a ghost until you are apart, so nobody is ever trapped or launched.
    const overlapping = gap < reach * 0.8 && Math.abs(pose.y - me.y) <= 4;
    // A body sliding faster than any ride drives (a teleport, a jet passing
    // low, or a cheat) must not hit you at that speed either.
    const last = lastPose.current;
    const moved = last ? Math.hypot(pose.x - last.x, pose.y - last.y, pose.z - last.z) / Math.max(dt, 1e-3) : 0;
    lastPose.current = { x: pose.x, y: pose.y, z: pose.z };
    const tooFast = moved > MAX_SOLID_SPEED || pose.a === "fly";
    if (apart) solid.current = true;
    else if (overlapping) solid.current = false;
    if (tooFast) solid.current = false;
    if (solid.current) ghosts.delete(id);
    else ghosts.add(id);
    if (rb && rb.isEnabled() !== solid.current) rb.setEnabled(solid.current);
    rb?.setNextKinematicTranslation({ x: pose.x, y: pose.y, z: pose.z });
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
            <RemoteRide type={ride} paint={player.p} />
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

/** Another player's ride, drawn like a parked one (no physics of its own). */
const RemoteRide = memo(function RemoteRide({ type, paint }: { type: RideType; paint: string }) {
  if (militarySpec(type)) return <ArmyModel type={type} paint={paint} />;
  if (isWaterVehicle(type) || isAirVehicle(type)) return <TransportModel type={type} paint={paint} />;
  const t = tuningFor(type);
  const pose = parkedPose(t);
  const two = BIKES.has(type);
  return (
    <>
      <VehicleModel id={type} tuning={t} paint={paint} mud={0} parts={[]} detail="parked" lightsEnabled={false} />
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
