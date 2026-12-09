import { beforeEach, describe, expect, it } from "vitest";
import { MUD_PATCHES } from "../lib/activities";
import {
  churn,
  createShed,
  createStuck,
  GRACE_SECONDS,
  isStuck,
  mudDamping,
  mudPitAt,
  mudSteer,
  pullNeeded,
  pullStuck,
  PULL_SECONDS,
  resetStuck,
  setStuckState,
  shedAmount,
  SHED_CLEAN,
  sinkDepth,
  stepShed,
  stepStuck,
  stuckState,
  STUCK_DELAY,
  takeSlide,
  tireMudAfterShed,
  winchPull,
  type MudPit,
  type ShedState,
  type StuckState,
} from "../lib/stuck";

const deepPatch = MUD_PATCHES.find((p) => p.deep)!;
const normalPatch = MUD_PATCHES.find((p) => !p.deep)!;
const pit = (deep: boolean, core = 1): MudPit => ({
  patch: deep ? deepPatch : normalPatch,
  deep,
  core,
});

describe("deep pits", () => {
  it("has two to four deep, get-stuck pits", () => {
    const deep = MUD_PATCHES.filter((p) => p.deep);
    expect(deep.length).toBeGreaterThanOrEqual(2);
    expect(deep.length).toBeLessThanOrEqual(4);
  });

  it("finds the pit under a point, deepest in the middle", () => {
    const middle = mudPitAt(deepPatch.x, deepPatch.z)!;
    expect(middle.deep).toBe(true);
    expect(middle.core).toBeCloseTo(1);
    const rim = mudPitAt(deepPatch.x + deepPatch.radius * 0.9, deepPatch.z)!;
    expect(rim.core).toBeLessThan(0.2);
    expect(mudPitAt(deepPatch.x + deepPatch.radius + 1, deepPatch.z)).toBeNull();
  });
});

describe("sinking into thick mud", () => {
  const r = 0.4;
  it("sinks tires a quarter to a third in a normal pit", () => {
    const share = sinkDepth(r, pit(false)) / r;
    expect(share).toBeGreaterThanOrEqual(0.2);
    expect(share).toBeLessThanOrEqual(0.35);
  });
  it("sinks deeper in a deep pit, and to the axles when stuck", () => {
    expect(sinkDepth(r, pit(true))).toBeGreaterThan(sinkDepth(r, pit(false)));
    expect(sinkDepth(r, pit(true), true)).toBeCloseTo(r);
  });
  it("eases in from the rim and is zero outside the mud", () => {
    expect(sinkDepth(r, pit(false, 0.05))).toBeLessThan(sinkDepth(r, pit(false, 0.5)));
    expect(sinkDepth(r, null)).toBe(0);
  });
  it("drags harder and steers mushier the deeper it is", () => {
    expect(mudDamping(1)).toBeGreaterThan(mudDamping(0.3));
    expect(mudDamping(0.3)).toBeGreaterThan(0.1);
    expect(mudSteer(pit(true))).toBeLessThan(mudSteer(pit(false)));
    expect(mudSteer(null)).toBe(1);
  });
  it("churns the wheels with the gas in mud, fully when stuck", () => {
    expect(churn(true, 1, 0, 0, false)).toBeGreaterThan(0.5);
    expect(churn(true, 1, 0, 0, true)).toBe(1);
    expect(churn(false, 1, 0, 0, false)).toBe(0);
    expect(churn(false, 0, 0, 1, false)).toBeGreaterThan(0.5);
  });
});

describe("slinging mud off the tires", () => {
  const run = (s: ShedState, seconds: number, inMud: boolean, speed = 5) => {
    for (let t = 0; t < seconds; t += 1 / 60) s = stepShed(s, { dt: 1 / 60, inMud, speed });
    return s;
  };
  it("spins and sheds for about a second after leaving the mud", () => {
    let s = run(createShed(), 1, true);
    expect(shedAmount(s)).toBe(0);
    s = stepShed(s, { dt: 1 / 60, inMud: false, speed: 5 });
    expect(shedAmount(s)).toBeGreaterThan(0.9);
    s = run(s, 0.5, false);
    expect(shedAmount(s)).toBeGreaterThan(0.3);
    s = run(s, 0.6, false);
    expect(shedAmount(s)).toBe(0);
    // The tires lost most of their coat; the body keeps its mud.
    expect(s.cleaned).toBeCloseTo(SHED_CLEAN, 1);
    expect(tireMudAfterShed(1, s)).toBeLessThan(0.45);
  });
  it("waits until the ride rolls out before slinging", () => {
    let s = run(createShed(), 1, true);
    s = run(s, 1, false, 0);
    expect(shedAmount(s)).toBe(0);
    s = stepShed(s, { dt: 1 / 60, inMud: false, speed: 3 });
    expect(shedAmount(s)).toBeGreaterThan(0.9);
  });
  it("loads the tread back up in the next pit", () => {
    let s = run(createShed(), 1, true);
    s = run(s, 1.2, false);
    expect(s.cleaned).toBeGreaterThan(0.5);
    s = run(s, 0.5, true);
    expect(s.cleaned).toBe(0);
  });
});

