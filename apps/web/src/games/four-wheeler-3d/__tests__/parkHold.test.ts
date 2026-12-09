import { describe, expect, it } from "vitest";
import { PARK_MIN_UP, PARK_SPEED, parkHold, parkPinStep } from "../lib/driving";
import { LOOP, PARK_GROUND } from "../lib/stuntPark";
import { inLoop } from "../lib/stuntScore";

// QA: a stopped truck on a slope crept away downhill with nobody pressing gas.
describe("automatic Park", () => {
  const stopped = { throttle: 0, speed: 0.2, neutral: false, towed: false, sliding: false };
  it("holds a stopped ride still when nobody presses gas or reverse", () => {
    expect(parkHold(stopped)).toBe(true);
    expect(parkHold({ ...stopped, speed: -0.6 })).toBe(true);
  });
  it("lets go for gas, reverse, NEUTRAL, a winch or tow, and the slick hill", () => {
    expect(parkHold({ ...stopped, throttle: 1 })).toBe(false);
    expect(parkHold({ ...stopped, throttle: -1 })).toBe(false);
    expect(parkHold({ ...stopped, neutral: true })).toBe(false);
    expect(parkHold({ ...stopped, towed: true })).toBe(false);
    expect(parkHold({ ...stopped, sliding: true })).toBe(false);
  });
  it("never brakes a ride that is still rolling along (coasting stays coasting)", () => {
    expect(parkHold({ ...stopped, speed: PARK_SPEED + 0.5 })).toBe(false);
    expect(parkHold({ ...stopped, speed: -(PARK_SPEED + 0.5) })).toBe(false);
  });
  it("never pins a ride tipped up a steep wall or upside down (Stunt Park soft lock)", () => {
    expect(parkHold({ ...stopped, upDot: 1 })).toBe(true);
    expect(parkHold({ ...stopped, upDot: 0.85 })).toBe(true); // a steep hill: still Park
    expect(parkHold({ ...stopped, upDot: PARK_MIN_UP - 0.01 })).toBe(false);
    expect(parkHold({ ...stopped, upDot: 0 })).toBe(false); // sideways on a half-pipe wall
    expect(parkHold({ ...stopped, upDot: -1 })).toBe(false); // upside down at the loop top
  });
  it("never holds on the loop, where the grip assist rules", () => {
    const top = { x: LOOP.x, y: PARK_GROUND + 2 * LOOP.radius, z: LOOP.z };
    expect(inLoop(top.x, top.y, top.z)).toBe(true);
    expect(parkHold({ ...stopped, stuntAssist: inLoop(top.x, top.y, top.z) })).toBe(false);
    expect(inLoop(LOOP.x + 200, 0, LOOP.z)).toBe(false);
  });
  it("pinned, then gas: Park and the pin let go in the same step", () => {
    const pin = { on: false, x: 0, z: 0 };
    const stepAt = (throttle: number, speed: number, at: { x: number; z: number }) =>
      parkPinStep(pin, parkHold({ ...stopped, throttle, speed }), speed, 4, at);
    // Stopped on a slope: pinned where it stopped.
    expect(stepAt(0, 0, { x: 5, z: 7 })).toBe(true);
    expect(stepAt(0, 0.01, { x: 5.01, z: 7 })).toBe(true);
    expect(pin).toEqual({ on: true, x: 5, z: 7 });
    // The very first step with gas (or reverse) from a standstill: released.
    expect(stepAt(1, 0, { x: 5, z: 7 })).toBe(false);
    expect(pin.on).toBe(false);
    expect(stepAt(0, 0, { x: 5, z: 7 })).toBe(true);
    expect(stepAt(-1, 0, { x: 5, z: 7 })).toBe(false);
    // Rolling away after letting go: no pin until it is nearly stopped again.
    expect(stepAt(0, 0.5, { x: 6, z: 7 })).toBe(false);
    expect(stepAt(0, 0.1, { x: 9, z: 7 })).toBe(true);
    expect(pin).toEqual({ on: true, x: 9, z: 7 });
  });
  it("never pins with fewer than 3 wheels down", () => {
    const pin = { on: false, x: 0, z: 0 };
    expect(parkPinStep(pin, true, 0, 2, { x: 0, z: 0 })).toBe(false);
  });
});
