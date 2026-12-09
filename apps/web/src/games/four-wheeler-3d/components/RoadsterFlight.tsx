"use client";
/**
 * The Tesla Roadster's SpaceX package in the 3D world (lib/teslaRoadster.ts):
 * the thruster jets, the 🚀 Thrusters / ✈️ Fly / 🛬 Land buttons, the O key,
 * and the switch between driving (Vehicle.tsx) and flying (Transport.tsx).
 *
 * Flying reuses the aircraft system: the store's mode becomes "aircraft",
 * so Transport.tsx flies the Roadster with Climb / Level / Descend, and the
 * camera, HUD and parking all work the way they do for a plane. Landing
 * flips it back to "vehicle" on its wheels.
 */
import { unhitchForMode } from "../lib/activities";
import { addBarrelRoll } from "../lib/teslaStats";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { create } from "zustand";
import { keyBelongsToTarget } from "@/shared/lib/keyboardTarget";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { heightAt } from "../lib/terrain";
import { sounds } from "../lib/sounds";
import { liveFuelLevel, spendFuel } from "../lib/fuelSession";
import { parkedPose, tuningFor } from "../lib/vehicles";
import {
  fanImpulse,
  jumpSpeed,
  roadsterGrip,
  ROLL_RATE,
  ROLL_SECONDS,
  thrusterFlightStep,
  THRUST_BURN,
  thrustImpulse,
} from "../lib/roadsterPhysics";
import {
  LANDING_PAD_WORLD,
  LOOP_RADIUS,
  onStuntRamp,
  PEEL_HINT,
  rampPeel,
} from "../lib/stuntRamp";
import {
  isRoadster,
  roadsterToggle,
  THRUST_COOLDOWN,
  THRUST_KEY,
  thrustCheck,
  jumpCost,
  hasLongBattery,
  roadsterBurnRate,
} from "../lib/teslaRoadster";
import { transportTuning } from "../lib/transport";
import { toggleVault, useVault, vaultLabel } from "../lib/cybertruck";

/** Shared between the ground car, the flying car and the buttons. */
export const useRoadsterFx = create<{
  jetUntil: number;
  landing: boolean;
  fans: boolean;
  airborne: boolean;
  cloud: { x: number; y: number; z: number; at: number } | null;
}>(() => ({
  jetUntil: 0,
  landing: false,
  fans: false,
  airborne: false,
  cloud: null,
}));

/** Show the jets for a moment and play the whoosh. */
export function fireJets(ms = 800) {
  useRoadsterFx.setState({ jetUntil: performance.now() + ms });
  const store = useFourWheeler3dStore.getState();
  sounds.setEnabled(store.progress.settings.soundEnabled);
  sounds.playWhoosh(ms / 1000 + 0.2);
}

function activeRide() {
  const store = useFourWheeler3dStore.getState();
  const a = store.progress.adventure;
  const v = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
  return { store, a, v };
}

/** Write where the Roadster is and how it rides, then switch the mode. */
function switchRoadster(to: "vehicle" | "aircraft", heading: number, y: number) {
  const { store, v } = activeRide();
  const s = useAdventureSession.getState();
  if (!v) return;
  const p = s.playerSnapshot;
  const position = { x: p.x, y, z: p.z };
  const dropTrailer = unhitchForMode(v, to);
  store.updateProgress((prev) => ({
    ...prev,
    adventure: {
      ...prev.adventure,
      rider: { ...prev.adventure.rider, mode: to, position, heading },
      fleet: {
        ...prev.adventure.fleet,
        [v.id]: { ...prev.adventure.fleet[v.id], position, heading, parked: false, ...(dropTrailer ? { hitch: null } : {}) },
      },
    },
  }));
  store.setMode(to);
  // A trailer can't follow into the sky or the sea (lib/activities.ts unhitchForMode).
  if (dropTrailer) store.setHint(dropTrailer.hint);
  s.relocate(position, heading);
}

