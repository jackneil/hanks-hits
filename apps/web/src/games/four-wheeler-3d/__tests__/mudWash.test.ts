import { describe, expect, it, vi } from "vitest";
import {
  DUST_CAP,
  hoseStep,
  HOSE_SECONDS,
  MudLedger,
  mudRate,
  stepMud,
  tireMudLevel,
  type MudConditions,
} from "../lib/mud";
import {
  advanceWash,
  createWashState,
  foamAt,
  inWashBay,
  mudRemaining,
  WASH_BAY,
  WASH_SECONDS,
  WASH_HOLD,
  washedMud,
  washHoldFactor,
  washLive,
  washLook,
  WET_SECONDS,
  resetWash,
  type WashState,
} from "../lib/carWash";

const at = (over: Partial<MudConditions>): MudConditions => ({
  dt: 1,
  speed: 8,
  surface: "mud",
  ...over,
});
/** Drive for `seconds` in 0.2 s steps, like the activities runtime. */
const drive = (mud: number, seconds: number, over: Partial<MudConditions>) => {
  for (let t = 0; t < seconds; t += 0.2) mud = stepMud(mud, at({ ...over, dt: 0.2 }));
  return mud;
};

describe("mud builds up by surface", () => {
  it("cakes on gradually in a mud pit, not all at once", () => {
    const oneSecond = drive(0, 1, { surface: "mud", speed: 6 });
    expect(oneSecond).toBeGreaterThan(0.05);
    expect(oneSecond).toBeLessThan(0.3);
    expect(drive(0, 15, { surface: "mud", speed: 6 })).toBe(1);
  });

  it("piles on faster with speed and much faster with wheelspin", () => {
    const slow = mudRate(at({ speed: 2 })).rate,
      fast = mudRate(at({ speed: 12 })).rate,
      spinning = mudRate(at({ speed: 2, wheelspin: 1 })).rate;
    expect(fast).toBeGreaterThan(slow);
    expect(spinning).toBeGreaterThan(fast);
    // Spinning in place still throws mud; sitting still does not.
    expect(mudRate(at({ speed: 0, wheelspin: 1 })).rate).toBeGreaterThan(0);
    expect(mudRate(at({ speed: 0 })).rate).toBe(0);
  });

  it("mud tires cake on at half speed", () => {
    expect(mudRate(at({ cake: 0.5 })).rate).toBeCloseTo(mudRate(at({})).rate / 2);
  });

  it("a dirt road only leaves a light dust film", () => {
    const dusty = drive(0, 300, { surface: "dirt", speed: 15 });
    expect(dusty).toBeCloseTo(DUST_CAP);
    // Dust never cleans a muddier ride down to the dust level.
    expect(drive(0.8, 30, { surface: "dirt", speed: 15 })).toBe(0.8);
    // A short run is just a hint of dust.
    expect(drive(0, 5, { surface: "dirt", speed: 10 })).toBeLessThan(0.1);
  });

  it("pavement adds nothing and takes nothing on a dry day", () => {
    expect(drive(0.5, 60, { surface: "asphalt", speed: 20 })).toBe(0.5);
    expect(drive(0, 60, { surface: "asphalt", speed: 20 })).toBe(0);
    expect(drive(0, 60, { surface: "grass", speed: 10 })).toBe(0);
  });

  it("rain slowly rinses a ride on the road, and turns grass to muck", () => {
    const rinsed = drive(0.6, 30, { surface: "asphalt", weather: "rainy" });
    expect(rinsed).toBeLessThan(0.6);
    expect(rinsed).toBeGreaterThan(0.3);
    expect(drive(0, 60, { surface: "grass", weather: "rainy" })).toBeGreaterThan(0.1);
  });

  it("a splash through the lake washes mud off, faster when deeper", () => {
    const shallow = drive(1, 5, { surface: "grass", waterDepth: 0.2 }),
      deep = drive(1, 5, { surface: "grass", waterDepth: 1 });
    expect(shallow).toBeLessThan(1);
    expect(deep).toBeLessThan(shallow);
    expect(drive(1, 60, { surface: "water", waterDepth: 0.5 })).toBe(0);
  });

  it("stays inside 0..1 on bad input", () => {
    expect(stepMud(Number.NaN, at({}))).toBeGreaterThanOrEqual(0);
    expect(stepMud(0.5, at({ dt: -1 }))).toBe(0.5);
    expect(stepMud(2, at({}))).toBe(1);
  });

  it("tires get muddy first and fastest", () => {
    expect(tireMudLevel(0.2)).toBeCloseTo(0.5);
    expect(tireMudLevel(0.4)).toBe(1);
    expect(tireMudLevel(0)).toBe(0);
  });
});

