/**
 * Army weapons: what each gun does, how a shell flies, and what a hit does.
 *
 * Hank: "You can shoot stuff. Put targets and target houses that you cannot
 * go into, for you to shoot... you cannot really destroy much. If you do try
 * to shoot a house or something, just put a burn mark on it. Don't destroy
 * it, but if you shoot a target, like one of the target houses, make it
 * explode."
 *
 * The HARD SAFETY RULE lives here too: a shell NEVER affects a person, the
 * dog, livestock or wildlife. They are not even in the list of things a shell
 * can hit; `impactRule` answers "pass" for them so the rule is testable.
 */

import type { WeaponKind } from "./armyCatalog";

export type WeaponSpec = {
  label: string;
  /** Seconds between shots (or salvos). */
  reload: number;
  /** Robot damage at the point of impact. */
  damage: number;
  /** Blast radius in meters (0 = only a direct hit). */
  splash: number;
  /** Muzzle speed, m/s. */
  speed: number;
  /** 1 = full gravity (a shell arcs), 0 = flies straight (a bullet). */
  gravity: number;
  /** Rounds per trigger pull, fired a beat apart. */
  burst: number;
  /** Random aim wobble, radians. */
  spread: number;
  /** What the shot looks and sounds like. */
  round: "shell" | "bullet" | "rocket" | "flak" | "mortar";
};

export const WEAPONS: Record<WeaponKind, WeaponSpec> = {
  cannon: { label: "120 mm main gun", reload: 3, damage: 6, splash: 7, speed: 260, gravity: 1, burst: 1, spread: 0.002, round: "shell" },
  lightcannon: { label: "Light tank gun", reload: 2.2, damage: 4, splash: 5, speed: 240, gravity: 1, burst: 1, spread: 0.003, round: "shell" },
  autocannon: { label: "Autocannon", reload: 0.9, damage: 1.5, splash: 2.5, speed: 300, gravity: 0.5, burst: 3, spread: 0.008, round: "bullet" },
  mg: { label: "Machine gun", reload: 0.6, damage: 0.6, splash: 0, speed: 380, gravity: 0, burst: 5, spread: 0.014, round: "bullet" },
  howitzer: { label: "Howitzer", reload: 4, damage: 9, splash: 10, speed: 140, gravity: 1, burst: 1, spread: 0.004, round: "shell" },
  missiles: { label: "Rocket salvo", reload: 5, damage: 4, splash: 7, speed: 120, gravity: 0.15, burst: 4, spread: 0.02, round: "rocket" },
  flak: { label: "Flak guns", reload: 0.7, damage: 1.2, splash: 3, speed: 320, gravity: 0.3, burst: 2, spread: 0.012, round: "flak" },
  mortar: { label: "Mortar", reload: 3, damage: 4, splash: 6, speed: 85, gravity: 1, burst: 1, spread: 0.01, round: "mortar" },
  helirockets: { label: "Rockets and nose gun", reload: 1.2, damage: 3, splash: 5, speed: 150, gravity: 0.2, burst: 2, spread: 0.012, round: "rocket" },
  jetguns: { label: "Cannon and missiles", reload: 1, damage: 3, splash: 5, speed: 260, gravity: 0.1, burst: 2, spread: 0.01, round: "rocket" },
  dronemissile: { label: "Small missile", reload: 2, damage: 3, splash: 4, speed: 130, gravity: 0.1, burst: 1, spread: 0.006, round: "rocket" },
};

/** Everything a shell can land on (and a few things it never can). */
export type ImpactTarget =
  | "targetHouse"
  | "popupTarget"
  | "robot"
  | "building"
  | "ground"
  | "tree"
  | "vehicle"
  | "water"
  // Never affected by any weapon:
  | "person"
  | "soldier"
  | "dog"
  | "livestock"
  | "wildlife"
  // Another player in multiplayer (multiplayer/fireGuard.ts): never hit.
  | "remotePlayer";

export type ImpactRule = "explode" | "knockdown" | "damage" | "scorch" | "splash" | "pass";

