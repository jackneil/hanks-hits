/**
 * The park's ramps as triangles: the drawn mesh and the collider are the same
 * arrays, so these tests check the shapes themselves match the layout (the
 * ramp surfaces match their height samples) and are sound collider input.
 */
import { describe, expect, it } from "vitest";
import {
  dirtNorthHeight,
  dirtSouthHeight,
  kickerAngle,
  loopCenter,
  meshHeightAt,
  MEGA_ACCESS,
  MEGA_TOWER_TOP,
  pieceById,
  stuntParkPieces,
} from "../lib/stuntParkGeometry";
import {
  BOWLS,
  corridorDir,
  corridorPoint,
  HALF_PIPE,
  inPark,
  KICKERS,
  KICKER_SIZES,
  LAUNCH,
  LAUNCH_RAMP,
  LAUNCH_RAMP_D,
  LOOP,
  MEGA,
  PARK_GROUND,
} from "../lib/stuntPark";

const G = PARK_GROUND;

describe("every piece is sound collider input", () => {
  it("has whole triangles, real numbers and in-range indices", () => {
    const pieces = stuntParkPieces();
    expect(pieces.length).toBeGreaterThan(20);
    for (const p of pieces) {
      expect(p.mesh.idx.length % 3, p.id).toBe(0);
      expect(p.mesh.idx.length, p.id).toBeGreaterThan(0);
      const n = p.mesh.pos.length / 3;
      for (const i of p.mesh.idx) expect(i < n && i >= 0, p.id).toBe(true);
      for (const v of p.mesh.pos) expect(Number.isFinite(v), p.id).toBe(true);
    }
  });

  it("is built once (the same arrays every time)", () => {
    expect(stuntParkPieces()).toBe(stuntParkPieces());
  });

  it("sits inside the park (the launch ramp out on its corridor)", () => {
    for (const p of stuntParkPieces()) {
      if (p.id === "launchRamp") continue;
      for (let i = 0; i < p.mesh.pos.length; i += 3) expect(inPark(p.mesh.pos[i], p.mesh.pos[i + 2], 0.5), p.id).toBe(true);
    }
  });

  it("never goes underground except the loop's slab bottom", () => {
    for (const p of stuntParkPieces()) {
      if (p.id === "loop") continue;
      for (let i = 1; i < p.mesh.pos.length; i += 3) expect(p.mesh.pos[i], p.id).toBeGreaterThanOrEqual(G - 0.25);
    }
  });
});

