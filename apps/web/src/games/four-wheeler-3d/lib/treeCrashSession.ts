/**
 * The live side of a tree crash: the flight in progress, the limp, and the
 * trees still toppling over. Nothing here is saved: a reload mid-limp just
 * lets you walk normally again. The rules themselves live in lib/treeCrash.ts.
 */
import { create } from "zustand";
import { useFourWheeler3dStore } from "./store";
import { useAdventureSession, type TravelMode } from "./adventureSession";
import { sounds } from "./sounds";
import {
  arcPoint,
  autoWalkInput,
  nextWalkMode,
  rideDoor,
  stepLimp,
  type WalkMode,
  type Limp,
  type Point,
  type ThrowArc,
} from "./treeCrash";

/** A tree on its way down. It disappears from the world the moment it starts. */
export type FallingTree = {
  id: string;
  x: number;
  y: number;
  z: number;
  species: 0 | 1 | 2;
  scale: number;
  rotation: number;
  /** Which way it falls, as a compass heading (same convention as the rider). */
  fallHeading: number;
};

export const useTreeCrash = create<{
  falling: FallingTree[];
  /** "auto" while walking yourself back to the ride, "manual" after Take Over. */
  walk: WalkMode;
}>(() => ({
  falling: [],
  walk: null,
}));

export const RIDE_WAYPOINT_ID = "tree-crash-ride";
export const LIMP_HINT =
  "Ouch! Limping back to your ride. Tap Take Over to walk on your own.";

type Flight = ThrowArc & {
  t: number;
  heading: number;
  limp: number;
  severity: number;
  rideId: string | null;
};

const live: {
  flight: Flight | null;
  limp: Limp | null;
  rideId: string | null;
  severity: number;
  /** Auto-walk progress check: where you were, and how long without getting closer. */
  stuck: { x: number; z: number; for: number; check: number };
  /** Recent ride speeds, so a crash reads the speed from before the bounce. */
  samples: { age: number; speed: number }[];
} = {
  flight: null,
  limp: null,
  rideId: null,
  severity: 0,
  stuck: { x: 0, z: 0, for: 0, check: 0 },
  samples: [],
};

const setWalk = (event: Parameters<typeof nextWalkMode>[1]) =>
  useTreeCrash.setState((s) => ({ walk: nextWalkMode(s.walk, event) }));
/** The Take Over button (or any movement key): you steer, still limping. */
export const takeOverWalk = () => setWalk("takeOver");
/** The Walk me back button: auto-walk to the ride again. */
export const resumeWalk = () => {
  live.stuck.for = 0;
  setWalk("resume");
};
/** The ride you flew off, while you are still limping back to it. */
export const crashRideId = () => (live.limp ? live.rideId : null);
/** How hard the last crash was, 0..1, for the limp animation. */
export const limpSeverity = () => live.severity;

/**
 * One physics step of walking yourself back. Returns the stick inputs to use,
 * or null when you are steering (or there is nothing to walk back to).
 */
export function autoWalkStep(
  at: { x: number; z: number },
  heading: number,
  dt: number,
): { steer: number; throttle: number } | null {
  if (!live.limp || useTreeCrash.getState().walk !== "auto") return null;
  const ride = live.rideId
    ? useFourWheeler3dStore.getState().progress.adventure.fleet[live.rideId]
    : null;
  if (!ride) {
    setWalk("arrived");
    return null;
  }
  // Not getting any closer for a while: swing wide round whatever is there.
  const st = live.stuck;
  st.check += dt;
  if (st.check >= 0.5) {
    const moved = Math.hypot(at.x - st.x, at.z - st.z);
    st.for = moved < 0.15 ? st.for + st.check : Math.max(0, st.for - st.check);
    st.x = at.x;
    st.z = at.z;
    st.check = 0;
  }
  const input = autoWalkInput(
    at,
    heading,
    rideDoor(ride),
    st.for,
    ride.position,
  );
  if (input.arrived) {
    setWalk("arrived");
    useFourWheeler3dStore.getState().setHint("You made it! Hop on your ride.");
    return null;
  }
  return input;
}

/** How long the speed memory reaches back, in seconds. */
const SPEED_MEMORY = 0.3;

