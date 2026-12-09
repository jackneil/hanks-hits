import { describe, it, expect } from "vitest";

import {
  gearControls,
  gearProfile,
  gearTuning,
  HIGH_BONUS_MPH,
  LOW_DROP_MPH,
  LOW_FLOOR_MPH,
  LOW_FORCE_FACTOR,
  MPH_TO_MS,
} from "../lib/gears";
import {
  brakeAmount,
  BRAKE_PULSE_MS,
  BRAKE_PULSE_STRENGTH,
  BRAKE_TAP_MS,
  createBrakePedal,
  NEUTRAL,
  pressBrake,
  reduceKeyboard,
  releaseBrake,
} from "../lib/controls";

/** A stand-in ride: 30 mph top speed, round engine force. */
const tuning = { maxSpeed: 30 * MPH_TO_MS, engineForce: 1000 };

describe("what each gear does", () => {
  it("keeps DRIVE exactly the way the ride came", () => {
    const profile = gearProfile("drive", tuning);
    expect(profile.maxSpeed).toBe(tuning.maxSpeed);
    expect(profile.forceFactor).toBe(1);
    expect(gearTuning("drive", tuning)).toBe(tuning);
  });

  it("gives HIGH thirty more mph", () => {
    const profile = gearProfile("high", tuning);
    expect(profile.maxSpeed / MPH_TO_MS).toBeCloseTo(30 + HIGH_BONUS_MPH, 6);
    expect(profile.forceFactor).toBe(1);
  });

  it("gives LOW fifteen less mph and more pull", () => {
    const profile = gearProfile("low", tuning);
    expect(profile.maxSpeed / MPH_TO_MS).toBeCloseTo(30 - LOW_DROP_MPH, 6);
    expect(profile.forceFactor).toBe(LOW_FORCE_FACTOR);
    expect(gearTuning("low", tuning).engineForce).toBe(
      tuning.engineForce * LOW_FORCE_FACTOR,
    );
  });

  it("never lets LOW drop below a crawl on a slow ride", () => {
    const slow = { maxSpeed: 10 * MPH_TO_MS, engineForce: 500 };
    expect(gearProfile("low", slow).maxSpeed / MPH_TO_MS).toBeCloseTo(
      LOW_FLOOR_MPH,
      6,
    );
  });

  it("sends nothing to the wheels in NEUTRAL", () => {
    const profile = gearProfile("neutral", tuning);
    expect(profile.forceFactor).toBe(0);
    expect(profile.neutral).toBe(true);
    expect(gearTuning("neutral", tuning).engineForce).toBe(0);
  });

  it("turns the gas pedal around in REVERSE", () => {
    expect(gearProfile("reverse", tuning).reverseOnly).toBe(true);
  });
});

describe("how each gear reads the controls", () => {
  const gas = { ...NEUTRAL, throttle: 1 };
  const back = { ...NEUTRAL, throttle: -1 };

  it("leaves DRIVE alone, so W goes and S reverses", () => {
    expect(gearControls("drive", gas)).toBe(gas);
    expect(gearControls("drive", back).throttle).toBe(-1);
  });

  it("throws the gas away in NEUTRAL but keeps the brakes", () => {
    const rolling = gearControls("neutral", { ...gas, brake: 1 });
    expect(rolling.throttle).toBe(0);
    expect(rolling.brake).toBe(1);
  });

  it("drives backward on W in REVERSE", () => {
    expect(gearControls("reverse", gas).throttle).toBe(-1);
  });

  it("brakes on S in REVERSE instead of driving forward", () => {
    const stopping = gearControls("reverse", back);
    expect(stopping.throttle).toBe(0);
    expect(stopping.brake).toBe(1);
  });

  it("still steers the same in every gear", () => {
    const turning = { ...NEUTRAL, throttle: 1, steer: 1 };
    for (const gear of ["high", "low", "neutral", "reverse"] as const) {
      expect(gearControls(gear, turning).steer).toBe(1);
    }
  });
});

describe("the BRAKE button", () => {
  it("brakes all the way while it is held", () => {
    const pedal = createBrakePedal();
    pressBrake(pedal, 1000);
    expect(brakeAmount(pedal, 1000)).toBe(1);
    expect(brakeAmount(pedal, 5000)).toBe(1);
  });

  it("brakes a little for a moment after a quick tap", () => {
    const pedal = createBrakePedal();
    pressBrake(pedal, 1000);
    releaseBrake(pedal, 1000 + BRAKE_TAP_MS - 50);
    const letGo = 1000 + BRAKE_TAP_MS - 50;
    expect(brakeAmount(pedal, letGo)).toBe(BRAKE_PULSE_STRENGTH);
    expect(brakeAmount(pedal, letGo + BRAKE_PULSE_MS - 1)).toBe(
      BRAKE_PULSE_STRENGTH,
    );
    expect(brakeAmount(pedal, letGo + BRAKE_PULSE_MS)).toBe(0);
  });

  it("stops braking the moment a long hold is let go", () => {
    const pedal = createBrakePedal();
    pressBrake(pedal, 1000);
    releaseBrake(pedal, 1000 + BRAKE_TAP_MS + 1);
    expect(brakeAmount(pedal, 1000 + BRAKE_TAP_MS + 1)).toBe(0);
  });
});

describe("the Option key", () => {
  it("brakes on either Option key", () => {
    expect(reduceKeyboard(new Set(["AltLeft"])).brake).toBe(1);
    expect(reduceKeyboard(new Set(["AltRight"])).brake).toBe(1);
  });

  it("still brakes while the gas is down", () => {
    const values = reduceKeyboard(new Set(["KeyW", "AltLeft"]));
    expect(values.throttle).toBe(1);
    expect(values.brake).toBe(1);
  });

  it("leaves the brake off when Option is not down", () => {
    expect(reduceKeyboard(new Set(["KeyW"])).brake).toBe(0);
  });
});

describe("forward-only gears", () => {
  const back = { ...NEUTRAL, throttle: -1 };
  const gas = { ...NEUTRAL, throttle: 1 };
  it.each(["high", "low"] as const)("%s never reverses, S brakes instead", (gear) => {
    expect(gearControls(gear, back).throttle).toBe(0);
    expect(gearControls(gear, back).brake).toBe(1);
    expect(gearControls(gear, gas).throttle).toBe(1);
  });
  it("reverse never goes forward", () => {
    expect(gearControls("reverse", gas).throttle).toBeLessThan(0);
    expect(gearControls("reverse", back).throttle).toBe(0);
  });
});
