/**
 * "Drive to you" (Summon) from the Tesla app. Hank: "You pick which one you
 * want to see... and you can tell it to drive to you. There'll be a button
 * that says 'Drive to you.' Then the car will drive straight to you, and it
 * will not hit anything."
 *
 * The parked Tesla drives itself to a clear spot next to you with the same
 * zero-contact Autopilot (lib/autopilot.ts). Nobody sits in it, so it moves
 * as a simple steered car (summonStep) along the planned path.
 */
import { create } from "zustand";
import { autopilotStep, createDrive, simpleCarSpeed, hasAutopilot, planRoute, type DriveState, type Ray } from "./autopilot";
import { clearanceAt, insideStructure, refreshWorldSolids, setExtraSolids, solidsIn } from "./autopilotPlan";
import { steerLock } from "./driving";
import { parkedPose, tuningFor, type VehicleTuning } from "./vehicles";
import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import { fuelLevel } from "./fuel";
import { waterDepthAt } from "./water";
import { flightStep, planFlight, type FlightPlan } from "./autopilotFlight";
import { hasLongBattery, isRoadster, landingDone } from "./teslaRoadster";
import { createTransportState, stepTransport, transportTuning, type TransportState } from "./transport";
import { heightAt } from "./terrain";
import { NEUTRAL } from "./controls";

/** It won't set off with less than this much battery. */
export const SUMMON_MIN_BATTERY = 5;
/** How far to your side it parks, in meters. */
export const SUMMON_SIDE = 6;
export const SUMMON_ARRIVED = "\u{1F697} Your Tesla is here!";
export const SUMMON_GAVE_UP = "Your Tesla couldn't find a way to you. Walk a bit closer and try again.";

export type SummonPose = { x: number; z: number; heading: number; speed: number; steerAngle: number };

/** Why "Drive to you" can't go right now, in kid words (null when it can). */
export function summonBlocker(
  v: Pick<FleetVehicle, "id" | "type" | "fuel" | "position">,
  me: { x: number; z: number; inRideId: string | null },
): string | null {
  if (!hasAutopilot(v.type)) return "Only Teslas can drive themselves.";
  if (me.inRideId === v.id) return "You're already sitting in it!";
  if (fuelLevel(v) < SUMMON_MIN_BATTERY) return "The battery is too low. Charge it at Bucky's first!";
  if (Math.hypot(v.position.x - me.x, v.position.z - me.z) < 8) return "It's right here next to you!";
  if (waterDepthAt(v.position.x, v.position.z) > 0.5) return "It's floating in the lake! Swim or boat out to it.";
  return null;
}

/**
 * Where it parks: a dry, clear spot 6 m beside you (either side, behind or
 * in front, the side it comes from first), or up to 8 m away. QA: by the
 * lake it used to park 25 m off when the spot to your right was water.
 */
export function summonSpot(me: { x: number; z: number }, from: { x: number; z: number }): { x: number; z: number } | null {
  refreshWorldSolids({ minX: me.x - 20, maxX: me.x + 20, minZ: me.z - 20, maxZ: me.z + 20 }, from);
  const near = solidsIn({ minX: me.x - 14, maxX: me.x + 14, minZ: me.z - 14, maxZ: me.z + 14 }, 0);
  const toward = Math.atan2(from.x - me.x, from.z - me.z);
  for (const r of [SUMMON_SIDE, 7, 8]) {
    const spots = Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return { x: me.x + Math.sin(a) * r, z: me.z + Math.cos(a) * r, off: Math.abs(Math.atan2(Math.sin(a - toward), Math.cos(a - toward))) };
    }).sort((a, b) => a.off - b.off);
    for (const p of spots)
      if (waterDepthAt(p.x, p.z) <= 0 && !insideStructure(p.x, p.z, 1.5) && clearanceAt(near, p.x, p.z) >= 2.6) return { x: p.x, z: p.z };
  }
  return null;
}

/** Plan the trip: to a clear spot right beside you, round your other rides. */
export function planSummon(v: FleetVehicle, me: { x: number; z: number }, others: { x: number; z: number }[]) {
  setExtraSolids(others.map((o) => ({ ...o, r: 2.6 })));
  const spot = summonSpot(me, v.position);
  // Nowhere dry and clear that close: the nearest good spot it can find.
  if (!spot) return planRoute({ x: v.position.x, z: v.position.z }, { goal: { x: me.x + SUMMON_SIDE, z: me.z }, heading: v.heading });
  return planRoute({ x: v.position.x, z: v.position.z }, { goal: spot, exact: true, heading: v.heading });
}

/**
 * One step of the driverless car: Autopilot's pedals and wheel, turned into
 * motion (the same simple car the Autopilot tests drive).
 */
export function summonStep(
  drive: DriveState,
  pose: SummonPose,
  rays: Ray[],
  tuning: VehicleTuning,
  dt: number,
  rayLength: number,
) {
  const c = autopilotStep(drive, pose, rays, tuning, dt, rayLength);
  pose.speed = simpleCarSpeed(pose.speed, c, tuning.maxSpeed, dt);
  const target = -c.steer * steerLock(Math.abs(pose.speed), tuning);
  pose.steerAngle += Math.max(-2 * dt, Math.min(2 * dt, target - pose.steerAngle));
  const wheelbase = Math.abs(tuning.wheelPositions[0][2] - tuning.wheelPositions[2][2]) || 3;
  pose.heading += ((pose.speed * Math.tan(pose.steerAngle)) / wheelbase) * dt;
  pose.x += Math.sin(pose.heading) * pose.speed * dt;
  pose.z += Math.cos(pose.heading) * pose.speed * dt;
  return c;
}