/** ✈️ Fly: lift off from driving. */
export function startRoadsterFlight() {
  const { store, v } = activeRide();
  if (!v || !isRoadster(v.type) || store.mode !== "vehicle") return;
  const next = roadsterToggle("drive", { battery: liveFuelLevel(), speedMs: 0 });
  store.setHint(next.hint);
  if (next.mode !== "fly") return;
  const s = useAdventureSession.getState();
  const p = s.playerSnapshot;
  useRoadsterFx.setState({ landing: false });
  fireJets(1400);
  switchRoadster(
    "aircraft",
    p.heading,
    Math.max(0, heightAt(p.x, p.z)) + transportTuning("tesla").deckHeight + 0.3,
  );
}

/** 🛬 Land: Transport.tsx brings it down and calls finishRoadsterLanding. */
export function landRoadster() {
  const { store, v } = activeRide();
  if (!v || !isRoadster(v.type) || store.mode !== "aircraft") return;
  const next = roadsterToggle("fly", { battery: liveFuelLevel(), speedMs: 0 });
  store.setHint(next.hint);
  useRoadsterFx.setState({ landing: true });
  useAdventureSession.getState().requestAction("tesla:land");
}

/** The wheels touched down: back to driving, right where it landed. */
export function finishRoadsterLanding(heading: number) {
  const p = useAdventureSession.getState().playerSnapshot;
  const groundY = Math.max(0, heightAt(p.x, p.z));
  useRoadsterFx.setState({
    landing: false,
    cloud: { x: p.x, y: groundY, z: p.z, at: performance.now() },
  });
  fireJets(600);
  switchRoadster("vehicle", heading, groundY + 1);
  useFourWheeler3dStore.getState().setHint("Touchdown! 🛞 You're driving again.");
}

/** The O key fires the thrusters in the Roadster, driving or flying. */
export function RoadsterKeys() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== THRUST_KEY || e.repeat || keyBelongsToTarget(e)) return;
      const { store, v } = activeRide();
      if (!store.hasStarted || store.isPaused || useAdventureSession.getState().panel) return;
      if (!v || !isRoadster(v.type) || !["vehicle", "aircraft"].includes(store.mode)) return;
      e.preventDefault();
      useAdventureSession.getState().requestAction("tesla:thrust");
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);
  return null;
}

/** What the ground Roadster is doing between physics steps. */
const ground = {
  seen: -1,
  cooldown: 0,
  burn: 0,
  rollLeft: 0,
  /** Flying on thrusters with the wheels off the ground (hop, roll, ramp). */
  thrusting: false,
  /** Off the end of the stunt ramp: the thrusters aim for the landing pad. */
  stunt: false,
  wasOnRamp: 0,
  peelHinted: false,
};

/**
 * Extra battery per second while driving (Vehicle.tsx passes it to
 * fuelTick): fans on, and the thrusters while they blast.
 */
export function roadsterDrain(id: string): number {
  if (!isRoadster(id)) return 0;
  return roadsterBurnRate({ fans: useRoadsterFx.getState().fans, thrusting: ground.burn > 0 }, activeLongBattery());
}

/** Does the ride being driven have the long-lasting battery? */
export function activeLongBattery(): boolean {
  const a = useFourWheeler3dStore.getState().progress.adventure;
  return hasLongBattery(a.activeVehicleId ? a.fleet[a.activeVehicleId]?.parts : undefined);
}

/** Fans on: much more grip, and the Mudfest hill's slick clay stops mattering. */
export function roadsterGripFactor(id: string): number {
  return isRoadster(id) ? roadsterGrip(useRoadsterFx.getState().fans) : 1;
}

const v3 = new THREE.Vector3();
const quat = new THREE.Quaternion();

/**
 * One physics step of the Roadster's stunts on the ground (Vehicle.tsx calls
 * this every step with its chassis and how many wheels touch). Thrusters,
 * the high hop, the barrel roll, the suction fans, the stunt ramp's flight
 * and the soft thruster landing all live here. Any other ride only gets the
 * stunt ramp's "glass top" rule.
 */
