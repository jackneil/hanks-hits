import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  atFrontOf,
  attachTarget,
  bumperPoint,
  CABLE_MAX,
  cablePoints,
  dragToward,
  FRONT_RANGE,
  hasWinch,
  leash,
  pullOutcome,
  stepPull,
  stickyAttachTarget,
  ATTACH_RANGE,
  WINCH_TABLE,
  WINCH_VEHICLES,
  winchCapacity,
  winchRideAt,
  winchSpec,
  type Anchor,
} from "../lib/winch";
import { VEHICLE_IDS } from "../lib/vehicles";
import { AIR_VEHICLES, WATER_VEHICLES } from "../lib/catalog";
import {
  createStuck,
  isStuck,
  pullNeeded,
  resetStuck,
  setStuckState,
  winchPull,
} from "../lib/stuck";
import { applyWinchLeash, attachHook, openWinch, stowWinch, useWinch, winchLive } from "../lib/winchSession";
import { useFourWheeler3dStore } from "../lib/store";
import { sceneryId } from "../lib/activities";

const atv = { id: "a", type: "atv", x: 0, z: 0, heading: 0 }; // nose toward +Z
const front = winchSpec("atv")!.front;

describe("every vehicle has a winch", () => {
  it("has an entry for every land ride, boat and aircraft", () => {
    const all = [...VEHICLE_IDS.filter((id) => id !== "foot"), ...WATER_VEHICLES, ...AIR_VEHICLES];
    for (const id of all) {
      const spec = WINCH_TABLE[id];
      expect(spec, id).toBeTruthy();
      expect(spec.front, id).toBeGreaterThan(0);
      expect(spec.height, id).toBeGreaterThan(0);
      expect(spec.pull, id).toBeGreaterThan(0);
    }
    expect(WINCH_VEHICLES.length).toBe(all.length);
  });
  it("puts boat winches on the bow and aircraft winches on the nose", () => {
    for (const id of WATER_VEHICLES) expect(winchSpec(id)!.mount).toBe("bow");
    for (const id of AIR_VEHICLES) expect(winchSpec(id)!.mount).toBe("nose");
    expect(winchSpec("truck")!.mount).toBe("bumper");
  });
  it("scales the pull to the vehicle: a bicycle is weak, a semi is strong", () => {
    expect(winchCapacity("bike")).toBeLessThan(winchCapacity("atv"));
    expect(winchCapacity("atv")).toBeLessThan(winchCapacity("truck"));
    expect(winchCapacity("truck")).toBeLessThan(winchCapacity("semi"));
    expect(winchCapacity("canoe")).toBeLessThan(winchCapacity("tugboat"));
  });
  it("has no winch on trailers or unknown things", () => {
    expect(hasWinch("trailer")).toBe(false);
    expect(hasWinch("lumbertrailer")).toBe(false);
    expect(hasWinch("foot")).toBe(false);
  });
});

describe("W opens the winch only at the front of a ride, facing it", () => {
  const nose = bumperPoint(atv, front);
  it("opens standing in front of the bumper looking back at it", () => {
    expect(atFrontOf({ x: nose.x, z: nose.z + 1, heading: Math.PI }, atv)).toBe(true);
  });
  it("not when facing away, beside it, behind it, or too far", () => {
    expect(atFrontOf({ x: nose.x, z: nose.z + 1, heading: 0 }, atv)).toBe(false);
    expect(atFrontOf({ x: 1.6, z: 0, heading: -Math.PI / 2 }, atv)).toBe(false);
    expect(atFrontOf({ x: 0, z: -front - 1, heading: 0 }, atv)).toBe(false);
    expect(atFrontOf({ x: nose.x, z: nose.z + FRONT_RANGE + 0.5, heading: Math.PI }, atv)).toBe(false);
  });
  it("picks the ride you are at, and skips ones you cannot use", () => {
    const far = { ...atv, id: "b", x: 50 };
    const at = { x: nose.x, z: nose.z + 1, heading: Math.PI };
    expect(winchRideAt(at, [far, atv])?.id).toBe("a");
    expect(winchRideAt(at, [far, atv], () => false)).toBeNull();
  });
});

