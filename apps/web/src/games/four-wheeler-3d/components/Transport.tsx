"use client";

import { useYachtToysAboard } from "./Fleet";
import { useYachtTrip, flyHomeStep, landStep, sailHomeStep, tripTimedOut } from "../lib/yachtTrip";
import { helipadWorld, homeApproach, yachtOfToy } from "../lib/yacht";
import { addBarrelRoll } from "../lib/teslaStats";
import { CEILING_HINT, commandFor, setFlightLatch } from "../lib/flightHold";
import { flightStep } from "../lib/autopilotFlight";
import { kidTookOver } from "../lib/autopilot";
import { stopAutopilot, useAutopilot } from "../lib/autopilotLive";
import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CuboidCollider,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
  type RapierRigidBody,
} from "@react-three/rapier";
import * as THREE from "three";
import { keyBelongsToTarget } from "@/shared/lib/keyboardTarget";
import type { GameControls } from "../hooks/useControls";
import type { FleetVehicle } from "../lib/adventureTypes";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { useGameContext } from "../lib/gameContext";
import { sounds } from "../lib/sounds";
import { heightAt } from "../lib/terrain";
import {
  createTransportState,
  isWatercraft,
  stepTransport,
  transportTuning,
} from "../lib/transport";
import { TransportModel } from "./models/TransportModel";
import { SeaCarModel } from "./models/SeaCarModel";
import { seaAutoChange } from "./SeaCar";
import { canFloat, seaAuto, seaBurnRate, seaHandoff, stepSubDepth, useSea } from "../lib/seaCar";
import { waterDepthAt } from "../lib/water";
import { VehicleModel } from "./models";
import { treadFor, WheelModel } from "./models/WheelModel";
import { parkedPose, tuningFor } from "../lib/vehicles";
import { fuelTick, liveFuelLevel, liveFuelRide, startFuel, stopFuel } from "../lib/fuelSession";
import { airborneBurn, emptyFlight, fuelKindFor, LANDED_HEIGHT } from "../lib/fuel";
import {
  roadsterBurnRate,
  hasLongBattery,
  isRoadster,
  landingDone,
  TAKEOFF_HEIGHT,
} from "../lib/teslaRoadster";
import {
  finishRoadsterLanding,
  fireJets,
  RoadsterJets,
  useRoadsterFx,
} from "./RoadsterFlight";
export { TransportActions } from "./TransportActions";