describe("the hose rinses gradually", () => {
  it("takes a few seconds, not an instant", () => {
    let mud = 1;
    for (let t = 0; t < 1; t += 1 / 60) mud = hoseStep(mud, 1 / 60);
    expect(mud).toBeGreaterThan(0.7);
    for (let t = 0; t < HOSE_SECONDS; t += 1 / 60) mud = hoseStep(mud, 1 / 60);
    expect(mud).toBe(0);
  });
});

/** Run the wash at 60 fps for `seconds`, in the bay unless told otherwise. */
const run = (
  s: WashState,
  seconds: number,
  opts: { inBay?: boolean; mud?: number } = {},
) => {
  const events: string[] = [];
  let mud = opts.mud ?? 1;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const r = advanceWash(s, {
      dt: 1 / 60,
      inBay: opts.inBay ?? true,
      speed: 0,
      mud,
    });
    s = r.state;
    mud = washedMud(s, mud);
    if (r.event) events.push(r.event);
  }
  return { s, mud, events };
};

describe("car wash cycle", () => {
  it("starts on its own when a ride pulls into the bay", () => {
    const r = advanceWash(createWashState(), {
      dt: 1 / 60,
      inBay: true,
      speed: 2,
      mud: 0.8,
    });
    expect(r.event).toBe("start");
    expect(r.state.phase).toBe("washing");
    expect(r.state.startMud).toBe(0.8);
  });

  it("does not start for a ride blasting straight through", () => {
    const r = advanceWash(createWashState(), {
      dt: 1 / 60,
      inBay: true,
      speed: 15,
      mud: 1,
    });
    expect(r.event).toBeNull();
  });

  it("takes the mud off gradually over about seven seconds", () => {
    expect(mudRemaining(0.5)).toBe(1); // presoak loosens, nothing off yet
    expect(mudRemaining(3)).toBeGreaterThan(0.4);
    expect(mudRemaining(3)).toBeLessThan(1);
    expect(mudRemaining(5)).toBeLessThan(mudRemaining(3));
    expect(mudRemaining(WASH_SECONDS)).toBe(0);
    expect(WASH_SECONDS).toBeGreaterThanOrEqual(6);
    expect(WASH_SECONDS).toBeLessThanOrEqual(8);
    // Never comes back: the mud only goes down through the cycle.
    let last = 1;
    for (let t = 0; t <= WASH_SECONDS; t += 0.1) {
      expect(mudRemaining(t)).toBeLessThanOrEqual(last);
      last = mudRemaining(t);
    }
  });

  it("covers the ride in foam, then rinses it off", () => {
    expect(foamAt(0.5)).toBe(0);
    expect(foamAt(3.5)).toBe(1);
    expect(foamAt(WASH_SECONDS)).toBe(0);
  });

  it("finishes clean, wet and shiny, then dries", () => {
    const { s, mud, events } = run(createWashState(), WASH_SECONDS + 0.2);
    expect(events).toEqual(["start", "done"]);
    expect(mud).toBe(0);
    expect(s.wet).toBeGreaterThan(0.9);
    const dried = run(s, WET_SECONDS + 0.5, { mud: 0 }).s;
    expect(dried.wet).toBe(0);
    expect(dried.phase).toBe("idle");
    // Still sitting in the bay: it does not start over by itself.
    expect(dried.armed).toBe(false);
  });

  it("driving out early stops it with the ride partly clean", () => {
    const mid = run(createWashState(), 3.5);
    expect(mid.mud).toBeGreaterThan(0.05);
    expect(mid.mud).toBeLessThan(1);
    const out = advanceWash(mid.s, { dt: 1 / 60, inBay: false, speed: 4, mud: mid.mud });
    expect(out.event).toBe("left");
    expect(washedMud(out.state, mid.mud)).toBe(mid.mud);
    // The foam slides off fast once out.
    const later = run(out.state, 1.2, { inBay: false, mud: mid.mud });
    expect(later.s.foam).toBe(0);
    expect(later.s.armed).toBe(true);
  });

  it("the Wash button restarts it in the bay, and asks to pull in outside", () => {
    const done = run(createWashState(), WASH_SECONDS + 0.2).s;
    const again = advanceWash(done, {
      dt: 1 / 60,
      inBay: true,
      speed: 0,
      mud: 0.3,
      request: true,
    });
    expect(again.event).toBe("start");
    const outside = advanceWash(createWashState(), {
      dt: 1 / 60,
      inBay: false,
      speed: 0,
      mud: 1,
      request: true,
    });
    expect(outside.event).toBe("need-bay");
  });

  it("shows brushes, jets and the gantry sweep while running", () => {
    const s = run(createWashState(), 3.5).s;
    const look = washLook(s);
    expect(look.running).toBe(true);
    expect(look.brush).toBeGreaterThan(0.5);
    expect(Math.abs(look.sweep)).toBeLessThanOrEqual(1);
    expect(washLook(run(createWashState(), 0.5).s).water).toBe(true);
    expect(washLook(createWashState()).running).toBe(false);
  });

  it("holds the ride to a crawl in the bay only while washing", () => {
    resetWash();
    expect(washHoldFactor(WASH_BAY.x, WASH_BAY.z)).toBe(1);
    washLive.state = run(createWashState(), 2).s;
    expect(washHoldFactor(WASH_BAY.x, WASH_BAY.z)).toBe(WASH_HOLD);
    expect(washHoldFactor(WASH_BAY.x + 50, WASH_BAY.z)).toBe(1);
    resetWash();
    expect(inWashBay(WASH_BAY.x, WASH_BAY.z + 4)).toBe(true);
    expect(inWashBay(WASH_BAY.x + 4, WASH_BAY.z)).toBe(false);
  });
});