/** Remember the ride's speed each frame. */
export function recordRideSpeed(speed: number, dt: number, driving: boolean) {
  if (!driving) {
    live.samples.length = 0;
    return;
  }
  for (const s of live.samples) s.age += dt;
  while (live.samples.length && live.samples[0].age > SPEED_MEMORY)
    live.samples.shift();
  live.samples.push({ age: 0, speed: Math.abs(speed) });
}

/** The fastest the ride went in the last moment: the speed just before the hit. */
export function speedBeforeImpact(now: number): number {
  return live.samples.reduce(
    (best, s) => Math.max(best, s.speed),
    Math.abs(now) || 0,
  );
}

/**
 * A roofed ride hit a tree: the ride stops dead and bounces back a little
 * (components/Vehicle.tsx takes it), and the camera gives a jolt
 * (components/ChaseCamera.tsx watches `cameraJolt.id`).
 */
let pendingJolt: { x: number; z: number } | null = null;
export const cameraJolt = { id: 0, strength: 0 };
export function requestJolt(bounce: { x: number; z: number }, strength: number) {
  pendingJolt = bounce;
  cameraJolt.id++;
  cameraJolt.strength = strength;
}
/** The bounce-back velocity, once, the frame after a roofed crash. */
export function takeJolt(): { x: number; z: number } | null {
  const j = pendingJolt;
  pendingJolt = null;
  return j;
}

/** The limp's walk-speed share, or null when walking normally. */
export const limpFactorNow = () => live.limp?.factor ?? null;
/** True while flying through the air after a crash. */
export const flying = () => live.flight !== null;

/** Start the flight. The rider must already be on foot at `arc.from`. */
export function launchRider(
  arc: ThrowArc,
  heading: number,
  limp: number,
  severity: number,
  rideId: string | null,
) {
  live.flight = { ...arc, t: 0, heading, limp, severity, rideId };
  live.limp = null;
  live.samples.length = 0;
}

/**
 * Move the flight on by one physics step. Returns where the rider's feet are
 * now and how far through the tumble (0..1), or null when not flying.
 */
export function stepFlight(
  dt: number,
  mode: TravelMode,
): (Point & { u: number; heading: number }) | null {
  const f = live.flight;
  if (!f) return null;
  // Climbed onto something mid-air (or the game moved you): stop flying.
  if (mode !== "foot") {
    live.flight = null;
    return null;
  }
  f.t += dt;
  const at = arcPoint(f, f.t);
  if (at.done) land(f);
  return { x: at.x, y: at.y, z: at.z, u: at.u, heading: f.heading };
}

function land(f: Flight) {
  live.flight = null;
  live.limp = { factor: f.limp, elapsed: 0 };
  live.rideId = f.rideId;
  live.severity = f.severity;
  live.stuck = { x: f.to.x, z: f.to.z, for: 0, check: 0 };
  setWalk("landed");
  const store = useFourWheeler3dStore.getState();
  sounds.setEnabled(store.progress.settings.soundEnabled);
  sounds.playThud(0.5 + f.severity * 0.5);
  store.setHint(LIMP_HINT);
  const ride = f.rideId ? store.progress.adventure.fleet[f.rideId] : null;
  const session = useAdventureSession.getState();
  // Point the gold arrow at the ride, unless the kid already picked a place.
  if (ride && !session.waypoint)
    useAdventureSession.setState({
      waypoint: {
        id: RIDE_WAYPOINT_ID,
        label: "Your ride",
        x: ride.position.x,
        z: ride.position.z,
      },
    });
}

/** Run the limp clock. Ends on climbing onto a ride, or after a minute. */
export function tickLimp(dt: number, mode: TravelMode) {
  if (!live.limp) return;
  live.limp = stepLimp(live.limp, dt, mode);
  if (live.limp) return;
  live.rideId = null;
  setWalk("limpOver");
  const session = useAdventureSession.getState();
  if (session.waypoint?.id === RIDE_WAYPOINT_ID)
    useAdventureSession.setState({ waypoint: null });
}

/** Test and reset hook: forget any crash in progress. */
export function clearTreeCrash() {
  live.flight = null;
  live.limp = null;
  live.rideId = null;
  live.samples.length = 0;
  useTreeCrash.setState({ falling: [], walk: null });
}