/** What a shell does to each kind of thing. */
export function impactRule(target: ImpactTarget): ImpactRule {
  switch (target) {
    case "targetHouse":
      return "explode";
    case "popupTarget":
      return "knockdown";
    case "robot":
      return "damage";
    case "water":
      return "splash";
    case "building":
    case "ground":
    case "tree":
    case "vehicle":
      return "scorch";
    // People, your own soldiers, the dog, farm animals and wild animals:
    // shells pass straight through and nothing happens to them, ever.
    default:
      return "pass";
  }
}

/** One shell, bullet or rocket in flight. */
export type Shot = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Seconds left before it fizzles out. */
  life: number;
  gravity: number;
  damage: number;
  splash: number;
  round: WeaponSpec["round"];
  /** Fired during a war (its scorch marks are cleaned up by End War). */
  war: boolean;
};

export const GRAVITY = 9.81;

/** Move a shot one step. Pure. */
export function stepShot(s: Shot, dt: number): void {
  s.vy -= GRAVITY * s.gravity * dt;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.z += s.vz * dt;
  s.life -= dt;
}

/**
 * The launch velocity that lands a shot of this weapon on `target` from
 * `from`, using the flat (low) arc. Returns the straight-line direction when
 * the target is out of reach, so the gun still fires where it points.
 */
export function aimVelocity(
  from: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number },
  weapon: WeaponSpec,
  highArc = false,
): { x: number; y: number; z: number } {
  const dx = target.x - from.x,
    dy = target.y - from.y,
    dz = target.z - from.z;
  const flat = Math.hypot(dx, dz) || 1e-6;
  const v = weapon.speed,
    g = GRAVITY * weapon.gravity;
  if (g > 0) {
    const v2 = v * v;
    const root = v2 * v2 - g * (g * flat * flat + 2 * dy * v2);
    if (root >= 0) {
      const tan = (v2 + (highArc ? 1 : -1) * Math.sqrt(root)) / (g * flat);
      const cos = 1 / Math.sqrt(1 + tan * tan);
      return {
        x: (dx / flat) * v * cos,
        y: v * cos * tan,
        z: (dz / flat) * v * cos,
      };
    }
  }
  const len = Math.hypot(dx, dy, dz) || 1;
  return { x: (dx / len) * v, y: (dy / len) * v, z: (dz / len) * v };
}

/** How much a blast hurts something `distance` away (full at the center). */
export function splashDamage(damage: number, splash: number, distance: number): number {
  if (distance <= 0.001) return damage;
  if (splash <= 0) return 0;
  if (distance >= splash) return 0;
  return damage * (1 - distance / splash);
}

/** A burn mark on a wall or the ground. */
export type Scorch = {
  x: number;
  y: number;
  z: number;
  /** Surface normal the mark lies on. */
  nx: number;
  ny: number;
  nz: number;
  size: number;
  /** Made during a war (End War wipes these). */
  war: boolean;
  /** Seconds since it was made. */
  age: number;
};

/** Burn marks are a ring buffer: the oldest goes when a new one needs room. */
export const MAX_SCORCH = 96;
/** Peacetime marks fade away after three minutes. */
export const SCORCH_LIFE = 180;

export function addScorch(list: Scorch[], mark: Scorch): Scorch[] {
  const next = [...list, mark];
  return next.length > MAX_SCORCH ? next.slice(next.length - MAX_SCORCH) : next;
}

/** Age the marks; peacetime ones fade out, war ones wait for End War. */
export function ageScorches(list: Scorch[], dt: number): Scorch[] {
  let changed = false;
  const out: Scorch[] = [];
  for (const s of list) {
    const age = s.age + dt;
    if (!s.war && age > SCORCH_LIFE) {
      changed = true;
      continue;
    }
    out.push({ ...s, age });
  }
  return changed || out.length !== list.length ? out : out;
}

/** End War: every burn mark from the war is cleaned off. */
export function clearWarScorches(list: Scorch[]): Scorch[] {
  return list.filter((s) => !s.war);
}