export function roadsterStep(
  chassis: RapierRigidBody,
  id: string,
  wheelsDown: number,
  dt: number,
) {
  const store = useFourWheeler3dStore.getState();
  const tuning = tuningFor(id);
  const p = chassis.translation();
  const r = chassis.rotation();
  quat.set(r.x, r.y, r.z, r.w);
  const up = v3.set(0, 1, 0).applyQuaternion(quat);
  const upV = { x: up.x, y: up.y, z: up.z };
  const groundY = Math.max(0, heightAt(p.x, p.z));
  const onRamp = onStuntRamp(p.x, p.z, 1);
  const lv = chassis.linvel();
  const fx = useRoadsterFx.getState();
  const roadster = isRoadster(id);

  // The glass top of the stunt ramp: no fans, no hanging on.
  const peel = rampPeel(
    tuning.mass,
    upV,
    p.y - groundY,
    onRamp && wheelsDown >= 1,
    roadster && fx.fans,
    dt,
    lv,
  );
  if (peel.x || peel.y || peel.z) {
    chassis.applyImpulse(peel, true);
    if (!ground.peelHinted) {
      ground.peelHinted = true;
      store.setHint(PEEL_HINT);
    }
  } else if (!onRamp) ground.peelHinted = false;
  if (!roadster) return;

  ground.cooldown = Math.max(0, ground.cooldown - dt);
  const action = useAdventureSession.getState().action;
  if (action && action.id !== ground.seen) {
    ground.seen = action.id;
    const battery = liveFuelLevel();
    if (action.name === "tesla:thrust") {
      const check = thrustCheck(id, battery, ground.cooldown);
      if (check.ok) {
        ground.cooldown = THRUST_COOLDOWN;
        ground.burn = THRUST_BURN;
        fireJets(THRUST_BURN * 1000);
      } else if (check.hint) store.setHint(check.hint);
    }
    if (action.name === "tesla:jump") {
      const check = thrustCheck(id, battery, ground.cooldown);
      if (!check.ok) {
        if (check.hint) store.setHint(check.hint);
      } else if (wheelsDown < 3) store.setHint("Jump from the ground: get all four wheels down first.");
      else {
        ground.cooldown = THRUST_COOLDOWN;
        // Straight up about 9 m, keeping all the speed it had.
        chassis.applyImpulse({ x: 0, y: tuning.mass * (jumpSpeed() - Math.max(0, lv.y)), z: 0 }, true);
        ground.thrusting = true;
        spendFuel(jumpCost(activeLongBattery()));
        fireJets(900);
        store.setHint("🦘 Thruster jump! Tap Barrel roll while you're up there!");
      }
    }
    if (action.name === "tesla:roll") {
      if (wheelsDown > 0) store.setHint("Barrel rolls happen in the air. Jump first! 🦘");
      else if (ground.rollLeft <= 0) {
        ground.rollLeft = ROLL_SECONDS;
        ground.thrusting = true;
        addBarrelRoll();
        fireJets(ROLL_SECONDS * 1000);
      }
    }
    if (action.name === "tesla:fans") {
      const fans = !fx.fans;
      useRoadsterFx.setState({ fans });
      store.setHint(
        fans
          ? "🌬️ Suction fans ON! You stick to the road, even steep hills and upside down. They use lots of battery."
          : "Suction fans off.",
      );
    }
  }

  // Thruster launch: a hard shove along the nose for about a second.
  if (ground.burn > 0) {
    const nose = v3.set(0, 0, 1).applyQuaternion(quat);
    nose.y = 0;
    nose.normalize();
    // A launch boost, not a way past its top speed.
    if (lv.x * nose.x + lv.z * nose.z < tuning.maxSpeed)
      chassis.applyImpulse(thrustImpulse(tuning.mass, { x: nose.x, y: 0, z: nose.z }, dt, ground.burn), true);
    ground.burn -= dt;
  }

  // Suction fans: pull the car onto whatever its wheels touch.
  if (fx.fans) chassis.applyImpulse(fanImpulse(tuning.mass, upV, dt, wheelsDown), true);

  // Off the end of the stunt ramp, high up: the thrusters take over.
  if (onRamp && wheelsDown >= 2 && p.y - groundY > 3) ground.wasOnRamp = 0.6;
  else ground.wasOnRamp = Math.max(0, ground.wasOnRamp - dt);
  if (fx.fans && ground.wasOnRamp > 0 && wheelsDown === 0 && p.y - groundY > LOOP_RADIUS && !ground.stunt) {
    ground.stunt = true;
    ground.thrusting = true;
    fireJets(1500);
    store.setHint("🚀 Thrusters! Flipping over the Teslas...");
  }

  const airborne = wheelsDown === 0;
  if (airborne !== fx.airborne) useRoadsterFx.setState({ airborne });

  if (ground.rollLeft > 0 && airborne) {
    // A full barrel roll around the nose, then the thrusters right it.
    const nose = v3.set(0, 0, 1).applyQuaternion(quat);
    chassis.setAngvel({ x: nose.x * ROLL_RATE, y: nose.y * ROLL_RATE, z: nose.z * ROLL_RATE }, true);
    ground.rollLeft -= dt;
    return;
  }
  ground.rollLeft = 0;

  if (ground.thrusting) {
    const chassisY = parkedPose(tuning).chassisY;
    const descending = lv.y < 0 || ground.stunt;
    if (airborne && descending) {
      thrusterFlightStep(
        chassis,
        tuning.mass,
        dt,
        groundY,
        chassisY,
        ground.stunt ? LANDING_PAD_WORLD : undefined,
      );
      if (Math.random() < 0.15) useRoadsterFx.setState({ jetUntil: performance.now() + 200 });
    }
    if (!airborne && wheelsDown >= 3 && p.y - groundY < chassisY + 0.8) {
      // Touchdown in a puff of white cold gas.
      ground.thrusting = false;
      const stunt = ground.stunt;
      ground.stunt = false;
      useRoadsterFx.setState({ cloud: { x: p.x, y: groundY, z: p.z, at: performance.now() } });
      sounds.setEnabled(store.progress.settings.soundEnabled);
      sounds.playWhoosh(1.2);
      store.setHint(stunt ? "🎉 Stuck the landing! Just like the real reveal!" : "Soft landing! 🛞");
    }
  }
}

