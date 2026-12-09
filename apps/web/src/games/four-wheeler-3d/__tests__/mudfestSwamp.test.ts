import { beforeEach, describe, expect, it } from "vitest";
import {
  MUDFEST_SWAMP,
  SWAMP_TREES,
  SWAMP_EXTENT,
  inSwamp,
  swampFloods,
  swampPasses,
  swampReach,
  swampSolidsClear,
  swampWaterDepth,
} from "../lib/swamp";
import { heightAt, isRoad } from "../lib/terrain";
import { MUD_PATCHES } from "../lib/activities";
import {
  HILL_HOOK_POST,
  MUDFEST_BLEACHERS,
  MUDFEST_CAR_WASH,
  MUDFEST_HILL,
  MUDFEST_MARKERS,
  MUDFEST_PADS,
  inMudfest,
} from "../lib/mudfest";
import { createStuck, mudPitAt, pitForRide, stepStuck, type StuckState } from "../lib/stuck";
import { mudRating } from "../lib/mudRig";
import type { FleetVehicle } from "../lib/adventureTypes";
import { DESTINATIONS } from "../lib/destinations";
import { askHelp } from "../lib/helpTopics";
import { CABLE_MAX } from "../lib/winch";
import { BOTTOMED_SECONDS, bottomedOutLift } from "../lib/driving";
import { surfaceFactorAt } from "../lib/activities";
import { createAdventureProgress } from "../lib/adventureTypes";
import { swampPoint } from "../lib/swamp";
import { tuningFor } from "../lib/vehicles";
import {
  HILL_HINTS,
  TOWER_LABELS,
  hillWinch,
  hillWinchInteraction,
  isOnHillWinch,
  pressTower,
  resetHillWinch,
  stepCarry,
  towerStep,
  useHillCarry,
  winchEnd,
} from "../lib/hillWinch";
import { HILL_PULL_END, HILL_TOWER } from "../lib/mudfest";