export function Transport({
  vehicle,
  controls,
  onSpeed,
}: {
  vehicle: FleetVehicle;
  controls: GameControls;
  onSpeed?: (speed: number) => void;
}) {
  const { world } = useRapier();
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext();
  const body = useRef<RapierRigidBody>(null);
  const wake = useRef<THREE.Group>(null);
  const waves = useRef<THREE.Group>(null);
  const smoke = useRef<THREE.InstancedMesh>(null);
  const trail = useRef(
    Array.from({ length: 24 }, () => ({ x: 0, y: 0, z: 0, life: 0 })),
  );
  const nextSmoke = useRef(0),
    smokeClock = useRef(0);
  const smokeMatrix = useRef(new THREE.Object3D());
  // King of the Sea or a sea Roadster turned into a boat (lib/seaCar.ts).
  // Fixed for this mount: World.tsx remounts the Transport when the mode changes.
  const [sea] = useState(
    () => useFourWheeler3dStore.getState().mode === "boat" && canFloat(vehicle.type, vehicle.parts),
  );
  const water = isWatercraft(vehicle.type) || sea;
  const tuning = transportTuning(sea ? "seacar" : vehicle.type);
  const seaTick = useRef(0);
  // A new ride starts level; leaving it leaves no button lit.
  useEffect(() => {
    setFlightLatch("level");
    return () => setFlightLatch("level");
  }, []);
  const seaY = useRef(0);
  const [spawn] = useState(
    () =>
      [
        vehicle.position.x,
        water
          ? 0
          : Math.max(
              vehicle.position.y,
              heightAt(vehicle.position.x, vehicle.position.z) +
                tuning.deckHeight,
            ),
        vehicle.position.z,
      ] as [number, number, number],
  );
  const movement = useRef(createTransportState(...spawn, vehicle.heading));
  const reportAfter = useRef(0);
  const seenAction = useRef(useAdventureSession.getState().action?.id ?? -1);
  const seenRelocation = useRef(
    useAdventureSession.getState().relocation?.id ?? -1,
  );
  const orientation = useRef(new THREE.Quaternion());
  const euler = useRef(new THREE.Euler(0, 0, 0, "YXZ"));
  const next = useRef({ x: 0, y: 0, z: 0 });
  // The Mega Yacht shows the toys still aboard it (lib/yacht.ts).
  const aboard = useYachtToysAboard(vehicle);
  const options = useAdventureSession((s) =>
    s.transport?.vehicleId === vehicle.id ? s.transport : null,
  );
  // The Tesla Roadster flying on its thrusters (lib/teslaRoadster.ts).
  const roadster = isRoadster(vehicle.type) && !sea;
  const flight = useRef({ takingOff: roadster, landing: false, landed: false });
  useEffect(() => {
    if (!roadster) return;
    const state = movement.current;
    // Thrusters lift it straight up off its wheels, then it holds height.
    state.climb = 1;
    state.autoTakeoff = false;
    startFuel(
      useFourWheeler3dStore.getState().progress.adventure.activeVehicleId,
      vehicle.type,
    );
    sounds.setProfile(fuelKindFor(vehicle.type) === "electric" ? "electric" : "gas");
    return () => {
      stopFuel();
      sounds.setProfile("gas");
    };
  }, [roadster, vehicle.type]);
  // Every other aircraft (the Aircraft Package, camo aircraft, the yacht's
  // helicopter) has a gas tank like the cars: the same gauge and burn
  // (lib/fuel.ts). Everyday boats have none.
  const tank = !roadster && !sea && !water;
  const gliding = useRef(false);
  useEffect(() => {
    if (!tank) return;
    startFuel(useFourWheeler3dStore.getState().progress.adventure.activeVehicleId, vehicle.type);
    return () => stopFuel();
  }, [tank, vehicle.type]);
  useEffect(() => {
    if (!sea) return;
    // The sea car is electric on the water too: it runs on its battery.
    startFuel(useFourWheeler3dStore.getState().progress.adventure.activeVehicleId, vehicle.type);
    sounds.setProfile("electric");
    return () => {
      stopFuel();
      sounds.setProfile("gas");
    };
  }, [sea, vehicle.type]);

  useEffect(() => {
    const state = movement.current;
    const landedFlight = flight.current;
    const previous = useAdventureSession.getState().transport;
    if (previous?.vehicleId !== vehicle.id)
      useAdventureSession.setState({
        transport: {
          vehicleId: vehicle.id,
          speed: 0,
          altitude: 0,
          netDeployed: false,
          anchorDown: false,
          lightsOn: false,
          canopyOpen: false,
        },
      });
    return () => {
      useFourWheeler3dStore.getState().updateProgress((p) => {
        const current = p.adventure.fleet[vehicle.id];
        if (!current) return p;
        return {
          ...p,
          adventure: {
            ...p.adventure,
            fleet: {
              ...p.adventure.fleet,
              [vehicle.id]: {
                ...current,
                position: {
                  x: state.x,
                  y: isWatercraft(vehicle.type)
                    ? state.y
                    : sea
                      ? 0.15
                      : Math.max(0, heightAt(state.x, state.z)) +
                        transportTuning(vehicle.type).deckHeight,
                  z: state.z,
                },
                heading: state.heading,
                // A Roadster that landed drives on: it is still the active ride.
                // So does a sea car that turned back into a car.
                parked: !landedFlight.landed && !(sea && performance.now() < seaHandoff.until),
              },
            },
          },
        };
      });
    };
  }, [vehicle.id, vehicle.type]);

  useEffect(() => {
    if (water) return;
    const down = (event: KeyboardEvent) => {
      const store = useFourWheeler3dStore.getState();
      if (
        !store.hasStarted ||
        store.isPaused ||
        useAdventureSession.getState().panel
      )
        return;
      if (
        keyBelongsToTarget(event) ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      )
        return;
      const names: Record<string, string> = {
        KeyQ: "air:climb",
        KeyZ: "air:descend",
        KeyF: "air:parachute",
        KeyB: "air:bomb",
      };
      const action = names[event.code];
      if (action && !event.repeat) {
        event.preventDefault();
        useAdventureSession.getState().requestAction(action);
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === "KeyQ" || event.code === "KeyZ")
        useAdventureSession.getState().requestAction("air:level");
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [water]);

  useBeforePhysicsStep(() => {
    const chassis = body.current;
    if (!chassis) return;
    const state = movement.current;
    const session = useAdventureSession.getState();
    if (
      session.relocation &&
      session.relocation.id !== seenRelocation.current
    ) {
      seenRelocation.current = session.relocation.id;
      const p = session.relocation.position;
      state.x = p.x;
      state.y = p.y;
      state.z = p.z;
      state.heading = session.relocation.heading;
      state.speed = 0;
      state.verticalSpeed = 0;
      state.holdY = null;
      chassis.setTranslation(p, true);
    }
    const action = session.action;
    if (action && action.id !== seenAction.current) {
      seenAction.current = action.id;
      // Climb / Level / Descend latch until the next one (lib/flightHold.ts).
      // The kid's command also ends the Roadster's own takeoff rise, which
      // used to reset a tapped Climb back to level at 8 m.
      const command =
        action.name === "air:climb" ? 1 : action.name === "air:descend" ? -1 : action.name === "air:level" ? 0 : null;
      if (command !== null) {
        state.climb = command;
        state.autoTakeoff = false;
        if (roadster && !flight.current.landing) flight.current.takingOff = false;
        setFlightLatch(commandFor(command));
      }
      if (roadster && action.name === "tesla:land") {
        flight.current.landing = true;
        flight.current.takingOff = false;
        state.autoTakeoff = false;
      }
      if (roadster && action.name === "tesla:roll" && state.rollRemaining === 0) {
        // A barrel roll on the thrusters, with puffs of cold gas.
        state.rollRemaining = 0.7;
        addBarrelRoll();
        fireJets(700);
      }
      if (roadster && action.name === "tesla:thrust") {
        // In the air the thrusters are a speed boost, like NOS.
        useFourWheeler3dStore.getState().startNos();
        fireJets(900);
      }
      if (
        action.name === "air:roll" &&
        !tuning.helicopter &&
        state.y > heightAt(state.x, state.z) + 5 &&
        state.rollRemaining === 0
      )
        state.rollRemaining = 0.7;
    }
    if (
      !water &&
      controls.takeOneShot("reset") &&
      !tuning.helicopter &&
      state.y > heightAt(state.x, state.z) + 5 &&
      state.rollRemaining === 0
    )
      state.rollRemaining = 0.7;
    state.anchorDown = session.transport?.anchorDown ?? false;
    const store = useFourWheeler3dStore.getState();
    if (controls.takeOneShot("nos")) store.startNos();
    // Roadster Autopilot by air (lib/autopilotFlight.ts): it flies the stick
    // itself until the kid touches the controls.
    let input = controls.getControlValues();
    const apFlight = roadster ? useAutopilot.getState().flight : null;
    if (apFlight && !flight.current.landed) {
      if (kidTookOver(input)) {
        stopAutopilot();
        store.setHint("\u{1F916} You're flying now!");
      } else {
        const fly = flightStep(state, apFlight);
        input = { ...input, throttle: fly.throttle, steer: fly.steer, brake: 0 };
        if (!flight.current.takingOff && !flight.current.landing) state.climb = fly.climb;
        if (fly.land && !flight.current.landing) {
          flight.current.landing = true;
          flight.current.takingOff = false;
          state.autoTakeoff = false;
        }
      }
    }
    // A Mega Yacht toy going home or landing by itself (lib/yachtTrip.ts).
    const trip = useYachtTrip.getState().trip;
    if (trip && trip.toyId === vehicle.id) {
      const owner = yachtOfToy(store.progress.adventure, vehicle.id);
      if (!owner || kidTookOver(input)) {
        useYachtTrip.getState().set({ trip: null });
        if (owner) store.setHint("You're driving now!");
      } else {
        state.autoTakeoff = false;
        if (trip.kind === "land") {
          const ground = heightAt(state.x, state.z);
          const r = landStep(state, Math.max(0, ground) + tuning.deckHeight, waterDepthAt(state.x, state.z) > 0);
          input = { ...input, throttle: 0, steer: 0, brake: 1 };
          state.climb = r.climb;
          if (r.done) {
            useYachtTrip.getState().set({ trip: null });
            store.setHint(r.water ? "Can't land on water. Tap 🏠 Go home." : "🛬 Landed!");
          }
        } else {
          const pad = helipadWorld(owner.yacht);
          const r =
            trip.kind === "fly"
              ? flyHomeStep(state, { ...pad, y: pad.y + tuning.deckHeight }, trip.cruiseY)
              : sailHomeStep(state, homeApproach(owner.yacht), tuning.maxSpeed);
          input = { ...input, throttle: r.throttle, steer: r.steer, brake: r.brake ?? 0 };
          if (trip.kind === "fly") state.climb = r.climb;
          // Taking too long (blocked somehow)? It's lifted aboard anyway.
          const late = tripTimedOut(trip, world.timestep);
          if (r.arrived || late) {
            useYachtTrip.getState().set({ trip: null });
            useAdventureSession
              .getState()
              .requestAction(
                "yacht:stow",
                JSON.stringify({ id: vehicle.id, x: state.x, y: state.y, z: state.z, late }),
              );
          }
        }
      }
    }
    // Out of gas: never a crash. It glides down gently and lands itself,
    // then can only crawl along the ground until it gets gas.
    const above = state.y - Math.max(0, heightAt(state.x, state.z)) - tuning.deckHeight;
    if (tank && liveFuelLevel() <= 0 && liveFuelRide() === vehicle.id) {
      const glide = emptyFlight(above, input.throttle, tuning.maxSpeed);
      input = { ...input, throttle: glide.throttle };
      state.climb = glide.climb;
      state.autoTakeoff = false;
      if (!gliding.current) {
        gliding.current = true;
        setFlightLatch("descend");
      }
    } else gliding.current = false;
    const seaNow = sea ? useSea.getState() : null;
    stepTransport(
      state,
      seaNow ? (seaNow.mode === "sub" ? "seasub" : "seacar") : vehicle.type,
      input,
      world.timestep,
      heightAt,
      vehicle.speedUpgrade,
      store.nosUntil > Date.now(),
    );
    if (tank)
      fuelTick(
        world.timestep,
        state.speed,
        0,
        tuning.maxSpeed,
        1,
        // Up in the air the engine always works at least as hard as cruising.
        above > LANDED_HEIGHT ? airborneBurn(state.speed, tuning.maxSpeed) : 0,
      );
    if (seaNow) {
      // Boat and submarine (lib/seaCar.ts): dive, rise, run on the battery,
      // and change by itself up the beach or in water too shallow to dive.
      const dt = world.timestep;
      const depth = waterDepthAt(state.x, state.z);
      const sub = seaNow.mode === "sub";
      const deep = sub ? stepSubDepth(seaNow.depth, seaNow.dive, depth, dt) : 0;
      // stepTransport puts a boat on the waves each step; the submarine's
      // height is kept here and eased (down to the dive depth, or back up).
      const target = sub ? -deep : state.y;
      seaY.current += (target - seaY.current) * (1 - Math.exp(-(sub ? 5 : 3) * dt));
      state.y = seaY.current;
      const factor = fuelTick(dt, state.speed, 0, tuning.maxSpeed, 1, seaBurnRate(hasLongBattery(vehicle.parts)));
      if (factor < 1) state.speed = Math.min(state.speed, tuning.maxSpeed * factor);
      seaTick.current -= dt;
      if (sub || seaTick.current <= 0) {
        seaTick.current = 0.2;
        useSea.setState({ depth: deep, water: depth });
      }
      const auto = seaAuto(seaNow.mode, depth);
      if (auto !== seaNow.mode) seaAutoChange(auto);
    }
    if (state.topped) {
      state.topped = false;
      store.setHint(CEILING_HINT);
      setFlightLatch("level");
    }
    if (roadster && !flight.current.landed) {
      const ground = Math.max(0, heightAt(state.x, state.z));
      const above = state.y - ground - tuning.deckHeight;
      const f = flight.current;
      if (f.takingOff && above >= TAKEOFF_HEIGHT) {
        f.takingOff = false;
        state.climb = 0;
        setFlightLatch("level");
      }
      // Flying burns the battery faster; an empty one brings it down.
      const factor = fuelTick(
        world.timestep,
        state.speed,
        0,
        tuning.maxSpeed,
        1,
        // Flying eats the battery: a full one lasts about 3 minutes up
        // here, more while the thrusters blast (lib/teslaRoadster.ts).
        roadsterBurnRate({ flying: true, thrusting: performance.now() < useRoadsterFx.getState().jetUntil }, hasLongBattery(vehicle.parts)),
      );
      if (factor < 1 && !f.landing) {
        f.landing = true;
        store.setHint("The battery is empty! Landing so you can drive to a charger.");
      }
      if (f.landing) {
        // Sink fast up high, then gently for the last few meters.
        state.climb = above > 4 ? -1 : -0.3;
        state.speed *= Math.exp(-0.8 * world.timestep);
        if (landingDone(above)) {
          f.landed = true;
          state.climb = 0;
          finishRoadsterLanding(state.heading);
        }
      }
    }
    next.current.x = state.x;
    next.current.y = state.y;
    next.current.z = state.z;
    euler.current.set(
      state.pitch,
      state.heading,
      state.bank + state.roll,
      "YXZ",
    );
    orientation.current.setFromEuler(euler.current);
    chassis.setNextKinematicTranslation(next.current);
    chassis.setNextKinematicRotation(orientation.current);
  });

  useFrame((_, dt) => {
    const state = movement.current;
    playerPos.current.set(
      state.x,
      state.y + (water ? tuning.deckHeight : 0),
      state.z,
    );
    playerQuat.current.copy(orientation.current);
    playerSpeedRef.current = state.speed;
    onSpeed?.(state.speed);
    const store = useFourWheeler3dStore.getState();
    if (store.hasStarted && !store.isPaused)
      sounds.setEngine(
        Math.min(1, Math.abs(state.speed) / tuning.maxSpeed),
        Math.max(0, controls.getControlValues().throttle),
      );
    if (wake.current) {
      wake.current.position.y = 0.08 - state.waveHeight;
      wake.current.visible = Math.abs(state.speed) > 0.5 && !(sea && state.y < -0.5);
      wake.current.scale.set(
        1 + Math.abs(state.speed) * 0.04,
        1,
        1 + Math.abs(state.speed) * 0.08,
      );
    }
    if (waves.current) {
      waves.current.visible = water && state.waveIn < 0.8 && !(sea && state.y < -0.5);
      waves.current.position.z = tuning.length * 0.6 - (0.8 - state.waveIn) * 8;
      waves.current.position.y = -state.waveHeight + 0.09;
      waves.current.scale.setScalar(0.8 + Math.sin(state.time) * 0.1);
    }
    smokeClock.current += dt;
    if (state.rollRemaining > 0 && smokeClock.current > 0.03) {
      smokeClock.current = 0;
      Object.assign(trail.current[nextSmoke.current++ % 24], {
        x: state.x,
        y: state.y,
        z: state.z,
        life: 1,
      });
    }
    if (smoke.current) {
      trail.current.forEach((p, i) => {
        p.life = Math.max(0, p.life - dt);
        const m = smokeMatrix.current;
        m.position.set(p.x, p.y, p.z);
        m.scale.setScalar(p.life ? 0.13 + (1 - p.life) * 0.6 : 0);
        m.updateMatrix();
        smoke.current!.setMatrixAt(i, m.matrix);
      });
      smoke.current.instanceMatrix.needsUpdate = true;
    }
    reportAfter.current += dt;
    if (reportAfter.current >= 0.1) {
      reportAfter.current = 0;
      const previous = useAdventureSession.getState().transport;
      if (previous?.vehicleId === vehicle.id)
        useAdventureSession.setState({
          transport: {
            ...previous,
            speed: state.speed,
            altitude: Math.max(
              0,
              state.y - Math.max(0, heightAt(state.x, state.z)),
            ),
          },
        });
    }
  });

  return (
    <>
      <instancedMesh
        ref={smoke}
        args={[undefined, undefined, 24]}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 6, 4]} />
        <meshBasicMaterial
          color="#edc761"
          transparent
          opacity={0.45}
          depthWrite={false}
        />
      </instancedMesh>
      <RigidBody
        ref={body}
        type="kinematicPosition"
        colliders={false}
        position={spawn}
      >
        <CuboidCollider
          args={[tuning.width / 2, water ? 0.4 : 0.5, tuning.length / 2]}
        />
        {roadster ? (
          <FlyingRoadster paint={vehicle.paint} type={vehicle.type} parts={vehicle.parts} />
        ) : sea ? (
          <SeaCarModel vehicle={vehicle} />
        ) : (
          <TransportModel
            type={vehicle.type}
            paint={vehicle.paint}
            running
            netDeployed={options?.netDeployed}
            lightsOn={options?.lightsOn}
            canopyOpen={options?.canopyOpen}
            toysAboard={aboard}
          />
        )}
        {water && (
          <group ref={waves}>
            {[-1, 0, 1].map((i) => (
              <mesh
                key={i}
                position={[0, 0, i * 0.4]}
                rotation={[-Math.PI / 2, 0, 0]}
              >
                <planeGeometry args={[tuning.width * 2, 0.16]} />
                <meshBasicMaterial
                  color="#d5f2ee"
                  transparent
                  opacity={0.6}
                  depthWrite={false}
                />
              </mesh>
            ))}
          </group>
        )}
        {water && (
          <group ref={wake} position={[0, 0.08, -tuning.length * 0.48]}>
            {[-1, 1].map((side) => (
              <mesh
                key={side}
                position={[side * tuning.width * 0.5, 0, -1]}
                rotation={[-Math.PI / 2, 0, side * 0.35]}
              >
                <planeGeometry args={[0.3, 4]} />
                <meshBasicMaterial
                  color="#d4eeed"
                  transparent
                  opacity={0.42}
                  depthWrite={false}
                />
              </mesh>
            ))}
          </group>
        )}
      </RigidBody>
    </>
  );
}

/** The Roadster in the air: its own body and wheels, with the jets lit. */
function FlyingRoadster({ paint, type = "tesla", parts }: { paint: string; type?: string; parts?: string[] }) {
  // The Roadster or King of the Sea (same body, King has its wave).
  const id = isRoadster(type) ? type : "tesla";
  const tuning = tuningFor(id);
  const chassisY = parkedPose(tuning).chassisY;
  return (
    <group name="flying-roadster">
      <VehicleModel id={id} tuning={tuning} paint={paint} parts={parts} lightsEnabled={false} />
      {tuning.wheelPositions.map((w, i) => (
        <group key={i} position={[w[0], tuning.wheelRadius - chassisY, w[2]]}>
          <WheelModel radius={tuning.wheelRadius} tread={treadFor(id, parts)} />
        </group>
      ))}
      <RoadsterJets flying chassisY={chassisY} />
    </group>
  );
}

export default Transport;
