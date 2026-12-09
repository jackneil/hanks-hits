/**
 * Hank: "The Tesla Roadster will not climb up in the air and stay. Like the
 * Tesla Roadster, King of the Sea."
 *
 * Root causes (found in the browser altitude log):
 *   - King of the Sea had no flight tune and fell back to the BOAT tune, so it
 *     needed boat speed to lift and never left the ground (y stayed 2.55).
 *   - A Climb tapped during the Roadster's own takeoff rise was reset to level.
 *   - Level only zeroed the vertical speed: nothing pulled it back to height.
 * Now one tap latches Climb or Descend, and Level is an altitude hold.
 */
import { describe, expect, it } from "vitest";
import { createTransportState, stepTransport, transportTuning, type TransportState } from "../lib/transport";
import type { ControlValues } from "../lib/controls";
import { commandFor, FLIGHT_CEILING, verticalTarget } from "../lib/flightHold";

const DT = 1 / 60;
const flat = () => 0;
const input = (throttle: number): ControlValues =>
  ({ throttle, steer: 0, brake: 0, handbrake: false, jump: false, horn: false, reset: false, camera: false, interact: false, nos: false }) as ControlValues;

function fly(s: TransportState, type: string, secs: number, throttle = 0, each?: (s: TransportState) => void) {
  for (let i = 0; i < Math.round(secs / DT); i++) {
    stepTransport(s, type, input(throttle), DT, flat, 0, false, () => 0.5);
    each?.(s);
  }
}

function airborne(type: string) {
  const s = createTransportState(0, transportTuning(type).deckHeight + 10, 0, 0);
  s.autoTakeoff = false;
  return s;
}

describe("Climb, then Level holds the height", () => {
  for (const type of ["tesla", "kingofsea"])
    for (const throttle of [0, 1])
      it(`${type}: Climb for 5 s gains 20 m+, then Level holds ±0.5 m for 30 s at ${throttle ? "full speed" : "no throttle (hover)"}`, () => {
        const s = airborne(type);
        const start = s.y;
        s.climb = 1; // one tap: it keeps climbing by itself
        fly(s, type, 5, throttle);
        expect(s.y - start).toBeGreaterThanOrEqual(20);
        s.climb = 0; // Level
        fly(s, type, 1.5, throttle);
        const held = s.y;
        let lo = held,
          hi = held;
        fly(s, type, 30, throttle, (x) => {
          lo = Math.min(lo, x.y);
          hi = Math.max(hi, x.y);
        });
        expect(held - lo).toBeLessThanOrEqual(0.5);
        expect(hi - held).toBeLessThanOrEqual(0.5);
        if (throttle) expect(s.speed).toBeGreaterThan(transportTuning(type).maxSpeed * 0.9);
      });

  it("King of the Sea flies on the Roadster's thrusters, not a boat tune", () => {
    expect(transportTuning("kingofsea")).toBe(transportTuning("tesla"));
    expect(transportTuning("kingofsea").helicopter).toBe(true);
  });

  it("a Level tap mid-climb stops close to where it was, not after bobbing", () => {
    const s = airborne("tesla");
    s.climb = 1;
    fly(s, "tesla", 3);
    const at = s.y;
    s.climb = 0;
    let peak = at;
    fly(s, "tesla", 10, 0, (x) => (peak = Math.max(peak, x.y)));
    expect(peak - at).toBeLessThan(4);
    expect(Math.abs(s.y - peak)).toBeLessThan(0.5);
  });
});

describe("Descend latches, and the ceiling levels off", () => {
  it("Descend keeps going down by itself until Level", () => {
    const s = airborne("tesla");
    s.climb = 1;
    fly(s, "tesla", 5);
    const top = s.y;
    s.climb = -1;
    fly(s, "tesla", 3);
    expect(top - s.y).toBeGreaterThan(15);
    s.climb = 0;
    fly(s, "tesla", 1.5);
    const held = s.y;
    fly(s, "tesla", 10);
    expect(Math.abs(s.y - held)).toBeLessThan(0.5);
  });

  it("at the ceiling it stops climbing and holds there (and says so)", () => {
    const s = airborne("kingofsea");
    s.y = FLIGHT_CEILING - 20;
    s.climb = 1;
    let topped = false;
    fly(s, "kingofsea", 8, 0, (x) => {
      if (x.topped) topped = true;
    });
    expect(topped).toBe(true);
    expect(s.climb).toBe(0);
    expect(s.y).toBeGreaterThan(FLIGHT_CEILING - 0.5);
    expect(s.y).toBeLessThanOrEqual(FLIGHT_CEILING);
  });

  it("planes latch and hold too, while flying fast enough", () => {
    const s = airborne("plane");
    s.speed = transportTuning("plane").maxSpeed;
    s.climb = 1;
    fly(s, "plane", 3, 1);
    s.climb = 0;
    fly(s, "plane", 3, 1); // a faster climb takes a moment longer to settle
    const held = s.y;
    fly(s, "plane", 20, 1);
    expect(Math.abs(s.y - held)).toBeLessThan(0.5);
  });
});

describe("the latch maths", () => {
  it("climb/descend aim at the rate; level aims back at the held height", () => {
    expect(verticalTarget({ lift: 1, rate: 8, y: 50, verticalSpeed: 0, holdY: 40, floor: 0 })).toEqual({ desired: 8, holdY: null });
    const held = verticalTarget({ lift: 0, rate: 8, y: 50, verticalSpeed: 6, holdY: null, floor: 0 });
    expect(held.holdY).toBe(52); // where it coasts to a stop
    expect(held.desired).toBeGreaterThan(0);
    expect(verticalTarget({ lift: 0, rate: 8, y: 5, verticalSpeed: 0, holdY: 2, floor: 4 }).holdY).toBe(4);
    expect(commandFor(1)).toBe("climb");
    expect(commandFor(0)).toBe("level");
    expect(commandFor(-1)).toBe("descend");
  });
});
