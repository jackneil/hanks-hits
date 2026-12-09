"use client";

/**
 * The winch buttons in the bottom row: "W Open Winch" at the front of a ride,
 * "🪝 Attach" and "Drop hook" while you hold the hook, and "🪢 Winch in" (hold
 * it) plus "Unhook" once the cable is hooked on, with a little pull meter.
 */
import { useEffect, useState } from "react";
import { useFourWheeler3dStore } from "../../lib/store";
import {
  attachHook,
  openWinch,
  setReeling,
  stowWinch,
  useWinch,
} from "../../lib/winchSession";
import { anchorName } from "../../lib/winch";

const big: React.CSSProperties = { minHeight: 52, fontSize: 17, fontWeight: 800 };
const say = (text: string) => useFourWheeler3dStore.getState().setHint(text);
/** How long the spot stays filled after the cable comes off, ms. */
const HOLD_PLACE_MS = 1500;

export function WinchButtons() {
  const w = useWinch();
  const mode = useFourWheeler3dStore((s) => s.mode);
  // Right after the winch unhooks itself, keep a quiet stand-in where
  // "Winch in" was, so a held finger or a second click never lands on the
  // next button over ("Hop off").
  const [now, setNow] = useState(() => Date.now());
  // "now" only moves when the timer below fires, so a fresh release always
  // shows the stand-in until then.
  const justReleased = w.phase === "none" && w.releasedAt > 0 && now - w.releasedAt < HOLD_PLACE_MS;
  useEffect(() => {
    if (w.phase !== "none" || !w.releasedAt) return;
    const id = window.setTimeout(() => setNow(Date.now()), HOLD_PLACE_MS + 20);
    return () => window.clearTimeout(id);
  }, [w.phase, w.releasedAt]);
  if (justReleased)
    return (
      <button key="winch-done" style={big} disabled aria-disabled="true">
        ✅ Unhooked
      </button>
    );
  if (w.phase === "none")
    return w.canOpen && mode === "foot" ? (
      <button
        style={big}
        onClick={() => {
          openWinch(w.canOpen!);
          say("You grabbed the winch hook! Walk it to a ride, a tree or a log and tap Attach.");
        }}
      >
        <kbd>W</kbd>
        Open Winch
      </button>
    ) : null;
  if (w.phase === "holding")
    return (
      <>
        {w.target && (
          <button
            key="attach"
            style={big}
            onClick={() => {
              if (attachHook(w.target!)) say("Hooked! Get in either ride and hold Winch in.");
            }}
          >
            <kbd>K</kbd>
            🪝 Attach to {anchorName(w.target)}
          </button>
        )}
        <button
          onClick={() => {
            stowWinch();
            say("You put the hook back.");
          }}
        >
          <kbd>U</kbd>
          Drop hook
        </button>
      </>
    );
  const full = Math.min(1, w.strain);
  return (
    <>
      {w.inControl && (
        <button
          style={{ ...big, touchAction: "none", userSelect: "none" }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setReeling(true);
          }}
          onPointerUp={() => setReeling(false)}
          onPointerCancel={() => setReeling(false)}
          onLostPointerCapture={() => setReeling(false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          <kbd>K</kbd>
          🪢 Winch in
          <span
            aria-label={`Pull ${Math.round(full * 100)} percent`}
            style={{
              display: "inline-block",
              width: 56,
              height: 10,
              marginLeft: 8,
              borderRadius: 5,
              background: "#ffffff33",
              overflow: "hidden",
              verticalAlign: "middle",
            }}
          >
            <span
              style={{
                display: "block",
                height: "100%",
                width: `${full * 100}%`,
                background: full >= 1 ? "#5fd16f" : full > 0.6 ? "#ffd86b" : "#ff8b3d",
              }}
            />
          </span>
        </button>
      )}
      <button
        onClick={() => {
          stowWinch();
          say("Unhooked. The cable is back on the drum.");
        }}
      >
        <kbd>U</kbd>
        Unhook
      </button>
    </>
  );
}

export default WinchButtons;