// Hank: "At the Mudfest, there is a swamp that you can drive in, and it's
// super muddy and easy to get stuck in."
describe("the Mudfest Swamp: where it is", () => {
  /** Every sample point of the basin (water, bank and the blend to the land). */
  const basin: { x: number; z: number; r: number }[] = [];
  for (let x = MUDFEST_SWAMP.x - SWAMP_EXTENT; x <= MUDFEST_SWAMP.x + SWAMP_EXTENT; x += 2)
    for (let z = MUDFEST_SWAMP.z - SWAMP_EXTENT; z <= MUDFEST_SWAMP.z + SWAMP_EXTENT; z += 2) {
      const r = swampReach(x, z);
      if (r < 1.4) basin.push({ x, z, r });
    }

  it("is a big swamp (about 80 by 50 m of water) inside the park", () => {
    const water = basin.filter((p) => p.r < 1);
    const xs = water.map((p) => p.x),
      zs = water.map((p) => p.z);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(70);
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(44);
    for (const p of basin) expect(inMudfest(p.x, p.z)).toBe(true);
  });

  it("stays clear of the trail, the bogs, the hill, the campground, the car wash and the gate", () => {
    const water = basin.filter((p) => p.r < 1.15);
    for (const p of water) {
      for (const m of MUD_PATCHES)
        expect(Math.hypot(p.x - m.x, p.z - m.z), `mud patch at ${m.x},${m.z}`).toBeGreaterThan(m.radius + 3);
      expect(Math.hypot(p.x - MUDFEST_HILL.x, p.z - MUDFEST_HILL.z)).toBeGreaterThan(MUDFEST_HILL.radius + 8);
      expect(Math.hypot(p.x - HILL_HOOK_POST.x, p.z - HILL_HOOK_POST.z)).toBeGreaterThan(15);
      expect(Math.hypot(p.x - MUDFEST_BLEACHERS.x, p.z - MUDFEST_BLEACHERS.z)).toBeGreaterThan(15);
      expect(Math.hypot(p.x - MUDFEST_CAR_WASH.x, p.z - MUDFEST_CAR_WASH.z)).toBeGreaterThan(30);
      for (const pad of Object.values(MUDFEST_PADS))
        expect(Math.max(Math.abs(p.x - pad.x), Math.abs(p.z - pad.z))).toBeGreaterThan(pad.half + pad.skirt);
      for (const m of MUDFEST_MARKERS) expect(Math.hypot(p.x - m.x, p.z - m.z)).toBeGreaterThan(3);
    }
    for (const p of basin) expect(isRoad(p.x, p.z), `road at ${p.x},${p.z}`).toBe(false);
  });

  it("is a low basin: deep in the middle, shore at the waterline, back to the land past the bank", () => {
    expect(swampWaterDepth(MUDFEST_SWAMP.x, MUDFEST_SWAMP.z)).toBeCloseTo(MUDFEST_SWAMP.depth, 2);
    expect(heightAt(MUDFEST_SWAMP.x, MUDFEST_SWAMP.z)).toBeCloseTo(MUDFEST_SWAMP.water - MUDFEST_SWAMP.depth, 2);
    for (const p of basin) {
      const h = heightAt(p.x, p.z);
      if (p.r < 0.98) expect(h).toBeLessThan(MUDFEST_SWAMP.water);
      if (p.r > 1.02) expect(h).toBeGreaterThanOrEqual(MUDFEST_SWAMP.water - 0.01);
      expect(Number.isFinite(h)).toBe(true);
    }
    // No cliff anywhere on the way in.
    for (let x = MUDFEST_SWAMP.x - SWAMP_EXTENT; x < MUDFEST_SWAMP.x; x += 1) {
      const slope = Math.abs(heightAt(x + 1, MUDFEST_SWAMP.z) - heightAt(x, MUDFEST_SWAMP.z));
      expect(slope).toBeLessThan(0.45);
    }
  });

  it("is on the GPS as Mudfest Swamp, and Help knows about it", () => {
    expect(DESTINATIONS.find((d) => d.id === "mudfestSwamp")?.label).toBe("Mudfest Swamp");
    expect(askHelp("swamp").best?.id).toBe("swamp");
    expect(askHelp("stuck in the swamp").best?.id).toBe("swamp");
  });

  it("leaves a clear lane straight across, west bank to east bank", () => {
    for (let x = MUDFEST_SWAMP.x - SWAMP_EXTENT; x <= MUDFEST_SWAMP.x + SWAMP_EXTENT; x += 1)
      for (const z of [MUDFEST_SWAMP.z - 3, MUDFEST_SWAMP.z, MUDFEST_SWAMP.z + 3])
        expect(swampSolidsClear(x, z, 2.5), `${x},${z}`).toBe(true);
  });

  // QA: a monster driving north at 38 mph from (-978, -800) stopped dead on
  // the south bank: a cypress trunk stood right in the way.
  it("leaves a clear lane straight across, south bank to north bank", () => {
    for (let z = MUDFEST_SWAMP.z - SWAMP_EXTENT; z <= MUDFEST_SWAMP.z + SWAMP_EXTENT; z += 1)
      for (const x of [MUDFEST_SWAMP.x - 3, MUDFEST_SWAMP.x, MUDFEST_SWAMP.x + 3])
        expect(swampSolidsClear(x, z, 2.5), `${x},${z}`).toBe(true);
    // The exact spots from the bug report.
    expect(swampSolidsClear(-978, -760, 3)).toBe(true);
    expect(swampSolidsClear(-978, -762, 3)).toBe(true);
  });

  it("has a cypress tree within winch reach of every spot in the water", () => {
    for (let x = MUDFEST_SWAMP.x - 45; x <= MUDFEST_SWAMP.x + 45; x += 3)
      for (let z = MUDFEST_SWAMP.z - 30; z <= MUDFEST_SWAMP.z + 30; z += 3) {
        if (!inSwamp(x, z)) continue;
        const near = Math.min(...SWAMP_TREES.map((t) => Math.hypot(t.x - x, t.z - z)));
        expect(near).toBeLessThan(CABLE_MAX - 5);
      }
  });
});

