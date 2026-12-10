"use client";
import { autopilotDrive } from "./autopilotDrive";
import { engineOn } from "../lib/carSeats";
import { isRoadster } from "../lib/teslaRoadster";
import { Headlights } from "./Headlights";

/**
 * The ride: a Rapier raycast vehicle with four wheels.
 *
 * The chassis is one dynamic body. Four rays hang below it and act like
 * springs with wheels on the end, which is how driving games get a vehicle
 * that leans, grips and lands without ever tipping into a tumble the way a
 * stack of boxes would.
 *
 * Nothing in the frame loop allocates. Every vector and quaternion it needs is
 * made once at the top of this file.
 */

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  CuboidCollider,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
  type RapierRigidBody,
} from "@react-three/rapier";
import { NOS_SECONDS, useFourWheeler3dStore } from "../lib/store";
import { useGameContext } from "../lib/gameContext";
import { heightAt, isRoad } from "../lib/terrain";
import { attachDevHandle, devHandleEnabled } from "../lib/devParams";
import { driveSurfaceAt, surfaceTraction } from "../lib/surface";
import {
  createLean,
  kickstandAngles,
  kickstandLength,
  KICKSTAND,
  leanFrequency,
  leanTarget,
  mudSinkDepth,
  stepLean,
  withKickstand,
} from "../lib/bodyLean";
import { balanceBike, createBikeBalance, isTwoWheeler } from "../lib/bikeBalance";
import {
  liftedTuning,
  parkedPose,
  tuningFor,
  wheelRadiusAt,
  type VehicleId,
} from "../lib/vehicles";
import type { ControlValues, OneShot } from "../lib/controls";
import { NEUTRAL } from "../lib/controls";
import {
  activityMovementLocked,
  takeActivityImpulse,
  activitySurfaceFactorAt,
  trailerSnap,
} from "../lib/activitiesSession";
import { remoteContactNear } from "../multiplayer/contact";
import { sounds } from "../lib/sounds";
import { fuelTick, startFuel, stopFuel } from "../lib/fuelSession";
import { fuelKindFor } from "../lib/fuel";
import { VehicleModel } from "./models";
import {
  roadsterDrain,
  roadsterGripFactor,
  roadsterStep,
  RoadsterJets,
} from "./RoadsterFlight";
import { driveState } from "./models/driveState";
import { resetStuntPark, stuntParkStep } from "./StuntParkRuntime";
import { RIDE_BODY_GROUPS } from "./StuntPark";
import { onGripFeature } from "../lib/stuntScore";
import { rvDriveBlock } from "../lib/rvExtras";
import { HEAVY_TOW_DRAG, isHeavyTow } from "../lib/gooseneck";
import { WadeEffect } from "./models/WadeEffect";
import { WheelModel, treadFor, rimColorFor } from "./models/WheelModel";
import {
  gripFactor,
  liftProfile,
  nosSecondsFactor,
  topSpeedFactor,
  wadeBonus,
  weatherGripFactor,
} from "../lib/parts";
import { useAdventureSession } from "../lib/adventureSession";
import { gearControls, gearTuning } from "../lib/gears";
import { liveTraction } from "../lib/mud";
import { hillGrip, onMudfestHill } from "../lib/mudfest";
import {
  climbsHill,
  climbSpeedFor,
  mudGripBoost,
  mudRating,
  sinkFactor,
} from "../lib/mudRig";
import {
  HILL_HINTS,
  hillWinch,
  isOnHillWinch,
  PULL_TIMEOUT,
  reelVelocity,
  reelVertical,
  slideBack,
  climbAssist,
  CLIMB_SPEED,
  crestLimit,
  HILL_DOWNFORCE,
  unhook,
} from "../lib/hillWinch";
import { SWAMP_HINTS, swampFloods, swampPasses } from "../lib/swamp";
import {
  churn,
  createShed,
  liveMudFx,
  mudDamping,
  mudPitAt,
  mudSteer,
  pitForRide,
  setStuckState,
  shedAmount,
  sinkDepth,
  SLIDE_SPEED,
  stepShed,
  stepStuck,
  STUCK_HINT,
  stuckState,
  takeSlide,
  type MudPit,
} from "../lib/stuck";
import { treeSpinLive } from "../lib/treeSpin";
import { takeJolt } from "../lib/treeCrashSession";
import { PLAYER_RIDE_BODY } from "../lib/treeCrash";
import { winchBrake } from "../lib/winchSession";
import {
  setWaterWarning,
  sinksInDeepWater,
  surfaceGrip,
  wadeLimits,
  waterDepthAt,
  WATER_LEVEL,
} from "../lib/water";
import { canFloat, useSea } from "../lib/seaCar";
import {
  applyDriving,
  chassisMassProperties,
  bottomedOutLift,
  parkHold,
  parkPinStep,
  rightingStep,
  lyingOnGround,
  clampSpike,
  CONTACT_SPEED_JUMP,
  SPIKE_SPEED_JUMP,
  PARK_BRAKE,
  configureVehicle,
  MUD_TRACTION_ALLOWANCE,
  recoverVehicle,
  TRACTION_ALLOWANCE,
  type DrivingConditions,
  type VehicleController,
} from "../lib/driving";
import {
  accrue,
  addCondition,
  damageEffect,
  isFieldImplement,
  wornPaint,
} from "../lib/condition";

/** How long between jumps, in seconds. */
const JUMP_COOLDOWN = 0.6;

/** How hard the jump pushes, as a multiple of the vehicle mass. */
const JUMP_IMPULSE_PER_KG = 5.5;


/** How quickly the measured accelerations settle, per second (smooths physics noise). */
const ACCEL_FILTER_RATE = 12;

/**
 * A field tool on the hitch (plow, seeder, mower...) drags on the tractor,
 * the way it does in Farming Simulator: less push, same top speed.
 */
const IMPLEMENT_DRAG = 0.85;

/** Motorhomes you drive yourself: guarded like a towing rig. */
const MOTORHOMES = new Set<string>(["rv", "classa", "classb"]);

/** Extra wheel turns per second when the tires spin in the mud, in radians. */
const WHEELSPIN_RATE = 30;

/** How hard the water drags on a ride that is in over its engine. */
const DEEP_WATER_DAMPING = 3.5;

/** How often the HUD water badge may change, in seconds. */
const WATER_BADGE_INTERVAL = 0.25;

/** The boost doubles the push and the top speed. */
const NOS_MULTIPLIER = 2;

// Scratch values. Made once, reused every frame.
const scratchQuat = new THREE.Quaternion();
const scratchUp = new THREE.Vector3();
/** How upright a ride sits right now (chassis up . world up), for Park. */
function parkUpDot(chassis: RapierRigidBody): number {
  const r = chassis.rotation();
  scratchQuat.set(r.x, r.y, r.z, r.w);
  return scratchUp.copy(WORLD_UP).applyQuaternion(scratchQuat).dot(WORLD_UP);
}
const scratchForward = new THREE.Vector3();
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const LOCAL_FORWARD = new THREE.Vector3(0, 0, 1);
const impulse = { x: 0, y: 0, z: 0 };
const zeroVector = { x: 0, y: 0, z: 0 };

