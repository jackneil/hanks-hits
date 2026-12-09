/** The stunt meter, trackers and challenges (lib/stuntScore.ts). */
import { describe, expect, it } from "vitest";
import {
  boostPadAt,
  busesCleared,
  CHALLENGES,
  emptyStuntProgress,
  LAP_GATES,
  loopAngle,
  MAX_STUNT_CASH,
  newAirState,
  newBoostState,
  newCrushState,
  newLapState,
  newLaunchState,
  newLoopState,
  newlyDone,
  onClimbWallTop,
  recordStunt,
  scoreStunt,
  stepAir,
  stepBoost,
  stepCrush,
  stepLap,
  stepLaunch,
  stepLoop,
  stuntMessage,
  turns,
} from "../lib/stuntScore";
import {
  BOOST_CAP,
  BOOST_KICK,
  BOOST_PADS,
  CLIMB_WALL,
  corridorPoint,
  CRUSH_RESET,
  JUNK_CARS,
  LAUNCH,
  LAUNCH_LIP_D,
  LOOP,
  MEGA,
  PARK_GROUND,
} from "../lib/stuntPark";
import { adventureSchema } from "../lib/adventureSchema";
import { createAdventureProgress } from "../lib/adventureTypes";
import { loopCenter } from "../lib/stuntParkGeometry";

const DT = 1 / 60;
/** Fly a jump: `secs` in the air turning at the given rates, then land. */
function jump(secs: number, pitch = 0, roll = 0, yaw = 0, from = { x: 0, z: 0 }, to = { x: 20, z: 0 }, upY = 1, buses = () => 0) {
  const s = newAirState();
  stepAir(s, 4, from.x, from.z, 0, 0, 0, 1, DT);
  const steps = Math.round(secs / DT);
  let out = null;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    out = stepAir(s, 0, from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t, pitch, roll, yaw, 1, DT, buses);
  }
  for (let i = 0; i < 3 && !out; i++) out = stepAir(s, 4, to.x, to.z, 0, 0, 0, upY, DT, buses);
  return out;
}

describe("the stunt meter", () => {
  it("scores airtime, flips, rolls, spins, distance and buses, with a clean-landing bonus", () => {
    expect(scoreStunt({ air: 1.6, flips: 0, back: false, rolls: 0, spins: 0, distance: 10, buses: 0, clean: false, from: { x: 0, z: 0 }, to: { x: 0, z: 0 } }).points).toBe(100);
    const big = scoreStunt({ air: 2.6, flips: 2, back: true, rolls: 0, spins: 1, distance: 40, buses: 3, clean: true, from: { x: 0, z: 0 }, to: { x: 0, z: 0 } });
    expect(big.points).toBe(Math.round((200 + 600 + 150 + 100 + 600) * 1.25));
    expect(big.cash).toBeLessThanOrEqual(MAX_STUNT_CASH);
    expect(big.cash % 5).toBe(0);
  });

  it("never pays more than the cap for one landing", () => {
    expect(scoreStunt({ air: 30, flips: 10, back: true, rolls: 10, spins: 10, distance: 500, buses: 6, clean: true, from: { x: 0, z: 0 }, to: { x: 0, z: 0 } }).cash).toBe(MAX_STUNT_CASH);
  });

  it("counts a whole flip even landing a bit short of 360°", () => {
    expect(turns((300 * Math.PI) / 180)).toBe(1);
    expect(turns((200 * Math.PI) / 180)).toBe(0);
    expect(turns((700 * Math.PI) / 180)).toBe(2);
  });

  it("tracks a real jump: a backflip and a barrel roll", () => {
    const r = jump(1.5, (2 * Math.PI) / 1.5, (2 * Math.PI) / 1.5)!;
    expect(r.flips).toBe(1);
    expect(r.back).toBe(true);
    expect(r.rolls).toBe(1);
    expect(r.air).toBeGreaterThan(1.4);
    expect(stuntMessage(r)).toMatch(/backflip!.*barrel roll!.*\+\$/);
  });

  it("calls two flips a Double", () => {
    const r = jump(2, (4 * Math.PI) / 2)!;
    expect(r.flips).toBe(2);
    expect(stuntMessage(r)).toContain("Double backflip!");
  });

  it("ignores bumps, and doesn't land on a single-step bounce", () => {
    expect(jump(0.3)).toBeNull();
    const s = newAirState();
    for (let i = 0; i < 60; i++) stepAir(s, 0, 0, 0, 0, 0, 0, 1, DT);
    expect(stepAir(s, 1, 5, 0, 0, 0, 0, 1, DT)).toBeNull();
    expect(stepAir(s, 0, 6, 0, 0, 0, 0, 1, DT)).toBeNull();
    expect(s.airborne).toBe(true);
  });

  it("marks a wobbly landing", () => {
    expect(jump(1.2, 0, 0, 0, { x: 0, z: 0 }, { x: 20, z: 0 }, 0.3)!.clean).toBe(false);
  });

  it("counts the Mega Ramp buses a jump flies right over", () => {
    expect(busesCleared(MEGA.kickerLipX, MEGA.z, MEGA.landingTopX + 3, MEGA.z)).toBe(MEGA.busXs.length);
    expect(busesCleared(MEGA.kickerLipX, MEGA.z, MEGA.busXs[2] + 0.5, MEGA.z)).toBe(2);
    // Going the wrong way, or off the ramp, clears nothing.
    expect(busesCleared(MEGA.landingTopX, MEGA.z, MEGA.kickerLipX, MEGA.z)).toBe(0);
    expect(busesCleared(MEGA.kickerLipX, MEGA.z + 30, MEGA.landingTopX, MEGA.z + 30)).toBe(0);
  });
});

