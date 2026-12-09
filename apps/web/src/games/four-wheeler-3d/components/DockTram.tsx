"use client";

/**
 * The Marina Express dock tram (lib/dockTram.ts): a little open rail car on
 * the track along the side of the Marina dock. Tap "🚋 Ride the dock tram",
 * pick one of your boats, and it glides you to that boat's slip. Then you
 * hop off yourself and get in your boat. It holds still while anyone stands
 * on the track in front of it, and you can't fall out while it moves.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { useGameContext } from "../lib/gameContext";
import {
  SHORE_STOP_X,
  TRACK_Z,
  TRAM_BOARD_RANGE,
  TRAM_LENGTH,
  TRAM_WIDTH,
  hopOffSpot,
  stepTram,
  trackBlocked,
  trackHeightAt,
  tramLink,
  tramSeat,
  tramStops,
  useTramHud,
} from "../lib/dockTram";
import { signTexture } from "./army/armyTextures";

const HEADING = Math.PI / 2;

export function DockTram() {
  const body = useRef<RapierRigidBody>(null);
  const seen = useRef(useAdventureSession.getState().action?.id ?? -1);
  const goingTo = useRef<string | null>(null);
  const { playerPos } = useGameContext();
  const hudClock = useRef(0);

  useEffect(() => {
    const handle = () => {
      const session = useAdventureSession.getState(),
        action = session.action;
      if (!action || action.id === seen.current || !action.name.startsWith("tram:")) return;
      seen.current = action.id;
      const store = useFourWheeler3dStore.getState(),
        hud = useTramHud.getState(),
        t = tramLink.tram,
        me = session.playerSnapshot;
      const command = action.name.slice(5);
      const near =
        Math.hypot(me.x - t.x, me.z - TRACK_Z) <= TRAM_BOARD_RANGE && Math.abs(me.y - trackHeightAt(t.x)) < 3;
      if (command === "close") {
        hud.set({ picking: false });
      } else if (command === "open") {
        if (t.riding || (store.mode === "foot" && near)) hud.set({ picking: true });
        else store.setHint("Walk up to the dock tram to ride it.");
      } else if (command === "call") {
        if (t.riding || t.target !== null) return;
        t.target = SHORE_STOP_X;
        goingTo.current = "shore";
        store.setHint("🚋 The dock tram is coming back to the shore for you!");
      } else if (command === "go") {
        const stop = tramStops(store.progress.adventure, t.x).find((s) => s.id === action.payload);
        if (!stop) return;
        if (!t.riding) {
          if (store.mode !== "foot" || !near) {
            store.setHint("Walk up to the dock tram to ride it.");
            return;
          }
          t.riding = true;
          tramLink.seat.active = true;
        }
        if (t.target !== null && t.speed > 0.2) return;
        t.target = stop.x;
        goingTo.current = stop.label;
        hud.set({ picking: false, riding: true, heading: stop.label });
        store.setHint(`🚋 Next stop: ${stop.label}. Hold on!`);
      } else if (command === "hop") {
        if (!t.riding || t.target !== null) return;
        t.riding = false;
        tramLink.seat.active = false;
        const spot = hopOffSpot(t.x);
        session.relocate(spot, HEADING);
        hud.set({ riding: false, picking: false, heading: null });
        store.setHint("You hopped off! Walk up to your boat and tap 🚗 Get in.");
      }
    };
    return useAdventureSession.subscribe(handle);
  }, []);

  // Leaving the game world (a teleport into a ride, space...) lets go of the seat.
  useEffect(
    () => () => {
      tramLink.seat.active = false;
      tramLink.tram.riding = false;
      useTramHud.getState().set({ picking: false, riding: false, moving: false, waiting: false, heading: null });
    },
    [],
  );

  useFrame((_, raw) => {
    const dt = Math.min(0.05, raw);
    const store = useFourWheeler3dStore.getState();
    const t = tramLink.tram;
    if (t.riding && store.mode !== "foot") {
      t.riding = false;
      tramLink.seat.active = false;
    }
    // Got in a ride (or onto a horse) with the stop picker open: close it.
    if (store.mode !== "foot" && useTramHud.getState().picking) useTramHud.getState().set({ picking: false });
    if (store.hasStarted && !store.isPaused) {
      const walker = t.riding || store.mode !== "foot" ? null : { x: playerPos.current.x, z: playerPos.current.z };
      const blocked = trackBlocked(t, walker) && Math.abs(playerPos.current.y - trackHeightAt(t.x)) < 2.5;
      if (stepTram(t, dt, blocked)) {
        const where = goingTo.current;
        goingTo.current = null;
        if (t.riding)
          store.setHint(
            where === "Back to shore"
              ? "🚋 Back at the shore! Tap Hop off."
              : `🚋 Here we are: ${where}! Tap Hop off, then get in your boat.`,
          );
      }
      if (blocked && t.waited > 0 && t.waited < dt * 1.5)
        store.setHint("🚋 The tram waits: someone is standing on the track!");
    }
    const y = trackHeightAt(t.x);
    body.current?.setNextKinematicTranslation({ x: t.x, y, z: TRACK_Z });
    if (tramLink.seat.active) Object.assign(tramLink.seat, tramSeat(t.x), { heading: HEADING });
    hudClock.current += dt;
    if (hudClock.current > 0.15) {
      hudClock.current = 0;
      const hud = useTramHud.getState();
      const moving = t.target !== null,
        waiting = t.waited > 0;
      if (hud.riding !== t.riding || hud.moving !== moving || hud.waiting !== waiting)
        hud.set({ riding: t.riding, moving, waiting, ...(moving ? {} : { heading: null }) });
    }
  });

  return (
    <RigidBody
      ref={body}
      type="kinematicPosition"
      colliders={false}
      position={[tramLink.tram.x, trackHeightAt(tramLink.tram.x), TRACK_Z]}
      rotation={[0, HEADING, 0]}
      name="dock-tram"
    >
      {/* The floor and the low sides (you sit inside; walkers bump into it). */}
      <CuboidCollider args={[TRAM_WIDTH / 2, 0.55, TRAM_LENGTH / 2]} position={[0, 0.65, 0]} />
      <TramModel />
    </RigidBody>
  );
}

