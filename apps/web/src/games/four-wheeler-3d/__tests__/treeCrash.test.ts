import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  arcPoint,
  autoWalkInput,
  limpPose,
  nextWalkMode,
  rideDoor,
  CRASH_FULL_SPEED,
  CRASH_MIN_SPEED,
  crashSeverity,
  isLandRide,
  isTreeCrash,
  LIMP_HEAVY,
  LIMP_LIGHT,
  LIMP_MAX_SECONDS,
  limpFactor,
  MPH,
  safeThrowDistance,
  stepLimp,
  THROW_MAX,
  THROW_MIN,
  THROW_SHORTEST,
  THROW_WALL_GAP,
  throwArc,
  throwDistance,
} from "../lib/treeCrash";
import {
  autoWalkStep,
  resumeWalk,
  takeOverWalk,
  useTreeCrash,
  clearTreeCrash,
  launchRider,
  limpFactorNow,
  recordRideSpeed,
  speedBeforeImpact,
  stepFlight,
  tickLimp,
} from "../lib/treeCrashSession";
import { footMovement } from "../lib/foot";
import { NEUTRAL } from "../lib/controls";
import { FOOT_SPEEDS } from "../lib/vehicles";
import { useFourWheeler3dStore } from "../lib/store";

const crash = (over: Partial<Parameters<typeof isTreeCrash>[0]> = {}) =>
  isTreeCrash({
    kind: "tree",
    mode: "vehicle",
    vehicleType: "atv",
    speed: 20 * MPH,
    ...over,
  });

describe("tree crash rule", () => {
  it("does not crash at or below 15 mph", () => {
    expect(CRASH_MIN_SPEED).toBeCloseTo(6.7056, 3);
    expect(crash({ speed: 10 * MPH })).toBe(false);
    expect(crash({ speed: 15 * MPH })).toBe(false);
    expect(crash({ speed: 15.2 * MPH })).toBe(true);
    // Reversing into a tree counts too.
    expect(crash({ speed: -20 * MPH })).toBe(true);
    expect(crash({ speed: Number.NaN })).toBe(false);
  });

  it("only trees count", () => {
    for (const kind of ["rock", "building", "fence", "grass"])
      expect(crash({ kind })).toBe(false);
    expect(crash()).toBe(true);
  });

  it("only land rides you are driving count", () => {
    for (const type of ["atv", "utv", "truck", "tractor"]) {
      expect(isLandRide(type)).toBe(true);
      expect(crash({ vehicleType: type })).toBe(true);
    }
    for (const type of ["bassboat", "plane", "helicopter", "train", "trailer"])
      expect(isLandRide(type)).toBe(false);
    expect(crash({ vehicleType: null })).toBe(false);
    expect(crash({ mode: "foot" })).toBe(false);
    expect(crash({ mode: "boat" })).toBe(false);
    expect(crash({ mode: "aircraft" })).toBe(false);
  });
});