describe("the loop, the lap and the launch", () => {
  it("counts a full trip round the loop once", () => {
    const s = newLoopState();
    let done = 0;
    for (let i = 0; i <= 200; i++) {
      const c = loopCenter((i / 200) * Math.PI * 2);
      // The car's middle rides about a meter inside the track.
      const th = (i / 200) * Math.PI * 2;
      if (stepLoop(s, c.x - Math.sin(th) * 1, c.y + Math.cos(th) * 1, c.z)) done++;
    }
    expect(done).toBe(1);
    expect(loopAngle(LOOP.x, PARK_GROUND)).toBeCloseTo(0, 6);
  });

  it("does not count half a loop (fell off)", () => {
    const s = newLoopState();
    let done = 0;
    for (let i = 0; i <= 100; i++) {
      const th = (i / 200) * Math.PI * 2;
      const c = loopCenter(th);
      if (stepLoop(s, c.x - Math.sin(th), c.y + Math.cos(th), c.z)) done++;
    }
    expect(done).toBe(0);
  });

  it("times a lap only when every gate is passed in order", () => {
    const s = newLapState();
    const visit = (g: { x: number; z: number }, secs: number) => {
      let out = null;
      for (let i = 0; i < Math.round(secs / DT); i++) out = stepLap(s, 0, 0, DT) ?? out;
      return stepLap(s, g.x, g.z, DT) ?? out;
    };
    expect(visit(LAP_GATES[0], 1)).toBeNull();
    // Skipping a gate does not finish a lap.
    expect(visit(LAP_GATES[2], 5)).toBeNull();
    expect(visit(LAP_GATES[0], 5)).toBeNull();
    for (const g of [LAP_GATES[1], LAP_GATES[2], LAP_GATES[3]]) visit(g, 10);
    const t = visit(LAP_GATES[0], 10);
    expect(t).toBeGreaterThan(39);
    expect(t).toBeLessThan(42);
  });

  it("measures a Long Launch from the lip to where it lands", () => {
    const s = newLaunchState();
    const at = (d: number, landed = false) => {
      const p = corridorPoint(LAUNCH, d);
      return stepLaunch(s, p.x, p.z, landed);
    };
    for (let d = LAUNCH_LIP_D - 30; d < LAUNCH_LIP_D + 280; d += 3) expect(at(d)).toBeNull();
    expect(at(LAUNCH_LIP_D + 301, true)).toBeCloseTo(301, 6);
    // Landing again without going over the lip does not count.
    expect(at(LAUNCH_LIP_D + 320, true)).toBeNull();
  });
});

describe("boost pads", () => {
  it("kick once per pass over each pad", () => {
    const s = newBoostState();
    const on = corridorPoint(LAUNCH, BOOST_PADS[0].d);
    expect(boostPadAt(on.x, on.z)).toBe(0);
    expect(stepBoost(s, on.x, on.z, 20)).toBe(BOOST_KICK);
    // Still on the same pad: no second kick.
    expect(stepBoost(s, on.x, on.z, 34)).toBe(0);
    const off = corridorPoint(LAUNCH, BOOST_PADS[0].d + 20);
    expect(stepBoost(s, off.x, off.z, 34)).toBe(0);
    const next = corridorPoint(LAUNCH, BOOST_PADS[1].d);
    expect(stepBoost(s, next.x, next.z, 30)).toBe(BOOST_KICK);
    // Back over the first one again: armed again.
    expect(stepBoost(s, on.x, on.z, 20)).toBe(BOOST_KICK);
  });

  it("never pushes a ride past the cap", () => {
    const s = newBoostState();
    const on = corridorPoint(LAUNCH, BOOST_PADS[1].d);
    expect(stepBoost(s, on.x, on.z, BOOST_CAP - 3)).toBe(3);
    const s2 = newBoostState();
    expect(stepBoost(s2, on.x, on.z, BOOST_CAP + 10)).toBe(0);
  });

  it("does nothing off the run-up", () => {
    expect(stepBoost(newBoostState(), 0, 0, 10)).toBe(0);
  });
});

