import type { AutoArm } from "./autopilot";
/**
 * The live Autopilot switch, shared by the car (components/autopilotDrive.ts),
 * the watcher that turns it on at 15% (components/AutopilotRuntime.tsx) and
 * the HUD (components/hud/AutopilotHud.tsx). Planning and driving math is in
 * lib/autopilot.ts.
 */
import type { FlightPlan } from "./autopilotFlight";
import { create } from "zustand";
import { createDrive, planRoute, type DriveState } from "./autopilot";
import { setExtraSolids } from "./autopilotPlan";
import { useFourWheeler3dStore } from "./store";

export const useAutopilot = create<{
  on: boolean;
  /** Meters left to the charger bay, for the HUD. */
  meters: number;
  /** Waiting for the Roadster to land before it drives. */
  landing: boolean;
  /** Where it is going: "Bucky's", or a GPS place's name. */
  label: string;
  /** A GPS trip: the place (null when it is going to charge). */
  goal: { x: number; z: number } | null;
  /** The Roadster flying itself there (lib/autopilotFlight.ts), and whether it has left the ground. */
  flight: FlightPlan | null;
  airborne: boolean;
}>(() => ({ on: false, meters: 0, landing: false, label: "Bucky's", goal: null, flight: null, airborne: false }));

/** The route being driven, and whether it may switch itself on again. */
export const autopilotState: { drive: DriveState | null; arm: AutoArm } = {
  drive: null,
  arm: { armed: true },
};

export function startAutopilot(
  at: { x: number; z: number; heading?: number },
  trip?: { goal: { x: number; z: number }; label: string },
) {
  const goal = trip?.goal ?? useAutopilot.getState().goal ?? undefined;
  // Plan round the kid's other parked rides too.
  const a = useFourWheeler3dStore.getState().progress.adventure;
  setExtraSolids(
    Object.values(a.fleet)
      .filter((v) => v.id !== a.activeVehicleId && v.position && Number.isFinite(v.position.x))
      .map((v) => ({ x: v.position.x, z: v.position.z, r: 2.6 })),
  );
  const route = planRoute(at, { heading: at.heading, goal });
  autopilotState.drive = createDrive(route);
  // Dev handle for the browser checks: where it plans to go first.
  (globalThis as { __fw3dRoute?: unknown }).__fw3dRoute = route.points.slice(0, 10).map((p) => [Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10]);
  // A trip to charge won't switch itself on again until the battery is
  // charged past 15%.
  if (!goal) autopilotState.arm.armed = false;
  useAutopilot.setState({
    on: true,
    meters: route.meters,
    landing: false,
    goal: goal ?? null,
    label: trip?.label ?? (goal ? useAutopilot.getState().label : "Bucky's"),
  });
}

/** The kid said no (Cancel, or took the wheel): stays off until charged past 15%. */
export function cancelAutopilot() {
  autopilotState.arm.cancelled = true;
  autopilotState.arm.armed = false;
  stopAutopilot();
}

export function stopAutopilot() {
  autopilotState.drive = null;
  useAutopilot.setState({ on: false, landing: false, goal: null, label: "Bucky's", flight: null, airborne: false });
}