export type VehicleProps = {
  id: VehicleId;
  spawn: readonly [number, number, number];
  heading?: number;
  speedUpgrade?: number;
  /** Read once per physics step. */
  getControls: () => ControlValues;
  /** Read one waiting one-shot press and take it away. */
  takeOneShot: (action: OneShot) => boolean;
  bodyRef?: React.RefObject<RapierRigidBody | null>;
  /** Called every frame with the speed in meters per second. */
  onSpeed?: (metersPerSecond: number) => void;
  /** Called on landing with how long the vehicle was in the air. */
  onAir?: (seconds: number) => void;
};

export function Vehicle({
  id,
  spawn,
  heading = 0,
  speedUpgrade = 0,
  getControls,
  takeOneShot,
  bodyRef,
  onSpeed,
  onAir,
}: VehicleProps) {
  // Bolt-on parts change wading depth, grip and top speed, so they come first.
  const parts = useFourWheeler3dStore(
    (state) =>
      state.progress.adventure.fleet[
        state.progress.adventure.activeVehicleId ?? ""
      ]?.parts,
  );
  // A Farm Equipment store model wears its own badges (lib/farmModels.ts).
  const farmModel = useFourWheeler3dStore(
    (state) =>
      state.progress.adventure.fleet[
        state.progress.adventure.activeVehicleId ?? ""
      ]?.model,
  );
  const fitted = useMemo(() => ({ parts: parts ?? [] }), [parts]);
  // King of the Sea and the sea Roadsters float (lib/seaCar.ts).
  const floats = useMemo(() => canFloat(id, fitted.parts), [id, fitted]);
  const seaReport = useRef(0);
  // How good this ride is in the mud (lib/mudRig.ts): the monster is best.
  const mudRig = useMemo(() => {
    const rating = mudRating({ type: id, parts: fitted.parts });
    const ride = { type: id, parts: fitted.parts };
    return {
      rating,
      // Monster on its own rating, anyone else once they wear mud tires.
      climbs: climbsHill(ride),
      climbSpeed: climbSpeedFor(rating, CLIMB_SPEED),
      sink: sinkFactor(rating),
      // The Mudfest Swamp (lib/swamp.ts): who churns through, who drowns.
      swamp: { passes: swampPasses(ride), floods: swampFloods(ride) },
    };
  }, [id, fitted]);
  const tuning = useMemo(() => {
    // Springs and tires are real physics: a lift kit hangs the wheels lower so
    // the whole truck stands taller, and mud tires really are bigger.
    const base = liftedTuning(tuningFor(id), liftProfile(fitted));
    const tuned = speedUpgrade
      ? Math.max(5 / 2.237, base.maxSpeed + speedUpgrade / 2.237)
      : base.maxSpeed;
    // Turbos and blowers add top speed; street tires add a little, mud tires
    // and bare rims take some away.
    const factor = topSpeedFactor(fitted);
    return factor === 1 && tuned === base.maxSpeed
      ? base
      : { ...base, maxSpeed: tuned * factor };
  }, [id, speedUpgrade, fitted]);
  // Bikes balance on two wheels (lib/bikeBalance.ts) and lean into corners.
  const twoWheels = isTwoWheeler(id);
  // The body leans about the bottom of the chassis, where the springs meet it.
  // A bike leans whole, wheels and all, about where its tires touch the ground.
  const pivotY = twoWheels
    ? -parkedPose(tuning).chassisY
    : -tuning.chassis.height / 2;
  const massProperties = useMemo(() => chassisMassProperties(tuning), [tuning]);
  const { world, rapier } = useRapier();
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext();
  // The motorhome's own slides and awnings (lib/rvExtras.ts), and when we last said so.
  const rideIdLive = useFourWheeler3dStore((state) => state.progress.adventure.activeVehicleId ?? "");
  const rvHintAt = useRef(0);

  const paint = useFourWheeler3dStore(
    (state) =>
      state.progress.adventure.fleet[
        state.progress.adventure.activeVehicleId ?? ""
      ]?.paint ?? state.progress.paint,
  );
  const mud = useFourWheeler3dStore(
    (state) =>
      state.progress.adventure.fleet[
        state.progress.adventure.activeVehicleId ?? ""
      ]?.mud ?? 0,
  );
  // Faded paint only changes in 5% steps, so this re-renders on a visible change.
  const wear = useFourWheeler3dStore(
    (state) =>
      Math.round(
        (state.progress.adventure.fleet[
          state.progress.adventure.activeVehicleId ?? ""
        ]?.wear ?? 0) * 20,
      ) / 20,
  );
  const shownPaint = useMemo(() => wornPaint(paint, wear), [paint, wear]);
  // A snorkel raises the intake; a lift kit raises the whole ride with it.
  const limits = useMemo(() => {
    const base = wadeLimits(tuning, fitted.parts);
    const bonus = wadeBonus(fitted);
    return { warn: base.warn + bonus, stall: base.stall + bonus };
  }, [tuning, fitted]);
  // How much bite the tires and springs have, worked out once per build.
  const partGrip = useMemo(
    () => ({ dry: gripFactor(fitted), wet: weatherGripFactor(fitted) }),
    [fitted],
  );

  const localBody = useRef<RapierRigidBody | null>(null);
  const body = bodyRef ?? localBody;
  const controller = useRef<VehicleController | null>(null);
  const wheels = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  // First person sits inside the rider's head, so the rider model has to go.
  const modelRoot = useRef<THREE.Group>(null);
  const riderScan = useRef({ hidden: false, since: 1 });

  // Everything the frame loop remembers between steps.
  const driving = useRef({ steerAngle: 0, engine: 0, wheelspin: 0 });
  const drivingConditions = useRef<Required<Omit<DrivingConditions, "icy">>>({
    boost: 1,
    surfaceFactor: 1,
    grip: 1,
    rearGrip: 1,
    allowance: TRACTION_ALLOWANCE,
    speedCap: Infinity,
  });
  // Body roll and pitch: what the ride is doing (written by the physics
  // step) and where the drawn body sits on its springs (moved every frame).
  const motion = useRef({ lateral: 0, longitudinal: 0, lastSpeed: 0 });
  const lean = useRef(createLean());
  // How far the ride has settled into the mud right now, in meters.
  const sink = useRef(0);
  // Thick mud: the pit under the ride, stuck or not, and the tire slinging.
  const mudFx = useRef({
    pit: null as MudPit | null,
    stuck: false,
    hinted: false,
    hintIn: 0,
    throttle: 0,
    shed: createShed(),
    /** Counts down to the "Engine dried out!" hint (after the winch's own). */
    driedIn: 0,
  });
  // Where Park is holding a stopped ride (lib/driving.ts parkHold).
  const parkPin = useRef({ on: false, x: 0, z: 0 });
  // Last step's velocity, for the towing spike guard (lib/driving.ts clampSpike).
  const spikePrev = useRef({ x: 0, y: 0, z: 0, ok: false });
  // Seconds spent spinning on the Mudfest hill's slick face (lib/hillWinch).
  const hillTry = useRef(0);
  const leanPivot = useRef<THREE.Group>(null);
  // A bike's balance (lib/bikeBalance.ts) and its kickstand, 0 up to 1 down.
  const balance = useRef(createBikeBalance());
  const kickstand = useRef<THREE.Group>(null);
  const standDown = useRef(0);
  // Deep water: whether the rider has been warned, and whether it is over.
  const water = useRef({ warned: false, drowned: false, badgeIn: 0 });
  const wheelSpin = useRef(0);
  // When this ride's boost really ends, which a big nitro tank stretches out.
  const nosUntil = useRef(0);
  const jumpCooldown = useRef(0);
  const upsideDownFor = useRef(0);
  // Seconds the body has lain flat on the ground with no wheel touching.
  const bottomedFor = useRef(0);
  const airborneFor = useRef(0);
  const relocated = useRef(0);
  // Machine condition gained on this ride but not saved yet, and how much the
  // damage holds the ride back (worked out once a second, read every step).
  const condition = useRef({
    rideId: null as string | null,
    gained: { damage: 0, wear: 0, hours: 0 },
    tick: 0,
    sinceSave: 0,
    speedFactor: 1,
    forceRatio: 1,
    drag: 1,
  });
  // Adds the gain onto the saved ride, so a Workshop repair is never undone.
  const saveCondition = useRef(() => {
    const c = condition.current,
      id = c.rideId,
      gained = c.gained;
    if (!id || !(gained.damage || gained.wear || gained.hours)) return;
    c.gained = { damage: 0, wear: 0, hours: 0 };
    useFourWheeler3dStore.getState().updateProgress((p) => {
      const v = Object.hasOwn(p.adventure.fleet, id)
        ? p.adventure.fleet[id]
        : undefined;
      if (!v) return p;
      return {
        ...p,
        adventure: {
          ...p.adventure,
          fleet: {
            ...p.adventure.fleet,
            [id]: { ...v, ...addCondition(v, gained) },
          },
        },
      };
    });
  });
  // World.tsx keys this component by the ride, so the ride is known at mount.
  // Hopping off unmounts it, which saves whatever is still waiting.
  useEffect(() => {
    const c = condition.current,
      save = saveCondition.current,
      { adventure } = useFourWheeler3dStore.getState().progress;
    c.rideId = adventure.activeVehicleId;
    const effect = damageEffect(adventure.fleet[c.rideId ?? ""]?.damage ?? 0);
    c.speedFactor = effect.speedFactor;
    c.forceRatio = effect.forceFactor / effect.speedFactor;
    return () => save();
  }, []);
  // The gas gauge (or battery) of this ride, and an electric hum instead of
  // an engine rumble for electric rides (lib/fuel.ts, lib/fuelSession.ts).
  useEffect(() => {
    startFuel(
      useFourWheeler3dStore.getState().progress.adventure.activeVehicleId,
      id,
    );
    sounds.setProfile(fuelKindFor(id) === "electric" ? "electric" : "gas");
    return () => {
      stopFuel();
      sounds.setProfile("gas");
    };
  }, [id]);

  // What the browser test handle reads back. Written by the physics step.
  const readout = useRef({
    wheels: 0,
    engine: 0,
    upDot: 1,
    /** How many times the ride has been set back on its wheels (dev checks). */
    rightings: 0,
    lastAirtime: 0,
    yawRate: 0,
    surface: "grass" as string,
  });

  // The badge belongs to whoever is driving, so it clears with the ride.
  useEffect(() => () => setWaterWarning(false), []);

  // Build the vehicle controller once the chassis body exists.
  useEffect(() => {
    const chassis = body.current;
    if (!chassis) return;

    const vehicle = world.createVehicleController(chassis);
    configureVehicle(vehicle, tuning);

    controller.current = vehicle;
    // A fresh ride starts the stunt meter fresh.
    resetStuntPark();

    // React mounts twice in development. Tearing the controller down here
    // means the second mount builds a fresh one instead of a second one.
    return () => {
      controller.current = null;
      world.removeVehicleController(vehicle);
    };
  }, [world, tuning, body]);

  /** Put the vehicle back on its wheels, keeping the way it was facing. */
  const recover = useRef(() => {
    const chassis = body.current;
    if (!chassis) return;
    const position = chassis.translation();
    recoverVehicle(chassis, heightAt(position.x, position.z));
    driving.current.steerAngle = 0;
    motion.current.lateral = motion.current.longitudinal = 0;
    airborneFor.current = 0;

    upsideDownFor.current = 0;
    balance.current.standing = -1;
    balance.current.downFor = 0;
    readout.current.rightings += 1;
    // A hitched trailer drops into line behind the hitch the same moment.
    trailerSnap.pending = true;
    useFourWheeler3dStore.getState().setHint("🔄 Flipped back over!");
  });

  // The browser test handle. Development builds only: see lib/devParams.ts.
  useEffect(() => {
    return attachDevHandle({
      pos: () => {
        const p = body.current?.translation() ?? { x: 0, y: 0, z: 0 };
        return [p.x, p.y, p.z];
      },
      speed: () => controller.current?.currentVehicleSpeed() ?? 0,
      mph: () => (controller.current?.currentVehicleSpeed() ?? 0) * 2.237,
      airtime: () => readout.current.lastAirtime,
      upDot: () => readout.current.upDot,
      rightings: () => readout.current.rightings,
      linvel: () => {
        const v = body.current?.linvel() ?? { x: 0, y: 0, z: 0 };
        return [v.x, v.y, v.z];
      },
      angvel: () => {
        const v = body.current?.angvel() ?? { x: 0, y: 0, z: 0 };
        return [v.x, v.y, v.z];
      },
      heading: () => {
        const q = body.current?.rotation();
        return q
          ? Math.atan2(
              2 * (q.w * q.y + q.x * q.z),
              1 - 2 * (q.x * q.x + q.y * q.y),
            )
          : 0;
      },
      steering: () => driving.current.steerAngle,
      wheels: () => readout.current.wheels,
      engine: () => readout.current.engine,
      helmetCam: () =>
        useFourWheeler3dStore.getState().progress.settings.helmetCam,
      flip: () => {
        const chassis = body.current;
        if (!chassis) return;
        impulse.x = tuning.mass * 4;
        impulse.y = 0;
        impulse.z = 0;
        chassis.applyTorqueImpulse(impulse, true);
      },
      // Lay the ride on its side where it stands (righting checks).
      tipOver: () => {
        const chassis = body.current;
        if (!chassis) return;
        const q = chassis.rotation();
        scratchQuat.set(q.x, q.y, q.z, q.w);
        scratchQuat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
        chassis.setRotation({ x: scratchQuat.x, y: scratchQuat.y, z: scratchQuat.z, w: scratchQuat.w }, true);
        const at = chassis.translation();
        chassis.setTranslation({ x: at.x, y: at.y + 0.6, z: at.z }, true);
      },
      teleport: (x: number, z: number) => {
        const chassis = body.current;
        if (!chassis) return;
        impulse.x = x;
        impulse.y = heightAt(x, z) + 2;
        impulse.z = z;
        chassis.setTranslation(impulse, true);
        chassis.setLinvel(zeroVector, true);
        chassis.setAngvel(zeroVector, true);
      },
    });
  }, [body, tuning]);

  // Driving-feel readouts for browser checks. Development builds only, the
  // same rule as the handle above.
  useEffect(() => {
    if (!devHandleEnabled()) return;
    const w = window as Window & {
      __fw3dDrive?: Record<string, () => unknown>;
    };
    w.__fw3dDrive = {
      yawRate: () => readout.current.yawRate,
      lateralG: () => motion.current.lateral / 9.81,
      longitudinalG: () => motion.current.longitudinal / 9.81,
      bodyRollDeg: () => (lean.current.roll * 180) / Math.PI,
      bodyPitchDeg: () => (lean.current.pitch * 180) / Math.PI,
      surface: () => readout.current.surface,
      grip: () => drivingConditions.current.grip,
      wheelspin: () => driving.current.wheelspin,
      mudStuck: () => mudFx.current.stuck,
      mudChurn: () => liveMudFx.churn,
      mudShed: () => liveMudFx.shed,
      mudSink: () => sink.current,
      // Push multiplier from the ground, the boost and fuel (1 = normal).
      boost: () => drivingConditions.current.boost,
      speedCap: () => drivingConditions.current.speedCap,
      surfaceFactor: () => drivingConditions.current.surfaceFactor,
    };
    return () => {
      delete w.__fw3dDrive;
    };
  }, []);

  useBeforePhysicsStep(() => {
    const vehicle = controller.current;
    const chassis = body.current;
    if (!vehicle || !chassis) return;

    // The step the world is about to take. Reading it rather than assuming
    // 1/60 keeps the engine force right whatever the Physics timeStep is set
    // to, including "vary".
    const dt = world.timestep;
    const relocation = useAdventureSession.getState().relocation;
    if (relocation && relocation.id !== relocated.current) {
      relocated.current = relocation.id;
      chassis.setTranslation(relocation.position, true);
      scratchQuat.setFromAxisAngle(WORLD_UP, relocation.heading);
      chassis.setRotation(scratchQuat, true);
      chassis.setLinvel(zeroVector, true);
      chassis.setAngvel(zeroVector, true);
      driving.current.steerAngle = 0;
      // A teleport drop is not a stunt, nor a bike that is standing up.
      resetStuntPark();
      balance.current.standing = -1;
      balance.current.downFor = 0;
      motion.current.lateral = motion.current.longitudinal = 0;
      motion.current.lastSpeed = 0;
    }
    const race = useAdventureSession.getState().race;
    // Riding as a passenger (lib/carSeats.ts): nobody is at the wheel and the
    // engine is off, so no driving and no fuel burn (Hank's back-seat rule).
    const engineRunning = engineOn("vehicle", id, useFourWheeler3dStore.getState().progress.adventure.activeVehicleId);
    const controls =
      race?.phase === "countdown" ||
      activityMovementLocked() ||
      !engineRunning
        ? NEUTRAL
        : // A Tesla on Autopilot drives itself to Bucky's (autopilotDrive.ts).
          autopilotDrive(getControls(), id, chassis, vehicle.currentVehicleSpeed(), tuning, world, rapier, dt);
    const store = useFourWheeler3dStore.getState();

    // The boost, from the 2D game: three seconds of double push.
    if (takeOneShot("nos") && store.startNos())
      // A big nitro tank keeps the push going past the store's own timer.
      nosUntil.current =
        Date.now() + NOS_SECONDS * 1000 * nosSecondsFactor(fitted);
    const boosting =
      store.nosUntil > Date.now() || nosUntil.current > Date.now();
    const terrainFactor = activitySurfaceFactorAt(
      chassis.translation().x,
      chassis.translation().z,
      store.progress.adventure,
      store.snowLevel,
    );
    const boost =
      (boosting ? NOS_MULTIPLIER : 1) *
      (race?.phase === "racing" ? race.speedFactor : 1) *
      terrainFactor;
    const activityImpulse = takeActivityImpulse();
    if (activityImpulse) {
      const mass = chassis.mass();
      chassis.applyImpulse(
        {
          x: activityImpulse.x * mass,
          y: activityImpulse.y * mass,
          z: activityImpulse.z * mass,
        },
        true,
      );
    }

    const speed = vehicle.currentVehicleSpeed();
    const absSpeed = Math.abs(speed);
    const position = chassis.translation();
    // A stale save or unloaded ground must never leave a rider falling forever.
    if (position.y < heightAt(position.x, position.z) - 4) {
      recover.current();
      return;
    }
    // Machine condition: once a second add up hours, damage and paint wear;
    // save at most every 2 s (and on hop off), the way the mud is kept.
    const cond = condition.current;
    cond.tick += dt;
    if (cond.tick >= 1) {
      const fleet = store.progress.adventure.fleet,
        ride = fleet[cond.rideId ?? ""];
      if (ride) {
        const session = useAdventureSession.getState();
        // The fields helper may set this while a combine harvests a field.
        const harvesting =
          "fieldWorking" in session && session.fieldWorking === true;
        cond.gained = accrue(cond.gained, {
          dt: cond.tick,
          speed: absSpeed,
          working:
            harvesting ||
            isFieldImplement(ride.hitch ? fleet[ride.hitch]?.type : undefined),
          offroad: !isRoad(position.x, position.z),
          mud: ride.mud,
        });
        const effect = damageEffect((ride.damage ?? 0) + cond.gained.damage);
        cond.speedFactor = effect.speedFactor;
        cond.forceRatio = effect.forceFactor / effect.speedFactor;
        cond.drag = isFieldImplement(
          ride.hitch ? fleet[ride.hitch]?.type : undefined,
        )
          ? IMPLEMENT_DRAG
          : // A light ride hauling a big camper pulls slowly (lib/gooseneck.ts).
            isHeavyTow(id, ride.hitch ? fleet[ride.hitch]?.type : undefined)
            ? HEAVY_TOW_DRAG
            : 1;
      }
      cond.sinceSave += cond.tick;
      cond.tick = 0;
      if (cond.sinceSave >= 2) {
        cond.sinceSave = 0;
        saveCondition.current();
      }
    }
    // Snow, rain and water: slower push and less grip, so the tires slip.
    const depth = waterDepthAt(position.x, position.z);
    const weather = surfaceGrip({
      snowLevel: store.snowLevel,
      weather: store.progress.weather,
      waterDepth: depth,
    });
    if (floats) {
      // A sea car floats: no warning, no drowned engine, never sinks. Deep
      // enough and it bobs at the surface until Hank taps 🚤 Turn into boat.
      seaReport.current -= dt;
      if (seaReport.current <= 0) {
        seaReport.current = 0.2;
        useSea.setState({ water: depth });
      }
      const y = chassis.translation().y;
      // Floats with its body above the water line, like a boat.
      const under = WATER_LEVEL + 0.55 - y;
      if (depth > 0.6 && under > 0) {
        const mass = chassis.mass();
        const vy = chassis.linvel().y;
        chassis.applyImpulse({ x: 0, y: mass * dt * (9.81 * 1.7 * Math.min(1, under / 0.6) - 1.6 * vy), z: 0 }, true);
      }
      chassis.setLinearDamping(depth > limits.warn ? 0.9 : terrainFactor < 1 ? 1.5 : 0.1);
    }
    const overEngine = !floats && depth > limits.warn;
    const drowning = !floats && (depth > limits.stall || water.current.drowned);

    // Water past the engine drags hard; past the roof the engine quits.
    if (!floats)
      chassis.setLinearDamping(
        overEngine ? DEEP_WATER_DAMPING : terrainFactor < 1 ? 1.5 : 0.1,
      );
    water.current.badgeIn -= dt;
    if (water.current.badgeIn <= 0) {
      water.current.badgeIn = WATER_BADGE_INTERVAL;
      setWaterWarning(overEngine && !drowning);
    }
    if (overEngine && !water.current.warned && !drowning) {
      water.current.warned = true;
      store.setHint("⚠️ Dangerous water level!");
    }
    if (!overEngine) water.current.warned = false;
    if (!floats && depth > limits.stall && !water.current.drowned) {
      // A quad only drowns its engine and waits for a tow. Anything heavier
      // goes to the bottom for good. AdventureRuntime does the hop off.
      water.current.drowned = true;
      setWaterWarning(false);
      chassis.setLinvel(zeroVector, true);
      chassis.setAngvel(zeroVector, true);
      useAdventureSession
        .getState()
        .requestAction(sinksInDeepWater(id) ? "world:sink" : "world:drown");
    }

    // Slippery weather rides like mud does: it caps the top speed as well as
    // the push, so snow and water really do slow a ride down.
    // Damage works the same way: the boost lowers top speed and push alike,
    // so the surface factor only carries the extra push it loses.
    drivingConditions.current.boost =
      boost * weather.speedFactor * cond.speedFactor;
    // An empty tank only allows the 8 mph crawl to Bucky's (lib/fuel.ts).
    // A parked-up passenger ride burns nothing: the engine is off.
    const fuelFactor = engineRunning
      ? fuelTick(
          dt,
          absSpeed,
          controls.throttle,
          tuning.maxSpeed,
          1,
          // The Roadster's fans and thrusters eat battery (components/RoadsterFlight.tsx).
          roadsterDrain(id),
        )
      : 1;
    drivingConditions.current.speedCap =
      fuelFactor < 1 ? tuning.maxSpeed * fuelFactor : Infinity;
    // What the tires stand on: paved roads grip best, mud hardly at all.
    const ground = driveSurfaceAt(position.x, position.z);
    // Thick mud (lib/stuck.ts): sink, drag and mushy steering; a deep pit
    // traps a ride that slows down in it until a winch pulls it free.
    const fx = mudFx.current;
    const rideId = store.progress.adventure.activeVehicleId ?? "";
    const pit = ground === "mud" ? mudPitAt(position.x, position.z) : null;
    // A ride that can make it through the swamp sits in it, and in every
    // deep bog, like a normal pit (not to the axles), so it keeps churning.
    fx.pit = pitForRide(pit, mudRig.swamp.passes);
    const wasFlooded = stuckState(rideId, tuning.mass).flooded;
    const bog = stepStuck(stuckState(rideId, tuning.mass), {
      dt,
      pit: fx.pit,
      speed,
      rating: mudRig.rating,
      swamp: mudRig.swamp,
      // Being winched out: the swamp never grabs it (or floods it) again.
      towed: winchBrake.rideId === rideId || isOnHillWinch(rideId),
    });
    setStuckState(rideId, bog);
    // Say it a moment later, so the winch's "Free and clear!" never hides it.
    if (wasFlooded && !bog.flooded) fx.driedIn = 1.5;
    else if (fx.driedIn > 0 && (fx.driedIn -= dt) <= 0) store.setHint(SWAMP_HINTS.dried);
    fx.stuck = bog.stuck;
    fx.throttle = controls.throttle;
    // Say so the moment it bogs down, and again every few seconds while the
    // kid keeps flooring it, so the winch hint wins over the generic one.
    fx.hintIn = bog.stuck ? fx.hintIn - dt : 0;
    if (bog.stuck && (!fx.hinted || (fx.hintIn <= 0 && controls.throttle !== 0))) {
      store.setHint(
        bog.why === "flood"
          ? SWAMP_HINTS.flooded
          : bog.why === "swamp"
            ? SWAMP_HINTS.stuck
            : STUCK_HINT,
      );
      fx.hintIn = 5;
    }
    fx.hinted = bog.stuck;
    if (fx.pit && !overEngine)
      chassis.setLinearDamping(
        mudDamping(
          (sinkDepth(tuning.wheelRadius, fx.pit, bog.stuck) * mudRig.sink) /
            Math.max(0.1, tuning.wheelRadius),
          fx.pit.trail,
        ),
      );
    const traction = surfaceTraction(ground);
    drivingConditions.current.surfaceFactor =
      traction.push * cond.forceRatio * cond.drag;
    // Wet ground reads the tires' snow rating; dry ground reads their road one.
    drivingConditions.current.grip =
      traction.grip *
      weather.gripFactor *
      Math.min(1.2, weather.gripFactor < 1 ? partGrip.wet : partGrip.dry);
    drivingConditions.current.rearGrip = traction.rearGrip;
    // Big tires, lockers and low gears bite into mud (lib/mudRig.ts).
    if (ground === "mud") drivingConditions.current.grip *= mudGripBoost(mudRig.rating);
    // The Mudfest hill is wet clay on a steep face: almost no grip at all,
    // unless this ride is a real mudder (the monster truck).
    // The Roadster's suction fans hold it to the clay like glue.
    const roadsterGrip = roadsterGripFactor(id);
    if (!mudRig.climbs && roadsterGrip <= 1)
      drivingConditions.current.grip *= hillGrip(position.x, position.z);
    drivingConditions.current.grip *= roadsterGrip;
    // Mud lets the wheels spin a little; everywhere else traction control
    // keeps some grip back for steering.
    drivingConditions.current.allowance =
      ground === "mud" ? MUD_TRACTION_ALLOWANCE : TRACTION_ALLOWANCE;
    readout.current.surface = ground;
    // The shifter: HIGH lifts the top speed, LOW trades it for pull, NEUTRAL
    // sends nothing to the wheels and REVERSE turns the gas pedal around.
    const gear = useAdventureSession.getState().gear;
    // Slides or awnings out on this motorhome or the camper on its hitch:
    // no driving until they're in (lib/rvExtras.ts).
    const rvBlock = rvDriveBlock(store.progress.adventure.fleet[rideId], MOTORHOMES.has(id));
    if (rvBlock && controls.throttle !== 0 && performance.now() - rvHintAt.current > 4000) {
      rvHintAt.current = performance.now();
      store.setHint(rvBlock);
    }
    // A drowned engine ignores the gas pedal until the ride is towed out.
    const shifted = gearControls(
      gear,
      drowning || fx.stuck || bog.flooded || isOnHillWinch(rideId) || rvBlock
        ? { ...controls, throttle: 0 }
        : fx.pit
          ? {
              ...controls,
              steer: controls.steer * mudSteer(fx.pit),
            }
          : controls,
    );
    // On the Stunt Park's loop or wall-ride, which grip the ride themselves.
    const stuntAssist = onGripFeature(position.x, position.y, position.z);
    // Automatic Park (lib/driving.ts parkHold): stopped with no gas, it holds
    // still on a slope; a winch or tow, NEUTRAL or the slick hill let it go.
    const held = parkHold({
      throttle: shifted.throttle,
      speed,
      neutral: gear === "neutral",
      towed: winchBrake.rideId === rideId || isOnHillWinch(rideId),
      sliding: onMudfestHill(position.x, position.z) && !mudRig.climbs,
      // Tipped up a half-pipe, bowl or wall-ride, or round the loop: no Park.
      upDot: parkUpDot(chassis),
      stuntAssist,
    });
    applyDriving(
      vehicle,
      gearTuning(gear, tuning),
      held ? { ...shifted, brake: Math.max(shifted.brake, PARK_BRAKE) } : shifted,
      driving.current,
      dt,
      drivingConditions.current,
    );
    // The wheel brakes let a stopped ride slip a centimeter a second on a
    // slope (gravity wins a little every step), so Park pins it where it
    // stopped. Anything that moves it on purpose lifts Park first.
    const pin = parkPin.current;
    const at = chassis.translation();
    if (parkPinStep(pin, held, speed, readout.current.wheels, at)) {
      const v = chassis.linvel();
      impulse.x = 0;
      impulse.y = v.y;
      impulse.z = 0;
      chassis.setLinvel(impulse, true);
      impulse.x = pin.x;
      impulse.y = at.y;
      impulse.z = pin.z;
      chassis.setTranslation(impulse, true);
    }

    // How many wheels are on the ground, which the jump and the dust need.
    let grounded = 0;
    for (let i = 0; i < 4; i += 1) {
      if (vehicle.wheelIsInContact(i)) grounded += 1;
    }
    readout.current.wheels = grounded;
    // The Roadster's thrusters, hop, barrel roll, fans and the stunt ramp.
    roadsterStep(chassis, id, grounded, dt);
    // Hank's Stunt Park: the stunt meter, loop grip, boost pads, crushing.
    stuntParkStep(chassis, vehicle, id, fitted.parts, grounded, dt);
    readout.current.engine = driving.current.engine;

    // What the body feels: sideways pull from the turn and push from the gas
    // or brakes, smoothed a little. In the air the body just settles.
    const m = motion.current;
    const yawRate = chassis.angvel().y;
    const smooth = 1 - Math.exp(-ACCEL_FILTER_RATE * dt);
    const lateral = grounded >= 2 ? speed * yawRate : 0;
    const longitudinal =
      grounded >= 2 && dt > 0 ? (speed - m.lastSpeed) / dt : 0;
    m.lateral += (lateral - m.lateral) * smooth;
    m.longitudinal += (longitudinal - m.longitudinal) * smooth;
    m.lastSpeed = speed;
    readout.current.yawRate = yawRate;

    // The jump: a push straight up plus a little forward, on all four wheels.
    jumpCooldown.current = Math.max(0, jumpCooldown.current - dt);
    if (takeOneShot("jump") && grounded === 4 && jumpCooldown.current === 0) {
      const rotation = chassis.rotation();
      scratchQuat.set(rotation.x, rotation.y, rotation.z, rotation.w);
      scratchForward.copy(LOCAL_FORWARD).applyQuaternion(scratchQuat);
      impulse.x = scratchForward.x * tuning.mass * 0.8;
      impulse.y = tuning.mass * JUMP_IMPULSE_PER_KG;
      impulse.z = scratchForward.z * tuning.mass * 0.8;
      chassis.applyImpulse(impulse, true);
      jumpCooldown.current = JUMP_COOLDOWN;
    }

    // Airtime, reported once on landing.
    if (grounded === 0) {
      airborneFor.current += dt;
    } else if (airborneFor.current > 0) {
      readout.current.lastAirtime = airborneFor.current;
      onAir?.(airborneFor.current);
      airborneFor.current = 0;
    }

    // A quad resting on its side or roof rights itself. R does it now.
    const rotation = chassis.rotation();
    scratchQuat.set(rotation.x, rotation.y, rotation.z, rotation.w);
    scratchUp.copy(WORLD_UP).applyQuaternion(scratchQuat);
    readout.current.upDot = scratchUp.dot(WORLD_UP);
    // The one automatic righting path (lib/driving.ts rightingStep): only a
    // ride lying on its side or roof, on the ground and nearly stopped, for
    // 1.5 s. Bumps, hops, leans and jumps never count. R (and the Super
    // Winch, through the same "reset") does it now.
    {
      const lv = chassis.linvel();
      const at = chassis.translation();
      const step = rightingStep({
        heldFor: upsideDownFor.current,
        dt,
        upDot: readout.current.upDot,
        speed: Math.hypot(lv.x, lv.y, lv.z),
        wheels: grounded,
        onGround: lyingOnGround(at.y, heightAt(at.x, at.z), tuning.chassis),
      });
      upsideDownFor.current = step.heldFor;
      if (step.right) recover.current();
    }
    if (takeOneShot("reset")) recover.current();
    // Safety net for a towing rig or a motorhome (lib/driving.ts clampSpike):
    // a bad contact can never launch it or set it spinning.
    {
      const lv = chassis.linvel();
      // ...and any ride touching another player's (multiplayer/contact.ts).
      const contact = remoteContactNear();
      const rig =
        Boolean(store.progress.adventure.fleet[rideId]?.hitch) || MOTORHOMES.has(id) || contact;
      if (rig && spikePrev.current.ok) {
        const fix = clampSpike(spikePrev.current, lv, chassis.angvel(), contact ? CONTACT_SPEED_JUMP : SPIKE_SPEED_JUMP);
        if (fix.lin) chassis.setLinvel(fix.lin, true);
        if (fix.ang) chassis.setAngvel(fix.ang, true);
      }
      const now = chassis.linvel();
      spikePrev.current.x = now.x;
      spikePrev.current.y = now.y;
      spikePrev.current.z = now.z;
      spikePrev.current.ok = rig;
    }
    // Bottomed out flat on the ground (lib/driving.ts bottomedOutLift): lift
    // it back onto its springs so it can drive away.
    {
      const at = chassis.translation();
      const bottomed = bottomedOutLift({
        grounded,
        upDot: readout.current.upDot,
        y: at.y,
        vy: chassis.linvel().y,
        ground: heightAt(at.x, at.z),
        chassisHeight: tuning.chassis.height,
        restLength: tuning.suspension.restLength,
        wheelRadius: tuning.wheelRadius,
        heldFor: bottomedFor.current,
        dt,
      });
      bottomedFor.current = bottomed.heldFor;
      if (bottomed.liftTo !== null && waterDepthAt(at.x, at.z) <= 0)
        chassis.setTranslation({ x: at.x, y: bottomed.liftTo, z: at.z }, true);
    }

    // The horn.
    if (takeOneShot("horn")) {
      sounds.setEnabled(store.progress.settings.soundEnabled);
      sounds.playHorn();
    }

    // The engine note follows how hard the vehicle is working.
    sounds.setEngine(
      Math.min(1, absSpeed / Math.max(1, tuning.maxSpeed)),
      controls.throttle,
    );

    // Stuck to the axles: the slop holds the ride where it is. A winch pull
    // that frees it sends it sliding out along the line.
    const slide = takeSlide(rideId);
    if (fx.stuck || slide) {
      const v = chassis.linvel();
      impulse.x = slide ? slide.x * SLIDE_SPEED : 0;
      impulse.y = Math.min(0, v.y);
      impulse.z = slide ? slide.z * SLIDE_SPEED : 0;
      chassis.setLinvel(impulse, true);
      if (fx.stuck) chassis.setAngvel(zeroVector, true);
    }
    // The Mudfest hill winch: the tower reels this ride up the slope at a
    // steady pace, wheels on the ground, then lets go on the flat top.
    if (isOnHillWinch(rideId)) {
      hillWinch.t += dt;
      const reel = reelVelocity(position);
      if (reel.arrived || hillWinch.t > PULL_TIMEOUT) {
        unhook();
        store.setHint(reel.arrived ? HILL_HINTS.top : HILL_HINTS.stalled);
        // Set down gently on the top: no coasting off the far edge.
        if (reel.arrived) {
          impulse.x = 0;
          impulse.y = Math.min(0, chassis.linvel().y);
          impulse.z = 0;
          chassis.setLinvel(impulse, true);
        }
      } else {
        const v = chassis.linvel();
        impulse.x = reel.x;
        // Follow the ground up: never rise faster than the slope (no hops,
        // no air points while on the cable).
        impulse.y = reelVertical(v.y, reel.y);
        impulse.z = reel.z;
        chassis.setLinvel(impulse, true);
        const w = chassis.angvel();
        chassis.setAngvel({ x: w.x * 0.5, y: 0, z: w.z * 0.5 }, true);
      }
    }
    // The Mudfest hill's slick face: spin the tires and you slide back down.
    // After a few tries, point the kid at the hill winch.
    else if (onMudfestHill(position.x, position.z) && mudRig.climbs) {
      // A real mudder digs in and crawls up the face when you give it gas.
      const q = chassis.rotation();
      const v = chassis.linvel();
      const push = climbAssist(
        position.x,
        position.z,
        v,
        2 * (q.x * q.z + q.w * q.y),
        1 - 2 * (q.x * q.x + q.y * q.y),
        fx.throttle,
        dt,
        mudRig.climbSpeed,
      );
      const vx = v.x + push.x,
        vz = v.z + push.z;
      // Never rise faster than the ground ahead: no pop off the top edge.
      // A little extra downforce keeps all four tires planted where the
      // face rounds over toward the top (no air points while climbing).
      const vy = Math.min(
        v.y + push.y - HILL_DOWNFORCE * dt,
        crestLimit(position.x, position.z, { x: vx, z: vz }),
      );
      {
        impulse.x = vx;
        impulse.y = vy;
        impulse.z = vz;
        chassis.setLinvel(impulse, true);
      }
    } else if (onMudfestHill(position.x, position.z)) {
      const v = chassis.linvel();
      const slip = slideBack(position.x, position.z, v.x, v.z, dt);
      // Better mudders slide back slower (but still slide).
      slip.x *= Math.max(0.15, 1 - mudRig.rating);
      slip.z *= Math.max(0.15, 1 - mudRig.rating);
      if (slip.x || slip.z) {
        impulse.x = v.x + slip.x;
        impulse.y = v.y;
        impulse.z = v.z + slip.z;
        chassis.setLinvel(impulse, true);
        hillTry.current =
          Math.abs(fx.throttle) > 0.3 && absSpeed < 3 ? hillTry.current + dt : 0;
        if (hillTry.current > 2.5) {
          hillTry.current = -8; // again in ~10 s if they keep trying
          store.setHint(HILL_HINTS.tooSlick);
        }
      }
    }
    // Winching in from this ride: it holds still like the brakes are on,
    // or rolls over to the tree or rock it is hooked to.
    if (winchBrake.rideId === rideId) {
      const v = chassis.linvel();
      impulse.x = winchBrake.vx;
      impulse.y = Math.min(0, v.y);
      impulse.z = winchBrake.vz;
      chassis.setLinvel(impulse, true);
    }
    // A roofed ride hit a tree too fast: stop dead, bounce back a little.
    const jolt = takeJolt();
    if (jolt) {
      impulse.x = jolt.x;
      impulse.y = Math.max(0, chassis.linvel().y);
      impulse.z = jolt.z;
      chassis.setLinvel(impulse, true);
      chassis.setAngvel(zeroVector, true);
    }

    vehicle.updateVehicle(dt);
    // A bike stays up on its two wheels; one that really crashed (on its side
    // or roof, stopped) stands itself back up a moment later.
    if (twoWheels) {
      const at = chassis.translation();
      if (
        balanceBike(chassis, vehicle, tuning, balance.current, {
          dt,
          ground: heightAt(at.x, at.z),
          stuntAssist,
        })
      ) {
        driving.current.steerAngle = 0;
        motion.current.lateral = motion.current.longitudinal = 0;
        upsideDownFor.current = 0;
        readout.current.rightings += 1;
        store.setHint("🔄 Back up on your wheels!");
      }
    }
  });

  useFrame((_, delta) => {
    const vehicle = controller.current;
    const chassis = body.current;

    // The model swaps detail as the camera moves, so the rider is re-checked a
    // couple of times a second rather than cached once.
    const scan = riderScan.current,
      hideRider = useFourWheeler3dStore.getState().progress.settings.helmetCam;
    scan.since += delta;
    if (modelRoot.current && (hideRider !== scan.hidden || scan.since > 0.4)) {
      scan.hidden = hideRider;
      scan.since = 0;
      modelRoot.current.traverse((node) => {
        if (node.name === "helmeted-trail-rider") node.visible = !hideRider;
      });
    }
    if (!vehicle || !chassis) return;

    // Share where the player is with the rest of the scene.
    const position = chassis.translation();
    const rotation = chassis.rotation();
    playerPos.current.set(position.x, position.y, position.z);
    playerQuat.current.set(rotation.x, rotation.y, rotation.z, rotation.w);

    const speed = vehicle.currentVehicleSpeed();
    playerSpeedRef.current = speed;
    onSpeed?.(speed);
    // Spinning tires throw (and pick up) more mud than just rolling.
    // Thick mud: tires churn in the pit, and sling it off for a second after.
    const fx = mudFx.current;
    const inMud = readout.current.surface === "mud";
    fx.shed = stepShed(fx.shed, { dt: delta, inMud, speed });
    const churning = churn(
      inMud,
      fx.throttle,
      driving.current.wheelspin,
      shedAmount(fx.shed),
      fx.stuck,
    );
    liveMudFx.shed = shedAmount(fx.shed);
    liveMudFx.tireCleaned = fx.shed.cleaned;
    liveMudFx.churn = churning;
    liveMudFx.inMud = inMud;
    liveMudFx.stuck = fx.stuck;
    liveTraction.wheelspin = churning;
    // Pushing on a tree (lib/treeSpin.ts) reads the engine and spins the tires.
    treeSpinLive.engine = driving.current.engine;

    // Roll the wheels by how far they travelled, and steer the front pair.
    // Spinning tires in the mud (or against a tree) turn faster than the ride.
    wheelSpin.current +=
      (speed / tuning.wheelRadius +
        Math.sign(driving.current.engine || fx.throttle || speed) *
          Math.max(churning, treeSpinLive.spin) *
          WHEELSPIN_RATE) *
      delta;
    // The steering wheel and bicycle cranks in the model follow these.
    driveState.steer = driving.current.steerAngle;
    driveState.spin = wheelSpin.current;

    // The body leans on its springs: out of a corner, down under the brakes.
    const pivot = leanPivot.current;
    if (pivot) {
      // From the rider's own eyes a rolling hood is just seasick, so not there.
      const firstPerson =
        useFourWheeler3dStore.getState().progress.settings.helmetCam;
      const target = leanTarget(
        motion.current.lateral,
        motion.current.longitudinal,
        tuning,
        twoWheels,
      );
      if (twoWheels) {
        // Stopped with no gas: the kickstand comes down and the bike rests on it.
        const parked =
          Math.abs(speed) < 0.4 && fx.throttle === 0 && readout.current.wheels >= 2;
        standDown.current +=
          ((parked ? 1 : 0) - standDown.current) * Math.min(1, delta * (parked ? 4 : 10));
        target.roll = withKickstand(target.roll, standDown.current);
        const stand = kickstand.current;
        if (stand) {
          const a = kickstandAngles(standDown.current);
          stand.rotation.set(a.x, 0, a.z);
        }
      }
      if (firstPerson) target.roll = target.pitch = 0;
      stepLean(lean.current, target, delta, leanFrequency(tuning));
      pivot.rotation.set(lean.current.pitch, 0, lean.current.roll);
    }
    // In a mud pit the whole ride settles in a little, tires and all.
    const sinkTarget =
      readout.current.surface === "mud"
        ? Math.max(
            mudSinkDepth(tuning.mass),
            sinkDepth(tuning.wheelRadius, fx.pit, fx.stuck) * mudRig.sink,
          )
        : 0;
    sink.current += (sinkTarget - sink.current) * Math.min(1, delta * 2.5);
    if (pivot) pivot.position.y = pivotY - sink.current;
    for (let i = 0; i < 4; i += 1) {
      const group = wheels.current[i];
      if (!group) continue;
      const mount = tuning.wheelPositions[i];
      const suspension =
        vehicle.wheelSuspensionLength(i) ?? tuning.suspension.restLength;
      // A bike's wheels ride inside the leaning body, which already sinks.
      group.position.set(
        twoWheels ? 0 : mount[0],
        mount[1] - suspension - (twoWheels ? 0 : sink.current),
        mount[2],
      );
      // Front wheels steer; a combine steers its back wheels the other way.
      group.rotation.y = tuning.rearSteer
        ? i >= 2
          ? -driving.current.steerAngle
          : 0
        : i < 2
          ? driving.current.steerAngle
          : 0;
      // The first child holds the tire and the hub, so both roll together.
      const spinner = group.children[0];
      // A bigger tire turns slower for the same ground speed.
      if (spinner)
        spinner.rotation.x =
          (wheelSpin.current * tuning.wheelRadius) / wheelRadiusAt(tuning, i);
    }
  });

  const { length, width, height } = tuning.chassis;
  // The drawn wheels: inside the leaning body on a bike, on the chassis otherwise.
  const wheelModels = [0, 1, 2, 3].map((i) =>
    twoWheels && i % 2 ? null : (
      <group
        key={i}
        ref={(group) => {
          wheels.current[i] = group;
        }}
        position={[
          twoWheels ? 0 : tuning.wheelPositions[i][0],
          tuning.wheelPositions[i][1] - tuning.suspension.restLength,
          tuning.wheelPositions[i][2],
        ]}
      >
        <WheelModel
          radius={wheelRadiusAt(tuning, i)}
          tread={treadFor(id, fitted.parts)}
          rim={rimColorFor(id)}
          mud={mud}
        />
      </group>
    ),
  );

  return (
    <>
      <WadeEffect body={body} length={length} width={width} />
      <RigidBody
        ref={body}
        name={PLAYER_RIDE_BODY}
        type="dynamic"
        colliders={false}
        position={[spawn[0], spawn[1], spawn[2]]}
        rotation={[0, heading, 0]}
        linearDamping={0.1}
        angularDamping={1}
        canSleep={false}
        ccd
      >
        <CuboidCollider
          args={[width / 2, height / 2, length / 2]}
          massProperties={massProperties}
          // Rides past the stunt park's curved ramps (StuntPark.tsx): wheels only.
          collisionGroups={RIDE_BODY_GROUPS}
        />

        <group ref={modelRoot}>
          <group ref={leanPivot} position={[0, pivotY, 0]}>
            <group position={[0, -pivotY, 0]}>
              <VehicleModel
                id={id}
                model={farmModel}
                tuning={tuning}
                paint={shownPaint}
                mud={mud}
                parts={parts}
                lightsEnabled={false}
                rvId={rideIdLive}
              />
              {twoWheels && wheelModels}
              {twoWheels && (
                // The kickstand, on the rider's left, hinged on the frame.
                <group
                  ref={kickstand}
                  position={[KICKSTAND.x, pivotY + KICKSTAND.height, KICKSTAND.zShare * length]}
                  rotation={[KICKSTAND.tucked, 0, 0]}
                >
                  <mesh position={[0, -kickstandLength() / 2, 0]} castShadow>
                    <cylinderGeometry args={[0.012, 0.016, kickstandLength(), 6]} />
                    <meshStandardMaterial color="#2a2c30" metalness={0.6} roughness={0.45} />
                  </mesh>
                </group>
              )}
            </group>
          </group>
        </group>
        <Headlights width={width} length={length} />
        {isRoadster(id) && (
          <RoadsterJets chassisY={tuning.wheelRadius + tuning.suspension.restLength + height / 2} />
        )}

        {!twoWheels && wheelModels}
      </RigidBody>
    </>
  );
}

export default Vehicle;
