/**
 * Milking a cow (Hank's rule): tap "Milk the cow", it says "Milking..." and
 * takes 5 seconds. A second tap right after starting (a double tap, or the E
 * prompt plus the button) must not stop it straight away.
 */
export const MILK_SECONDS = 5;
/** Ignore a stop press in the first moment of a milking (a double tap). */
export const MILK_STOP_GRACE = 0.15;

/** Progress (0..1) after `dt` seconds of milking. */
export function milkStep(progress: number, dt: number): number {
  return Math.min(1, progress + Math.max(0, dt) / MILK_SECONDS);
}

/** Whether a press while milking should stop it (not in the first moment). */
export function canStopMilking(progress: number): boolean {
  return progress >= MILK_STOP_GRACE;
}

/** The cow prompt while milking: "🥛 Milking... 40%". */
export function milkingLabel(progress: number): string {
  return `🥛 Milking... ${Math.round(progress * 100)}%`;
}

export const MILKING_HINT = "🥛 Milking... Hold still for 5 seconds!";