describe("crushable junk cars", () => {
  it("a big-tire ride squashes a car; a normal car just drives over it like a ramp", () => {
    const s = newCrushState();
    const c = JUNK_CARS[0];
    expect(stepCrush(s, c.x, c.z, false, 10)).toEqual([]);
    expect(s[c.id]).toBe(0);
    expect(stepCrush(s, c.x, c.z, true, 10)).toEqual([c.id]);
    // Already flat: not counted twice.
    expect(stepCrush(s, c.x, c.z, true, 11)).toEqual([]);
  });

  it("pops back after a while, but never under a ride", () => {
    const s = newCrushState();
    const c = JUNK_CARS[3];
    stepCrush(s, c.x, c.z, true, 0);
    stepCrush(s, c.x, c.z, false, CRUSH_RESET + 1);
    expect(s[c.id]).toBeGreaterThan(0);
    stepCrush(s, 0, 0, false, CRUSH_RESET + 5);
    expect(s[c.id]).toBe(0);
  });

  it("knows when you're on top of the climb wall", () => {
    const run = CLIMB_WALL.height / Math.tan(CLIMB_WALL.angle);
    const topX = CLIMB_WALL.x - run - CLIMB_WALL.platform / 2 + run + CLIMB_WALL.platform / 2;
    expect(onClimbWallTop(topX, PARK_GROUND + CLIMB_WALL.height + 0.6, CLIMB_WALL.z)).toBe(true);
    expect(onClimbWallTop(topX, PARK_GROUND + 0.6, CLIMB_WALL.z)).toBe(false);
  });
});

describe("bests, challenges and the save", () => {
  it("records bests and finishes challenges once each", () => {
    let p = emptyStuntProgress();
    expect(newlyDone(p)).toEqual([]);
    const r = jump(3.2, (2 * Math.PI) / 3.2, 0, 0, { x: MEGA.kickerLipX, z: MEGA.z }, { x: MEGA.landingTopX + 3, z: MEGA.z }, 1, () => 5)!;
    p = recordStunt(p, r, false);
    const done = newlyDone(p).map((c) => c.id);
    expect(done).toEqual(expect.arrayContaining(["air1", "air3", "backflip", "buses5"]));
    p = { ...p, stars: [...p.stars, ...done] };
    expect(newlyDone(p)).toEqual([]);
    expect(newlyDone({ ...p, bestLaunch: 300, crushed: 10, climbedWall: true, bikeLoops: 1, loops: 1, bestLap: 44 }).map((c) => c.id)).toEqual([
      "loop",
      "loopBike",
      "lap45",
      "launch300",
      "crush10",
      "climbWall",
    ]);
  });

  it("has the challenges Hank asked for, with sensible prizes", () => {
    const ids = CHALLENGES.map((c) => c.id);
    for (const id of ["buses5", "loopBike", "lap45", "launch300", "crush10", "climbWall"]) expect(ids).toContain(id);
    for (const c of CHALLENGES) {
      expect(c.reward).toBeGreaterThanOrEqual(500);
      expect(c.reward).toBeLessThanOrEqual(5000);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("saves in the adventure save, and old saves without it still load", () => {
    const old = createAdventureProgress();
    expect(old.stuntPark).toBeUndefined();
    expect(adventureSchema.safeParse(old).success).toBe(true);
    const withPark = { ...old, stuntPark: { ...emptyStuntProgress(), bestLaunch: 312.4, stars: ["launch300"] } };
    expect(adventureSchema.safeParse(withPark).success).toBe(true);
    // Bounded: a silly number is refused.
    expect(adventureSchema.safeParse({ ...old, stuntPark: { ...emptyStuntProgress(), mostBuses: 999 } }).success).toBe(false);
    expect(adventureSchema.safeParse({ ...old, stuntPark: { ...emptyStuntProgress(), surprise: 1 } }).success).toBe(false);
  });
});
