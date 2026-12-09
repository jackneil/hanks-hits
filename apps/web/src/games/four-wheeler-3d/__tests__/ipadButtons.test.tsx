import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import {
  createLatch,
  NEUTRAL_TOUCH,
  pressUiOneShot,
  takeOneShot,
  uiOneShots,
} from "../lib/controls";
import { useTouchScreen } from "../hooks/useTouchScreen";

// An iPad with a keyboard case has no Escape or function keys, so every key
// action needs an on-screen button. These tests pin the two pieces of that.

describe("HUD one-shot buttons (FLIP for the R key)", () => {
  afterEach(() => uiOneShots.clear());

  it("a button press is read once, then used up", () => {
    const latch = createLatch();
    const touch = { ...NEUTRAL_TOUCH };
    pressUiOneShot("reset");
    expect(takeOneShot(latch, touch, "reset")).toBe(true);
    expect(takeOneShot(latch, touch, "reset")).toBe(false);
  });

  it("a press for one action never fires another", () => {
    const latch = createLatch();
    const touch = { ...NEUTRAL_TOUCH };
    pressUiOneShot("reset");
    expect(takeOneShot(latch, touch, "jump")).toBe(false);
    expect(takeOneShot(latch, touch, "reset")).toBe(true);
  });
});

function fakeMatchMedia(matches: Record<string, boolean>) {
  return (query: string) => ({
    matches: matches[query] ?? false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  });
}

describe("useTouchScreen", () => {
  const realMatchMedia = window.matchMedia;
  const realTouchPoints = navigator.maxTouchPoints;

  afterEach(() => {
    window.matchMedia = realMatchMedia;
    Object.defineProperty(navigator, "maxTouchPoints", {
      value: realTouchPoints,
      configurable: true,
    });
  });

  function setup(matches: Record<string, boolean>, touchPoints: number) {
    window.matchMedia = fakeMatchMedia(
      matches,
    ) as unknown as typeof window.matchMedia;
    Object.defineProperty(navigator, "maxTouchPoints", {
      value: touchPoints,
      configurable: true,
    });
    return renderHook(() => useTouchScreen()).result.current;
  }

  it("keeps the buttons on an iPad whose keyboard case has a trackpad", () => {
    // Trackpad makes the MAIN pointer fine, but the screen is still touchable.
    expect(
      setup(
        { "(pointer: coarse)": false, "(any-pointer: coarse)": true },
        5,
      ),
    ).toBe(true);
  });

  it("keeps the buttons on a plain touchscreen tablet or phone", () => {
    expect(setup({ "(pointer: coarse)": true }, 5)).toBe(true);
  });

  it("hides them on a computer with only a mouse", () => {
    expect(setup({}, 0)).toBe(false);
  });
});
