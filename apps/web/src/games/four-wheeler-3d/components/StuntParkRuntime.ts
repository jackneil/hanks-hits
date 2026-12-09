/**
 * Hank's Stunt Park, live (lib/stuntPark.ts, lib/stuntScore.ts). Vehicle.tsx
 * calls stuntParkStep once per physics step for whatever land ride the kid is
 * driving (cars, trucks, Teslas, the monster truck, ATVs, UTVs, bikes):
 *   - the stunt meter (airtime, flips, rolls, spins, buses, jump distance)
 *     with cash and a celebration popup on every landing
 *   - the loop's grip assist (and strong springs while on it)
 *   - the Long Launch: boost pads, the lip's speed limit, the distance
 *   - crushing junk cars, the climb wall, the dirt-track lap timer
 *   - the Speed Strip's catch zone
 *   - Stunt Challenges: stars and one-time prizes
 * Module-level scratch objects only: nothing is allocated per step.
 */
import * as THREE from "three";
import type { RapierRigidBody } from "@react-three/rapier";
import { create } from "zustand";
import { useFourWheeler3dStore } from "../lib/store";
import { sounds } from "../lib/sounds";
import { swampPasses } from "../lib/swamp";
import {
  CLEAR_BAND,
  corridorDir,
  DIRT_TRACK,
  corridorLocal,
  distanceToPark,
  LAUNCH,
  LAUNCH_LIP_D,
  LAUNCH_MAX_SPEED,
  LAUNCH_RAMP,
  launchCatchDecel,
  LAUNCH_RAMP_D,
  LONG_JUMP,
  LOOP,
  LOOP_MAX_ENTRY,
  WALL_MIN_SPEED,
  WALL_RIDE,
  MEGA,
  MEGA_LIP_SPEED,
  LOOP_MIN_SPEED,
  PARK_GROUND,
} from "../lib/stuntPark";
import {
  busesCleared,
  emptyStuntProgress,
  inLoop,
  newWallState,
  onWallRide,
  stepWallRide,
  wallGrip,
  wallRideCash,
  isDirtBike,
  loopAngle,
  newAirState,
  newBoostState,
  newCrushState,
  newLapState,
  newLaunchState,
  newLoopState,
  newlyDone,
  onClimbWallTop,
  recordStunt,
  stepAir,
  stepBoost,
  stepCrush,
  stepLap,
  stepLaunch,
  stepLoop,
  stuntMessage,
  type CrushState,
  type StuntProgress,
} from "../lib/stuntScore";
import { catchZoneDecel, worldToStrip, STRIP_LENGTH } from "../lib/speedStrip";

type Popup = { id: number; text: string; tone: "stunt" | "star" | "hint" | "boost" };
export const useStuntHud = create<{
  popup: Popup | null;
  /** The running dirt-track lap (seconds), null off the track. */
  lap: number | null;
  /** Junk car id -> crushed (for drawing them flat). */
  crushed: Record<string, boolean>;
  /** The Stunt Challenges board is open. */
  board: boolean;
  /** Near the park, so the ⭐ Stunts button shows. */
  near: boolean;
  /** A boost pad just fired (the screen flashes). */
  flashAt: number;
}>(() => ({ popup: null, lap: null, crushed: {}, board: false, near: false, flashAt: 0 }));

let popupId = 0;
export function stuntPopup(text: string, tone: Popup["tone"] = "stunt") {
  useStuntHud.setState({ popup: { id: ++popupId, text, tone } });
}

/* ---------------------------- state ----------------------------------- */
const air = newAirState();
const loop = newLoopState();
const lap = newLapState();
const launch = newLaunchState();
const boost = newBoostState();
const crush: CrushState = newCrushState();
let clock = 0;
let lapShown = -1;
let loopHinted = false;
/** The wall-ride's run (lib/stuntScore stepWallRide), and whether its slow hint showed. */
const wallRide = newWallState();
let wallHinted = false;
let wallDone = false;
let springsStrong = false;
/** On the loop's rail (locked on like a roller coaster), how far round, and the ride's height. */
let onRail = false;
let railTurned = 0;
let railLast = 0;
let rideHeight = 1;
let railCooldown = 0;

