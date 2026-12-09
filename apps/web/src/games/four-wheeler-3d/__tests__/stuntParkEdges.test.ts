import { describe, expect, it } from "vitest";
import {
  BOWLS,
  bowlReach,
  corridorPoint,
  DIRT_TRACK,
  HALF_PIPE,
  KICKER_SIZES,
  KICKERS,
  LAUNCH,
  LAUNCH_RAMP_D,
  LONG_JUMP,
  MEGA,
  MOUNDS,
  PARK_GROUND,
  ROLLERS,
  WALL_RIDE,
  WALL_RIDE_START_Z,
} from "../lib/stuntPark";
import { loopCenter, meshHeightAt, pieceById, placePoint, TRACK_LIFT, type Place } from "../lib/stuntParkGeometry";

const G = PARK_GROUND;
/** The most a ramp may stand above the ground right where you roll onto it (m). */
const STEP = 0.02;
const E = Math.PI / 2;

/** Height above the ground of a piece's surface at (x, z), as a wheel ray finds it (0 if none). */
function lift(id: string, x: number, z: number): number {
  const h = meshHeightAt(pieceById(id)!.mesh, x, z);
  return h === null ? 0 : h - G;
}
const at = (pl: Place, a: number, s = 0) => {
  const [x, , z] = placePoint(pl, a, 0, s);
  return { x, z };
};

describe("rolling onto every ramp from the ground: no lip over 2 cm", () => {
  it("kickers, the long-jump kicker and the Mega kicker", () => {
    for (const k of KICKERS) {
      const s = KICKER_SIZES[k.size];
      for (const side of [-0.8, 0, 0.8]) {
        const p = at({ x: k.x, y: G, z: k.z, yaw: k.yaw }, 0.02, side * s.half);
        expect(lift(k.id, p.x, p.z), k.id).toBeLessThanOrEqual(STEP);
      }
    }
    const lj = at({ x: LONG_JUMP.x, y: G, z: LONG_JUMP.z, yaw: -E }, 0.02);
    expect(lift("longJump-kicker", lj.x, lj.z)).toBeLessThanOrEqual(STEP);
    expect(lift("mega-kicker", MEGA.kickerStartX + 0.02, MEGA.z)).toBeLessThanOrEqual(STEP);
    // And off the Mega landing's far end.
    expect(lift("mega-landing", MEGA.landingEndX - 0.02, MEGA.z)).toBeLessThanOrEqual(STEP);
  });

  it("rollers (both ends) and mounds (all round)", () => {
    ROLLERS.forEach((r, i) => {
      const pl = { x: r.x, y: G, z: r.z, yaw: r.yaw + E };
      for (const a of [0.02, r.length - 0.02]) {
        const p = at(pl, a);
        expect(lift(`roller${i}`, p.x, p.z), `roller${i} @${a}`).toBeLessThanOrEqual(STEP);
      }
    });
    for (const m of MOUNDS)
      for (let t = 0; t < Math.PI * 2; t += Math.PI / 4)
        expect(lift(m.id, m.x + Math.cos(t) * (m.r - 0.02), m.z + Math.sin(t) * (m.r - 0.02)), m.id).toBeLessThanOrEqual(STEP);
  });

  it("the half-pipe's outside slopes and the bowls' outer slopes", () => {
    const hp = HALF_PIPE;
    const toe = hp.flat / 2 + hp.radius + hp.deck + hp.slope - 0.02;
    for (const side of [-1, 1]) expect(lift("halfPipe", hp.x + side * toe, hp.z)).toBeLessThanOrEqual(STEP);
    for (const b of BOWLS) {
      const r = bowlReach(b) - 0.03;
      for (let t = 0; t < Math.PI * 2; t += Math.PI / 3) expect(lift(b.id, b.x + Math.cos(t) * r, b.z + Math.sin(t) * r), b.id).toBeLessThanOrEqual(STEP);
    }
  });

  it("the Long Launch ramp, the loop's lead-in and the wall-ride", () => {
    const start = corridorPoint(LAUNCH, LAUNCH_RAMP_D + 0.02);
    expect(lift("launchRamp", start.x, start.z)).toBeLessThanOrEqual(STEP);
    const c = loopCenter(0);
    expect(lift("loop-in", c.x - 2.98, c.z)).toBeLessThanOrEqual(STEP);
    for (const dx of [-WALL_RIDE.length / 2 + 0.5, 0, WALL_RIDE.length / 2 - 0.5])
      expect(lift("wallRide", WALL_RIDE.x + dx, WALL_RIDE_START_Z - 0.02)).toBeLessThanOrEqual(STEP);
  });

  it("the dirt track: its flat edges sit just 2 cm proud of the ground", () => {
    expect(TRACK_LIFT).toBeLessThanOrEqual(STEP);
    // Across the north straight's edge, away from the whoops.
    const z = DIRT_TRACK.z + DIRT_TRACK.halfWidth;
    expect(lift("dirtTrack", DIRT_TRACK.x + DIRT_TRACK.halfLength - 2, z + DIRT_TRACK.width / 2 - 0.05)).toBeLessThanOrEqual(STEP + 1e-6);
  });
});
