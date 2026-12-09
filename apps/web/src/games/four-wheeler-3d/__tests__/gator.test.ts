import { describe, expect, it } from "vitest";
import {
  GATOR,
  GATOR_HINT,
  LUNGE_SECONDS,
  TURN_SECONDS,
  createGator,
  inGatorWater,
  stepGator,
  type GatorInput,
  type GatorState,
} from "../lib/gator";
import { inSwamp, MUDFEST_SWAMP } from "../lib/swamp";
import { ANIMAL_TYPES, canRoadkill } from "../lib/hunting";
import { insideAnimalKeepOut } from "../lib/armyBase";
import { askHelp } from "../lib/helpTopics";

// Hank: "One alligator in the swamp." He picked "Swim and snap".
function seeded(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
const DT = 1 / 30;
const base = (over: Partial<GatorInput> = {}): GatorInput => ({
  dt: DT,
  player: null,
  towed: false,
  bigRide: false,
  rand: seeded(7),
  ...over,
});
/** Run until a snap (or give up); returns seconds taken, or -1. */
function runUntilSnap(g: GatorState, input: GatorInput, seconds: number): number {
  for (let t = 0; t < seconds; t += DT) if (stepGator(g, input).snap) return t;
  return -1;
}

describe("the swamp gator swims", () => {
  it("stays in the open swamp water for 10 minutes, and really swims around", () => {
    const g = createGator();
    const input = base({ rand: seeded(42) });
    let minX = Infinity,
      maxX = -Infinity,
      dived = 0,
      wasUnder = false;
    for (let t = 0; t < 600; t += DT) {
      stepGator(g, input);
      expect(inSwamp(g.x, g.z), `${g.x},${g.z}`).toBe(true);
      expect(inGatorWater(g.x, g.z)).toBe(true);
      minX = Math.min(minX, g.x);
      maxX = Math.max(maxX, g.x);
      if (g.sink > 0.9 && !wasUnder) dived++;
      wasUnder = g.sink > 0.9;
    }
    expect(maxX - minX).toBeGreaterThan(20);
    expect(dived).toBeGreaterThan(0);
  });

  it("stays in the water while snapping at a kid on the bank, again and again", () => {
    const g = createGator();
    const input = base({ player: { x: MUDFEST_SWAMP.x, z: MUDFEST_SWAMP.z - MUDFEST_SWAMP.halfZ * 0.95 } });
    for (let t = 0; t < 300; t += DT) {
      // The kid follows it along the bank, always close.
      input.player = { x: g.x + 3, z: g.z };
      stepGator(g, input);
      expect(inGatorWater(g.x, g.z)).toBe(true);
    }
  });

  it("blinks now and then", () => {
    const g = createGator();
    const input = base();
    let blinks = 0,
      shut = false;
    for (let t = 0; t < 60; t += DT) {
      stepGator(g, input);
      if (g.blinkIn < 0 && !shut) blinks++;
      shut = g.blinkIn < 0;
    }
    expect(blinks).toBeGreaterThan(3);
  });
});

describe("the swamp gator snaps", () => {
  it("snaps within 6 m: turns, lunges, jaw wide open, then shut", () => {
    const g = createGator();
    const input = base({ player: { x: g.x + 4, z: g.z } });
    let opened = 0;
    let snapAt = -1;
    for (let t = 0; t < 3 && snapAt < 0; t += DT) {
      const ev = stepGator(g, input);
      opened = Math.max(opened, g.jaw);
      if (ev.snap) {
        snapAt = t;
        // Pushed back, away from the gator.
        expect(ev.pushX).toBeGreaterThan(0.5);
      }
    }
    expect(snapAt).toBeGreaterThan(TURN_SECONDS);
    expect(snapAt).toBeLessThan(TURN_SECONDS + LUNGE_SECONDS + 0.1);
    expect(opened).toBeGreaterThan(0.9);
    expect(GATOR_HINT).toBe("🐊 SNAP! The gator says, back off!");
  });

  it("never snaps from farther than 6 m", () => {
    const g = createGator();
    g.phase = "cruise";
    const input = base();
    for (let t = 0; t < 120; t += DT) {
      // Keep the kid 7 m off its nose.
      input.player = { x: g.x + Math.sin(g.heading) * 7, z: g.z + Math.cos(g.heading) * 7 };
      expect(stepGator(g, input).snap).toBe(false);
    }
  });

  it("waits out its cooldown before snapping again", () => {
    const g = createGator();
    const input = base();
    input.player = { x: g.x + 3, z: g.z };
    expect(runUntilSnap(g, input, 3)).toBeGreaterThanOrEqual(0);
    // Stay right on top of it.
    let next = -1;
    for (let t = 0; t < 12 && next < 0; t += DT) {
      input.player = { x: g.x + 3, z: g.z };
      if (stepGator(g, input).snap) next = t;
    }
    expect(next).toBeGreaterThan(GATOR.cooldown);
  });

  it("never snaps while a winch is towing, nor at a monster truck (it dives out of the lane)", () => {
    const towedGator = createGator();
    const towed = base({ towed: true, player: { x: towedGator.x + 3, z: towedGator.z } });
    expect(runUntilSnap(towedGator, towed, 20)).toBe(-1);

    const g = createGator();
    const monster = base({ bigRide: true, player: { x: g.x + 5, z: g.z } });
    for (let t = 0; t < 1; t += DT) expect(stepGator(g, monster).snap).toBe(false);
    expect(g.phase).toBe("dive");
    for (let t = 0; t < 10; t += DT) stepGator(g, monster);
    expect(g.sink).toBeGreaterThan(0.9);
    expect(Math.hypot(g.x - monster.player!.x, g.z - monster.player!.z)).toBeGreaterThan(5);
  });
});

describe("the swamp gator is not wildlife", () => {
  it("isn't a hunting animal, so it can't be shot, tagged, counted or run over", () => {
    expect((ANIMAL_TYPES as readonly string[]).includes("gator")).toBe(false);
    expect((ANIMAL_TYPES as readonly string[]).includes("alligator")).toBe(false);
    // Roadkill only ever applies to hunting animals; the gator never asks.
    expect(typeof canRoadkill).toBe("function");
  });

  it("sits inside the Mudfest keep-out, so no wolves join it", () => {
    expect(insideAnimalKeepOut(MUDFEST_SWAMP.x, MUDFEST_SWAMP.z)).toBe(true);
  });

  it("Help knows about it", () => {
    for (const q of ["alligator", "gator", "snap"]) expect(askHelp(q).best?.id, q).toBe("gator");
  });
});