describe("the cable", () => {
  it("is 30 m long: a walker past the end is held at the limit", () => {
    expect(CABLE_MAX).toBe(30);
    expect(leash({ x: 0, z: 0 }, { x: 10, z: 0 })).toEqual({ x: 10, z: 0, tugged: false });
    const held = leash({ x: 0, z: 0 }, { x: 40, z: 0 });
    expect(held.tugged).toBe(true);
    expect(held.x).toBeCloseTo(30);
  });
  it("the walker's next step is clamped while holding the hook", () => {
    openWinch("a");
    winchLive.drum = { x: 0, z: 0 };
    const next = { x: 0, z: 35 };
    applyWinchLeash(next);
    expect(next.z).toBeCloseTo(30);
    expect(winchLive.tugged).toBe(true);
    stowWinch();
    const free = { x: 0, z: 35 };
    applyWinchLeash(free);
    expect(free.z).toBe(35);
  });
  it("sags when slack and pulls straight when tight", () => {
    const a = { x: 0, y: 1, z: 0 },
      b = { x: 10, y: 1, z: 0 };
    const slack = cablePoints(a, b, 0, 10)[5].y,
      tight = cablePoints(a, b, 1, 10)[5].y;
    expect(slack).toBeLessThan(tight);
    expect(tight).toBeCloseTo(1);
  });
});

describe("attach targets", () => {
  const things: Anchor[] = [
    { kind: "ride", id: "a", x: 0, z: 0 },
    { kind: "ride", id: "b", x: 3, z: 0 },
    { kind: "tree", id: "t", x: 0, z: 2 },
    { kind: "log", id: "l", x: -2, z: 0 },
    { kind: "rock", id: "r", x: 20, z: 0 },
  ];
  it("never hooks the winch ride onto itself", () => {
    expect(attachTarget({ x: 0, z: 0 }, [things[0]], "a")).toBeNull();
  });
  it("hooks the nearest ride, tree, log or rock within reach", () => {
    expect(attachTarget({ x: 0, z: 2.2 }, things, "a")?.id).toBe("t");
    expect(attachTarget({ x: -2.1, z: 0 }, things, "a")?.id).toBe("l");
    expect(attachTarget({ x: 6, z: 0 }, things, "a")?.id).toBe("b");
    expect(attachTarget({ x: 19, z: 0 }, things, "a")?.id).toBe("r");
    expect(attachTarget({ x: 10, z: 10 }, things, "a")).toBeNull();
  });
  // QA: "Attach to tree" blinked on and off at the edge of reach, so clicks
  // and taps missed it. The thing already offered stays offered a bit longer.
  it("keeps offering the same tree while the hand wobbles at the edge of reach", () => {
    const tree: Anchor = { kind: "tree", id: "t", x: 0, z: 0 };
    let current: Anchor | null = null;
    const offered: (string | null)[] = [];
    for (let i = 0; i < 40; i++) {
      // The hand bobs back and forth across the plain reach line.
      const hand = { x: ATTACH_RANGE + (i % 2 ? 0.3 : -0.3), z: 0 };
      current = stickyAttachTarget(hand, [tree], null, current);
      offered.push(current?.id ?? null);
    }
    expect(offered.every((id) => id === "t")).toBe(true);
    // Walk well away and it goes; never offered from far off.
    expect(stickyAttachTarget({ x: 8, z: 0 }, [tree], null, current)).toBeNull();
    expect(stickyAttachTarget({ x: ATTACH_RANGE + 0.3, z: 0 }, [tree], null, null)).toBeNull();
  });
  it("still switches to something much closer", () => {
    const far: Anchor = { kind: "tree", id: "far", x: 3, z: 0 },
      near: Anchor = { kind: "log", id: "near", x: 0, z: 0.2 };
    expect(stickyAttachTarget({ x: 0, z: 0 }, [far, near], null, far)?.id).toBe("near");
    expect(stickyAttachTarget({ x: 2.6, z: 0 }, [far, near], null, far)?.id).toBe("far");
  });
  it("attaching needs the hook in hand", () => {
    stowWinch();
    expect(attachHook(things[2])).toBe(false);
    openWinch("a");
    expect(attachHook(things[2])).toBe(true);
    expect(useWinch.getState().phase).toBe("attached");
    stowWinch();
  });
});

