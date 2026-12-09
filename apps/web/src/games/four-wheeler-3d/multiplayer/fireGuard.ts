/**
 * Hank's rule: you can never shoot another player, with ANY weapon.
 *
 * Every trigger in the game asks `guardFire` first: the hunting rifle and
 * bow (components/Hunting.tsx), the army rifle on foot (army/ArmyWorld.tsx),
 * every ride gun, tank and turret, jet guns, rockets and missiles
 * (army/ArmyRide.tsx), and the planes' toy bombs (TransportActions.tsx).
 * When the line of fire, or the blast where the shot lands, would touch
 * another player or a ride with a player in it, the shot does not fire and the kid sees "🛑 Do not shoot other people."
 *
 * Shots already flying never hit remote players either: they are not a thing
 * any shot can hit (lib/armyWeapons.ts impactRule "remotePlayer" is "pass",
 * and the hunting rifle only ever looks for animals and targets).
 *
 * Remote players register themselves here every frame
 * (components/multiplayer/MultiplayerLayer.tsx).
 */
import { WEAPONS } from "../lib/armyWeapons";
import type { WeaponKind } from "../lib/armyCatalog";

export type FireWeapon = WeaponKind | "rifle" | "bow" | "foot-rifle" | "toy-bomb";
/** Every weapon a player can fire, for the tests. */
export const ALL_FIRE_WEAPONS: readonly FireWeapon[] = [
  "rifle", "bow", "foot-rifle", "toy-bomb", ...(Object.keys(WEAPONS) as WeaponKind[]),
];

export const DO_NOT_SHOOT = "🛑 Do not shoot other people.";

/** A remote player as something to keep the line of fire away from. */
export type FireTarget = { x: number; y: number; z: number; radius: number; height: number };

/** Live remote players, written by MultiplayerLayer.tsx every frame. */
export const remoteTargets = new Map<string, FireTarget>();

type Point = { x: number; y: number; z: number };
/** Extra room around a player, meters: a near miss still counts as aiming at them. */
const MARGIN = 0.8;

/** The toy bomb's poof reaches about 7 m (lib/transport.ts animalRadius). */
const TOY_BOMB_SPLASH = 8;
const splashOf = (weapon: FireWeapon) =>
  weapon === "toy-bomb" ? TOY_BOMB_SPLASH : weapon === "rifle" || weapon === "bow" || weapon === "foot-rifle" ? 0 : WEAPONS[weapon].splash;

function segmentDistance(p: Point, a: Point, b: Point): number {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz;
  const k = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2)) : 0;
  return Math.hypot(a.x + abx * k - p.x, a.y + aby * k - p.y, a.z + abz * k - p.z);
}

/**
 * Would this shot touch a player? `from` is the muzzle, `to` the point the
 * crosshair is on (or the far end of the line of fire).
 */
export function shotWouldHitPlayer(
  weapon: FireWeapon,
  from: Point,
  to: Point,
  targets: Iterable<FireTarget> = remoteTargets.values(),
): boolean {
  const splash = splashOf(weapon);
  for (const t of targets) {
    // A standing person or a ride: a few points up its middle.
    const reach = t.radius + MARGIN;
    for (const k of [0.15, 0.5, 0.9]) {
      const p = { x: t.x, y: t.y + t.height * k, z: t.z };
      if (segmentDistance(p, from, to) <= reach) return true;
      if (splash > 0 && Math.hypot(p.x - to.x, p.y - to.y, p.z - to.z) <= splash + reach) return true;
    }
  }
  return false;
}

let showHint: (text: string) => void = () => {};
/** The game wires its hint toast in once (multiplayer/session.ts). */
export function setFireHint(fn: (text: string) => void) {
  showHint = fn;
}

/** Ask before every shot. False means: do not fire (and the kid is told why). */
export function guardFire(weapon: FireWeapon, from: Point, to: Point): boolean {
  if (remoteTargets.size === 0) return true;
  if (!shotWouldHitPlayer(weapon, from, to)) return true;
  showHint(DO_NOT_SHOOT);
  return false;
}