/* --------- the side camera for the loop and the wall-ride (ChaseCamera) --------- */

/** 0 none, 1 the loop, 2 the wall-ride. */
let camWant = 0;
/** When a ride last reported in (hop off mid-loop and the view lets go). */
let camAt = 0;
let camMode = 0;
let camWeight = 0;
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const camView = { pos: camPos, look: camLook, weight: 0 };
/**
 * Upside down in the loop, a chase camera ends up inside the ride or under
 * the track. While the ride is on the loop or the wall-ride this gives a side
 * view from outside the track, level with the horizon, looking at the ride;
 * ChaseCamera blends toward it and back (null when not in use).
 */
export function stuntCameraView(ride: { x: number; y: number; z: number }, dt: number) {
  if (performance.now() - camAt > 300) camWant = 0;
  if (camWant) camMode = camWant;
  camWeight += ((camWant ? 1 : 0) - camWeight) * Math.min(1, dt * (camWant ? 4 : 2.5));
  if (camWeight < 0.002) {
    camWeight = 0;
    return null;
  }
  if (camMode === 1) {
    // Out to the loop's south side, at its middle's height, a little back toward the run-in.
    camPos.set(LOOP.x - 3, PARK_GROUND + LOOP.radius + 1.5, LOOP.z - 23);
    camLook.set(ride.x * 0.6 + LOOP.x * 0.4, ride.y * 0.6 + (PARK_GROUND + LOOP.radius) * 0.4, ride.z);
  } else {
    // Off the open face of the wall, following along it.
    camPos.set(ride.x, PARK_GROUND + 4.5, WALL_RIDE.z + 14);
    camLook.set(ride.x, ride.y + 0.5, ride.z);
  }
  camView.weight = camWeight * camWeight * (3 - 2 * camWeight);
  return camView;
}
/** The ride's height off the run-up, held on the Long Launch ramp. */
let launchRide = 1;
/** The speed the ride hit the Long Launch ramp with (capped). */
let rampSpeed = 0;
/** On the Long Launch ramp this step (it wants strong springs too). */
let onLaunchRamp = false;
/** Off the Long Launch lip: the flight is pure (no air damping) until it lands. */
let wasOnLaunchRamp = false;
/** In a launched flight (Vehicle.tsx sets its damping every step; this zeroes it after). */
let pureFlight = false;
let launchedAt = 0;
let wasNear = false;
let fromLongJump = false;
/** No stunts count until the ride has settled (a spawn or teleport drop is not air). */
let armAt = 0;

const quat = new THREE.Quaternion();
const right = new THREE.Vector3();
const fwd = new THREE.Vector3();
const up = new THREE.Vector3();
const rampEuler = new THREE.Euler(0, 0, 0, "YXZ");
const rampQuat = new THREE.Quaternion();
const imp = { x: 0, y: 0, z: 0 };

/** The kid's saved stunt bests (or fresh ones). */
const progressNow = (): StuntProgress => useFourWheeler3dStore.getState().progress.adventure.stuntPark ?? emptyStuntProgress();

/** Save new bests, pay and celebrate any challenge they finished. */
function saveBests(next: StuntProgress) {
  const done = newlyDone(next);
  const stars = done.length ? [...next.stars, ...done.map((c) => c.id)] : next.stars;
  const store = useFourWheeler3dStore.getState();
  store.updateProgress((p) => ({ ...p, adventure: { ...p.adventure, stuntPark: { ...next, stars } } }));
  for (const c of done) {
    store.addMoney(c.reward);
    sounds.playChime();
    stuntPopup(`⭐ Challenge done: ${c.label}! +$${c.reward.toLocaleString("en-US")}`, "star");
  }
}