describe("pulling", () => {
  beforeEach(() => resetStuck());
  afterEach(() => resetStuck());
  const stuckRide = (id: string, mass: number) =>
    setStuckState(id, { ...createStuck(mass), stuck: true });

  it("decides which end moves", () => {
    const stuck = (id: string) => id === "s";
    const ride = (id: string): Anchor => ({ kind: "ride", id, x: 0, z: 0 });
    expect(pullOutcome(ride("s"), "w", "w", stuck)).toBe("free-stuck");
    expect(pullOutcome(ride("s"), "w", "s", stuck)).toBe("free-stuck");
    expect(pullOutcome(ride("b"), "s", "s", stuck)).toBe("self");
    expect(pullOutcome(ride("b"), "w", "w", stuck)).toBe("drag");
    expect(pullOutcome({ kind: "tree", id: "t", x: 0, z: 0 }, "s", "s", stuck)).toBe("self");
    // Trees and rocks never move: they pull the winch ride over to them.
    expect(pullOutcome({ kind: "tree", id: "t", x: 0, z: 0 }, "w", "w", stuck)).toBe("tow");
    expect(pullOutcome({ kind: "rock", id: "r", x: 0, z: 0 }, "w", "w", stuck)).toBe("tow");
    expect(pullOutcome({ kind: "log", id: "l", x: 0, z: 0 }, "w", "w", stuck)).toBe("drag");
    expect(pullOutcome({ kind: "rock", id: "r", x: 0, z: 0 }, "s", "s", stuck)).toBe("self");
    expect(pullOutcome(ride("b"), "w", "b", stuck)).toBe("hold");
  });

  it("spools up while held and lets go on release", () => {
    let f = 0;
    for (let i = 0; i < 10; i++) f = stepPull(f, 10000, true, 0.1);
    expect(f).toBeGreaterThan(0);
    expect(f).toBeLessThanOrEqual(10000);
    expect(stepPull(f, 10000, false, 0.1)).toBe(0);
  });

  it("a winch strong enough frees a stuck ride after 1.5 s; a weak one never does", () => {
    stuckRide("truck-1", 2600);
    const needed = pullNeeded("truck-1");
    expect(winchCapacity("truck")).toBeGreaterThan(needed);
    expect(winchCapacity("bike")).toBeLessThan(needed);
    let freed = false;
    for (let t = 0; t < 3 && !freed; t += 0.1) freed = winchPull("truck-1", winchCapacity("bike"), 0.1);
    expect(freed).toBe(false);
    expect(isStuck("truck-1")).toBe(true);
    let time = 0;
    while (!freed && time < 5) {
      freed = winchPull("truck-1", winchCapacity("truck"), 0.1, { x: 1, z: 0 });
      time += 0.1;
    }
    expect(freed).toBe(true);
    expect(time).toBeGreaterThanOrEqual(1.4);
    expect(isStuck("truck-1")).toBe(false);
  });

  it("an ATV winch can pull a stuck truck out", () => {
    stuckRide("t", 2600);
    expect(winchCapacity("atv")).toBeGreaterThanOrEqual(pullNeeded("t"));
  });


  it("drags a log or a ride up, stopping short", () => {
    let p = { x: 0, z: 0, arrived: false };
    for (let i = 0; i < 100 && !p.arrived; i++) p = dragToward(p, { x: 10, z: 0 }, 0.5, 3);
    expect(p.arrived).toBe(true);
    expect(p.x).toBeCloseTo(7);
  });
});

describe("a tree is an anchor, never pulled out", () => {
  it("hooked to a tree, a stuck ride frees itself with its own winch", () => {
    resetStuck();
    setStuckState("me", { ...createStuck(320), stuck: true });
    const tree: Anchor = { kind: "tree", id: "t", x: 0, z: 10 };
    expect(pullOutcome(tree, "me", "me", isStuck)).toBe("self");
    let freed = false;
    for (let t = 0; t < 3 && !freed; t += 0.1) freed = winchPull("me", winchCapacity("atv"), 0.1, { x: 0, z: 1 });
    expect(freed).toBe(true);
    // Free now: winching on pulls the ride to the tree; the tree never moves.
    expect(pullOutcome(tree, "me", "me", isStuck)).toBe("tow");
    resetStuck();
  });
});

describe("W opens the winch only on a quick tap (review)", () => {
  it("never grabs the hook while you hold W to walk", async () => {
    const { isWinchTap } = await import("../lib/winchSession");
    expect(isWinchTap(120)).toBe(true);
    expect(isWinchTap(400)).toBe(false);
    expect(isWinchTap(5000)).toBe(false);
  });
});
