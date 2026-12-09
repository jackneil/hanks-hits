/**
 * Aiming an army ride's gun the same way as the hunting rifle. Hank: "You
 * should aim with the tank like you do with the gun."
 *
 * The rifle's scope (components/ui/HuntingPanel.tsx HuntingScope, the camera
 * in components/ChaseCamera.tsx, the look math in lib/scopeAim.ts) is reused
 * as is: G raises it, the mouse (0.0009 rad a pixel) or a finger drag turns
 * the view, the "+" stays in the middle, a click or the Fire button shoots.
 * In an armed ride the scope sits on top of the turret, the turret and the
 * barrel swing to wherever the "+" points, and the shell flies the arc that
 * lands it right there (lib/armyWeapons.ts aimVelocity).
 */

import type { TravelMode } from "./adventureSession";
import { militarySpec } from "./armyCatalog";
import { GRAVITY, aimVelocity, stepShot, type Shot, type WeaponSpec } from "./armyWeapons";
import { SCOPE_MAX_PITCH } from "./scopeAim";

/** The army ride you can raise the gun scope in, or null. Jets fly too fast. */
export function armyScopeType(mode: TravelMode, type: string | undefined | null): string | null {
  if (mode !== "vehicle" || !type) return null;
  const spec = militarySpec(type);
  if (!spec || spec.cls === "jet") return null;
  return type;
}

/** Lobbing guns take the high arc, like the ride's own aim. */
export const highArcWeapon = (weapon: string) => weapon === "mortar" || weapon === "howitzer";

/**
 * The turret's turn (relative to the ride's nose) that points it at `aim`.
 * Heading follows the game's rule: forward is (sin h, cos h).
 */
export function turretYawTo(ride: { x: number; z: number; heading: number }, aim: { x: number; z: number }): number {
  const world = Math.atan2(aim.x - ride.x, aim.z - ride.z);
  const rel = world - ride.heading;
  return Math.atan2(Math.sin(rel), Math.cos(rel));
}

/** The barrel's lift (radians above flat) for a launch velocity. */
export function barrelPitch(v: { x: number; y: number; z: number }): number {
  return Math.atan2(v.y, Math.hypot(v.x, v.z));
}

/**
 * Where a shot lands: flies it with the same step the game uses until it
 * comes down through the ground (or `maxSeconds` runs out).
 */
export function shotLanding(
  from: { x: number; y: number; z: number },
  v: { x: number; y: number; z: number },
  gravity: number,
  groundAt: (x: number, z: number) => number,
  maxSeconds = 30,
): { x: number; y: number; z: number } {
  const s: Shot = { ...from, vx: v.x, vy: v.y, vz: v.z, life: maxSeconds, gravity, damage: 0, splash: 0, round: "shell", war: false };
  const dt = 1 / 240;
  // It counts once it has cleared the muzzle (an uphill shot can land while
  // it is still climbing).
  let clear = false;
  while (s.life > 0) {
    const px = s.x,
      py = s.y,
      pz = s.z;
    stepShot(s, dt);
    const g = groundAt(s.x, s.z);
    if (!clear) {
      clear = s.y > g;
      continue;
    }
    if (s.y <= g) {
      // Land between the two steps.
      const before = py - groundAt(px, pz),
        t = before / Math.max(1e-6, before - (s.y - g));
      return { x: px + (s.x - px) * t, y: py + (s.y - py) * t, z: pz + (s.z - pz) * t };
    }
  }
  return { x: s.x, y: s.y, z: s.z };
}

/** Launch velocity from the muzzle that lands on the crosshair point. */
export function aimShot(
  muzzle: { x: number; y: number; z: number },
  aim: { x: number; y: number; z: number },
  weapon: WeaponSpec,
  weaponKind: string,
): { x: number; y: number; z: number } {
  return aimVelocity(muzzle, aim, weapon, highArcWeapon(weaponKind));
}

/** How far a weapon can lob on flat ground (for the "too far" hint). */
export function maxRange(weapon: WeaponSpec): number {
  const g = GRAVITY * weapon.gravity;
  return g > 0 ? (weapon.speed * weapon.speed) / g : Infinity;
}

/** Scoped shots are steady, like the rifle: only a little of the spread. */
export const SCOPED_SPREAD = 0.15;

/** How far the barrel tips down and up (radians from flat), for each kind of gun. */
export function gunElevation(cls: string, weaponKind: string): { lo: number; hi: number } {
  const lo = cls === "turret" && weaponKind === "mortar" ? 0.7 : -0.12,
    hi = weaponKind === "flak" ? 1.45 : weaponKind === "mortar" ? 1.35 : 0.9;
  return { lo, hi };
}

/**
 * How far the gun scope may look down and up. A gun that shoots straight
 * (a tank's cannon, a machine gun) can only aim where its barrel can point,
 * so the view stops there too. A lobbing gun's barrel tips up for the arc
 * whatever the target, and a flier looks down from the sky: those keep the
 * scope's own range.
 */
export function scopePitchRange(cls: string, weaponKind: string, flies: boolean): { minPitch: number; maxPitch: number } {
  if (flies || highArcWeapon(weaponKind)) return { minPitch: -SCOPE_MAX_PITCH, maxPitch: SCOPE_MAX_PITCH };
  const { lo, hi } = gunElevation(cls, weaponKind);
  return { minPitch: Math.max(-SCOPE_MAX_PITCH, lo), maxPitch: Math.min(SCOPE_MAX_PITCH, hi) };
}