/** Reset everything (a new ride, or leaving the park). */
/** Near the loop at all (a wide box round its ring). */
function inLoopWide(x: number, y: number, z: number): boolean {
  const r = Math.hypot(x - LOOP.x, y - (PARK_GROUND + 0.06 + LOOP.radius));
  return Math.abs(z - LOOP.z) <= LOOP.shift / 2 + LOOP.width / 2 + 2 && r < LOOP.radius + 3 && r > LOOP.radius - 5;
}

export function resetStuntPark() {
  Object.assign(wallRide, newWallState());
  wallHinted = false;
  camWant = 0;
  pureFlight = false;
  wasOnLaunchRamp = false;
  Object.assign(air, newAirState());
  Object.assign(loop, newLoopState());
  Object.assign(lap, newLapState());
  Object.assign(launch, newLaunchState());
  Object.assign(boost, newBoostState());
  loopHinted = false;
  onRail = false;
  armAt = clock + 2;
  if (useStuntHud.getState().lap !== null) useStuntHud.setState({ lap: null });
}

/** Strong springs while on the loop or a big transition (the King of the Sea lesson). */
type Wheels = {
  numWheels(): number;
  setWheelMaxSuspensionForce(i: number, f: number): void;
  wheelMaxSuspensionForce(i: number): number | null;
  setWheelSuspensionStiffness(i: number, k: number): void;
  wheelSuspensionStiffness(i: number): number | null;
};
const baseForce: number[] = [];
const baseStiff: number[] = [];
/**
 * The loop presses a ride down at several g: stiffer, stronger springs while
 * on it, so the body never bottoms out onto the track (the King of the Sea
 * lesson), then back to normal.
 */
function strongSprings(vehicle: Wheels | null, on: boolean) {
  if (!vehicle || on === springsStrong) return;
  springsStrong = on;
  const n = vehicle.numWheels();
  for (let i = 0; i < n; i++) {
    if (on) {
      baseForce[i] = vehicle.wheelMaxSuspensionForce(i) ?? 0;
      baseStiff[i] = vehicle.wheelSuspensionStiffness(i) ?? 0;
      vehicle.setWheelMaxSuspensionForce(i, baseForce[i] * 4);
      vehicle.setWheelSuspensionStiffness(i, baseStiff[i] * 4);
    } else {
      if (baseForce[i]) vehicle.setWheelMaxSuspensionForce(i, baseForce[i]);
      if (baseStiff[i]) vehicle.setWheelSuspensionStiffness(i, baseStiff[i]);
    }
  }
}

/**
 * One physics step for the ride the kid is driving. Cheap when far from the
 * park: it returns after one distance check.
 */
