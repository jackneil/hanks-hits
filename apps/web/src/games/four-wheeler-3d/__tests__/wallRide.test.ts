import { describe, expect, it } from "vitest";
import {
  PARK_GROUND,
  WALL_MIN_SPEED,
  WALL_RIDE,
  WALL_RIDE_R,
  WALL_RIDE_RUN,
  WALL_RIDE_START_Z,
} from "../lib/stuntPark";
import { meshHeightAt, pieceById } from "../lib/stuntParkGeometry";
import {
  CHALLENGES,
  emptyStuntProgress,
  newlyDone,
  newWallState,
  onGripFeature,
  onWallRide,
  stepWallRide,
  WALL_HOLD,
  WALL_MIN_TIME,
  WALL_TOP_GUARD,
  wallGrip,
  wallRideCash,
} from "../lib/stuntScore";
import { parkHold } from "../lib/driving";
import { adventureSchema } from "../lib/adventureSchema";
import { createAdventureProgress } from "../lib/adventureTypes";

const G = PARK_GROUND;
/** A point on the curve at angle th, `lift` meters off the surface (toward the open side). */
function onCurve(th: number, lift = 0.7, x = WALL_RIDE.x) {
  const r = WALL_RIDE_R - lift;
  return { x, y: G + WALL_RIDE_R - r * Math.cos(th), z: WALL_RIDE_START_Z - r * Math.sin(th) };
}

describe("the wall-ride collider: a curve the wheels can always follow", () => {
  const mesh = pieceById("wallRide")!.mesh;

  it("is a smooth arc from the flat up to 70 degrees, 4.5 m tall", () => {
    // Straight down onto it (what a wheel ray does), all the way up the curve.
    let prev = G;
    for (let a = 0.05; a < WALL_RIDE_RUN - 0.05; a += 0.1) {
      const h = meshHeightAt(mesh, WALL_RIDE.x, WALL_RIDE_START_Z - a);
      expect(h, `along ${a.toFixed(2)}`).not.toBeNull();
      const want = G + WALL_RIDE_R - Math.sqrt(WALL_RIDE_R ** 2 - a * a);
      expect(h!).toBeCloseTo(want, 1);
      // Always rising, never a step: no wall the wheels can run into.
      expect(h! - prev).toBeLessThan(0.45);
      expect(h!).toBeGreaterThanOrEqual(prev - 1e-6);
      prev = h!;
    }
    const top = meshHeightAt(mesh, WALL_RIDE.x, WALL_RIDE_START_Z - WALL_RIDE_RUN - 0.3)!;
    expect(top).toBeCloseTo(G + WALL_RIDE.height, 1);
    // The steepest part is about 70 degrees.
    const a = WALL_RIDE_RUN - 0.2;
    const slope = (meshHeightAt(mesh, WALL_RIDE.x, WALL_RIDE_START_Z - a)! - meshHeightAt(mesh, WALL_RIDE.x, WALL_RIDE_START_Z - a + 0.1)!) / 0.1;
    expect((Math.atan(slope) * 180) / Math.PI).toBeGreaterThan(62);
    expect((Math.atan(slope) * 180) / Math.PI).toBeLessThan(72);
  });

  it("is solid to ride bodies (not wheels-only) and the Autopilot plans round it", () => {
    const p = pieceById("wallRide")!;
    expect(p.collide).toBe(true);
    expect(p.wheelsOnly).toBe(false);
    expect(p.driveOver).toBe(false);
  });

  it("covers its whole length along x", () => {
    for (const dx of [-WALL_RIDE.length / 2 + 0.2, 0, WALL_RIDE.length / 2 - 0.2])
      expect(meshHeightAt(mesh, WALL_RIDE.x + dx, WALL_RIDE_START_Z - 3)).not.toBeNull();
    expect(meshHeightAt(mesh, WALL_RIDE.x + WALL_RIDE.length / 2 + 0.5, WALL_RIDE_START_Z - 3)).toBeNull();
  });
});

