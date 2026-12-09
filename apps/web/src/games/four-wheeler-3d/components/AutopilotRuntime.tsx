"use client";
/**
 * Hank: Autopilot turns ON BY ITSELF when a Tesla's battery gets to 15%,
 * and drives to the nearest charger. If the Roadster is flying it lands
 * softly first, then drives. Cancelling hands the car back, and it won't
 * switch itself on again until the battery is charged above 15%.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { useRapier } from "@react-three/rapier";
import { setWorldSolidsProvider } from "../lib/autopilotPlan";
import { worldSolidsIn } from "./worldSolids";
import { armForRide, AUTOPILOT_TOAST, AUTOPILOT_TRIGGER, autoTrigger, hasAutopilot } from "../lib/autopilot";
import { fuelLevel } from "../lib/fuel";
import { autopilotState, startAutopilot, stopAutopilot, useAutopilot } from "../lib/autopilotLive";
import { liveFuelLevel, liveFuelRide } from "../lib/fuelSession";
import { useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { isRoadster } from "../lib/teslaRoadster";
import { activeLongBattery, landRoadster, startRoadsterFlight, useRoadsterFx } from "./RoadsterFlight";
import { planFlight } from "../lib/autopilotFlight";

function activeType(): string | undefined {
  const a = useFourWheeler3dStore.getState().progress.adventure;
  return a.activeVehicleId ? a.fleet[a.activeVehicleId]?.type : undefined;
}

/** Turn Autopilot on by hand (the 🤖 button, or yes on the GPS card): lands first if flying. */
export function engageAutopilot(trip?: { goal: { x: number; z: number }; label: string }) {
  const store = useFourWheeler3dStore.getState();
  const type = activeType();
  if (!hasAutopilot(type)) return;
  // The Roadster flies itself to a GPS place (lib/autopilotFlight.ts).
  if (trip && isRoadster(type)) {
    const me = useAdventureSession.getState().playerSnapshot;
    const plan = planFlight(me, trip.goal, trip.label, liveFuelLevel(), activeLongBattery());
    if (plan.divert) store.setHint("\u{1F50B} Not enough battery to fly there! Flying to Bucky's to charge first.");
    useAutopilot.setState({
      on: true,
      flight: plan,
      airborne: store.mode === "aircraft",
      goal: plan.divert ? null : trip.goal,
      label: plan.label,
      meters: Math.hypot(plan.spot.x - me.x, plan.spot.z - me.z),
      landing: false,
    });
    if (store.mode === "vehicle") startRoadsterFlight();
    return;
  }
  if (store.mode === "aircraft" && isRoadster(type)) {
    autopilotState.arm.armed = false;
    useAutopilot.setState({ landing: true, ...(trip ? { goal: trip.goal, label: trip.label } : {}) });
    if (!useRoadsterFx.getState().landing) landRoadster();
    return;
  }
  if (store.mode === "vehicle") startAutopilot(useAdventureSession.getState().playerSnapshot, trip);
}

export function AutopilotRuntime() {
  const wait = useRef(0);
  const wasIn = useRef(false);
  // The planner reads every fixed collider round a trip (components/worldSolids.ts).
  const { world, rapier } = useRapier();
  useEffect(() => {
    setWorldSolidsProvider((area) => worldSolidsIn(world, rapier, area));
    return () => setWorldSolidsProvider(null);
  }, [world, rapier]);
  useFrame((_, dt) => {
    wait.current -= dt;
    if (wait.current > 0) return;
    wait.current = 0.25;
    const store = useFourWheeler3dStore.getState();
    const type = activeType();
    const ap = useAutopilot.getState();
    const inCar = store.mode === "vehicle" || store.mode === "aircraft";
    const gotIn = inCar && !wasIn.current;
    wasIn.current = inCar;
    if (!inCar || !hasAutopilot(type)) {
      if (ap.on || ap.landing) stopAutopilot();
      return;
    }
    // Getting in (or loading) arms it fresh; read the battery of THIS ride.
    const rideId = store.progress.adventure.activeVehicleId;
    armForRide(autopilotState.arm, rideId, gotIn);
    const battery =
      liveFuelRide() === rideId ? liveFuelLevel() : fuelLevel(rideId ? store.progress.adventure.fleet[rideId] : undefined);
    // Flying itself somewhere: note take-off, then finish after touchdown.
    if (ap.flight) {
      const me = useAdventureSession.getState().playerSnapshot;
      useAutopilot.setState({ meters: Math.hypot(ap.flight.spot.x - me.x, ap.flight.spot.z - me.z) });
      if (store.mode === "aircraft" && !ap.airborne) useAutopilot.setState({ airborne: true });
      if (store.mode === "vehicle" && ap.airborne) {
        const plan = ap.flight;
        stopAutopilot();
        if (plan.divert) startAutopilot(me);
        else store.setHint(`\u{1F916} You're at ${plan.label}!`);
      }
      return;
    }
    // Landed after a 15% call (or the 🤖 button while flying): now drive.
    if (ap.landing && store.mode === "vehicle") {
      startAutopilot(useAdventureSession.getState().playerSnapshot);
      return;
    }
    // On a GPS trip and the battery hits 15%: go and charge first.
    if (ap.on && ap.goal && autoTrigger(autopilotState.arm, battery, type)) {
      store.setHint("\u{1F50B} Battery 15%! Autopilot is stopping at Bucky's to charge first.");
      stopAutopilot();
      engageAutopilot();
      return;
    }
    if (ap.on || ap.landing) {
      if (battery > AUTOPILOT_TRIGGER) autopilotState.arm.armed = true;
      return;
    }
    if (autoTrigger(autopilotState.arm, battery, type)) {
      store.setHint(AUTOPILOT_TOAST);
      engageAutopilot();
    }
  });
  return null;
}
export default AutopilotRuntime;
