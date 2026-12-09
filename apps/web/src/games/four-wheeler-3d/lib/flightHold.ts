/**
 * Hank: "The Tesla Roadster will not climb up in the air and stay. Like the
 * Tesla Roadster, King of the Sea."
 *
 * Climb, Level and Descend are LATCHES: one tap of the on-screen button keeps
 * doing it by itself until another one is tapped (Q/Z on a keyboard can still
 * be held). Level is an altitude hold: it remembers the height it stopped at
 * and steers back to it, so the craft stays put whether it hovers at no
 * throttle or races along at full speed. The only ways down are Descend, 🛬
 * Land, or an empty battery (which lands it gently, with a hint).
 *
 * The maths lives here so tests can fly it without a browser; lib/transport.ts
 * calls verticalTarget every physics step.
 */
import { create } from "zustand";

/** The highest anything flies (meters). Climbing into it levels off. */
export const FLIGHT_CEILING = 350;
export const CEILING_HINT = "⬆️ That's as high as it goes!";
/** How fast the vertical speed eases toward its target (1/s), as in the kernel. */
export const VERTICAL_EASE = 3;
/** Altitude hold: how hard it pulls back to the held height, and its top speed. */
export const HOLD_GAIN = 1;
export const HOLD_MAX_SPEED = 4;

export type VerticalCommand = "climb" | "level" | "descend";

/** What the HUD shows pressed: the latched command of the craft you fly. */
export const useFlightLatch = create<{ command: VerticalCommand }>(() => ({ command: "level" }));
export const setFlightLatch = (command: VerticalCommand) => {
  if (useFlightLatch.getState().command !== command) useFlightLatch.setState({ command });
};

/** The command a climb value means: +1 climb, -1 descend, 0 level. */
export const commandFor = (climb: number): VerticalCommand => (climb > 0 ? "climb" : climb < 0 ? "descend" : "level");

/**
 * The vertical speed the craft should aim for this step, and the height it is
 * holding (null while climbing or descending).
 *   - lift ≠ 0: climb or descend at the craft's rate
 *   - lift = 0: hold. The held height is set once, where the craft will
 *     coast to a stop (so it doesn't bob back), and never under the ground.
 */
export function verticalTarget(o: {
  lift: number;
  rate: number;
  y: number;
  verticalSpeed: number;
  holdY: number | null;
  floor: number;
}): { desired: number; holdY: number | null } {
  if (o.lift !== 0) return { desired: o.lift * o.rate, holdY: null };
  const hold = Math.max(o.floor, Math.min(FLIGHT_CEILING, o.holdY ?? o.y + o.verticalSpeed / VERTICAL_EASE));
  const desired = Math.max(-HOLD_MAX_SPEED, Math.min(HOLD_MAX_SPEED, (hold - o.y) * HOLD_GAIN));
  return { desired, holdY: hold };
}
