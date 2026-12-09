/**
 * The Mudfest hill winch: a steel tower on top of the mud hill with a cable
 * down to a hook post at the bottom.
 *
 * Drive up to the hook post and press E ("🪝 Hook up hill winch"). The cable
 * clips to your ride and the tower reels it smoothly up the slope at a steady
 * walking pace, wheels on the ground, until it is on the flat top. Then it
 * unhooks by itself: "You made it to the top!".
 *
 * Or work it from the tower on top (Hank: "when it says 'Drop to the end',
 * instead of 'Dropped to bottom of the hill', say 'Attach to car at the
 * bottom of the hill'. If you click that button, it'll attach the winch to
 * the car, and after that, it'll say 'Winch up', and it'll pull the car up
 * the hill"):
 *   1. "🪝 Drop to the end": the hook runs down to the bottom post.
 *   2. "🪝 Attach to car at the bottom of the hill": the hook clips onto the
 *      ride parked by the post (yours first, or any other one there).
 *   3. "⬆️ Winch up": the drum turns and drags that ride up the slope to
 *      the top, nose first, wheels on the ground.
 *
 * Self-contained on purpose (the ride-to-ride winch in lib/winch.ts is a
 * separate system); the pull is pure math so tests can drive a ride up the
 * real hill height field.
 */

import { create } from "zustand";
import type { Interaction, TravelMode } from "./adventureSession";
import type { FleetVehicle } from "./adventureTypes";
import { isLandVehicle, isTrailer } from "./catalog";
import { vehicleLabel } from "./lumber";
import { unstick } from "./stuck";
import { heightAt } from "./terrain";
import {
  HILL_HOOK_POST,
  HILL_PULL_END,
  HILL_TOWER,
  MUDFEST_HILL,
  mudfestHillHeight,
} from "./mudfest";
import { isCoarsePointer } from "@/shared/hooks/useCoarsePointer";

/** Reel speed along the slope, meters per second. */
export const REEL_SPEED = 3.2;
/** Close enough to the top: unhook. */
export const ARRIVE_RANGE = 3;
/** Give up if the pull has not arrived by then (stuck on something), seconds. */
export const PULL_TIMEOUT = 60;
/** How close to the hook post a ride must be to hook up, meters. */
export const HOOK_RANGE = 9;
/** How close to the tower the hilltop button shows, meters. */
export const TOWER_RANGE = 9;
/** A ride this close to the bottom post can be attached from the tower, meters. */
export const ATTACH_RANGE = 14;

export type HillWinchState = {
  /** The fleet ride on the cable, or null. */
  rideId: string | null;
  /** Seconds since hooking up. */
  t: number;
  /** The hook waits at the bottom post (true) or is reeled up (false). */
  hookDown: boolean;
  /**
   * Attached from the tower and waiting for "Winch up": the cable is on
   * `rideId` but the drum is not turning yet.
   */
  armed: boolean;
  /**
   * A parked ride being dragged up from the tower (nobody is driving it):
   * where it is right now. The live ride you are driving uses the physics
   * pull in components/Vehicle.tsx instead.
   */
  carry: { x: number; y: number; z: number; heading: number } | null;
};

/** The one live hill winch. */
export const hillWinch: HillWinchState = {
  rideId: null,
  t: 0,
  hookDown: true,
  armed: false,
  carry: null,
};

/** Which parked ride is being dragged up right now (components/Fleet.tsx hides it). */
export const useHillCarry = create<{ id: string | null }>(() => ({ id: null }));

export function hookUp(rideId: string) {
  hillWinch.rideId = rideId;
  hillWinch.t = 0;
  hillWinch.hookDown = false;
  hillWinch.armed = false;
}
export function unhook() {
  hillWinch.rideId = null;
  hillWinch.t = 0;
  hillWinch.armed = false;
  hillWinch.carry = null;
  if (useHillCarry.getState().id) useHillCarry.setState({ id: null });
}
export function sendHookDown() {
  hillWinch.hookDown = true;
}
export function resetHillWinch() {
  unhook();
  hillWinch.hookDown = true;
}
/** True while the drum is pulling this ride (not just attached and waiting). */
export function isOnHillWinch(rideId: string | null | undefined): boolean {
  return Boolean(rideId) && hillWinch.rideId === rideId && !hillWinch.armed && !hillWinch.carry;
}

type FleetMap = Record<string, Pick<FleetVehicle, "id" | "type" | "position" | "heading">>;