describe("the Mudfest Swamp: who gets through", () => {
  type Ride = { type: string; parts: string[] };
  /**
   * Drive straight across the swamp, west shore to east shore. A ride comes
   * in fast, the slop drags it down to a crawl (3 m/s), and the stuck rule
   * runs every step just like components/Vehicle.tsx does.
   */
  function cross(ride: Ride): { through: boolean; stuck: StuckState; at: number } {
    const rules = { passes: swampPasses(ride), floods: swampFloods(ride) };
    let s = createStuck(1500);
    const dt = 1 / 60;
    let x = MUDFEST_SWAMP.x - MUDFEST_SWAMP.halfX * 1.1,
      t = 0;
    const z = MUDFEST_SWAMP.z;
    let entered = -1;
    while (x < MUDFEST_SWAMP.x + MUDFEST_SWAMP.halfX * 1.1 && t < 120) {
      const pit = mudPitAt(x, z);
      if (pit && entered < 0) entered = t;
      const speed = entered < 0 ? 8 : Math.max(3, 8 * Math.exp(-3 * (t - entered)));
      s = stepStuck(s, { dt, pit, speed, rating: 0.5, swamp: rules });
      if (s.stuck) return { through: false, stuck: s, at: x };
      x += speed * dt;
      t += dt;
    }
    return { through: true, stuck: s, at: x };
  }

  it("monster trucks drive all the way through, with or without a snorkel", () => {
    expect(cross({ type: "monster", parts: [] }).through).toBe(true);
    expect(cross({ type: "monster", parts: ["tires-mud"] }).through).toBe(true);
    // The Mega Mud Truck stands on monster truck shocks.
    expect(cross({ type: "truck", parts: ["size-66", "lift-monster", "tires-paddle", "snorkel"] }).through).toBe(true);
  });

  it("giant mud tires (paddles, 54 and 66 inch) make it through with a snorkel", () => {
    expect(cross({ type: "utv", parts: ["size-40", "lift-9", "tires-paddle", "snorkel"] }).through).toBe(true);
    expect(cross({ type: "truck", parts: ["size-66", "snorkel"] }).through).toBe(true);
    expect(cross({ type: "truck", parts: ["size-54", "tires-mud", "snorkel"] }).through).toBe(true);
    expect(cross({ type: "atv", parts: ["tires-paddle", "snorkel"] }).through).toBe(true);
  });

  it("a stock ATV and a truck on stock tires bog down near the edge", () => {
    for (const ride of [
      { type: "atv", parts: [] },
      { type: "truck", parts: [] },
      { type: "truck", parts: ["size-44", "lift-6", "tires-mud", "snorkel"] },
      { type: "utv", parts: ["tires-mud", "snorkel"] },
    ]) {
      const run = cross(ride);
      expect(run.through, ride.type + ride.parts.join()).toBe(false);
      expect(run.stuck.why).toBe("swamp");
      // Stuck in the outer part, not after crossing half the swamp.
      expect(run.at).toBeLessThan(MUDFEST_SWAMP.x - MUDFEST_SWAMP.halfX * 0.4);
    }
  });

  it("without a snorkel, the deep water drowns the engine of anything but a monster", () => {
    const run = cross({ type: "utv", parts: ["size-40", "tires-paddle"] });
    expect(run.through).toBe(false);
    expect(run.stuck.why).toBe("flood");
    expect(cross({ type: "truck", parts: ["size-66"] }).stuck.why).toBe("flood");
  });

  it("is mud underfoot everywhere in the water, and the deepest pit of all", () => {
    const pit = mudPitAt(MUDFEST_SWAMP.x, MUDFEST_SWAMP.z);
    expect(pit?.swamp).toBe(true);
    expect(pit?.deep).toBe(true);
    expect(pit?.core).toBe(1);
    expect(mudPitAt(MUDFEST_SWAMP.x + MUDFEST_SWAMP.halfX * 1.6, MUDFEST_SWAMP.z)?.swamp).toBeFalsy();
  });
});

