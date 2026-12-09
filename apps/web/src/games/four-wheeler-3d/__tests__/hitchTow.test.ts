import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  advanceTrailer,
  couplerPoint,
  hitchPointFor,
  hitchPosition,
  HITCH_REACH,
  toggleHitch,
  trailerBehind,
  withLiveRide,
  canCarry,
  loadOrUnload,
  isHitchEcho,
  unhitchForMode,
} from "../lib/activities";
import * as catalog from "../lib/catalog";
import { MILITARY } from "../lib/armyCatalog";
import { trailerInteraction } from "../lib/interactions";
import {
  GOOSENECK_SWING,
  gooseneckMount,
  gooseneckPoint,
  hasGooseneck,
  isGooseneckTrailer,
  isHeavyTow,
} from "../lib/gooseneck";
import {
  clampSpike,
  lyingOnGround,
  RIGHTING_SECONDS,
  rightingStep,
  SPIKE_SPIN,
} from "../lib/driving";
import { tuningFor } from "../lib/vehicles";
import type { AdventureProgress, FleetVehicle } from "../lib/adventureTypes";

const ride = (id: string, type: string, x: number, z: number, heading = 0, extra: Partial<FleetVehicle> = {}): FleetVehicle => ({
  id,
  type,
  position: { x, y: 0, z },
  heading,
  paint: "#fff",
  speedUpgrade: 0,
  mud: 0,
  cargo: [],
  hitch: null,
  parked: true,
  purchasePrice: 0,
  capacity: 1,
  cornLoad: 0,
  parts: [],
  logLoad: 0,
  rackChainsaw: false,
  damage: 0,
  wear: 0,
  hours: 0,
  grainLoad: 0,
  grainType: null,
  ...extra,
});
const world = (rides: FleetVehicle[], active: string) =>
  ({
    fleet: Object.fromEntries(rides.map((v) => [v.id, v])),
    activeVehicleId: active,
    activities: { plowVehicleId: null },
  }) as unknown as AdventureProgress;

/** A car backed up so the right ball sits 1 m short of the trailer's coupler. */
function backedUpTo(carType: string, trailer: FleetVehicle) {
  const probe = ride("car", carType, 0, 0, 0);
  const ball = hitchPointFor(probe, trailer);
  const coupler = couplerPoint(trailer);
  return { x: coupler.x - ball.x, y: 0, z: coupler.z - ball.z + 1, heading: 0 };
}

const TRAILERS = ["trailer", "megatrailer", "boattrailer", "fifthwheel", "toyhauler"];
const CARS = ["muscle", "truck", "atv"];
const canTow = (car: string, tt: string) => !isGooseneckTrailer(tt) || hasGooseneck(car);