/** The white cold-gas cloud where the thrusters set the car down. */
export function LandingCloud() {
  const group = useRef<THREE.Group>(null);
  const puffs = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        a: (i / 14) * Math.PI * 2,
        r: 1.2 + (i % 3) * 0.7,
        s: 0.9 + (i % 4) * 0.3,
      })),
    [],
  );
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const cloud = useRoadsterFx.getState().cloud;
    const t = cloud ? (performance.now() - cloud.at) / 1000 : 99;
    g.visible = t < 3;
    if (!g.visible || !cloud) return;
    g.position.set(cloud.x, cloud.y, cloud.z);
    g.children.forEach((c, i) => {
      const puff = puffs[i];
      const grow = 1 + t * 1.6;
      c.position.set(Math.cos(puff.a) * puff.r * grow, 0.6 + t * 0.5, Math.sin(puff.a) * puff.r * grow);
      c.scale.setScalar(puff.s * grow);
      const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial;
      m.opacity = Math.max(0, 0.8 * (1 - t / 3));
    });
  });
  return (
    <group ref={group} visible={false} name="roadster-landing-cloud">
      {puffs.map((_, i) => (
        <mesh key={i}>
          <sphereGeometry args={[1, 10, 8]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.8} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * The glowing thruster jets: two out the back, and (when flying) four lift
 * jets pointing down. Drawn in the car's own frame; `flying` keeps the lift
 * jets on the whole time.
 */
export function RoadsterJets({ flying = false, chassisY }: { flying?: boolean; chassisY: number }) {
  const rear = useRef<THREE.Group>(null);
  const lift = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const burst = performance.now() < useRoadsterFx.getState().jetUntil;
    const flicker = 0.85 + Math.sin(clock.elapsedTime * 40) * 0.15;
    if (rear.current) {
      rear.current.visible = burst || flying;
      rear.current.scale.set(1, 1, (burst ? 1.6 : 0.8) * flicker);
    }
    if (lift.current) {
      lift.current.visible = flying;
      lift.current.scale.set(1, (burst ? 1.4 : 1) * flicker, 1);
    }
  });
  const base = -chassisY + 0.35;
  return (
    <group name="roadster-jets">
      <group ref={rear} visible={false} position={[0, 0.05, -2.45]}>
        {[-0.45, 0.45].map((x) => (
          <Jet key={x} position={[x, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} length={1.6} />
        ))}
      </group>
      <group ref={lift} visible={false} position={[0, base, 0]}>
        {[
          [-0.8, 1.3],
          [0.8, 1.3],
          [-0.8, -1.3],
          [0.8, -1.3],
        ].map(([x, z]) => (
          <Jet key={`${x}:${z}`} position={[x, 0, z]} rotation={[Math.PI, 0, 0]} length={1.3} />
        ))}
      </group>
    </group>
  );
}

/** One jet: a hot white core inside a blue glow, pointing down its -y. */
function Jet({
  position,
  rotation,
  length,
}: {
  position: [number, number, number];
  rotation: [number, number, number];
  length: number;
}) {
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, length / 2, 0]}>
        <coneGeometry args={[0.22, length, 14, 1, true]} />
        <meshBasicMaterial
          color="#5fb4ff"
          transparent
          opacity={0.55}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, length * 0.3, 0]}>
        <coneGeometry args={[0.1, length * 0.6, 10, 1, true]} />
        <meshBasicMaterial
          color="#ffffff"
          transparent
          opacity={0.9}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