// Hank: "The winch at the top of the hill ... 'Attach to car at the bottom
// of the hill.' If you click that button, it'll attach the winch to the car,
// and after that, it'll say 'Winch up,' and it'll pull the car up the hill."
describe("the hill winch from the tower: Drop, Attach, Winch up", () => {
  const atTower = { x: HILL_TOWER.x + 2, z: HILL_TOWER.z };
  const parkedAtBottom = {
    id: "v9",
    type: "truck",
    position: { x: HILL_HOOK_POST.x + 3, y: 0, z: HILL_HOOK_POST.z + 2 },
    heading: 0,
  };
  const fleet = { v1: { id: "v1", type: "atv", position: { ...atTower, y: 0 }, heading: 0 }, v9: parkedAtBottom };

  beforeEach(() => {
    resetHillWinch();
    hillWinch.hookDown = false;
  });

  it("shows the buttons in order at the tower", () => {
    const label = () => hillWinchInteraction(atTower, "foot")?.label;
    expect(label()).toBe(TOWER_LABELS.drop);
    expect(TOWER_LABELS.drop).toContain("Drop to the end");
    pressTower(winchEnd(hillWinchInteraction(atTower, "foot")!.id) as "drop", fleet, "v9", null);
    expect(label()).toBe("🪝 Attach to car at the bottom of the hill");
    const said = pressTower("attach", fleet, "v9", null);
    expect(said).toContain("Winch up");
    expect(label()).toBe("⬆️ Winch up");
    expect(towerStep()).toBe("up");
    // Attached, but not pulling until Winch up.
    expect(isOnHillWinch("v9")).toBe(false);
    expect(pressTower("up", fleet, "v9", null)).toBe(HILL_HINTS.winchUp);
    expect(useHillCarry.getState().id).toBe("v9");
    // While it pulls, no button.
    expect(hillWinchInteraction(atTower, "foot")).toBeNull();
  });

  it("attaches to the ride parked at the bottom, never the one you are sitting in", () => {
    hillWinch.hookDown = true;
    pressTower("attach", fleet, "v1", "v1");
    expect(hillWinch.rideId).toBe("v9");
  });

  it("says so when no car is waiting at the bottom", () => {
    hillWinch.hookDown = true;
    expect(pressTower("attach", { v1: fleet.v1 }, "v1", null)).toBe(HILL_HINTS.noCar);
    expect(hillWinch.rideId).toBeNull();
  });

  it("Winch up drags the car up the hill to the top, wheels on the ground", () => {
    hillWinch.hookDown = true;
    pressTower("attach", fleet, "v9", null);
    pressTower("up", fleet, "v9", null);
    let result = "pulling";
    let worst = 0;
    for (let i = 0; i < 60 * 60 && result === "pulling"; i++) {
      result = stepCarry(1 / 60);
      const c = hillWinch.carry!;
      if (c) worst = Math.max(worst, Math.abs(c.y - heightAt(c.x, c.z)));
    }
    expect(result).toBe("arrived");
    const c = hillWinch.carry!;
    expect(Math.hypot(c.x - HILL_PULL_END.x, c.z - HILL_PULL_END.z)).toBeLessThan(4);
    expect(c.y).toBeGreaterThan(heightAt(HILL_HOOK_POST.x, HILL_HOOK_POST.z) + 12);
    expect(worst).toBeLessThan(0.01);
  });

  it("keeps the old bottom-post hook-up working", () => {
    resetHillWinch();
    const atPost = { x: HILL_HOOK_POST.x, z: HILL_HOOK_POST.z };
    const i = hillWinchInteraction(atPost, "vehicle");
    expect(i?.id).toBe("hill-winch:post");
    expect(winchEnd(i!.id)).toBe("post");
  });
});

