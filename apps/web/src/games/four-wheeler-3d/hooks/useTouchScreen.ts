"use client";

import { useEffect, useState } from "react";
import { useCoarsePointer } from "@/shared/hooks/useCoarsePointer";

/** Any finger-style pointer at all, even when it is not the main one. */
const ANY_COARSE_QUERY = "(any-pointer: coarse)";

function hasTouchscreenNow(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.(ANY_COARSE_QUERY).matches === true ||
    (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0)
  );
}

/**
 * True when the screen can be touched, so the on-screen buttons must show.
 *
 * WHY not just `useCoarsePointer`: an iPad with a keyboard case that has a
 * trackpad (or a mouse) reports its PRIMARY pointer as fine, which hid every
 * on-screen button. Those keyboards also have no Escape or function keys, so a
 * kid could get stuck. If the screen can be touched at all, keep the buttons;
 * the keyboard still works alongside them.
 */
export function useTouchScreen(): boolean {
  const coarse = useCoarsePointer();
  const [touchscreen, setTouchscreen] = useState(hasTouchscreenNow);

  useEffect(() => {
    const query = window.matchMedia?.(ANY_COARSE_QUERY);
    const sync = () => setTouchscreen(hasTouchscreenNow());
    sync();
    query?.addEventListener?.("change", sync);
    return () => query?.removeEventListener?.("change", sync);
  }, []);

  return coarse || touchscreen;
}