/** The Roadster's stunt buttons for the bottom row. */
/** The Cybertruck's button in the same row: open or close the vault cover. */
export function CybertruckButtons() {
  const mode = useFourWheeler3dStore((s) => s.mode);
  const type = useFourWheeler3dStore((s) => {
    const a = s.progress.adventure;
    return a.activeVehicleId ? a.fleet[a.activeVehicleId]?.type : undefined;
  });
  const open = useVault((s) => s.open);
  if (type !== "cybertruck" || mode !== "vehicle") return null;
  return (
    <button type="button" aria-pressed={open} onClick={toggleVault}>
      {vaultLabel(open)}
    </button>
  );
}

export function RoadsterButtons() {
  const mode = useFourWheeler3dStore((s) => s.mode);
  const type = useFourWheeler3dStore((s) => {
    const a = s.progress.adventure;
    return a.activeVehicleId ? a.fleet[a.activeVehicleId]?.type : undefined;
  });
  const { landing, fans, airborne } = useRoadsterFx();
  if (!isRoadster(type) || !["vehicle", "aircraft"].includes(mode)) return null;
  const act = (name: string) => () => useAdventureSession.getState().requestAction(name);
  const flying = mode === "aircraft";
  return (
    <>
      <button onClick={act("tesla:thrust")} aria-label="Thrusters">
        <kbd>O</kbd>🚀 Thrusters
      </button>
      {!flying && <button onClick={act("tesla:jump")}>🦘 Jump</button>}
      {(flying || airborne) && <button onClick={act("tesla:roll")}>🌀 Barrel roll</button>}
      {!flying && (
        <button onClick={act("tesla:fans")} aria-pressed={fans}>
          🌬️ Fans {fans ? "ON" : "off"}
        </button>
      )}
      {flying ? (
        <button onClick={landRoadster} disabled={landing}>
          🛬 Land
        </button>
      ) : (
        <button onClick={startRoadsterFlight}>✈️ Fly</button>
      )}
    </>
  );
}