describe("the ramp surfaces match their height samples", () => {
  it("a kicker rises along its curve to its lip height", () => {
    for (const k of KICKERS) {
      const s = KICKER_SIZES[k.size];
      const m = pieceById(k.id)!.mesh;
      const at = (a: number) => meshHeightAt(m, k.x + Math.sin(k.yaw) * a, k.z + Math.cos(k.yaw) * a)! - G;
      // Circle arc: h(a) = r - sqrt(r^2 - a^2), r = length / sin(angle).
      const r = s.length / Math.sin(kickerAngle(s.length, s.height));
      for (const a of [0.5, s.length / 2, s.length - 0.3]) expect(at(a), `${k.id} at ${a}`).toBeCloseTo(r - Math.sqrt(r * r - a * a), 1);
      expect(at(s.length - 0.05)).toBeCloseTo(s.height, 0);
    }
  });

  it("the Mega Ramp: access ramp reaches the tower top, kicker lip and landing deck heights", () => {
    const access = pieceById("mega-access")!.mesh;
    expect(meshHeightAt(access, MEGA_ACCESS.x, MEGA_ACCESS.zTop - 2)! - G).toBeCloseTo(MEGA_TOWER_TOP, 3);
    expect(meshHeightAt(access, MEGA_ACCESS.x, MEGA_ACCESS.zFrom - 1)! - G).toBeLessThan(0.5);
    expect(meshHeightAt(pieceById("mega-kicker")!.mesh, MEGA.kickerLipX - 0.05, MEGA.z)! - G).toBeCloseTo(MEGA.kickerLip, 0);
    const landing = pieceById("mega-landing")!.mesh;
    expect(meshHeightAt(landing, MEGA.landingTopX - 0.5, MEGA.z)! - G).toBeCloseTo(MEGA.landingTop, 3);
    // Downhill all the way to the ground.
    let last = Infinity;
    for (let x = MEGA.landingTopX; x < MEGA.landingEndX; x += 1) {
      const h = meshHeightAt(landing, x, MEGA.z)!;
      expect(h).toBeLessThanOrEqual(last + 1e-6);
      last = h;
    }
  });

  it("the loop's driving face is a circle of its radius round its hub, and never meets itself", () => {
    for (let th = 0; th < Math.PI * 2; th += 0.3) {
      const c = loopCenter(th);
      const hubY = G + 0.06 + LOOP.radius;
      expect(Math.hypot(c.x - LOOP.x, c.y - hubY)).toBeCloseTo(LOOP.radius, 6);
    }
    // The way in and the way out are side by side, not on top of each other.
    const a = loopCenter(0),
      b = loopCenter(Math.PI * 2);
    expect(Math.abs(a.z - b.z)).toBeGreaterThanOrEqual(LOOP.width + 0.9);
  });

  it("the half-pipe: flat in the middle, coping at the top on both sides", () => {
    const m = pieceById("halfPipe")!.mesh;
    expect(meshHeightAt(m, HALF_PIPE.x, HALF_PIPE.z)! - G).toBeCloseTo(0, 3);
    for (const side of [-1, 1]) {
      const deck = meshHeightAt(m, HALF_PIPE.x + side * (HALF_PIPE.flat / 2 + HALF_PIPE.radius + 1), HALF_PIPE.z)! - G;
      expect(deck).toBeGreaterThan(HALF_PIPE.radius);
      const mid = meshHeightAt(m, HALF_PIPE.x + side * (HALF_PIPE.flat / 2 + HALF_PIPE.radius / 2), HALF_PIPE.z)! - G;
      expect(mid).toBeGreaterThan(0.3);
      expect(mid).toBeLessThan(HALF_PIPE.radius);
    }
  });

  it("each bowl: deep in the middle, rim at its depth, back to the ground outside", () => {
    for (const b of BOWLS) {
      const m = pieceById(b.id)!.mesh;
      expect(meshHeightAt(m, b.x + 0.5, b.z + 0.5)! - G).toBeLessThan(0.1);
      expect(meshHeightAt(m, b.x + b.radius + b.deck / 2, b.z)! - G).toBeCloseTo(b.depth, 1);
    }
    expect(BOWLS[0].depth).toBeGreaterThan(BOWLS[1].depth * 1.5);
  });

  it("the dirt track: whoops, a tabletop, a double and a step-up", () => {
    const whoops = Array.from({ length: 60 }, (_, i) => dirtNorthHeight(i));
    expect(Math.max(...whoops)).toBeGreaterThan(0.5);
    // A double has a gap at ground level between its two ramps.
    expect(dirtSouthHeight(26)).toBeGreaterThan(0.5);
    expect(dirtSouthHeight(31)).toBeLessThan(0.1);
    expect(dirtSouthHeight(38)).toBeGreaterThan(0.5);
    // The tabletop is flat on top.
    expect(dirtSouthHeight(12)).toBeCloseTo(dirtSouthHeight(13), 6);
  });

  it("the Long Launch ramp throws you at its angle from its lip height", () => {
    const m = pieceById("launchRamp")!.mesh;
    const f = corridorDir(LAUNCH);
    const lipH = LAUNCH_RAMP.length / Math.sin(LAUNCH_RAMP.angle) * (1 - Math.cos(LAUNCH_RAMP.angle));
    const at = (d: number) => {
      const p = corridorPoint(LAUNCH, LAUNCH_RAMP_D + d);
      return meshHeightAt(m, p.x, p.z)! - G;
    };
    expect(at(LAUNCH_RAMP.length - 0.05)).toBeCloseTo(lipH, 0);
    const slope = (at(LAUNCH_RAMP.length - 0.2) - at(LAUNCH_RAMP.length - 1.2)) / 1;
    expect(Math.atan(slope)).toBeGreaterThan(LAUNCH_RAMP.angle * 0.85);
    expect(f.x * f.x + f.z * f.z).toBeCloseTo(1, 6);
  });
});

describe("the dirt track never has a wall a slow ride cannot climb", () => {
  it("every climbing face on both straights is 31 degrees or gentler", () => {
    for (const h of [dirtSouthHeight, dirtNorthHeight])
      for (let s = 0; s < 60; s += 0.05) {
        const rise = (h(s + 0.5) - h(s)) / 0.5;
        expect(rise, `${h.name} at ${s.toFixed(2)} m`).toBeLessThanOrEqual(0.6);
      }
  });
});

describe("what each piece is to the Autopilot and the ride's body", () => {
  it("ramps are drive-over, the loop/walls/rocks are obstacles", () => {
    expect(pieceById("loop")!.driveOver).toBe(false);
    expect(pieceById("wallRide")!.driveOver).toBe(false);
    expect(pieceById("climbWall")!.driveOver).toBe(false);
    for (const p of stuntParkPieces().filter((p) => p.id.startsWith("rock"))) expect(p.driveOver).toBe(false);
    for (const id of ["launchRamp", "mega-kicker", "mega-landing", "dirtTrack", "halfPipe", "spine"])
      expect(pieceById(id)!.driveOver, id).toBe(true);
  });
  it("straight ramps stay solid to the body; only slow, deep curves are wheels-only", () => {
    // Hit fast, a wheel ray can start below a steep face: the body must catch it.
    for (const p of stuntParkPieces().filter((p) => /^(kick|launchRamp|mega-kicker|longJump-kicker|spine)/.test(p.id)))
      expect(p.wheelsOnly, p.id).toBe(false);
    for (const id of ["loop", "halfPipe", "deepBowl", "shallowBowl"]) expect(pieceById(id)!.wheelsOnly, id).toBe(true);
    // Too steep for the wheel rays: the body has to hit it, or rides pass through.
    expect(pieceById("wallRide")!.wheelsOnly).toBe(false);
    expect(pieceById("climbWall")!.wheelsOnly).toBe(false);
  });
});