describe("getting stuck in a deep pit", () => {
  const run = (s: StuckState, seconds: number, p: MudPit | null, speed: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) s = stepStuck(s, { dt: 1 / 60, pit: p, speed });
    return s;
  };
  it("gets stuck when it slows down in the middle of a deep pit", () => {
    expect(run(createStuck(), STUCK_DELAY + 0.1, pit(true), 1).stuck).toBe(true);
  });
  it("blasting through fast does not get stuck", () => {
    expect(run(createStuck(), 3, pit(true), 6).stuck).toBe(false);
  });
  it("never gets stuck in a normal pit or on the deep pit's outer rim", () => {
    expect(run(createStuck(), 3, pit(false), 0).stuck).toBe(false);
    expect(run(createStuck(), 3, pit(true, 0.1), 0).stuck).toBe(false);
  });
  it("comes free once it is out of the mud some other way (reset, Find your ride)", () => {
    // Review: stuck used to stay on forever, wherever the ride was moved to,
    // so a reset truck had no gas anywhere until somebody winched it.
    let s = run(createStuck(), 1, pit(true), 0);
    expect(s.stuck).toBe(true);
    s = run(s, 1 / 60, null, 0);
    expect(s.stuck).toBe(false);
    expect(s.flooded).toBe(false);
  });
  it("stays stuck whatever it does until a winch pulls it", () => {
    let s = run(createStuck(), 1, pit(true), 0);
    s = run(s, 5, pit(true), 10);
    expect(s.stuck).toBe(true);
  });
});

describe("winching out", () => {
  const mass = 500;
  const needed = 0.4 * mass * 9.81;
  const stuck = () => ({ ...createStuck(mass), stuck: true });
  it("a strong pull held for 1.5 s frees it, sliding along the line", () => {
    let s: StuckState = stuck();
    for (let t = 0; t < PULL_SECONDS - 0.1; t += 0.1) s = pullStuck(s, needed * 1.2, 0.1, { x: 0, z: -2 });
    expect(s.stuck).toBe(true);
    s = pullStuck(s, needed * 1.2, 0.2, { x: 0, z: -2 });
    expect(s.stuck).toBe(false);
    expect(s.slide).toEqual({ x: 0, z: -1 });
    expect(s.graceFor).toBe(GRACE_SECONDS);
  });
  it("a weak pull never frees it, and a broken pull starts over", () => {
    let s: StuckState = stuck();
    for (let t = 0; t < 5; t += 0.1) s = pullStuck(s, needed * 0.5, 0.1);
    expect(s.stuck).toBe(true);
    for (let t = 0; t < 1; t += 0.1) s = pullStuck(s, needed * 2, 0.1);
    s = pullStuck(s, 0, 0.1);
    expect(s.pullFor).toBe(0);
  });
  it("cannot bog down again right after being freed", () => {
    let s: StuckState = { ...stuck(), stuck: false, graceFor: GRACE_SECONDS };
    for (let t = 0; t < 2; t += 1 / 60) s = stepStuck(s, { dt: 1 / 60, pit: pit(true), speed: 0 });
    expect(s.stuck).toBe(false);
  });
});

describe("the live winch API", () => {
  beforeEach(() => resetStuck());
  it("frees a stuck ride by id and hands over the slide once", () => {
    const s = stuckState("truck-1", 800);
    setStuckState("truck-1", { ...s, stuck: true });
    expect(isStuck("truck-1")).toBe(true);
    const force = pullNeeded("truck-1") + 10;
    let freed = false;
    for (let t = 0; t < 2 && !freed; t += 0.1) freed = winchPull("truck-1", force, 0.1, { x: 1, z: 0 });
    expect(freed).toBe(true);
    expect(isStuck("truck-1")).toBe(false);
    expect(takeSlide("truck-1")).toEqual({ x: 1, z: 0 });
    expect(takeSlide("truck-1")).toBeNull();
  });
  it("ignores pulls on a ride that is not stuck", () => {
    expect(winchPull("nobody", 1e6, 2)).toBe(false);
  });
});