/**
 * The ride waiting at the bottom post for the tower to attach to: your own
 * ride first if it is there, else the closest one. Never the ride you are
 * sitting in (you are up at the tower, it is down at the bottom).
 */
export function bottomRide(
  fleet: FleetMap,
  activeId: string | null | undefined,
  drivingId: string | null | undefined,
): string | null {
  const near = Object.values(fleet)
    .filter(
      (v) =>
        v.id !== drivingId &&
        isLandVehicle(v.type) &&
        !isTrailer(v.type) &&
        Math.hypot(v.position.x - HILL_HOOK_POST.x, v.position.z - HILL_HOOK_POST.z) <= ATTACH_RANGE,
    )
    .sort(
      (a, b) =>
        Math.hypot(a.position.x - HILL_HOOK_POST.x, a.position.z - HILL_HOOK_POST.z) -
        Math.hypot(b.position.x - HILL_HOOK_POST.x, b.position.z - HILL_HOOK_POST.z),
    );
  return (near.find((v) => v.id === activeId) ?? near[0])?.id ?? null;
}

/** The tower's button right now. */
export type TowerStep = "drop" | "attach" | "up";
export function towerStep(): TowerStep {
  if (hillWinch.rideId && hillWinch.armed) return "up";
  return hillWinch.hookDown ? "attach" : "drop";
}
export const TOWER_LABELS: Record<TowerStep, string> = {
  drop: "🪝 Drop to the end",
  attach: "🪝 Attach to car at the bottom of the hill",
  up: "⬆️ Winch up",
};

/**
 * Press the tower's button. Returns the hint to show (null for none).
 * `drivingId` is the ride the kid sits in, if any.
 */
export function pressTower(
  step: TowerStep,
  fleet: FleetMap,
  activeId: string | null | undefined,
  drivingId: string | null | undefined,
): string | null {
  if (hillWinch.rideId && !hillWinch.armed) return HILL_HINTS.busy;
  if (step === "drop") {
    // The hook runs down the cable; the button turns into "Attach".
    hillWinch.hookDown = true;
    return null;
  }
  if (step === "attach") {
    const id = bottomRide(fleet, activeId, drivingId);
    if (!id) return HILL_HINTS.noCar;
    hillWinch.rideId = id;
    hillWinch.armed = true;
    hillWinch.hookDown = false;
    hillWinch.t = 0;
    // A ride bogged in the mud at the bottom comes free on the cable.
    unstick(id);
    return HILL_HINTS.attached.replace("{ride}", vehicleLabel(fleet[id].type));
  }
  // "Winch up".
  const id = hillWinch.rideId;
  const ride = id ? fleet[id] : null;
  if (!id || !ride) {
    unhook();
    return HILL_HINTS.noCar;
  }
  hillWinch.armed = false;
  hillWinch.t = 0;
  if (id !== drivingId) {
    hillWinch.carry = { x: ride.position.x, y: heightAt(ride.position.x, ride.position.z), z: ride.position.z, heading: ride.heading };
    useHillCarry.setState({ id });
  }
  return HILL_HINTS.winchUp;
}

/**
 * Drag the parked ride on the cable one step up the hill. Returns "arrived"
 * when it is on the flat top, "stalled" if it took far too long.
 */
export function stepCarry(
  dt: number,
  ground: (x: number, z: number) => number = heightAt,
): "pulling" | "arrived" | "stalled" | "idle" {
  const c = hillWinch.carry;
  if (!c) return "idle";
  hillWinch.t += dt;
  const v = reelVelocity(c, ground);
  if (v.arrived) return "arrived";
  if (hillWinch.t > PULL_TIMEOUT) return "stalled";
  c.x += v.x * dt;
  c.z += v.z * dt;
  c.y = ground(c.x, c.z);
  // Nose first up the slope, turning gently onto the cable line.
  const want = Math.atan2(v.x, v.z);
  let turn = want - c.heading;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  c.heading += turn * Math.min(1, dt * 2);
  return "pulling";
}

export type Point3 = { x: number; y: number; z: number };

/**
 * The velocity the cable gives a ride at `pos` this step: across the ground
 * toward the top of the hill at REEL_SPEED along the slope, easing off over
 * the last few meters. The vertical part follows the ground under the ride
 * (never a straight line through the air), so the ride stays on its wheels.
 */