// The coordinator: a monster parked on the west bank at (-1028, -730) could
// not move at all, even driving away from the water. Its body had landed flat
// on the ground with no wheel touching, so the wheel rays (which start at the
// body's underside) began on the surface and missed it for good.
describe("a monster parked anywhere on the bank can drive away", () => {
  const monster = tuningFor("monster");
  const ring = Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2;
    return [1.05, 1.2, 1.35].map((reach) => swampPoint(reach, a));
  }).flat();
  ring.push({ x: -1028, z: -730 }, { x: -1032, z: -730 });

  it("is never treated as swamp, or slowed, out on the bank", () => {
    const adventure = createAdventureProgress();
    adventure.fleet = { m: { ...Object.values(adventure.fleet)[0], id: "m", type: "monster", parts: [] } };
    adventure.activeVehicleId = "m";
    for (const p of ring) {
      expect(mudPitAt(p.x, p.z)?.swamp, `${p.x},${p.z}`).toBeFalsy();
      expect(inSwamp(p.x, p.z)).toBe(false);
      expect(surfaceFactorAt(p.x, p.z, adventure)).toBeGreaterThan(0.5);
    }
  });

  it("has no lip or solid thing under a monster's footprint on the bank", () => {
    for (const p of ring) {
      // No step anywhere under it: never steeper than about 17 degrees
      // between points half a meter apart.
      for (let dx = -3; dx <= 3; dx += 0.5)
        for (let dz = -3; dz <= 3; dz += 0.5) {
          const h = heightAt(p.x + dx, p.z + dz);
          expect(Math.abs(heightAt(p.x + dx + 0.5, p.z + dz) - h) / 0.5).toBeLessThan(0.3);
          expect(Math.abs(heightAt(p.x + dx, p.z + dz + 0.5) - h) / 0.5).toBeLessThan(0.3);
        }
      expect(swampSolidsClear(p.x, p.z, 0.4)).toBe(true);
    }
  });

  it("lifts a body lying flat on the ground back onto its springs, then lets it drive", () => {
    const ground = heightAt(-1028, -730);
    const flatOnGround = {
      grounded: 0,
      upDot: 1,
      y: ground + monster.chassis.height / 2,
      vy: 0,
      ground,
      chassisHeight: monster.chassis.height,
      restLength: monster.suspension.restLength,
      wheelRadius: monster.wheelRadius,
      dt: 1 / 60,
    };
    let held = 0,
      lift: number | null = null;
    for (let i = 0; i < 60 && lift === null; i++) {
      const r = bottomedOutLift({ ...flatOnGround, heldFor: held });
      held = r.heldFor;
      lift = r.liftTo;
      if (lift === null) expect(i / 60).toBeLessThan(BOTTOMED_SECONDS + 0.02);
    }
    expect(lift).not.toBeNull();
    // From there the wheel rays reach past the ground, so the springs catch it.
    const rayBottom =
      lift! - monster.chassis.height / 2 - monster.suspension.restLength - monster.wheelRadius;
    expect(rayBottom).toBeLessThan(ground);
    expect(lift! - monster.chassis.height / 2).toBeGreaterThan(ground + 0.2);
  });

  it("leaves a ride alone on its wheels, in the air, or on its side", () => {
    const base = { upDot: 1, y: 3.7, vy: 0, ground: 1.2, chassisHeight: 2.4, restLength: 0.5, wheelRadius: 0.9, heldFor: 1, dt: 1 / 60 };
    expect(bottomedOutLift({ ...base, grounded: 4 }).liftTo).toBeNull();
    expect(bottomedOutLift({ ...base, grounded: 0, y: 6 }).liftTo).toBeNull();
    expect(bottomedOutLift({ ...base, grounded: 0, y: 2.4, vy: -3 }).liftTo).toBeNull();
    expect(bottomedOutLift({ ...base, grounded: 0, y: 2.4, upDot: 0.2 }).liftTo).toBeNull();
  });
});

