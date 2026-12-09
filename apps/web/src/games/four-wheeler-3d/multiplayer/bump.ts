/**
 * Bumping into each other: cartoony and harmless.
 *
 * Your own game notices when your ride (or you) runs into another player and
 * sends a "bump". The other player's own game decides what happens to them:
 * a ride gets a gentle, capped shove; a person on foot stumbles, sees stars
 * and pops right back up. Nobody is ever hurt, nothing breaks, no damage.
 */

/** How long the stumble lasts, ms: tip over, sit a beat, pop back up. */
export const STUMBLE_MS = 1400;
const FALL_MS = 300;
const DOWN_MS = 750;

export type Stumble = { startedAt: number; strength: number };
export type StumblePose = { active: boolean; tilt: number; stars: boolean; phase: "fall" | "down" | "up" | "done" };

/** The stumble at `now`: how far you lean over, and whether stars spin. */
export function stumblePose(s: Stumble | null, now: number): StumblePose {
  if (!s) return { active: false, tilt: 0, stars: false, phase: "done" };
  const t = now - s.startedAt;
  const most = 0.5 + 0.9 * Math.min(1, Math.max(0, s.strength));
  if (t < 0 || t >= STUMBLE_MS) return { active: false, tilt: 0, stars: false, phase: "done" };
  if (t < FALL_MS) return { active: true, tilt: most * (t / FALL_MS), stars: true, phase: "fall" };
  if (t < DOWN_MS) return { active: true, tilt: most, stars: true, phase: "down" };
  const k = (t - DOWN_MS) / (STUMBLE_MS - DOWN_MS);
  return { active: true, tilt: most * (1 - k) * (1 - k), stars: k < 0.6, phase: "up" };
}

/** Speed change for a bump, m/s. Capped: nobody gets launched. */
export const MAX_FOOT_SHOVE = 4;
export const MAX_RIDE_SHOVE = 2.5;

/**
 * The shove your own game applies when someone bumps you, as a speed change
 * (lib/activitiesSession.ts impulse: Player.tsx and Vehicle.tsx apply it).
 * Null when you are somewhere a bump does nothing (a boat, a plane, a train).
 */
export function bumpImpulse(
  mode: string,
  push: { dx: number; dz: number; s: number },
): { x: number; y: number; z: number } | null {
  const len = Math.hypot(push.dx, push.dz);
  if (!(len > 1e-6)) return null;
  const s = Math.min(1, Math.max(0, push.s));
  const dx = push.dx / len, dz = push.dz / len;
  if (mode === "foot" || mode === "mount") {
    const dv = 1.5 + (MAX_FOOT_SHOVE - 1.5) * s;
    return { x: dx * dv, y: 1.2 + 1.3 * s, z: dz * dv };
  }
  if (mode === "vehicle") {
    const dv = 0.8 + (MAX_RIDE_SHOVE - 0.8) * s;
    return { x: dx * dv, y: 0.3 * s, z: dz * dv };
  }
  return null;
}

/** How hard a bump at this closing speed is, 0..1 (about 15 m/s is the most). */
export const bumpStrength = (closingSpeed: number) => Math.min(1, Math.max(0, closingSpeed / 15));

/** Players closer than their two radii touch. */
export function touching(
  a: { x: number; y: number; z: number; radius: number },
  b: { x: number; y: number; z: number; radius: number },
): boolean {
  return Math.hypot(a.x - b.x, a.z - b.z) < a.radius + b.radius && Math.abs(a.y - b.y) < 3;
}