export function reelVelocity(
  pos: Point3,
  ground: (x: number, z: number) => number = heightAt,
): { x: number; y: number; z: number; arrived: boolean } {
  const dx = HILL_PULL_END.x - pos.x,
    dz = HILL_PULL_END.z - pos.z;
  const flat = Math.hypot(dx, dz);
  if (flat <= ARRIVE_RANGE) return { x: 0, y: 0, z: 0, arrived: true };
  const ux = dx / flat,
    uz = dz / flat;
  const slope =
    ground(pos.x + ux * 0.6, pos.z + uz * 0.6) -
    ground(pos.x - ux * 0.6, pos.z - uz * 0.6);
  const grade = slope / 1.2;
  const speed = REEL_SPEED * Math.min(1, (flat - ARRIVE_RANGE + 1) / 4);
  const across = speed / Math.sqrt(1 + grade * grade);
  return { x: ux * across, y: grade * across, z: uz * across, arrived: false };
}

/** Most the ride may rise faster than the ground under it while reeled, m/s. */
export const REEL_LIFT_CAP = 0.25;
/** Most it may drop faster than the ground (settling onto bumps), m/s. */
export const REEL_DROP_CAP = 1.5;
/** The vertical speed to give a reeled ride: no hops, no flying. */
export function reelVertical(current: number, reelY: number): number {
  return Math.min(reelY + REEL_LIFT_CAP, Math.max(reelY - REEL_DROP_CAP, current));
}

/** Most a ride slides back down the slick face, meters per second. */
export const SLIDE_BACK_MAX = 4.5;
/** Share of gravity along the slope the slick clay does not hold back. */
export const SLIDE_BACK_SHARE = 0.55;

/**
 * The slick face pulls an unhooked ride back down: the velocity change for
 * one step at (x, z), given its current ground velocity. Zero on the flat
 * top and off the hill, and nothing more once it is already sliding down at
 * SLIDE_BACK_MAX. Wet clay on a 30 degree face: you spin, and you slide.
 */
export function slideBack(
  x: number,
  z: number,
  vx: number,
  vz: number,
  dt: number,
): { x: number; z: number } {
  const d = Math.hypot(x - MUDFEST_HILL.x, z - MUDFEST_HILL.z);
  if (d <= MUDFEST_HILL.top || d >= MUDFEST_HILL.radius) return { x: 0, z: 0 };
  const e = 0.25;
  const gx = (mudfestHillHeight(x + e, z) - mudfestHillHeight(x - e, z)) / (2 * e),
    gz = (mudfestHillHeight(x, z + e) - mudfestHillHeight(x, z - e)) / (2 * e);
  const slope = Math.hypot(gx, gz);
  if (slope < 1e-4) return { x: 0, z: 0 };
  // Downhill is against the gradient.
  const ux = -gx / slope,
    uz = -gz / slope;
  const downhill = vx * ux + vz * uz;
  if (downhill >= SLIDE_BACK_MAX) return { x: 0, z: 0 };
  const sin = slope / Math.sqrt(1 + slope * slope);
  const dv = Math.min(9.81 * sin * SLIDE_BACK_SHARE * dt, SLIDE_BACK_MAX - downhill);
  return { x: ux * dv, z: uz * dv };
}

/** How fast a real mud climber crawls up the hill face, m/s. */
export const CLIMB_SPEED = 4;
/** How hard its tires dig in to get there, m/s per second. */
export const CLIMB_PUSH = 6;

/**
 * A ride that can out-grip the clay (lib/mudRig.ts canClimbHill) claws its
 * way up when it points uphill and gives it gas: the velocity change for one
 * step, uphill along the ground, until it is crawling at CLIMB_SPEED.
 * `fx, fz` is the ride's forward direction on the ground.
 */
export function climbAssist(
  x: number,
  z: number,
  v: { x: number; y: number; z: number },
  fx: number,
  fz: number,
  throttle: number,
  dt: number,
  maxSpeed: number = CLIMB_SPEED,
): { x: number; y: number; z: number } {
  const none = { x: 0, y: 0, z: 0 };
  const d = Math.hypot(x - MUDFEST_HILL.x, z - MUDFEST_HILL.z);
  if (throttle <= 0.2 || d <= MUDFEST_HILL.top || d >= MUDFEST_HILL.radius) return none;
  const e = 0.25;
  const gx = (mudfestHillHeight(x + e, z) - mudfestHillHeight(x - e, z)) / (2 * e),
    gz = (mudfestHillHeight(x, z + e) - mudfestHillHeight(x, z - e)) / (2 * e);
  const grade = Math.hypot(gx, gz);
  if (grade < 1e-4) return none;
  const ux = gx / grade,
    uz = gz / grade;
  const fl = Math.hypot(fx, fz) || 1;
  // Pointed at least partly uphill.
  if ((fx * ux + fz * uz) / fl < 0.35) return none;
  const across = Math.sqrt(1 + grade * grade);
  const up = (v.x * ux + v.z * uz) * across;
  if (up >= maxSpeed) return none;
  const dv = Math.min(CLIMB_PUSH * throttle * dt, maxSpeed - up);
  return { x: (ux * dv) / across, y: (grade * dv) / across, z: (uz * dv) / across };
}