describe("Hank: I can't attach to the trailers with any cars", () => {
  for (const tt of TRAILERS)
    for (const car of CARS.filter((c) => canTow(c, tt)))
      it(`${car} backs up to a ${tt}: the prompt shows and T hitches it`, () => {
        const trailer = ride("tw", tt, 0, -30);
        const live = backedUpTo(car, trailer);
        // The saved spot is where the drive started, 40 m away: it only
        // updates every few seconds while moving, never once you stop.
        const a = world([ride("car", car, live.x, live.z + 40, 0, { parked: false }), trailer], "car");
        expect(trailerInteraction(a, "vehicle")).toBeNull(); // the bug: judged from the stale spot
        const now = withLiveRide(a, live);
        expect(trailerInteraction(now, "vehicle")?.label).toBe("Hitch to trailer");
        const hitched = toggleHitch(now, "car");
        expect(hitched.adventure.fleet.car.hitch).toBe("tw");
        // Hitched right where it is: the coupler lands on the ball.
        const placed = hitched.adventure.fleet.tw;
        const ball = hitchPointFor(hitched.adventure.fleet.car, placed);
        const coupler = couplerPoint(placed);
        expect(Math.hypot(ball.x - coupler.x, ball.z - coupler.z)).toBeLessThan(1e-6);
        // And it tows: drive 5 m forward and the trailer follows.
        const moved = { ...hitched.adventure.fleet.car, position: { x: live.x, y: 0, z: live.z + 5 } };
        let t = placed;
        for (let i = 0; i < 30; i += 1) t = advanceTrailer(moved, t, 1 / 30);
        expect(t.position.z - placed.position.z).toBeCloseTo(5, 1);
      });

  for (const tool of ["cultivator", "seeder", "graintrailer"])
    it(`a tractor backs up to a ${tool} and hitches it`, () => {
      const imp = ride("tw", tool, 0, -30);
      const live = backedUpTo("tractor", imp);
      const a = withLiveRide(world([ride("car", "tractor", 0, 60, 0, { parked: false }), imp], "car"), live);
      expect(trailerInteraction(a, "vehicle")?.label).toBe("Hitch to trailer");
      expect(toggleHitch(a, "car").adventure.fleet.car.hitch).toBe("tw");
    });

  it("a tractor beside a snow plow is offered the plow (no silent button)", () => {
    const a = withLiveRide(
      world([ride("car", "tractor", 0, 60, 0, { parked: false }), ride("p", "plow", 0, 3), ride("t", "trailer", 0, -12)], "car"),
      { x: 0, y: 0, z: 0, heading: 0 },
    );
    expect(trailerInteraction(a, "vehicle")?.label).toBe("Attach snow plow");
    expect(toggleHitch(a, "car").adventure.activities.plowVehicleId).toBe("car");
  });

  it("a nearer trailer wins over a plow farther away", () => {
    const trailer = ride("t", "trailer", 0, -30);
    const live = backedUpTo("truck", trailer);
    const a = withLiveRide(
      world([ride("car", "truck", 0, 99, 0, { parked: false }), trailer, ride("p", "plow", live.x + 10, live.z)], "car"),
      live,
    );
    expect(toggleHitch(a, "car").adventure.fleet.car.hitch).toBe("t");
  });

  it("the game hitches from the live spot (Activities + AdventureRuntime pass it)", () => {
    const dir = join(__dirname, "..", "components");
    expect(readFileSync(join(dir, "Activities.tsx"), "utf8")).toMatch(/toggleHitch\(\s*withLiveRide\(/);
    expect(readFileSync(join(dir, "AdventureRuntime.tsx"), "utf8")).toMatch(/trailerInteraction\(\s*withLiveRide\(/);
  });

  it("measures reach ball to coupler, 44 feet", () => {
    const trailer = ride("t", "trailer", 0, -30);
    const live = backedUpTo("truck", trailer);
    const far = withLiveRide(world([ride("car", "truck", 0, 0), trailer], "car"), { ...live, z: live.z + HITCH_REACH + 0.5 });
    expect(trailerInteraction(far, "vehicle")).toBeNull();
  });
});

describe("Hank: a gooseneck on the trucks (F-250, Cybertruck) only", () => {
  const others = ["atv", "utv", "lambo", "semi", "firetruck", "monster", "racecar", "muscle", "tractor", "rv", "tesla", "teslas", "teslax", "teslay", "kingofsea", "classa", "classb", "moto", "bmx"];

  it("only the pickups have a gooseneck ball", () => {
    for (const t of ["truck", "cybertruck"]) expect(hasGooseneck(t)).toBe(true);
    for (const t of others) {
      expect(hasGooseneck(t)).toBe(false);
      expect(gooseneckMount(t)).toBeNull();
    }
  });

  it("the ball sits in the bed, just ahead of the rear axle", () => {
    for (const t of ["truck", "cybertruck"]) {
      const tuning = tuningFor(t);
      const rearAxle = Math.min(...tuning.wheelPositions.map((w) => w[2]));
      const m = gooseneckMount(t)!;
      expect(m.z).toBeGreaterThanOrEqual(rearAxle);
      expect(m.z).toBeLessThan(rearAxle + 0.5);
      expect(m.z).toBeGreaterThan(-tuning.chassis.length / 2 + 0.5);
    }
  });

  it("fifth-wheels and the toy hauler couple to the gooseneck; bumper-pulls keep the bumper ball", () => {
    const truck = ride("car", "truck", 0, 0);
    for (const t of ["fifthwheel", "toyhauler"]) {
      expect(isGooseneckTrailer(t)).toBe(true);
      expect(hitchPointFor(truck, ride("t", t, 0, -8))).toEqual(gooseneckPoint(truck));
    }
    for (const t of ["trailer", "boattrailer", "megatrailer", "teardrop", "camper"]) {
      expect(isGooseneckTrailer(t)).toBe(false);
      expect(hitchPointFor(truck, ride("t", t, 0, -8))).toEqual(hitchPosition(truck));
    }
  });

  for (const tt of ["fifthwheel", "toyhauler"])
    for (const car of ["truck", "cybertruck"])
      it(`a ${car} hitches a ${tt} by the gooseneck, range measured from the ball`, () => {
        const fw = ride("tw", tt, 0, -30);
        const a = withLiveRide(world([ride("car", car, 0, 0), fw], "car"), backedUpTo(car, fw));
        expect(trailerInteraction(a, "vehicle")?.label).toBe("Hitch to trailer");
        const hitched = toggleHitch(a, "car").adventure;
        expect(hitched.fleet.car.hitch).toBe("tw");
        const pin = couplerPoint(hitched.fleet.tw);
        const ball = gooseneckPoint(hitched.fleet.car);
        expect(Math.hypot(pin.x - ball.x, pin.z - ball.z)).toBeLessThan(1e-6);
        // In the bed, well ahead of the bumper ball.
        expect(pin.z).toBeGreaterThan(hitchPosition(hitched.fleet.car).z + 1);
      });

  for (const car of ["teslas", "atv", "utv", "muscle", "kingofsea"])
    it(`a ${car} is kindly refused a fifth-wheel and never hitches it, but pulls a bumper trailer`, () => {
      const fw = ride("tw", "fifthwheel", 0, -30);
      const at = backedUpTo(car, fw);
      const a = withLiveRide(world([ride("car", car, 0, 0), fw], "car"), at);
      expect(trailerInteraction(a, "vehicle")?.label).toMatch(/needs a pickup/);
      const tried = toggleHitch(a, "car");
      expect(tried.adventure.fleet.car.hitch).toBeNull();
      expect(tried.message).toMatch(/needs a pickup truck with a gooseneck hitch/);
      const bumper = ride("tb", "trailer", 0, -30);
      const b = withLiveRide(world([ride("car", car, 0, 0), bumper], "car"), backedUpTo(car, bumper));
      expect(toggleHitch(b, "car").adventure.fleet.car.hitch).toBe("tb");
    });

  it("a fifth-wheel never swings into the cab", () => {
    const truck = ride("car", "truck", 0, 0, 0);
    let fw = trailerBehind(truck, ride("tw", "fifthwheel", 0, -8), 0);
    for (let i = 0; i < 120; i += 1) fw = advanceTrailer({ ...truck, heading: (i + 1) * 0.05 }, fw, 1 / 30);
    const car = (120 * 0.05) % (2 * Math.PI);
    const off = Math.atan2(Math.sin(fw.heading - car), Math.cos(fw.heading - car));
    expect(Math.abs(off)).toBeLessThanOrEqual(GOOSENECK_SWING + 1e-9);
  });

  it("a light ride feels the huge mega trailer; trucks do not", () => {
    expect(isHeavyTow("atv", "megatrailer")).toBe(true);
    expect(isHeavyTow("truck", "megatrailer")).toBe(false);
    expect(isHeavyTow("atv", "trailer")).toBe(false);
    const mt = ride("tw", "megatrailer", 0, -30);
    const a = withLiveRide(world([ride("car", "atv", 0, 0), mt], "car"), backedUpTo("atv", mt));
    expect(toggleHitch(a, "car").message).toMatch(/heavy load/);
  });
});

describe("Hank: bumps flipped me and shot me across the map", () => {
  const base = { heldFor: 0, dt: 1 / 60, upDot: 0.1, speed: 0.2, wheels: 0, onGround: true };
  const run = (input: Partial<typeof base>, seconds: number) => {
    let held = 0;
    let righted = false;
    for (let t = 0; t < seconds; t += base.dt) {
      const s = rightingStep({ ...base, ...input, heldFor: held });
      held = s.heldFor;
      righted ||= s.right;
    }
    return righted;
  };
  it("rights a ride lying on its side or roof, stopped, for 1.5 s", () => {
    expect(run({}, RIGHTING_SECONDS + 0.1)).toBe(true);
    expect(run({ upDot: -1 }, RIGHTING_SECONDS + 0.1)).toBe(true);
    expect(run({}, RIGHTING_SECONDS - 0.1)).toBe(false);
  });
  it("never rights on a bump, a hop, a hard lean, a jump or a tumble still moving", () => {
    expect(run({ upDot: 0.5, wheels: 1 }, 5)).toBe(false); // hard lean on two wheels
    expect(run({ upDot: 0.9, wheels: 0 }, 5)).toBe(false); // a hop / airborne upright
    expect(run({ onGround: false }, 5)).toBe(false); // flipping through the air off a jump
    expect(run({ speed: 6 }, 5)).toBe(false); // still rolling over
    expect(run({ wheels: 2 }, 5)).toBe(false); // landed on its wheels
  });
  it("a brief bump resets the timer", () => {
    let held = 0;
    for (let i = 0; i < 80; i += 1) held = rightingStep({ ...base, heldFor: held }).heldFor;
    held = rightingStep({ ...base, heldFor: held, wheels: 3, upDot: 0.95 }).heldFor;
    expect(held).toBe(0);
  });
  it("lying on the ground means the chassis centre is within its size of the ground", () => {
    const chassis = { width: 2.2, height: 1.4 };
    expect(lyingOnGround(1.1, 0, chassis)).toBe(true);
    expect(lyingOnGround(5, 0, chassis)).toBe(false);
  });
  it("righting with a trailer hitched puts the trailer straight behind the hitch", () => {
    const truck = ride("car", "truck", 3, 4, 1.2);
    for (const tt of ["trailer", "fifthwheel"]) {
      // Wherever the trailer was left, it snaps behind the ball, lined up.
      const t = trailerBehind(truck, ride("tw", tt, 40, -9, -2), truck.heading);
      expect(t.heading).toBe(truck.heading);
      const ball = hitchPointFor(truck, t);
      const coupler = couplerPoint(t);
      expect(Math.hypot(ball.x - coupler.x, ball.z - coupler.z)).toBeLessThan(1e-6);
    }
  });
  it("the spike guard throws away a one-step launch and caps a spin", () => {
    const prev = { x: 10, y: 0, z: 0 };
    const fix = clampSpike(prev, { x: 10, y: 40, z: 0 }, { x: 0, y: 30, z: 0 });
    expect(fix.lin).toEqual(prev);
    expect(Math.hypot(fix.ang!.x, fix.ang!.y, fix.ang!.z)).toBeCloseTo(SPIKE_SPIN);
    const calm = clampSpike(prev, { x: 12, y: 1, z: 0 }, { x: 0, y: 1, z: 0 });
    expect(calm).toEqual({ lin: null, ang: null });
  });
});

describe("Hank: every single car should have a hitch", () => {
  // Every land ride the catalog knows (read straight from its lists).
  const all = new Set<string>();
  for (const value of Object.values(catalog))
    if (Array.isArray(value))
      for (const e of value) {
        const id = Array.isArray(e) ? e[0] : typeof e === "string" ? e : (e as { key?: string; id?: string })?.key ?? (e as { id?: string })?.id;
        if (typeof id === "string") all.add(id);
      }
  // ...plus every army ride that drives on the ground (Humvee, trucks, tanks).
  const army = MILITARY.filter((x) => x.cls === "wheeled" || x.cls === "tracked").map((x) => x.type);
  const land = [...[...all].filter((t) => catalog.isLandVehicle(t)), ...army];

  it("finds the land rides, Teslas and King of the Sea included", () => {
    for (const t of ["kingofsea", "tesla", "teslas", "teslax", "teslay", "cybertruck", "truck", "atv", "utv", "army-humvee", "army-mrap", "army-truck", "army-tank"]) expect(land).toContain(t);
    for (const t of ["army-fighterjet", "army-patrolboat", "army-aaturret"]) expect(land).not.toContain(t);
  });

  for (const car of land)
    it(`${car} has a bumper hitch and pulls a utility trailer`, () => {
      const trailer = ride("tb", "trailer", 0, -30);
      const a = withLiveRide(world([ride("car", car, 0, 0), trailer], "car"), backedUpTo(car, trailer));
      expect(trailerInteraction(a, "vehicle")?.label).toBe("Hitch to trailer");
      const hitched = toggleHitch(a, "car");
      expect(hitched.adventure.fleet.car.hitch).toBe("tb");
      expect(hitched.message).not.toMatch(/detached/);
    });

  it("King of the Sea stays hitched while it drives", () => {
    const trailer = ride("tb", "trailer", 0, -30);
    const live = backedUpTo("kingofsea", trailer);
    const hitched = toggleHitch(withLiveRide(world([ride("car", "kingofsea", 0, 0), trailer], "car"), live), "car").adventure;
    let t = hitched.fleet.tb;
    for (let i = 0; i < 90; i += 1) {
      const car = { ...hitched.fleet.car, heading: i * 0.01, position: { x: live.x + i * 0.05, y: 0, z: live.z + i * 0.3 } };
      t = advanceTrailer(car, t, 1 / 30);
    }
    expect(hitched.fleet.car.hitch).toBe("tb");
    expect(t.position.z).toBeGreaterThan(hitched.fleet.tb.position.z + 20);
  });

  it("a double tap right after hitching is ignored (no instant 'Trailer detached')", () => {
    expect(isHitchEcho(true, 0)).toBe(true);
    expect(isHitchEcho(true, 400)).toBe(true);
    expect(isHitchEcho(true, 1500)).toBe(false); // a real unhitch later works
    expect(isHitchEcho(false, 100)).toBe(false); // hitching is never blocked
  });

  it("the game checks for the echo before toggling", () => {
    const src = readFileSync(join(__dirname, "..", "components", "Activities.tsx"), "utf8");
    expect(src).toMatch(/name === "hitch" && !isHitchEcho\(/);
  });

  it("taking off or turning into a boat unhitches with a kind hint; driving never does", () => {
    const king = ride("car", "kingofsea", 0, 0, 0, { hitch: "tb" });
    expect(unhitchForMode(king, "aircraft")).toMatchObject({ vehicle: { hitch: null }, hint: expect.stringMatching(/so you can fly/) });
    expect(unhitchForMode(king, "boat")?.vehicle.hitch).toBeNull();
    expect(unhitchForMode(king, "vehicle")).toBeNull();
    expect(unhitchForMode({ ...king, hitch: null }, "aircraft")).toBeNull();
    for (const f of ["SeaCar.tsx", "RoadsterFlight.tsx"])
      expect(readFileSync(join(__dirname, "..", "components", f), "utf8")).toMatch(/unhitchForMode\(v, to\)/);
  });
});

describe("Hank: every single car can get on any of the trailers (especially the army cars)", () => {
  const all = new Set<string>();
  for (const value of Object.values(catalog))
    if (Array.isArray(value))
      for (const e of value) {
        const id = Array.isArray(e) ? e[0] : typeof e === "string" ? e : (e as { key?: string; id?: string })?.key ?? (e as { id?: string })?.id;
        if (typeof id === "string") all.add(id);
      }
  const army = MILITARY.filter((x) => x.cls === "wheeled" || x.cls === "tracked").map((x) => x.type);
  const land = [...[...all].filter((t) => catalog.isLandVehicle(t)), ...army];
  // Every trailer that carries rides, at the size the stores sell it.
  const carriers: [string, number][] = [["trailer", 4], ["trailer", 1], ["megatrailer", 12], ["boattrailer", 1]];

  for (const [tt, capacity] of carriers)
    it(`every land ride (army too) loads onto a ${tt} (capacity ${capacity})`, () => {
      const refused: string[] = [];
      for (const car of land) {
        expect(canCarry(tt, car)).toBe(true);
        const trailer = ride("tl", tt, 0, -4, 0, { capacity, cargo: [] });
        const a = world([ride("car", car, 3, -4, 0, { parked: false }), trailer], "car");
        const r = loadOrUnload(a, { x: 3, y: 0, z: -4 }, "car");
        if (!r.adventure.fleet.tl.cargo.includes("car")) refused.push(`${car}: ${r.message}`);
        else expect(r.exitVehicle).toBe(true);
      }
      expect(refused).toEqual([]);
    });

  it("boats still go on the boat trailer only", () => {
    expect(canCarry("boattrailer", "boat")).toBe(true);
    expect(canCarry("megatrailer", "boat")).toBe(false);
  });

  it("the Humvee hitches by its bumper, a real length behind its middle", () => {
    const hv = ride("car", "army-humvee", 0, 0, 0);
    expect(hitchPosition(hv).z).toBeCloseTo(-(4.9 / 2 + 0.45));
    const trailer = ride("tb", "trailer", 0, -30);
    const a = withLiveRide(world([hv, trailer], "car"), backedUpTo("army-humvee", trailer));
    expect(trailerInteraction(a, "vehicle")?.label).toBe("Hitch to trailer");
    expect(toggleHitch(a, "car").adventure.fleet.car.hitch).toBe("tb");
  });

  it("army rides never get a gooseneck (not pickups)", () => {
    for (const t of army) expect(hasGooseneck(t)).toBe(false);
  });
});
