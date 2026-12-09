"use client";

/**
 * One quality switch for the world look.
 *
 * The kid plays on a Mac with a real graphics chip, which gets the full look:
 * a sharper sun shadow and the densest grass carpet. Phones and tablets (any
 * touch screen, the same test hooks/useTouchScreen.ts uses) keep the lighter
 * path so they stay smooth. Read once; the answer does not change mid-game.
 *
 * Outside a production build, `?lite` in the address bar forces the touch
 * path on a computer, so the phone look can be checked without a phone.
 */
let cached: boolean | null = null;

export function isTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  if (cached === null)
    cached =
      window.matchMedia?.("(any-pointer: coarse)").matches === true ||
      (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0) ||
      (process.env.NODE_ENV !== "production" &&
        new URLSearchParams(window.location.search).has("lite"));
  return cached;
}

/** True on desktop computers, which get the full-quality world. */
export function highQualityWorld(): boolean {
  return !isTouchDevice();
}