/** How much faster than the ground a climbing ride may rise, m/s. */
export const CREST_LIFT = 0.08;
/** Extra pull down on a climbing ride on the hill, m/s per second. */
export const HILL_DOWNFORCE = 6;

/**
 * The most a ride may rise this step while it climbs the hill on its own:
 * no faster than the ground ahead of it rises at its speed (plus a hair for
 * bumps). Going over the lip onto the flat top, the ground stops rising, so
 * the climb's upward speed is let go of instead of launching the truck.
 */
export function crestLimit(
  x: number,
  z: number,
  v: { x: number; z: number },
  ground: (x: number, z: number) => number = heightAt,
): number {
  const speed = Math.hypot(v.x, v.z);
  if (speed < 0.05) return CREST_LIFT;
  const ux = v.x / speed,
    uz = v.z / speed;
  const grade = (ground(x + ux * 1.2, z + uz * 1.2) - ground(x, z)) / 1.2;
  return Math.max(0, grade) * speed + CREST_LIFT;
}

/** The hook-up prompt at the bottom post, or the tower button at the top. */
export function hillWinchInteraction(
  player: { x: number; z: number },
  mode: TravelMode,
): Interaction | null {
  if (mode !== "vehicle" && mode !== "foot") return null;
  const post = Math.hypot(player.x - HILL_HOOK_POST.x, player.z - HILL_HOOK_POST.z);
  // Pulling: no button until the winch lets go at the top.
  if (hillWinch.rideId && !hillWinch.armed) return null;
  if (!hillWinch.rideId && post <= HOOK_RANGE + 4)
    return {
      id: "hill-winch:post",
      label: mode === "vehicle" ? "🪝 Hook up hill winch" : "🪝 Hill winch (drive up to hook on)",
      icon: "🪝",
      kind: "hill-winch",
      distance: post,
      ready: post <= HOOK_RANGE,
    };
  const tower = Math.hypot(player.x - HILL_TOWER.x, player.z - HILL_TOWER.z);
  if (tower <= TOWER_RANGE + 4)
    return {
      id: `hill-winch:${towerStep()}`,
      label: TOWER_LABELS[towerStep()],
      icon: "🪝",
      kind: "hill-winch",
      distance: tower,
      ready: tower <= TOWER_RANGE,
    };
  return null;
}

/** Which button was pressed: the bottom post, or one of the tower's steps. */
export function winchEnd(id: string): "post" | TowerStep | null {
  if (id === "hill-winch:post") return "post";
  if (id === "hill-winch:drop" || id === "hill-winch:tower") return "drop";
  if (id === "hill-winch:attach") return "attach";
  if (id === "hill-winch:up") return "up";
  return null;
}

/** Friendly words for each moment. */
export const HILL_HINTS = {
  hooked: "🪝 Hooked on! Hold tight, the winch is pulling you up the hill.",
  top: "🏔️ You made it to the top! The hook let go.",
  needRide: "🪝 Get in a ride and drive to the hook post at the bottom to hook on.",
  get hookSent() {
    return isCoarsePointer()
      ? "🪝 The hook is waiting at the bottom post. Drive there and tap 🪝 Hook up hill winch."
      : "🪝 The hook is waiting at the bottom post. Drive there and press E to hook on.";
  },
  attached: "🪝 Attached to the {ride} at the bottom of the hill! Press ⬆️ Winch up.",
  noCar: "🪝 No car at the bottom of the hill. Park one by the yellow hook post, then come back up.",
  winchUp: "⬆️ Winching it up the hill! Watch it come.",
  carryTop: "🏔️ It made it to the top! The hook let go.",
  busy: "🪝 The winch is already pulling.",
  stalled: "🪝 The winch let go. Drive back to the hook post and try again.",
  get tooSlick() {
    return isCoarsePointer()
      ? "🪝 Too slick to climb! Put mud tires on at the Mud Shop, or drive to the hook post at the bottom of the hill and tap 🪝 Hook up hill winch."
      : "🪝 Too slick to climb! Put mud tires on at the Mud Shop, or drive to the hook post at the bottom of the hill and press E to hook up the hill winch.";
  },
} as const;