/** The car being summoned right now (one at a time). */
export const useSummon = create<{ rideId: string | null; meters: number; flying: boolean }>(() => ({ rideId: null, meters: 0, flying: false }));
export const summonState: {
  drive: DriveState | null;
  pose: SummonPose | null;
  driven: number;
  /** A Roadster coming by air: its flight plan and flying state. */
  flight: { plan: FlightPlan; state: TransportState; landing: boolean } | null;
} = {
  drive: null,
  pose: null,
  driven: 0,
  flight: null,
};

/** Fly instead of drive: a Roadster more than this far away, if the battery allows. */
export const SUMMON_FLY_BEYOND = 400;

/** Should this summon fly? Only a Roadster, far away, with battery to spare. */
export function summonFlight(v: FleetVehicle, me: { x: number; z: number }): FlightPlan | null {
  if (!isRoadster(v.type)) return null;
  if (Math.hypot(v.position.x - me.x, v.position.z - me.z) <= SUMMON_FLY_BEYOND) return null;
  const plan = planFlight(v.position, summonSpot(me, v.position) ?? { x: me.x + SUMMON_SIDE, z: me.z }, "you", fuelLevel(v), hasLongBattery(v.parts));
  // Not enough battery to fly all the way: it drives instead.
  return plan.divert ? null : plan;
}

export function startSummon(v: FleetVehicle, me: { x: number; z: number }, others: { x: number; z: number }[]) {
  const plan = summonFlight(v, me);
  summonState.driven = 0;
  if (plan) {
    const deck = transportTuning("tesla").deckHeight;
    const state = createTransportState(v.position.x, Math.max(0, heightAt(v.position.x, v.position.z)) + deck, v.position.z, v.heading);
    state.autoTakeoff = false;
    summonState.flight = { plan, state, landing: false };
    summonState.drive = null;
    summonState.pose = { x: v.position.x, z: v.position.z, heading: v.heading, speed: 0, steerAngle: 0 };
    useSummon.setState({ rideId: v.id, meters: Math.hypot(plan.spot.x - v.position.x, plan.spot.z - v.position.z), flying: true });
    return;
  }
  const route = planSummon(v, me, others);
  summonState.flight = null;
  summonState.drive = createDrive(route);
  summonState.pose = { x: v.position.x, z: v.position.z, heading: v.heading, speed: 0, steerAngle: 0 };
  useSummon.setState({ rideId: v.id, meters: route.meters, flying: false });
}

/**
 * One step of a Roadster flying itself to you (the same flight kernel and
 * soft landing as when you fly it). Returns true once it has landed.
 */
export function summonFlightStep(dt: number): boolean {
  const f = summonState.flight;
  if (!f) return true;
  const s = f.state;
  const deck = transportTuning("tesla").deckHeight;
  const ground = Math.max(0, heightAt(s.x, s.z));
  const above = s.y - ground - deck;
  const c = flightStep(s, f.plan);
  if (c.land) f.landing = true;
  s.climb = f.landing ? (above > 4 ? -1 : -0.3) : c.climb;
  if (f.landing) s.speed *= Math.exp(-0.8 * dt);
  const before = s.y;
  stepTransport(s, "tesla", { ...NEUTRAL, throttle: f.landing ? 0 : c.throttle, steer: f.landing ? 0 : c.steer }, dt, heightAt, 0, false);
  if (f.landing) {
    // Float down: quick while high up, gentle for the last few meters.
    const sink = Math.min(10, Math.max(1.2, above * 0.5));
    if (before - s.y > sink * dt) {
      s.y = before - sink * dt;
      s.verticalSpeed = -sink;
    }
  }
  return f.landing && landingDone(s.y - Math.max(0, heightAt(s.x, s.z)) - deck);
}

/**
 * The kid hopped into the Tesla while it was still on its way: from then on
 * they drive it, so the summon must let go (it would keep moving the parked
 * copy, saving its position and spending its battery under the kid).
 */
export function summonTakenOver(rideId: string, activeVehicleId: string | null, mode: string): boolean {
  return activeVehicleId === rideId && ["vehicle", "aircraft", "boat"].includes(mode);
}

/**
 * Getting into a Tesla that is still on its way: save where it really is
 * right now (the saved spot is only updated every couple of seconds), and
 * end the summon, so the car you climb into doesn't jump back (review).
 * Returns the adventure unchanged when that ride isn't being summoned.
 */
export function takeOverSummon(a: AdventureProgress, rideId: string): AdventureProgress {
  if (useSummon.getState().rideId !== rideId) return a;
  const v = a.fleet[rideId];
  const f = summonState.flight,
    pose = summonState.pose;
  stopSummon();
  if (!v) return a;
  const at = f
    ? { x: f.state.x, y: f.state.y, z: f.state.z, heading: f.state.heading }
    : pose
      ? { x: pose.x, y: heightAt(pose.x, pose.z) + parkedPose(tuningFor(v.type)).chassisY, z: pose.z, heading: pose.heading }
      : null;
  if (!at) return a;
  return {
    ...a,
    fleet: { ...a.fleet, [rideId]: { ...v, position: { x: at.x, y: at.y, z: at.z }, heading: at.heading } },
  };
}

export function stopSummon() {
  summonState.drive = null;
  summonState.pose = null;
  summonState.flight = null;
  useSummon.setState({ rideId: null, meters: 0, flying: false });
}

export { tuningFor };