/** The car: bench seats, a striped canopy, railings and a little headlight. */
function TramModel() {
  const sign = useMemo(
    () => signTexture("MARINA EXPRESS", { bg: "#1f4f7a", fg: "#f7f3e8", star: false, width: 1024, height: 192 }),
    [],
  );
  const L = TRAM_LENGTH,
    W = TRAM_WIDTH;
  const body = "#1f4f7a",
    trim = "#f2efe6",
    rail = "#c9ccc6";
  return (
    <group>
      {/* Wheels on the rails. */}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * 0.5, 0.2, sz * (L / 2 - 0.6)]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.2, 0.2, 0.12, 12]} />
            <meshStandardMaterial color="#2b2f31" metalness={0.6} roughness={0.4} />
          </mesh>
        )),
      )}
      {/* Chassis and floor. */}
      <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
        <boxGeometry args={[W, 0.32, L]} />
        <meshStandardMaterial color={body} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.6, 0]} receiveShadow>
        <boxGeometry args={[W - 0.1, 0.04, L - 0.1]} />
        <meshStandardMaterial color="#8c7a64" roughness={0.9} />
      </mesh>
      {/* Bench seats facing forward. */}
      {[-0.7, 0.5].map((z) => (
        <group key={z} position={[0, 0, z]}>
          <mesh position={[0, 0.9, 0]} castShadow>
            <boxGeometry args={[W - 0.3, 0.1, 0.5]} />
            <meshStandardMaterial color="#b0543a" roughness={0.7} />
          </mesh>
          <mesh position={[0, 1.2, -0.27]} castShadow>
            <boxGeometry args={[W - 0.3, 0.5, 0.08]} />
            <meshStandardMaterial color="#b0543a" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.74, 0]}>
            <boxGeometry args={[0.1, 0.3, 0.3]} />
            <meshStandardMaterial color={rail} metalness={0.6} />
          </mesh>
        </group>
      ))}
      {/* Railings all around, with a gap on the walkway side (local -x, the
          north side once the car faces out along +x) to climb in and out. */}
      {[-1, 1].map((sz) => (
        <mesh key={`end${sz}`} position={[0, 1.15, sz * (L / 2 - 0.05)]}>
          <boxGeometry args={[W - 0.1, 0.06, 0.06]} />
          <meshStandardMaterial color={rail} metalness={0.6} />
        </mesh>
      ))}
      {[-1, 1].map((sx) => (
        <mesh key={`side${sx}`} position={[sx * (W / 2 - 0.05), 1.15, sx > 0 ? 0 : -L / 4]}>
          <boxGeometry args={[0.06, 0.06, sx > 0 ? L - 0.1 : L / 2]} />
          <meshStandardMaterial color={rail} metalness={0.6} />
        </mesh>
      ))}
      {/* Canopy on four posts, with the MARINA EXPRESS board on both sides. */}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`post${sx}${sz}`} position={[sx * (W / 2 - 0.08), 1.6, sz * (L / 2 - 0.08)]}>
            <cylinderGeometry args={[0.04, 0.04, 2, 8]} />
            <meshStandardMaterial color={rail} metalness={0.6} />
          </mesh>
        )),
      )}
      <mesh position={[0, 2.62, 0]} castShadow>
        <boxGeometry args={[W + 0.2, 0.08, L + 0.3]} />
        <meshStandardMaterial color={trim} roughness={0.6} />
      </mesh>
      {[-1, 1].map((sx) => (
        <mesh key={`sign${sx}`} position={[sx * (W / 2 + 0.11), 2.45, 0]} rotation={[0, (sx * Math.PI) / 2, 0]}>
          <planeGeometry args={[L, 0.5]} />
          <meshStandardMaterial map={sign} roughness={0.7} />
        </mesh>
      ))}
      {/* A little headlight at the front, and a tail light. */}
      <mesh position={[0, 0.55, L / 2 + 0.02]}>
        <circleGeometry args={[0.12, 16]} />
        <meshStandardMaterial color="#fff6d8" emissive="#fff1c0" emissiveIntensity={2} />
      </mesh>
      <mesh position={[0, 0.55, -L / 2 - 0.02]} rotation={[0, Math.PI, 0]}>
        <circleGeometry args={[0.08, 12]} />
        <meshStandardMaterial color="#ff4a3a" emissive="#ff2a1a" emissiveIntensity={1.4} />
      </mesh>
    </group>
  );
}
