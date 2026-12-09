"use client";

/**
 * The little "+" in the very middle of the screen, and the one button at the
 * bottom middle that says what you can do with whatever it is on:
 * "Rip grass out ground", "B Pick up", "B Drop".
 *
 * Hank's words: "There should be a little plus sign right in the very middle
 * of the screen. Wherever your head is pointing, you can go over to something
 * and you can pick it up."
 */

import { useEffect, useRef, useState } from "react";
import { contextAction } from "../../lib/carry";
import { requestCarryAction, useAimStore } from "../../lib/aimTarget";

export function Crosshair({ mobile }: { mobile: boolean }) {
  const active = useAimStore((s) => s.active);
  // Subscribing to the key (not the target) keeps redraws to real changes.
  useAimStore((s) => s.targetKey);
  const carrying = useAimStore((s) => s.carrying);
  const straining = useAimStore((s) => s.straining);
  if (!active && !straining) return null;
  const target = useAimStore.getState().target;
  const action = contextAction(target, carrying);
  const on = target.kind !== "none";

  return (
    <div className="fw-ui" style={{ zIndex: 46 }} data-testid="fw-crosshair-layer">
      <div
        aria-hidden="true"
        data-testid="fw-crosshair"
        data-on={on ? "true" : "false"}
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: on ? 26 : 18,
          height: on ? 26 : 18,
          transform: "translate(-50%, -50%)",
          transition: "width 120ms ease-out, height 120ms ease-out",
          pointerEvents: "none",
          filter: "drop-shadow(0 0 2px #000a)",
        }}
      >
        <span
          style={{
            position: "absolute",
            left: "50%",
            top: 0,
            bottom: 0,
            width: on ? 3 : 2,
            transform: "translateX(-50%)",
            background: on ? "#ffd86b" : "#ffffffd9",
            borderRadius: 2,
          }}
        />
        <span
          style={{
            position: "absolute",
            top: "50%",
            left: 0,
            right: 0,
            height: on ? 3 : 2,
            transform: "translateY(-50%)",
            background: on ? "#ffd86b" : "#ffffffd9",
            borderRadius: 2,
          }}
        />
      </div>

      {action && !straining && (
        <CarryActionButton mobile={mobile} action={action} />
      )}
    </div>
  );
}

export default Crosshair;

/** The gap kept between the carry button and the row of buttons under it. */
const STACK_GAP = 10;

/**
 * How high the carry button must sit (px up from the bottom of its layer) to
 * clear every bottom-row button and hint bubble that is under it, so it
 * never covers the E / Hop off row or the hint text. Only things in the
 * lower half of the screen that overlap it side to side count.
 */
export function clearBottom(
  layer: { bottom: number; height: number },
  me: { left: number; right: number },
  below: readonly { top: number; left: number; right: number; bottom: number }[],
  floor: number,
): number {
  let need = floor;
  for (const r of below) {
    if (r.bottom - r.top < 2 || r.top < layer.bottom - layer.height / 2) continue;
    if (r.right < me.left || r.left > me.right) continue;
    need = Math.max(need, layer.bottom - r.top + STACK_GAP);
  }
  return need;
}

function CarryActionButton({
  mobile,
  action,
}: {
  mobile: boolean;
  action: NonNullable<ReturnType<typeof contextAction>>;
}) {
  const floor = mobile ? 158 : 136;
  const ref = useRef<HTMLDivElement>(null);
  const [bottom, setBottom] = useState(floor);
  useEffect(() => {
    let raf = 0,
      last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 150) return;
      last = now;
      const el = ref.current,
        layer = el?.parentElement;
      if (!el || !layer) return;
      const L = layer.getBoundingClientRect(),
        me = el.getBoundingClientRect();
      // The E row (and its buttons) and the hint bubble.
      const below = [
        ...document.querySelectorAll(".fw-context:not([hidden]) > *, .fw-hint-toast > p"),
      ].map((n) => n.getBoundingClientRect());
      const next = clearBottom({ bottom: L.bottom, height: L.height }, me, below, floor);
      setBottom((b) => (Math.abs(b - next) > 1 ? next : b));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [floor]);
  return (
    <div
      ref={ref}
      data-testid="fw-carry-row"
      style={
        mobile
          ? {
              // Above the TILT chip, clear of the jump button and the E row.
              position: "absolute",
              left: 12,
              bottom,
              maxWidth: 236,
              zIndex: 2,
            }
          : {
              // Bottom middle, above the E row and the hint toast.
              position: "absolute",
              left: "50%",
              bottom,
              transform: "translateX(-50%)",
              zIndex: 2,
            }
      }
    >
      <button
        type="button"
        data-testid="fw-carry-action"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => requestCarryAction(action.action)}
        style={{
          minHeight: 48,
          minWidth: 120,
          maxWidth: "100%",
          fontSize: 15,
          display: "flex",
          alignItems: "center",
          gap: 8,
          // Solid, so a world label behind it never shows through.
          background: "#1d3a2c",
          borderColor: "#ffd86b88",
          whiteSpace: "nowrap",
        }}
      >
        {/* A phone has no keyboard, so no key badge there. */}
        {!mobile && <kbd>{action.key}</kbd>}
        <span aria-hidden="true">{action.emoji}</span>
        <span>{action.label}</span>
      </button>
    </div>
  );
}