export function stuntParkStep(
  chassis: RapierRigidBody,
  vehicle: Wheels | null,
  type: string,
  parts: readonly string[],
  wheels: number,
  dt: number,
) {
  clock += dt;
  const p = chassis.translation();
  // The Speed Strip's catch zone (anywhere on the strip).
  const lv = chassis.linvel();
  const speed = Math.hypot(lv.x, lv.y, lv.z);
  const s = worldToStrip(p.x, p.z);
  if (Math.abs(s.z) <= STRIP_LENGTH / 2 + 80 && Math.abs(s.x) < 40) {
    const decel = catchZoneDecel(p.x, p.z, speed);
    if (decel > 0 && speed > 0) {
      const k = (chassis.mass() * Math.min(speed, decel * dt)) / speed;
      imp.x = -lv.x * k;
      imp.y = 0;
      imp.z = -lv.z * k;
      chassis.applyImpulse(imp, true);
    }
  }
  const l = corridorLocal(LAUNCH, p.x, p.z);
  const onLaunch = Math.abs(l.o) <= LAUNCH.half + 40 && l.d > -20 && l.d < LAUNCH.length + 60;
  const near = distanceToPark(p.x, p.z) < 40 || onLaunch;
  if (near !== wasNear) {
    wasNear = near;
    useStuntHud.setState({ near: distanceToPark(p.x, p.z) < CLEAR_BAND });
    if (!near) {
      resetStuntPark();
      strongSprings(vehicle, false);
    }
  }
  if (!near) return;

  const r = chassis.rotation();
  quat.set(r.x, r.y, r.z, r.w);
  right.set(1, 0, 0).applyQuaternion(quat);
  fwd.set(0, 0, 1).applyQuaternion(quat);
  up.set(0, 1, 0).applyQuaternion(quat);
  const av = chassis.angvel();
  // Nose up and over (a backflip) is a negative turn about the ride's right.
  const pitchRate = -(av.x * right.x + av.y * right.y + av.z * right.z);
  const rollRate = av.x * fwd.x + av.y * fwd.y + av.z * fwd.z;
  const yawRate = av.x * up.x + av.y * up.y + av.z * up.z;
  const mass = chassis.mass();

  // ---- The Long Launch: boost pads, then the lip's speed limit. ----
  onLaunchRamp = false;
  // The landing field's soft end: roll to a stop before the edge.
  if (wheels > 0) {
    const dir0 = corridorDir(LAUNCH);
    const along0 = lv.x * dir0.x + lv.z * dir0.z;
    const slow = launchCatchDecel(p.x, p.z, along0);
    if (slow > 0) {
      const k = Math.max(0, along0 - slow * dt) / along0;
      chassis.setLinvel({ x: lv.x * k, y: lv.y, z: lv.z * k }, true);
    }
  }
  if (pureFlight) {
    // Landed: Vehicle.tsx puts its normal damping back next step.
    if (wheels > 0 && clock > launchedAt + 0.5) pureFlight = false;
    else chassis.setLinearDamping(0);
  }
  if (onLaunch) {
    const kick = stepBoost(boost, p.x, p.z, speed);
    if (kick > 0) {
      imp.x = fwd.x * mass * kick;
      imp.y = 0;
      imp.z = fwd.z * mass * kick;
      chassis.applyImpulse(imp, true);
      sounds.playWhoosh(0.8);
      useStuntHud.setState({ flashAt: performance.now() });
      stuntPopup("⚡ BOOST!", "boost");
    }
    if (Math.abs(l.o) <= LAUNCH.half && l.d >= LAUNCH_RAMP_D - 8 && l.d <= LAUNCH_LIP_D && speed > LAUNCH_MAX_SPEED) {
      const k = LAUNCH_MAX_SPEED / speed;
      chassis.setLinvel({ x: lv.x * k, y: lv.y * k, z: lv.z * k }, true);
    }
    // On the ramp itself: ride its curve like a rail (no bounce, no punching
    // through it at speed), stiff springs, then off the lip at its angle.
    const dir = corridorDir(LAUNCH);
    const along = lv.x * dir.x + lv.z * dir.z;
    const s = l.d - LAUNCH_RAMP_D;
    if (s < -2) {
      launchRide = Math.max(0.4, Math.min(2.2, p.y - PARK_GROUND));
      rampSpeed = Math.min(LAUNCH_MAX_SPEED, speed);
    }
    const onRamp = Math.abs(l.o) <= LAUNCH_RAMP.half && s >= -1 && s <= LAUNCH_RAMP.length && along > 8;
    onLaunchRamp = onRamp;
    if (wasOnLaunchRamp && !onRamp && s > LAUNCH_RAMP.length - 2 && !pureFlight) {
      pureFlight = true;
      chassis.setLinearDamping(0);
      launchedAt = clock;
    }
    wasOnLaunchRamp = onRamp;
    if (onRamp) {
      const R = LAUNCH_RAMP.length / Math.sin(LAUNCH_RAMP.angle);
      const phi = Math.asin(Math.max(0, Math.min(1, s / R)));
      const surface = PARK_GROUND + R * (1 - Math.cos(phi));
      // A launcher: it keeps the speed you hit it with (capped), so how fast
      // you come in is exactly how far you fly.
      const v = Math.min(LAUNCH_MAX_SPEED, Math.max(speed, rampSpeed));
      const vy = v * Math.sin(phi) + (surface + launchRide - p.y) * 8;
      // Keep the sideways drift, but straighten toward the middle.
      const side = -l.o * 2;
      chassis.setLinvel(
        { x: dir.x * v * Math.cos(phi) - dir.z * side, y: vy, z: dir.z * v * Math.cos(phi) + dir.x * side },
        true,
      );
      // Nose up with the curve (a level car would dig its nose into it), wheels
      // flat on the ramp, and pitching up at the curve's own rate.
      rampEuler.set(-phi, Math.atan2(dir.x, dir.z), 0);
      rampQuat.setFromEuler(rampEuler);
      chassis.setRotation(rampQuat, true);
      const pitch = v / R;
      chassis.setAngvel({ x: dir.z * -pitch, y: 0, z: -dir.x * -pitch }, true);
    }
  }

  // ---- The Mega Ramp's kicker: hold the speed in its window (clear every bus,
  // land on the slope), going east only. ----
  if (p.x >= MEGA.kickerStartX && p.x <= MEGA.kickerLipX && Math.abs(p.z - MEGA.z) < MEGA.halfWidth && lv.x > 3) {
    const want = Math.max(MEGA_LIP_SPEED.min, Math.min(MEGA_LIP_SPEED.max, speed));
    if (want !== speed) {
      const k = want / speed;
      chassis.setLinvel({ x: lv.x * k, y: lv.y * k, z: lv.z * k }, true);
    }
  }

  // ---- The loop: an entry speed limit, then grip assist above the minimum speed. ----
  const entryLane = p.x > LOOP.x - 14 && p.x <= LOOP.x + 1 && Math.abs(p.z - (LOOP.z - LOOP.shift / 2)) < 4 && p.y < PARK_GROUND + 3;
  if (entryLane && speed > LOOP_MAX_ENTRY) {
    const k = LOOP_MAX_ENTRY / speed;
    chassis.setLinvel({ x: lv.x * k, y: lv.y * k, z: lv.z * k }, true);
  }
  const loopy = inLoop(p.x, p.y, p.z) || entryLane;
  // ---- The wall-ride: grip above WALL_MIN_SPEED along it, a hint below, a score. ----
  const onWall = onWallRide(p.x, p.y, p.z);
  // The ride's whole speed: carving up at an angle still counts.
  const grip = wallGrip(p.x, p.y, p.z, speed, lv.y, lv.z, dt);
  if (grip) {
    // Most of gravity's pull down the curve cancelled, pressed on (lib/stuntScore wallGrip).
    chassis.setLinvel({ x: lv.x, y: lv.y + grip.dy, z: lv.z + grip.dz }, true);
    // Wheels to the wall: roll the ride's up toward the surface normal, keep its own turning.
    const ex = up.y * grip.nz - up.z * grip.ny,
      ey = -up.x * grip.nz,
      ez = up.x * grip.ny;
    chassis.setAngvel({ x: up.x * yawRate + ex * 4, y: up.y * yawRate + ey * 4, z: up.z * yawRate + ez * 4 }, true);
  } else if (onWall && speed < WALL_MIN_SPEED && p.y > PARK_GROUND + 0.8 && !wallHinted) {
    wallHinted = true;
    stuntPopup("Go faster for the wall ride! \u{1F9F1}", "hint");
  } else if (wallHinted && Math.hypot(p.x - WALL_RIDE.x, p.z - WALL_RIDE.z) > 25) wallHinted = false;
  const rode = stepWallRide(wallRide, !!grip && p.y > PARK_GROUND + 1.6, dt);
  if (rode !== null) {
    const cash = wallRideCash(rode);
    useFourWheeler3dStore.getState().addMoney(cash);
    const prev = progressNow();
    const best = rode > (prev.bestWallRide ?? 0);
    stuntPopup(`\u{1F9F1} Wall ride! ${rode.toFixed(1)} s +$${cash}${best ? " NEW BEST!" : ""}`);
    if (best) saveBests({ ...prev, bestWallRide: Math.round(rode * 10) / 10 });
  }
  strongSprings(vehicle, loopy || onLaunchRamp || !!grip);
  // The camera's side view while round the loop or up the wall-ride.
  camWant = onRail || (inLoopWide(p.x, p.y, p.z) && p.y > PARK_GROUND + 1.5) ? 1 : onWall && p.y > PARK_GROUND + 1.2 ? 2 : 0;
  camAt = performance.now();
  if (entryLane && p.x < LOOP.x - 1) rideHeight = Math.max(0.4, Math.min(2.2, p.y - PARK_GROUND));
  const hubY = PARK_GROUND + 0.06 + LOOP.radius;
  const th = loopAngle(p.x, p.y);
  const onEntry = Math.abs(p.z - (LOOP.z - LOOP.shift / 2)) < 2 && lv.x > 0 && clock > railCooldown;
  if (!onRail && loopy && onEntry && Math.abs(th) < 0.35 && p.x >= LOOP.x - 1.5 && p.x < LOOP.x + 2) {
    // At the bottom: fast enough rides lock on like a roller coaster.
    if (speed >= LOOP_MIN_SPEED) {
      onRail = true;
      railTurned = 0;
      railLast = th;
    } else if (!loopHinted) {
      loopHinted = true;
      stuntPopup("Go faster for the loop! \u{1F504}", "hint");
    }
  }
  if (onRail) {
    let d = th - railLast;
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    railLast = th;
    railTurned += d;
    if (railTurned >= Math.PI * 2 - 0.25 || !inLoopWide(p.x, p.y, p.z)) {
      onRail = false;
      railCooldown = clock + 2;
      // Out of the loop straight ahead (no sideways drift left over).
      chassis.setLinvel({ x: lv.x, y: lv.y, z: 0 }, true);
    }
  }
  if (onRail) {
    // Outward from the hub (toward the track) and along the track (the way round).
    const rx = p.x - LOOP.x,
      ry = p.y - hubY;
    const r = Math.hypot(rx, ry) || 1;
    const ox = rx / r,
      oy = ry / r;
    const tx = -oy,
      ty = ox;
    // Speed round the loop: at least 9 m/s so it always makes it over the top.
    const vt = Math.max(9, lv.x * tx + lv.y * ty);
    // Hold the riding height off the track (a firm spring), drift sideways with the loop.
    const want = LOOP.radius - rideHeight;
    const vr = (want - r) * 8;
    const wantZ = LOOP.z - LOOP.shift / 2 + (LOOP.shift * Math.max(0, Math.min(Math.PI * 2, railTurned))) / (Math.PI * 2);
    chassis.setLinvel({ x: tx * vt + ox * vr, y: ty * vt + oy * vr, z: (wantZ - p.z) * 6 + (LOOP.shift / (Math.PI * 2)) * (vt / r) }, true);
    // Turn with the loop (about its axle), and steer the nose along the track
    // and the wheels toward it if they drifted off line.
    const spin = vt / r;
    // nose error: fwd x tangent; wheels error: up x inward (inward = -outward).
    const ex = fwd.y * 0 - fwd.z * ty + (up.y * 0 - up.z * -oy),
      ey = fwd.z * tx - fwd.x * 0 + (up.z * -ox - up.x * 0),
      ez = fwd.x * ty - fwd.y * tx + (up.x * -oy - up.y * -ox);
    chassis.setAngvel({ x: ex * 4, y: ey * 4, z: spin + ez * 4 }, true);
  }
  if (!loopy && loopHinted && Math.hypot(p.x - LOOP.x, p.z - LOOP.z) > 25) loopHinted = false;
  if (stepLoop(loop, p.x, p.y, p.z)) {
    const prev = progressNow();
    useFourWheeler3dStore.getState().addMoney(250);
    stuntPopup("\u{1F504} You did the loop! +$250");
    saveBests({ ...prev, loops: prev.loops + 1, bikeLoops: prev.bikeLoops + (isDirtBike(type) ? 1 : 0) });
  }

  // ---- The stunt meter (not until the ride has settled). ----
  if (clock < armAt) {
    Object.assign(air, newAirState());
    return;
  }
  const wasAir = air.airborne || air.up > 0;
  if (!wasAir && wheels === 0) {
    // Taking off from the long-jump kicker?
    fromLongJump = Math.abs(p.z - LONG_JUMP.z) < 4 && p.x > LONG_JUMP.x - 2 && p.x < LONG_JUMP.x + 10;
  }
  const result = stepAir(air, wheels, p.x, p.z, pitchRate, rollRate, yawRate, up.y, dt, busesCleared);
  const landedNow = !!result || (wasAir && !air.airborne && air.up === 0 && wheels > 0);
  const launched = stepLaunch(launch, p.x, p.z, landedNow);
  if (result) {
    const prev = progressNow();
    useFourWheeler3dStore.getState().addMoney(result.cash);
    const newBest = result.points > prev.bestScore && prev.bestScore > 0;
    stuntPopup(`${stuntMessage(result)}${newBest ? " NEW BEST!" : ""}`);
    let next = recordStunt(prev, result, fromLongJump);
    if (launched !== null && launched > next.bestLaunch) next = { ...next, bestLaunch: Math.round(launched) };
    saveBests(next);
    if (fromLongJump) stuntPopup(`\u{1F4CF} Long jump: ${Math.round(result.distance)} m! +$${result.cash}`);
    fromLongJump = false;
  }
  if (launched !== null) {
    const prev = progressNow();
    const best = launched > prev.bestLaunch;
    stuntPopup(`\u{1F3AF} Launched ${Math.round(launched)} m!${best ? " NEW BEST!" : ""}`);
    if (best) saveBests({ ...prev, bestLaunch: Math.round(launched) });
  }

  // ---- Crushing junk cars (monster trucks and giant tires). ----
  const crushedNow = stepCrush(crush, p.x, p.z, swampPasses({ type, parts }), clock);
  if (crushedNow.length) {
    sounds.playThud(1);
    const prev = progressNow();
    useFourWheeler3dStore.getState().addMoney(25 * crushedNow.length);
    stuntPopup(`\u{1F4A5} CRUNCH! ${prev.crushed + crushedNow.length} cars crushed +$${25 * crushedNow.length}`);
    saveBests({ ...prev, crushed: prev.crushed + crushedNow.length });
  }
  // Show the cars that are flat (only when something changed).
  const hud = useStuntHud.getState().crushed;
  let changed = false;
  for (const id in crush) if (!!hud[id] !== crush[id] > 0) changed = true;
  if (changed) {
    const flat: Record<string, boolean> = {};
    for (const id in crush) flat[id] = crush[id] > 0;
    useStuntHud.setState({ crushed: flat });
  }

  // ---- The climb wall. ----
  if (!wallDone && onClimbWallTop(p.x, p.y, p.z)) {
    wallDone = true;
    const prev = progressNow();
    stuntPopup("\u{1F9D7} You climbed the monster wall!");
    if (!prev.climbedWall) saveBests({ ...prev, climbedWall: true });
  } else if (wallDone && p.y < PARK_GROUND + 1) wallDone = false;

  // ---- The dirt-track lap (forgotten once you leave the track). ----
  if (Math.abs(p.x - DIRT_TRACK.x) > DIRT_TRACK.halfLength + DIRT_TRACK.halfWidth + 12 || Math.abs(p.z - DIRT_TRACK.z) > DIRT_TRACK.halfWidth + 12)
    Object.assign(lap, newLapState());
  const done = stepLap(lap, p.x, p.z, dt);
  if (done !== null) {
    const prev = progressNow();
    const best = prev.bestLap === 0 || done < prev.bestLap;
    stuntPopup(`\u{1F3C1} Lap ${done.toFixed(1)} s${best ? " NEW BEST LAP!" : ""}`);
    if (best) saveBests({ ...prev, bestLap: Math.round(done * 10) / 10 });
  }
  const shown = lap.started ? Math.floor(lap.time * 10) : -1;
  if (shown !== lapShown) {
    lapShown = shown;
    useStuntHud.setState({ lap: lap.started ? lap.time : null });
  }
}

/** The Long Launch's direction (for drawing its arrows). */
export const launchHeading = () => {
  const d = corridorDir(LAUNCH);
  return Math.atan2(d.x, d.z);
};