describe("mud saving is batched", () => {
  it("keeps live mud out of the store until a save", () => {
    const ledger = new MudLedger();
    const save = vi.fn(() => ledger.clear());
    ledger.setFlusher(save);
    // A clean ride on pavement never asks for a save.
    ledger.set("truck", 0, 0);
    expect(ledger.size).toBe(0);
    // Sixty frames of tiny gains still add up, but nothing is written.
    let mud = 0;
    for (let i = 0; i < 60; i++) {
      mud = ledger.get("truck") ?? 0;
      ledger.set("truck", mud + 0.0005, 0);
    }
    expect(ledger.get("truck")).toBeCloseTo(0.03);
    expect(save).not.toHaveBeenCalled();
    ledger.flushNow();
    expect(save).toHaveBeenCalledTimes(1);
    expect(ledger.size).toBe(0);
  });

  it("a whole wash at 60 fps is saved once, at the end", () => {
    const ledger = new MudLedger();
    const save = vi.fn();
    ledger.setFlusher(save);
    let s = createWashState();
    for (let t = 0; t < WASH_SECONDS + 1; t += 1 / 60) {
      const live = ledger.get("truck") ?? 1;
      const r = advanceWash(s, { dt: 1 / 60, inBay: true, speed: 0, mud: live });
      s = r.state;
      if (s.phase === "washing") ledger.set("truck", washedMud(s, live), 1);
      if (r.event === "done") ledger.flushNow();
    }
    expect(save).toHaveBeenCalledTimes(1);
    expect(ledger.get("truck")).toBe(0);
  });
});