describe("the wall-ride grip", () => {
  it("knows a ride up the curve, not one on the flat in front", () => {
    expect(onWallRide(onCurve(0.9).x, onCurve(0.9).y, onCurve(0.9).z)).toBe(true);
    expect(onWallRide(WALL_RIDE.x, G + 0.7, WALL_RIDE_START_Z + 2)).toBe(false);
    expect(onWallRide(WALL_RIDE.x + WALL_RIDE.length / 2 + 2, onCurve(0.9).y, onCurve(0.9).z)).toBe(false);
  });

  it("holds a fast ride on (most of gravity cancelled), never a slow one", () => {
    const p = onCurve(1.0);
    expect(wallGrip(p.x, p.y, p.z, WALL_MIN_SPEED - 0.5, 0, 0, 1 / 60)).toBeNull();
    const g = wallGrip(p.x, p.y, p.z, -(WALL_MIN_SPEED + 3), 0, 0, 1 / 60)!;
    expect(g).not.toBeNull();
    // Up the curve: (y sin, z -cos). The change along it is WALL_HOLD of gravity's pull down it.
    const along = g.dy * Math.sin(g.th) - g.dz * Math.cos(g.th);
    expect(along).toBeCloseTo((9.81 * Math.sin(g.th) * WALL_HOLD) / 60, 5);
    // So a ride still slowly comes back down (it never sticks for ever).
    expect(WALL_HOLD).toBeLessThan(1);
    // And it is pressed onto the surface (against the normal), not pulled off.
    expect(g.dy * g.ny + g.dz * g.nz).toBeLessThan(0);
  });

  it("near the top, takes away speed up the curve so nobody goes over the lip", () => {
    const p = onCurve(WALL_TOP_GUARD + 0.1);
    const th = WALL_TOP_GUARD + 0.1;
    // Climbing at 5 m/s up the curve.
    const vy = 5 * Math.sin(th),
      vz = -5 * Math.cos(th);
    const g = wallGrip(p.x, p.y, p.z, 15, vy, vz, 1 / 60)!;
    const upAfter = (vy + g.dy) * Math.sin(g.th) - (vz + g.dz) * Math.cos(g.th);
    expect(upAfter).toBeLessThan(5 * 0.9);
    // Lower down, climbing is free (only gravity's pull is eased).
    const q = onCurve(0.6);
    const h = wallGrip(q.x, q.y, q.z, 15, 5 * Math.sin(0.6), -5 * Math.cos(0.6), 1 / 60)!;
    const upLow = (5 * Math.sin(0.6) + h.dy) * Math.sin(h.th) - (-5 * Math.cos(0.6) + h.dz) * Math.cos(h.th);
    expect(upLow).toBeGreaterThan(5);
  });

  it("counts as a grip feature, so Park never pins a ride on it", () => {
    const p = onCurve(0.4);
    expect(onGripFeature(p.x, p.y, p.z)).toBe(true);
    expect(parkHold({ throttle: 0, speed: 0.2, neutral: false, towed: false, sliding: false, upDot: 0.95, stuntAssist: onGripFeature(p.x, p.y, p.z) })).toBe(false);
    expect(parkHold({ throttle: 0, speed: 0.2, neutral: false, towed: false, sliding: false, upDot: 0.95, stuntAssist: false })).toBe(true);
  });
});

describe("the wall-ride score and star", () => {
  it("times a ride high on the wall, through short bumps, and pays it", () => {
    const s = newWallState();
    const dt = 1 / 60;
    let done: number | null = null;
    for (let i = 0; i < 60; i++) done = stepWallRide(s, true, dt) ?? done;
    // A short loss of grip (a bump) does not end it.
    for (let i = 0; i < 6; i++) done = stepWallRide(s, false, dt) ?? done;
    for (let i = 0; i < 60; i++) done = stepWallRide(s, true, dt) ?? done;
    expect(done).toBeNull();
    for (let i = 0; i < 30 && done === null; i++) done = stepWallRide(s, false, dt);
    expect(done!).toBeCloseTo(2, 1);
    expect(wallRideCash(done!)).toBeGreaterThan(0);
    expect(wallRideCash(60)).toBeLessThanOrEqual(1000);
  });

  it("ignores a brush too short to count", () => {
    const s = newWallState();
    let done: number | null = null;
    for (let i = 0; i < Math.floor(WALL_MIN_TIME * 60) - 5; i++) done = stepWallRide(s, true, 1 / 60) ?? done;
    for (let i = 0; i < 40; i++) done = stepWallRide(s, false, 1 / 60) ?? done;
    expect(done).toBeNull();
  });

  it("has a star for a 1.5 second wall ride, and old saves without the best still load", () => {
    const star = CHALLENGES.find((c) => c.id === "wallRide")!;
    expect(star).toBeDefined();
    const p = emptyStuntProgress();
    expect(newlyDone({ ...p, bestWallRide: 1.4 }).some((c) => c.id === "wallRide")).toBe(false);
    expect(newlyDone({ ...p, bestWallRide: 1.6 }).some((c) => c.id === "wallRide")).toBe(true);
    const { bestWallRide: _drop, ...before } = p;
    void _drop;
    expect(newlyDone(before).some((c) => c.id === "wallRide")).toBe(false);
    const save = createAdventureProgress();
    expect(adventureSchema.safeParse({ ...save, stuntPark: before }).success).toBe(true);
    expect(adventureSchema.safeParse({ ...save, stuntPark: { ...p, bestWallRide: 3.2 } }).success).toBe(true);
    expect(adventureSchema.safeParse({ ...save, stuntPark: { ...p, bestWallRide: -1 } }).success).toBe(false);
  });
});
