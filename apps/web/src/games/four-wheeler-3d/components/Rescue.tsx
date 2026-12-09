"use client";

/**
 * The rescue chopper.
 *
 * Drive past the edge of the ground and there is nothing left to hold you
 * up. Instead of ending the trip, this watches where the rider is and, when
 * they go over the side, flies a chopper out, hooks the ride on a rope and
 * carries it back over the map. Nothing else changes: same ride, same money,
 * same everything. See lib/rescue.ts for the flight math.
 *
 * The flight lives in a ref, not in state, so a whole rescue costs one React
 * render to show the chopper and one to take it away.
 */

import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { heightAt } from "../lib/terrain";
import {
  advanceRescue,
  chopperPose,
  createRescue,
  headingToCenter,
  isOffMap,
  rescueReady,
  rescueTarget,
  ridePose,
  ropeLength,
  type RescueState,
} from "../lib/rescue";
import { TransportModel } from "./models/TransportModel";

/** Rides the chopper comes out for. Everything else is left alone. */
const RESCUED_MODES = ["vehicle", "boat", "foot"];
/** How often to look at where the rider is. Going over the side is rare. */
const CHECK_SECONDS = 0.25;
/** How often the ride itself is moved while it is hanging on the rope. */
const MOVE_SECONDS = 0.05;

export function Rescue() {
  const [flying, setFlying] = useState(false);
  const flight = useRef<RescueState | null>(null);
  const check = useRef(0);
  const move = useRef(0);
  const sway = useRef(0);
  const endedAt = useRef(-Infinity);
  const chopper = useRef<THREE.Group>(null);
  const rope = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const store = useFourWheeler3dStore.getState();
    const session = useAdventureSession.getState();
    // A paused world, or an open panel (which pauses physics), waits.
    if (!store.hasStarted || store.isPaused || session.panel) return;

    const active = flight.current;
    if (active) {
      sway.current += dt;
      const next = advanceRescue(active, dt);
      flight.current = next;
      const finished = next.phase === "done";
      move.current += dt;
      // Teleporting the ride a few times a second reads as smooth flying and
      // costs far less than a store write on every single frame.
      if (finished || move.current >= MOVE_SECONDS) {
        move.current = 0;
        session.relocate(ridePose(next), headingToCenter(next.to.x, next.to.z));
      }
      if (chopper.current) {
        const c = chopperPose(next);
        chopper.current.position.set(
          c.x + Math.sin(sway.current * 1.3) * 0.6,
          c.y + Math.sin(sway.current * 2.1) * 0.25,
          c.z + Math.cos(sway.current * 1.1) * 0.6,
        );
        chopper.current.rotation.z = Math.sin(sway.current * 1.3) * 0.06;
      }
      if (rope.current) {
        const length = ropeLength(next);
        rope.current.visible = length > 0.05;
        rope.current.scale.y = Math.max(0.001, length);
        rope.current.position.y = -length / 2;
      }
      if (finished) {
        endedAt.current = performance.now() / 1000;
        flight.current = null;
        setFlying(false);
        useAdventureSession.setState({ rescue: null });
        store.setHint("🚁 Back on solid ground. Drive safe!");
      } else if (next.phase !== active.phase) {
        useAdventureSession.setState({ rescue: { phase: next.phase } });
      }
      return;
    }

    check.current += dt;
    if (check.current < CHECK_SECONDS) return;
    check.current = 0;

    const p = session.playerSnapshot;
    if (!isOffMap(p.x, p.z, p.y)) return;
    const mode = store.mode;

    // A plane or a chopper of their own just gets turned around: there is
    // nothing to hook up there, and they can fly straight home themselves.
    if (mode === "aircraft") {
      const turn = rescueTarget(p.x, p.z);
      session.relocate(
        { x: turn.x, y: p.y, z: turn.z },
        headingToCenter(turn.x, turn.z),
      );
      store.setHint("✈️ The sky ends out there! I turned you back around.");
      return;
    }
    if (!RESCUED_MODES.includes(mode)) return;
    if (!rescueReady(performance.now() / 1000, endedAt.current)) return;

    const target = rescueTarget(p.x, p.z);
    // If they already fell into the empty part, start the lift from ground
    // level so the rope is not a mile long.
    const started = createRescue(
      { x: p.x, y: Math.max(p.y, heightAt(p.x, p.z)), z: p.z },
      {
        x: target.x,
        y: Math.max(0, heightAt(target.x, target.z)) + 0.6,
        z: target.z,
      },
    );
    flight.current = started;
    move.current = 0;
    sway.current = 0;
    setFlying(true);
    useAdventureSession.setState({ rescue: { phase: started.phase } });
    store.setHint(
      "🚁 Whoa, you drove off the map! The rescue chopper is coming.",
    );
  });

  if (!flying) return null;
  return (
    <group ref={chopper}>
      <TransportModel type="chopper" paint="#e2b33c" running />
      <mesh ref={rope} position={[0, -1, 0]}>
        {/* A one meter tall rope, stretched to reach whatever hangs below. */}
        <cylinderGeometry args={[0.05, 0.05, 1, 6]} />
        <meshStandardMaterial color="#2b2f33" />
      </mesh>
    </group>
  );
}

export default Rescue;
