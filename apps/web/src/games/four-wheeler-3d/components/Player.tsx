"use client";
import { rideAlong } from "../lib/rideAlong";
import { tramLink } from "../lib/dockTram";
import { clampOnDeck, toysAboard } from "../lib/yacht";
import { CHEST, HumanFigure } from "./people/HumanFigure";
import { useArmyHud } from "../lib/armySession";
import { OutfitText } from "./models/OutfitText";

import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CapsuleCollider,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
  type RapierCollider,
  type RapierRigidBody,
} from "@react-three/rapier";
import * as THREE from "three";
import type { GameControls } from "../hooks/useControls";
import { useGameContext } from "../lib/gameContext";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { heightAt } from "../lib/terrain";
import { transportTuning } from "../lib/transport";
import {
  footMovement,
  footSupportHeight,
  gaitAngle,
  PLAYER_HALF_HEIGHT,
  type FootEnvironment,
  type FootState,
} from "../lib/foot";
import {
  activityMovementLocked,
  takeActivityImpulse,
} from "../lib/activitiesSession";
import { NEUTRAL } from "../lib/controls";
import { mountSpeedFactor } from "../lib/life";
import { savedRider } from "../lib/migration";
import { usesFootController } from "../lib/rideTransitions";
import {
  autoWalkStep,
  limpFactorNow,
  limpSeverity,
  stepFlight,
  takeOverWalk,
} from "../lib/treeCrashSession";
import { LIMP_CYCLES_PER_METER, limpPose } from "../lib/treeCrash";
import { applyCarryPose, carrySpeedNow } from "../lib/aimTarget";
import { applyWinchLeash, applyWinchPose } from "../lib/winchSession";

