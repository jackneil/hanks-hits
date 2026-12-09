"use client";
/**
 * The pull-behind mower's deck (lib/mowerSwitch.ts). Switched OFF the deck
 * sits raised and the blades are still; switched ON it drops to cutting
 * height and the three blades (and the pulleys on top) spin. Built once, no
 * allocation per frame.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { FleetVehicle } from "../../lib/adventureTypes";
import { useActivitiesSession } from "../../lib/activitiesSession";
import { hitchedMower } from "../../lib/mowerSwitch";
import { useFourWheeler3dStore } from "../../lib/store";
import { paintFinish, solidFinish } from "./materials";

/** How far the deck lifts when the mower is off, meters. */
export const MOWER_DECK_LIFT = 0.16;
const BLADE_X = [-0.62, 0, 0.62];

export function MowerDeck({ v, width, length }: { v: FleetVehicle; width: number; length: number }) {
  const deck = useRef<THREE.Group>(null);
  const spinners = useRef<(THREE.Group | null)[]>([]);
  const state = useRef({ lift: 1, spin: 0 });
  const shapes = useMemo(
    () => ({
      housing: new THREE.BoxGeometry(width, 0.32, length),
      skirt: new THREE.BoxGeometry(width + 0.08, 0.08, length + 0.08),
      motor: new THREE.BoxGeometry(0.55, 0.45, 0.6),
      blade: new THREE.BoxGeometry(0.62, 0.02, 0.09),
      pulley: new THREE.CylinderGeometry(0.17, 0.17, 0.06, 14),
      spoke: new THREE.BoxGeometry(0.3, 0.07, 0.05),
    }),
    [width, length],
  );
  const steel = useMemo(() => solidFinish("#c9ccd0"), []);
  const dark = useMemo(() => solidFinish("#26292b"), []);
  useFrame((_, delta) => {
    const store = useFourWheeler3dStore.getState();
    const act = useActivitiesSession.getState().liveActivities ?? store.progress.adventure.activities;
    const on = !store.isPaused && hitchedMower(store.progress.adventure, store.mode) === v.id && act.mowerOn;
    const s = state.current,
      dt = Math.min(delta, 0.1);
    // About 0.4 s to drop or lift, and the blades spin up and down smoothly.
    s.lift += ((on ? 0 : 1) - s.lift) * Math.min(1, dt * 7);
    s.spin += ((on ? 40 : 0) - s.spin) * Math.min(1, dt * 3);
    if (deck.current) deck.current.position.y = s.lift * MOWER_DECK_LIFT;
    for (const g of spinners.current) if (g) g.rotation.y += s.spin * dt;
  });
  const paint = paintFinish(v.paint || "#6e7673", v.mud);
  return (
    <group ref={deck} name="mower-deck">
      <mesh geometry={shapes.housing} material={paint} position={[0, 0.18, 0]} castShadow />
      <mesh geometry={shapes.skirt} material={dark} position={[0, 0.04, 0]} />
      <mesh geometry={shapes.motor} material={solidFinish("#496e3b")} position={[0, 0.56, length * 0.22]} castShadow />
      {BLADE_X.map((x, i) => (
        <group key={x}>
          {/* Under the deck: the blade itself. */}
          <group position={[x, -0.01, -0.1]} ref={(g) => void (spinners.current[i * 2] = g)}>
            <mesh geometry={shapes.blade} material={steel} />
          </group>
          {/* On top: the pulley you can see spin from the driver's seat. */}
          <group position={[x, 0.37, -0.1]} ref={(g) => void (spinners.current[i * 2 + 1] = g)}>
            <mesh geometry={shapes.pulley} material={dark} />
            <mesh geometry={shapes.spoke} material={steel} position={[0, 0.02, 0]} />
          </group>
        </group>
      ))}
    </group>
  );
}
export default MowerDeck;