// QA: "A kid stopping in mud in the king-of-the-mud truck is stuck." A ride
// built for the swamp pulls away from a standstill anywhere at the Mudfest.
describe("swamp rides launch from a standstill in any Mudfest mud", () => {
  type Ride = { type: string; parts: string[] };
  const MONSTER: Ride = { type: "monster", parts: ["tires-mud"] };
  const GIANTS: Ride[] = [
    MONSTER,
    { type: "monster", parts: [] },
    { type: "utv", parts: ["size-40", "lift-9", "tires-paddle", "snorkel"] },
    { type: "truck", parts: ["size-66", "snorkel"] },
  ];
  const BOGGERS: Ride[] = [
    { type: "atv", parts: [] },
    { type: "truck", parts: ["size-44", "lift-6", "tires-mud", "snorkel"] },
  ];
  const DEEP_BOG = { x: -1128, z: -760 };
  const SPOTS = {
    "deep bog": DEEP_BOG,
    "swamp bank": { x: -978, z: -762 },
    "hill foot": { x: -1040, z: -722 },
    "swamp middle": { x: MUDFEST_SWAMP.x, z: MUDFEST_SWAMP.z },
    "swamp edge": swampPoint(0.8, -Math.PI / 2),
  };
  const asRide = (r: Ride) => ({ id: "r", ...r }) as unknown as FleetVehicle;
  const rules = (r: Ride) => ({ passes: swampPasses(r), floods: swampFloods(r) });

  /** Sit still with the gas held for ten seconds; the stuck rule runs every step. */
  function sitStill(ride: Ride, at: { x: number; z: number }): StuckState {
    const swamp = rules(ride);
    let s = createStuck(3500);
    for (let t = 0; t < 10; t += 1 / 60)
      s = stepStuck(s, {
        dt: 1 / 60,
        pit: pitForRide(mudPitAt(at.x, at.z), swamp.passes),
        speed: 0,
        rating: mudRating(asRide(ride)),
        swamp,
      });
    return s;
  }

  it("is real mud at every spot (so this checks the mud rules)", () => {
    expect(mudPitAt(DEEP_BOG.x, DEEP_BOG.z)?.deep).toBe(true);
    expect(mudPitAt(MUDFEST_SWAMP.x, MUDFEST_SWAMP.z)?.swamp).toBe(true);
  });

  it("monsters and giant mud tires never bog down, even stopped dead", () => {
    for (const ride of GIANTS)
      for (const [name, at] of Object.entries(SPOTS))
        expect(sitStill(ride, at).stuck, `${ride.type} ${ride.parts.join()} at ${name}`).toBe(false);
  });

  it("rides a deep bog like a normal pit, not to the axles", () => {
    const pit = mudPitAt(DEEP_BOG.x, DEEP_BOG.z);
    expect(pitForRide(pit, true)?.deep).toBe(false);
    expect(pitForRide(pit, false)?.deep).toBe(true);
    expect(pitForRide(null, true)).toBeNull();
  });

  it("keeps a monster's push up on the bank and in the bogs", () => {
    const adventure = createAdventureProgress();
    adventure.fleet = { m: { ...Object.values(adventure.fleet)[0], id: "m", ...MONSTER } };
    adventure.activeVehicleId = "m";
    for (const [name, at] of Object.entries(SPOTS))
      expect(surfaceFactorAt(at.x, at.z, adventure), name).toBeGreaterThan(0.5);
  });

  it("a stock ATV and a 44 inch bogger still bog in the swamp when they stop", () => {
    for (const ride of BOGGERS) {
      const s = sitStill(ride, SPOTS["swamp edge"]);
      expect(s.stuck, ride.type).toBe(true);
      expect(s.why).toBe("swamp");
    }
    // And a stock ATV still bogs in the deep bog.
    expect(sitStill(BOGGERS[0], DEEP_BOG).stuck).toBe(true);
  });

  it("a monster crosses end to end from every side, from a standstill, with nothing in the way", () => {
    const reach = 1.4;
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const from = swampPoint(reach, a),
        to = swampPoint(reach, a + Math.PI);
      const len = Math.hypot(to.x - from.x, to.z - from.z);
      const swamp = rules(MONSTER);
      let s = createStuck(3500),
        speed = 0;
      for (let d = 0; d <= len; d += 0.5) {
        const x = from.x + ((to.x - from.x) * d) / len,
          z = from.z + ((to.z - from.z) * d) / len;
        // A monster's half width plus a trunk: nothing solid in the lane.
        expect(swampSolidsClear(x, z, 2), `${a} ${x},${z}`).toBe(true);
        // Starts at 0 and crawls along at 3 m/s in the slop.
        for (let i = 0; i < 10; i++)
          s = stepStuck(s, {
            dt: 1 / 60,
            pit: pitForRide(mudPitAt(x, z), swamp.passes),
            speed,
            rating: mudRating(asRide(MONSTER)),
            swamp,
          });
        speed = Math.min(3, speed + 0.2);
        expect(s.stuck, `${a} ${x},${z}`).toBe(false);
      }
    }
  });
});