/** Collision-aware walking. Shared context stores feet; Rapier stores the capsule center. */
export function Player({ controls }: { controls: GameControls }) {
  const { world, rapier } = useRapier();
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext();
  const body = useRef<RapierRigidBody>(null);
  const collider = useRef<RapierCollider>(null);
  const controller = useRef<ReturnType<
    typeof world.createCharacterController
  > | null>(null);
  // Hank wears the same army uniform as his soldiers at the base and in a war.
  const armyUniform = useArmyHud((s) => s.uniform);
  const outfit = useFourWheeler3dStore(
    (s) => s.progress.adventure.outfit.color,
  );
  const helmetCam = useFourWheeler3dStore((s) => s.progress.settings.helmetCam);
  const mode = useFourWheeler3dStore((s) => s.mode);
  const mountId = useAdventureSession((s) => s.mountId);
  // Only a re-render can show or hide the burger, so this one is subscribed.
  const eatingSnack = useAdventureSession((s) => s.eating?.kind === "you");
  const mountSpeed = useRef(2);
  // Racing saddles gallop faster. Looked up once per mount, never per frame.
  useEffect(() => {
    const horse = mountId
      ? useFourWheeler3dStore
          .getState()
          .progress.adventure.horses.find((h) => h.id === mountId)
      : null;
    mountSpeed.current = mountSpeedFactor(horse?.saddle);
  }, [mountId]);
  const [spawn] = useState(() => {
    const relocation = useAdventureSession.getState().relocation;
    const p =
      relocation?.position ??
      savedRider(useFourWheeler3dStore.getState().progress.adventure).position;
    return [p.x, p.y + PLAYER_HALF_HEIGHT, p.z] as [number, number, number];
  });
  const motion = useRef<FootState>({
    heading: savedRider(useFourWheeler3dStore.getState().progress.adventure)
      .heading,
    verticalVelocity: 0,
    grounded: false,
  });
  const seenRelocation = useRef(-1);
  const resetFloor = useRef(spawn[1] - PLAYER_HALF_HEIGHT);
  const distance = useRef(0);
  const actualSpeed = useRef(0);
  const arms = useRef<Array<THREE.Group | null>>([]);
  const avatar = useRef<THREE.Group>(null);
  const legs = useRef<Array<THREE.Group | null>>([]);
  const delta = useRef({ x: 0, y: 0, z: 0 });
  const next = useRef({ x: 0, y: 0, z: 0 });
  const rotation = useRef({ x: 0, y: 0, z: 0, w: 1 });
  const environment = useRef<FootEnvironment>({
    swimming: false,
    parachute: false,
    stationary: false,
    limp: null,
  });
  const activityVelocity = useRef({ x: 0, z: 0 });
  /** Stick inputs while walking yourself back to the ride after a crash. */
  const autoInput = useRef({ ...NEUTRAL });
  /** How far through a crash tumble (0..1), or -1 when not flying. */
  const tumble = useRef(-1);

  useEffect(() => {
    const character = world.createCharacterController(0.02);
    character.enableAutostep(0.3, 0.2, false);
    character.enableSnapToGround(0.25);
    character.setMaxSlopeClimbAngle(Math.PI / 4);
    character.setMinSlopeSlideAngle(Math.PI / 3);
    controller.current = character;
    return () => {
      controller.current = null;
      world.removeCharacterController(character);
    };
  }, [world]);

  useBeforePhysicsStep(() => {
    const chassis = body.current;
    const shape = collider.current;
    const character = controller.current;
    if (!chassis || !shape || !character) return;
    const session = useAdventureSession.getState();
    const mode = useFourWheeler3dStore.getState().mode;
    if (!usesFootController(mode)) return;
    const relocation = session.relocation;
    if (relocation && relocation.id !== seenRelocation.current) {
      seenRelocation.current = relocation.id;
      next.current.x = relocation.position.x;
      next.current.y = relocation.position.y + PLAYER_HALF_HEIGHT;
      next.current.z = relocation.position.z;
      chassis.setTranslation(next.current, true);
      chassis.setNextKinematicTranslation(next.current);
      motion.current.heading = relocation.heading;
      resetFloor.current = relocation.position.y;
      motion.current.verticalVelocity = 0;
      motion.current.grounded = false;
    }
    const position = chassis.translation();
    const dt = world.timestep;
    // Thrown off a ride by a tree crash: fly the arc, no walking until you land.
    const thrown = stepFlight(dt, mode);
    tumble.current = thrown ? thrown.u : -1;
    if (thrown) {
      next.current.x = thrown.x;
      next.current.y = thrown.y + PLAYER_HALF_HEIGHT;
      next.current.z = thrown.z;
      motion.current.heading = thrown.heading;
      motion.current.verticalVelocity = 0;
      motion.current.grounded = false;
      rotation.current.y = Math.sin(thrown.heading / 2);
      rotation.current.w = Math.cos(thrown.heading / 2);
      chassis.setNextKinematicTranslation(next.current);
      chassis.setNextKinematicRotation(rotation.current);
      actualSpeed.current = 0;
      return;
    }
    // Sitting in the Marina dock tram: you ride along in your seat and can't
    // fall out (lib/dockTram.ts). Hop off puts you back on the walkway.
    // Riding along in a ride another player drives (multiplayer): same idea.
    if ((tramLink.seat.active || rideAlong.active) && mode === "foot") {
      const seat = rideAlong.active ? rideAlong : tramLink.seat;
      next.current.x = seat.x;
      next.current.y = seat.y + PLAYER_HALF_HEIGHT;
      next.current.z = seat.z;
      motion.current.heading = seat.heading;
      motion.current.verticalVelocity = 0;
      motion.current.grounded = true;
      rotation.current.y = Math.sin(seat.heading / 2);
      rotation.current.w = Math.cos(seat.heading / 2);
      chassis.setNextKinematicTranslation(next.current);
      chassis.setNextKinematicRotation(rotation.current);
      actualSpeed.current = 0;
      return;
    }
    const terrainMode =
      mode === "foot" || mode === "mount" || mode === "parachute";
    const ground = terrainMode ? heightAt(position.x, position.z) : -Infinity;
    environment.current.swimming =
      ground < -0.3 && position.y - PLAYER_HALF_HEIGHT < 0.15;
    environment.current.parachute = mode === "parachute";
    environment.current.stationary = mode === "stand";
    environment.current.limp = mode === "foot" ? limpFactorNow() : null;
    const kick = takeActivityImpulse();
    if (kick) {
      motion.current.verticalVelocity = kick.y;
      motion.current.grounded = false;
      activityVelocity.current.x = kick.x;
      activityVelocity.current.z = kick.z;
    }
    // Standing still for the two second meal, so the sandwich is not eaten at a run.
    const eating = session.eating?.kind === "you";
    let input =
      activityMovementLocked() || eating ? NEUTRAL : controls.getControlValues();
    // After a tree crash you limp back to your ride on your own, until you
    // touch the controls (or tap Take Over) and steer yourself.
    if (mode === "foot" && limpFactorNow() !== null) {
      if (Math.abs(input.throttle) > 0.1 || Math.abs(input.steer) > 0.1)
        takeOverWalk();
      const auto = autoWalkStep(position, motion.current.heading, dt);
      if (auto) {
        autoInput.current.steer = auto.steer;
        autoInput.current.throttle = auto.throttle;
        input = autoInput.current;
      }
    }
    footMovement(
      motion.current,
      input,
      controls.takeOneShot("jump"),
      dt,
      environment.current,
      delta.current,
    );
    if (mode === "mount") {
      delta.current.x *= mountSpeed.current;
      delta.current.z *= mountSpeed.current;
    }
    // Carrying something heavy slows you down (lib/carry.ts).
    if (mode === "foot") {
      const carry = carrySpeedNow();
      delta.current.x *= carry;
      delta.current.z *= carry;
    }
    delta.current.x += activityVelocity.current.x * dt;
    delta.current.z += activityVelocity.current.z * dt;
    activityVelocity.current.x *= Math.exp(-2 * dt);
    activityVelocity.current.z *= Math.exp(-2 * dt);
    character.computeColliderMovement(
      shape,
      delta.current,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
    );
    const movement = character.computedMovement();
    next.current.x = position.x + movement.x;
    next.current.y = position.y + movement.y;
    next.current.z = position.z + movement.z;
    motion.current.grounded = character.computedGrounded();
    if (mode === "deck") {
      const id = session.transport?.vehicleId;
      const adventure = useFourWheeler3dStore.getState().progress.adventure;
      const boat = id ? adventure.fleet[id] : null;
      if (boat) {
        const tune = transportTuning(boat.type);
        const dx = next.current.x - boat.position.x;
        const dz = next.current.z - boat.position.z;
        const c = Math.cos(boat.heading),
          s = Math.sin(boat.heading);
        // Anywhere on the deck, never overboard, and around the toys standing
        // on it (lib/yacht.ts).
        const { x, z } = clampOnDeck(
          boat.type,
          c * dx - s * dz,
          s * dx + c * dz,
          boat.type === "yacht" ? toysAboard(adventure, boat) : [],
        );
        next.current.x = boat.position.x + c * x + s * z;
        next.current.z = boat.position.z - s * x + c * z;
        next.current.y =
          boat.position.y + tune.deckHeight + PLAYER_HALF_HEIGHT + 0.03;
        motion.current.grounded = true;
      }
    }
    // During chunk streaming there may briefly be no collider under a walker.
    if (terrainMode) {
      const support =
        footSupportHeight(heightAt(next.current.x, next.current.z)) +
        PLAYER_HALF_HEIGHT;
      if (next.current.y < support) {
        next.current.y = support;
        motion.current.grounded = true;
      }
    }
    if (motion.current.grounded && motion.current.verticalVelocity < 0)
      motion.current.verticalVelocity = 0;
    if (mode === "parachute" && motion.current.grounded)
      useFourWheeler3dStore.getState().setMode("foot");
    if (controls.takeOneShot("reset")) {
      next.current.y =
        (terrainMode ? footSupportHeight(ground) : resetFloor.current) +
        PLAYER_HALF_HEIGHT +
        0.1;
      motion.current.verticalVelocity = 0;
    }
    // Holding the winch hook: the cable only reaches so far (lib/winch.ts).
    if (mode === "foot") applyWinchLeash(next.current);
    rotation.current.y = Math.sin(motion.current.heading / 2);
    rotation.current.w = Math.cos(motion.current.heading / 2);
    chassis.setNextKinematicTranslation(next.current);
    chassis.setNextKinematicRotation(rotation.current);
    actualSpeed.current =
      Math.hypot(next.current.x - position.x, next.current.z - position.z) / dt;
    distance.current += actualSpeed.current * dt;
  });

  useFrame(({ camera }) => {
    const chassis = body.current;
    if (!chassis) return;
    const session = useAdventureSession.getState(),
      liveMode = useFourWheeler3dStore.getState().mode;
    if (!usesFootController(liveMode)) return;
    const relocation = session.relocation;
    if (relocation && relocation.id !== seenRelocation.current) {
      // Rapier may be paused before applying a teleport. Keep the requested feet pose authoritative.
      playerPos.current.set(
        relocation.position.x,
        relocation.position.y,
        relocation.position.z,
      );
      playerQuat.current.set(
        0,
        Math.sin(relocation.heading / 2),
        0,
        Math.cos(relocation.heading / 2),
      );
      playerSpeedRef.current = 0;
      return;
    }
    const p = chassis.translation();
    playerPos.current.set(p.x, p.y - PLAYER_HALF_HEIGHT, p.z);
    playerQuat.current.set(
      0,
      Math.sin(motion.current.heading / 2),
      0,
      Math.cos(motion.current.heading / 2),
    );
    playerSpeedRef.current = actualSpeed.current;
    if (relocation && session.appliedFootRelocationId !== relocation.id)
      useAdventureSession.setState({ appliedFootRelocationId: relocation.id });
    if (avatar.current)
      avatar.current.visible =
        !helmetCam &&
        // Riding along you are drawn sitting in the car (lib/seatedPlayers.ts).
        !rideAlong.active &&
        mode !== "mount" &&
        (mode !== "interior" ||
          Math.hypot(camera.position.x - p.x, camera.position.z - p.z) > 1.75);
    const limping = liveMode === "foot" && limpFactorNow() !== null;
    for (let i = 0; i < 2; i++) {
      const angle = gaitAngle(
        distance.current,
        actualSpeed.current,
        i * Math.PI,
      );
      if (legs.current[i]) legs.current[i]!.rotation.x = angle;
      if (arms.current[i]) arms.current[i]!.rotation.x = -angle * 0.65;
    }
    if (avatar.current) {
      const flip = tumble.current;
      if (flip >= 0) {
        // Flying off the ride: one forward roll around the middle, arms and
        // legs flung out, landing back on your feet.
        const turn = flip * Math.PI * 2;
        avatar.current.rotation.set(turn, 0, Math.sin(flip * Math.PI) * 0.4);
        avatar.current.position.set(
          0,
          -PLAYER_HALF_HEIGHT * Math.cos(turn),
          -PLAYER_HALF_HEIGHT * Math.sin(turn),
        );
        for (let i = 0; i < 2; i++) {
          if (arms.current[i]) arms.current[i]!.rotation.x = -2.6;
          if (legs.current[i]) legs.current[i]!.rotation.x = i ? 0.5 : -0.5;
        }
      } else if (limping) {
        // A real limp (lib/treeCrash.ts limpPose): a long step on the good
        // (index 0) leg, a short stiff quick one on the hurt leg, dipping and
        // leaning to the good side on the hurt step, hand on the sore thigh.
        const pose = limpPose(
          distance.current * LIMP_CYCLES_PER_METER,
          limpSeverity(),
          Math.min(1, actualSpeed.current / 0.9),
        );
        if (legs.current[0]) legs.current[0]!.rotation.x = pose.goodLeg;
        if (legs.current[1]) {
          legs.current[1]!.rotation.x = pose.hurtLeg;
          legs.current[1]!.rotation.z = pose.hurtLegOut;
        }
        if (arms.current[0]) arms.current[0]!.rotation.x = pose.goodArm;
        if (arms.current[1]) arms.current[1]!.rotation.x = pose.hurtArm;
        avatar.current.rotation.set(pose.pitch, 0, pose.lean);
        avatar.current.position.set(0, -PLAYER_HALF_HEIGHT - pose.dip, 0);
      } else {
        avatar.current.rotation.set(0, 0, 0);
        avatar.current.position.set(0, -PLAYER_HALF_HEIGHT, 0);
      }
      if (!limping && legs.current[1]) legs.current[1]!.rotation.z = 0;
    }
    // Both hands out front holding whatever you carry, or straining.
    if (liveMode === "foot" && tumble.current < 0)
      applyCarryPose(arms.current, avatar.current, performance.now());
    // Holding the winch hook out in front.
    if (liveMode === "foot") applyWinchPose(arms.current);
    // Eating: the right hand bobs up to the mouth with a burger in it.
    if (session.eating?.kind === "you" && arms.current[1])
      arms.current[1]!.rotation.x =
        -1.8 + Math.sin(performance.now() / 110) * 0.2;
  });

  return (
    <RigidBody
      ref={body}
      type="kinematicPosition"
      colliders={false}
      position={spawn}
    >
      <CapsuleCollider ref={collider} args={[0.5, 0.3]} />
      <group
        ref={avatar}
        name="hank-on-foot"
        position={[0, -PLAYER_HALF_HEIGHT, 0]}
        visible={!helmetCam && mode !== "mount"}
      >
        {mode === "parachute" && (
          <group name="open-parachute">
            <mesh position={[0, 3.6, 0]} castShadow>
              <sphereGeometry
                args={[1.7, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]}
              />
              <meshStandardMaterial color="#c45c3c" side={THREE.DoubleSide} />
            </mesh>
            {[-1, 1].flatMap((x) =>
              [-1, 1].map((z) => (
                <mesh
                  key={`${x}:${z}`}
                  position={[x * 0.55, 2.55, z * 0.55]}
                  rotation={[z * 0.45, 0, -x * 0.45]}
                >
                  <cylinderGeometry args={[0.008, 0.008, 2.5, 5]} />
                  <meshStandardMaterial color="#e3ded0" />
                </mesh>
              )),
            )}
          </group>
        )}
        {/* A believable adult: head, neck, shirt, arms, hands, jeans, boots. */}
        <HumanFigure
          uniform={armyUniform}
          outfit={{
            shirt: outfit,
            pants: "#34464d",
            cap: "#394c36",
            skin: "#cf9b75",
          }}
          bindLimb={(i, g) => {
            if (i < 2) arms.current[i] = g;
            else legs.current[i - 2] = g;
          }}
          rightHand={
                <group
                    name="snack"
                    position={[0, 0.02, 0.02]}
                    visible={eatingSnack}
                  >
                    <mesh>
                      <boxGeometry args={[0.15, 0.05, 0.15]} />
                      <meshStandardMaterial color="#d79a4e" />
                    </mesh>
                    <mesh position={[0, 0.045, 0]}>
                      <boxGeometry args={[0.14, 0.04, 0.14]} />
                      <meshStandardMaterial color="#7b4a2b" />
                    </mesh>
                    <mesh position={[0, 0.085, 0]}>
                      <boxGeometry args={[0.15, 0.05, 0.15]} />
                      <meshStandardMaterial color="#e5b062" />
                    </mesh>
                  </group>
          }
        />
        <OutfitText position={[0, CHEST.y, CHEST.front + 0.004]} />
        <OutfitText back position={[0, CHEST.y, -CHEST.front - 0.004]} />
      </group>
    </RigidBody>
  );
}

export default Player;