describe("throw distance and limp", () => {
  const speeds = [15, 18, 20, 25, 30, 35, 40, 45, 50, 80].map((m) => m * MPH);

  it("flies about 3 m at 15 mph up to 15 m at 45 mph, then stops growing", () => {
    expect(throwDistance(CRASH_MIN_SPEED)).toBeCloseTo(THROW_MIN);
    expect(throwDistance(CRASH_FULL_SPEED)).toBeCloseTo(THROW_MAX);
    expect(throwDistance(100)).toBe(THROW_MAX);
    expect(THROW_MIN).toBe(3);
    expect(THROW_MAX).toBe(15);
    for (let i = 1; i < speeds.length; i++)
      expect(throwDistance(speeds[i])).toBeGreaterThanOrEqual(
        throwDistance(speeds[i - 1]),
      );
    expect(throwDistance(30 * MPH)).toBeGreaterThan(throwDistance(20 * MPH));
  });

  it("limps slower after a harder crash, 70% down to 35% of a walk", () => {
    expect(limpFactor(CRASH_MIN_SPEED)).toBeCloseTo(LIMP_LIGHT);
    expect(limpFactor(CRASH_FULL_SPEED)).toBeCloseTo(LIMP_HEAVY);
    expect(limpFactor(1000)).toBe(LIMP_HEAVY);
    expect(LIMP_LIGHT).toBe(0.7);
    expect(LIMP_HEAVY).toBe(0.35);
    for (let i = 1; i < speeds.length; i++)
      expect(limpFactor(speeds[i])).toBeLessThanOrEqual(
        limpFactor(speeds[i - 1]),
      );
    expect(limpFactor(30 * MPH)).toBeLessThan(limpFactor(20 * MPH));
  });

  it("severity is clamped to 0..1", () => {
    expect(crashSeverity(0)).toBe(0);
    expect(crashSeverity(-1000)).toBe(1);
    expect(crashSeverity(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("safe landing", () => {
  const dry = () => false;

  it("keeps the full throw when nothing is in the way", () => {
    expect(safeThrowDistance(10, null, dry)).toBe(10);
  });

  it("stops short of a wall", () => {
    expect(safeThrowDistance(10, 6, dry)).toBeCloseTo(6 - THROW_WALL_GAP);
    expect(safeThrowDistance(10, 0.5, dry)).toBe(THROW_SHORTEST);
  });

  it("never lands in deep water", () => {
    // A lake starts 5 m out.
    const wet = (d: number) => d > 5;
    const d = safeThrowDistance(12, null, wet);
    expect(d).toBeLessThanOrEqual(5);
    expect(wet(d)).toBe(false);
    expect(safeThrowDistance(12, null, () => true)).toBe(THROW_SHORTEST);
  });
});

describe("the flight", () => {
  const from = { x: 0, y: 1, z: 0 },
    to = { x: 0, y: 0, z: 10 };

  it("starts at the ride, arcs up, and lands on the spot", () => {
    const arc = throwArc(from, to);
    expect(arcPoint(arc, 0)).toMatchObject({ x: 0, y: 1, z: 0, done: false });
    const mid = arcPoint(arc, arc.duration / 2);
    expect(mid.y).toBeGreaterThan(from.y);
    expect(mid.z).toBeGreaterThan(0);
    expect(mid.z).toBeLessThan(10);
    const end = arcPoint(arc, arc.duration + 1);
    expect(end.done).toBe(true);
    expect(end.x).toBeCloseTo(0);
    expect(end.y).toBeCloseTo(0);
    expect(end.z).toBeCloseTo(10);
  });

  it("a longer throw flies longer and higher", () => {
    const short = throwArc(from, { x: 0, y: 0, z: 3 }),
      long = throwArc(from, { x: 0, y: 0, z: 15 });
    expect(long.duration).toBeGreaterThan(short.duration);
    expect(long.height).toBeGreaterThan(short.height);
    expect(long.duration).toBeLessThan(2);
  });

  it("moves forward every step", () => {
    const arc = throwArc(from, to);
    let last = -1;
    for (let t = 0; t <= arc.duration; t += arc.duration / 20) {
      const z = arcPoint(arc, t).z;
      expect(z).toBeGreaterThan(last);
      last = z;
    }
  });
});

describe("limp clock", () => {
  it("ends when you climb onto a ride", () => {
    const limp = { factor: 0.5, elapsed: 3 };
    expect(stepLimp(limp, 0.1, "foot")).toEqual({ factor: 0.5, elapsed: 3.1 });
    for (const mode of ["vehicle", "boat", "aircraft", "train", "mount"] as const)
      expect(stepLimp(limp, 0.1, mode)).toBeNull();
    // Walking into a store does not cure it.
    expect(stepLimp(limp, 0.1, "interior")).not.toBeNull();
  });

  it("wears off after a minute", () => {
    expect(LIMP_MAX_SECONDS).toBe(60);
    expect(stepLimp({ factor: 0.5, elapsed: 59.9 }, 0.05, "foot")).not.toBeNull();
    expect(stepLimp({ factor: 0.5, elapsed: 59.9 }, 0.2, "foot")).toBeNull();
    expect(stepLimp(null, 0.1, "foot")).toBeNull();
  });
});

describe("live crash session", () => {
  // No speakers in the test runner.
  beforeEach(() =>
    useFourWheeler3dStore.getState().updateSettings({ soundEnabled: false }),
  );
  afterEach(() => clearTreeCrash());

  it("reads the speed from before the bounce", () => {
    recordRideSpeed(12, 1 / 60, true);
    recordRideSpeed(11, 1 / 60, true);
    // The bounce: the ride is suddenly nearly stopped.
    expect(speedBeforeImpact(0.5)).toBe(12);
    // Old speeds fade out of memory.
    for (let i = 0; i < 30; i++) recordRideSpeed(2, 1 / 60, true);
    expect(speedBeforeImpact(0.5)).toBe(2);
    recordRideSpeed(0, 1 / 60, false);
    expect(speedBeforeImpact(0.5)).toBe(0.5);
  });

  it("flies, lands, limps, and stops limping on boarding", () => {
    const arc = throwArc({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 6 });
    launchRider(arc, 0, 0.5, 0.4, null);
    expect(limpFactorNow()).toBeNull();
    let at = stepFlight(1 / 60, "foot");
    expect(at).not.toBeNull();
    for (let i = 0; i < 200 && at; i++) at = stepFlight(1 / 60, "foot");
    expect(at).toBeNull();
    expect(limpFactorNow()).toBe(0.5);
    tickLimp(1, "foot");
    expect(limpFactorNow()).toBe(0.5);
    tickLimp(0.016, "vehicle");
    expect(limpFactorNow()).toBeNull();
  });

  it("limping walks slower and cannot run", () => {
    const out = { x: 0, y: 0, z: 0 };
    const run = { ...NEUTRAL, throttle: 1, handbrake: true };
    const env = { swimming: false, parachute: false, stationary: false };
    footMovement(
      { heading: 0, verticalVelocity: 0, grounded: true },
      run,
      false,
      1,
      env,
      out,
    );
    expect(out.z).toBeCloseTo(FOOT_SPEEDS.run);
    footMovement(
      { heading: 0, verticalVelocity: 0, grounded: true },
      run,
      false,
      1,
      { ...env, limp: 0.35 },
      out,
    );
    expect(out.z).toBeCloseTo(FOOT_SPEEDS.walk * 0.35);
  });
});

describe("limp animation", () => {
  it("the hurt leg swings less than the good leg, more so after a big crash", () => {
    const peak = (sev: number, key: "goodLeg" | "hurtLeg") =>
      Math.max(...Array.from({ length: 100 }, (_, i) => Math.abs(limpPose(i / 100, sev, 1)[key])));
    expect(peak(0, "hurtLeg")).toBeLessThan(peak(0, "goodLeg"));
    expect(peak(1, "hurtLeg")).toBeLessThan(peak(0, "hurtLeg"));
  });
  it("the hurt step is quick and dips the body toward the good side", () => {
    const frames = Array.from({ length: 200 }, (_, i) => limpPose(i / 200, 1, 1));
    const dipping = frames.filter((f) => f.dip > 0.001).length / frames.length;
    expect(dipping).toBeLessThan(0.3); // short hurt step
    expect(Math.max(...frames.map((f) => f.dip))).toBeGreaterThan(0.08);
    expect(Math.min(...frames.map((f) => f.lean))).toBeGreaterThanOrEqual(0);
  });
  it("standing still keeps the hand on the thigh but no stride", () => {
    const still = limpPose(0.3, 0.5, 0);
    expect(still.goodLeg).toBe(0);
    expect(still.dip).toBe(0);
    expect(still.hurtArm).toBeLessThan(0);
  });
});

describe("auto-walk back to the ride", () => {
  it("turns toward the ride, walks, and stops by the door", () => {
    const ride = { position: { x: 10, z: 0 }, heading: 0 };
    const door = rideDoor(ride);
    expect(Math.hypot(door.x - 10, door.z)).toBeCloseTo(1.4);
    // Facing +Z, ride off to +X (a left turn raises heading, so steer < 0).
    const start = autoWalkInput({ x: 0, z: 0 }, 0, door);
    expect(start.arrived).toBe(false);
    expect(start.steer).toBeLessThan(0);
    const facing = autoWalkInput({ x: 0, z: 0 }, Math.PI / 2, door);
    expect(facing.throttle).toBe(1);
    expect(Math.abs(facing.steer)).toBeLessThan(0.05);
    expect(autoWalkInput({ x: door.x - 1, z: door.z }, 0, door).arrived).toBe(true);
  });
  it("counts pressed up against the ride as arrived", () => {
    const door = { x: 0, z: 3 };
    expect(autoWalkInput({ x: 0, z: 0 }, 0, door, 0).arrived).toBe(false);
    expect(autoWalkInput({ x: 0, z: 0 }, 0, door, 2.5).arrived).toBe(true);
    expect(autoWalkInput({ x: 0, z: -10 }, 0, door, 2.5).arrived).toBe(false);
    // Right beside the ride on the far side from the door.
    expect(autoWalkInput({ x: 0, z: 0 }, 0, { x: 3, z: 5 }, 0, { x: 2, z: 0 }).arrived).toBe(true);
  });
  it("swings wide when stuck", () => {
    const straight = autoWalkInput({ x: 0, z: 0 }, 0, { x: 0, z: 10 });
    const detour = autoWalkInput({ x: 0, z: 0 }, 0, { x: 0, z: 10 }, 1);
    expect(Math.abs(detour.steer)).toBeGreaterThan(Math.abs(straight.steer));
  });
  it("state machine: lands into auto, Take Over hands it back, ends with the limp", () => {
    expect(nextWalkMode(null, "landed")).toBe("auto");
    expect(nextWalkMode("auto", "takeOver")).toBe("manual");
    expect(nextWalkMode("manual", "resume")).toBe("auto");
    expect(nextWalkMode("auto", "arrived")).toBe("manual");
    expect(nextWalkMode("auto", "limpOver")).toBeNull();
    expect(nextWalkMode(null, "takeOver")).toBeNull();
    expect(nextWalkMode(null, "resume")).toBeNull();
  });
});

describe("live auto-walk session", () => {
  beforeEach(() =>
    useFourWheeler3dStore.getState().updateSettings({ soundEnabled: false }),
  );
  afterEach(() => clearTreeCrash());
  const land = () => {
    launchRider(throwArc({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 3 }), 0, 0.5, 0.5, null);
    for (let i = 0; i < 200 && stepFlight(1 / 60, "foot"); i++);
  };

  it("starts after landing, Take Over hands control back, boarding ends it", () => {
    expect(useTreeCrash.getState().walk).toBeNull();
    land();
    expect(useTreeCrash.getState().walk).toBe("auto");
    takeOverWalk();
    expect(useTreeCrash.getState().walk).toBe("manual");
    resumeWalk();
    expect(useTreeCrash.getState().walk).toBe("auto");
    tickLimp(0.016, "vehicle");
    expect(useTreeCrash.getState().walk).toBeNull();
  });

  it("gives up after 60 seconds", () => {
    land();
    for (let i = 0; i < 59; i++) tickLimp(1, "foot");
    expect(useTreeCrash.getState().walk).toBe("auto");
    tickLimp(1.5, "foot");
    expect(useTreeCrash.getState().walk).toBeNull();
    expect(limpFactorNow()).toBeNull();
  });

  it("with no ride to walk to, hands control straight to the kid", () => {
    land();
    expect(autoWalkStep({ x: 0, z: 3 }, 0, 1 / 60)).toBeNull();
    expect(useTreeCrash.getState().walk).toBe("manual");
  });
});

describe("open rides throw you, roofed rides keep you in", () => {
  it("splits every land ride", async () => {
    const { isOpenRide } = await import("../lib/treeCrash");
    const { VEHICLE_IDS } = await import("../lib/vehicles");
    const open = ["atv", "moto", "bike", "kids", "bmx", "cruiser", "mtb", "road", "ebike", "emtb", "supere"];
    for (const id of VEHICLE_IDS) {
      if (id === "foot") continue;
      expect(isOpenRide(id), id).toBe(open.includes(id));
    }
    for (const id of ["utv", "truck", "lambo", "semi", "firetruck", "monster", "racecar", "muscle", "tractor", "rv", "midtractor", "bigtractor", "combine", "bigcombine"])
      expect(isOpenRide(id), id).toBe(false);
  });
});

// QA found it: a wolf bumping a tree while you drove past at speed threw YOU
// off. Only the ride you are driving can crash into a tree or break a rock.
describe("who can crash into a tree", () => {
  it("counts only the ride you are driving", async () => {
    const { isPlayerRideHit, PLAYER_RIDE_BODY } = await import("../lib/treeCrash");
    expect(isPlayerRideHit(PLAYER_RIDE_BODY)).toBe(true);
    expect(isPlayerRideHit(undefined)).toBe(false);
    expect(isPlayerRideHit("")).toBe(false);
    expect(isPlayerRideHit("wolf")).toBe(false);
    expect(isPlayerRideHit("windsock")).toBe(false);
  });

  it("the driven ride's body carries that name", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const here = resolve(process.cwd(), "src/games/four-wheeler-3d/components");
    const src = readFileSync(resolve(here, "Vehicle.tsx"), "utf8");
    expect(src).toMatch(/name=\{PLAYER_RIDE_BODY\}/);
    const props = readFileSync(resolve(here, "Props.tsx"), "utf8");
    // Both the tree and the rock colliders check who hit them.
    expect(props.match(/isPlayerRideHit\(other\.rigidBodyObject\?\.name\)/g)?.length).toBe(2);
  });
});
