"use client";

/**
 * The one line of news the game tells the player.
 *
 * A new day, a flip that put the rider back on the wheels, and later the
 * things a store or a stand says. It sits low in the middle of the screen,
 * above the pedals so a thumb never covers it, and it goes away by itself.
 *
 * A screen reader announces it politely, so a kid using one hears the same
 * news everyone else reads.
 */

import { useEffect } from "react";

import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import { useHelpState } from "../../lib/helpState";
import { TOUCH_LAYOUT, EDGE, GAP } from "../../lib/hudLayout";
import { usePurchaseBanner } from "../../lib/purchaseBanner";

/**
 * How long a hint stays up, in milliseconds.
 *
 * The 2D game used 1.4 seconds. A kid who is still learning to read needs
 * longer than a grown-up to get through one line, so this one waits 2.5.
 */
export const HINT_SECONDS = 2.5;

/**
 * How high the toast sits on a phone.
 *
 * Clear of the JUMP and HORN row, which is the tallest thing along the bottom
 * of a touch screen. The number comes from the shared layout, so moving a
 * button moves the toast with it.
 */
const TOUCH_BOTTOM = TOUCH_LAYOUT.jump.bottom + TOUCH_LAYOUT.jump.height + GAP;

/**
 * Just under the site's header and its Share gameplay / Leaderboard bar
 * (GameShell: fixed, z-index 1000, --shell-header-h + --shell-bar-h tall).
 * It used to sit 60 px down, under that bar, which hid every store's answer
 * ("You need...", "Bought!") while a store window was open.
 */
const TOP_STRIP = "calc(var(--shell-header-h, 48px) + var(--shell-bar-h, 0px) + 8px)";

/** How high it sits with a mouse, where the bottom of the screen is free. */
const MOUSE_BOTTOM = 88;

export type HintToastProps = {
  /** True on a touch screen, where the toast has to clear the controls. */
  raised?: boolean;
};

export function HintToast({ raised = false }: HintToastProps) {
  const hint = useFourWheeler3dStore((state) => state.hint);
  // With a window, a card or the scope up, the bottom of the screen is full of
  // buttons, so the toast moves up into the strip under the game bar instead.
  const covered = useAdventureSession(
    (s) =>
      Boolean(s.panel) ||
      s.scope ||
      Boolean(s.confirmBuy) ||
      Boolean(s.viewingItem) ||
      Boolean(s.viewingDisplay),
  );
  const card = useHelpState(
    (s) => Boolean(s.aircraftReady) || Boolean(s.aircraftOffer),
  );
  const high = covered || card;
  // The big purchase banner says it louder in the same spot: no echo under it.
  const banner = usePurchaseBanner((s) => Boolean(s.text));
  const setHint = useFourWheeler3dStore((state) => state.setHint);

  // Each new hint starts the clock again, so two in a row are both readable.
  useEffect(() => {
    if (!hint) return;
    const timer = window.setTimeout(() => setHint(null), HINT_SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [hint, setHint]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fw-hint-toast pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4"
      style={
        high
          ? { top: TOP_STRIP, zIndex: 60 }
          : { bottom: `${raised ? TOUCH_BOTTOM + EDGE + 100 : MOUSE_BOTTOM}px` }
      }
    >
      {hint && !banner && (
        <p className="max-w-md rounded-full bg-slate-900/85 px-5 py-2 text-center text-sm font-medium text-white shadow-md">
          {hint}
        </p>
      )}
    </div>
  );
}

export default HintToast;