// QA: wild wolves caught the tester at the hill tower.
describe("no wild animals inside the Mudfest park", () => {
  it("keeps the park (tower, swamp, bogs, gate) behind the animal keep-out", async () => {
    const { insideAnimalKeepOut, outsideAnimalKeepOut } = await import("../lib/armyBase");
    for (const p of [HILL_TOWER, HILL_HOOK_POST, MUDFEST_SWAMP, MUDFEST_BLEACHERS, MUDFEST_CAR_WASH])
      expect(insideAnimalKeepOut(p.x, p.z), `${p.x},${p.z}`).toBe(true);
    const out = outsideAnimalKeepOut(HILL_TOWER.x, HILL_TOWER.z);
    expect(out.moved).toBe(true);
    expect(inMudfest(out.x, out.z)).toBe(false);
  });
});

// QA: winching a flooded ATV out to a cypress, the flood fired again 12 m
// in ("Glug glug!") and it stopped. It floods once per trip in, and a ride
// on the winch never bogs or floods on the way out.
describe("winching a flooded ride out of the swamp", () => {
  const ATV = { type: "atv", parts: [] as string[] };
  const rules = { passes: swampPasses(ATV), floods: swampFloods(ATV) };
  const step = (s: StuckState, x: number, z: number, speed: number, towed = false) =>
    stepStuck(s, { dt: 1 / 60, pit: mudPitAt(x, z), speed, rating: 0.3, swamp: rules, towed });

  it("floods once, gets pulled free, then slides all the way to the bank", () => {
    const start = swampPoint(0.3, Math.PI);
    let s = step(createStuck(300), start.x, start.z, 0);
    expect(s.stuck).toBe(true);
    expect(s.why).toBe("flood");
    expect(s.flooded).toBe(true);
    // The winch pulls hard: free, with a few seconds of grace.
    s = { ...s, stuck: false, graceFor: 4, slide: { x: -1, z: 0 } };
    // Dragged west along the cable at the slide speed, out past the bank.
    // Grace runs out long before the bank, and the winch lets go a few
    // times along the way (the kid lets go of the button).
    let x = start.x;
    const z = start.z;
    let floods = 0;
    for (let t = 0; x > MUDFEST_SWAMP.x - MUDFEST_SWAMP.halfX * 1.3; t += 1 / 60) {
      const before = s.stuck;
      s = step(s, x, z, 3, Math.floor(t) % 5 !== 4);
      if (s.stuck && !before) floods++;
      expect(s.stuck, `${x.toFixed(1)}`).toBe(false);
      x -= 3 / 60;
    }
    expect(floods).toBe(0);
    // Out of the water: the engine dried out and runs again.
    expect(inSwamp(x, z)).toBe(false);
    expect(s.flooded).toBe(false);
  });

  it("keeps a flooded engine dead (flooded) while it is still in the water", () => {
    const at = swampPoint(0.2, 0);
    let s = step(createStuck(300), at.x, at.z, 0);
    s = { ...s, stuck: false };
    for (let i = 0; i < 600; i++) s = step(s, at.x, at.z, 0);
    expect(s.stuck).toBe(false);
    expect(s.flooded).toBe(true);
  });

  it("a ride on the winch never bogs in the swamp, a snorkel ATV included", () => {
    const snork = { type: "atv", parts: ["snorkel"] };
    const r = { passes: swampPasses(snork), floods: swampFloods(snork) };
    const at = swampPoint(0.6, 0);
    let s = createStuck(300);
    for (let i = 0; i < 600; i++)
      s = stepStuck(s, { dt: 1 / 60, pit: mudPitAt(at.x, at.z), speed: 1, rating: 0.3, swamp: r, towed: true });
    expect(s.stuck).toBe(false);
    // Let go of the winch out there and it bogs, like before.
    for (let i = 0; i < 60; i++)
      s = stepStuck(s, { dt: 1 / 60, pit: mudPitAt(at.x, at.z), speed: 1, rating: 0.3, swamp: r });
    expect(s.stuck).toBe(true);
  });
});
